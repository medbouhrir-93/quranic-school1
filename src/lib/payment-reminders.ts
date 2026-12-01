import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { notifications, paymentReminders, payments, students, users } from "@/db/schema";
import { localDate } from "@/lib/planner";
import { normalizePhone, sendEmail, sendSms, type DeliveryResult } from "@/lib/messaging";

/** Days after the session start at which an automatic email + SMS is sent. */
export const REMINDER_DAYS = [5, 10] as const;
/** From this day on, the school must contact the parent in person. */
export const IN_PERSON_DAY = 11;

const CLOSED_STATUSES = ["paid", "waived"];

export function daysSince(start: string, today = localDate()) {
  return Math.floor((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${start}T12:00:00Z`)) / 86400000);
}

export function sessionStartOf(payment: { sessionStart: string | null; dueDate: string }) {
  return payment.sessionStart || payment.dueDate;
}

function money(cents: number) {
  return `$${(cents / 100).toFixed(2)}`;
}

function compose(stage: "day5" | "day10", ctx: { parent: string; student: string; amount: number; kind: string; days: number; receiptNo: string }) {
  const first = stage === "day5";
  const subject = first
    ? `Friendly reminder: ${ctx.kind} for ${ctx.student}`
    : `Second reminder: ${ctx.kind} for ${ctx.student} is still outstanding`;
  const lead = first
    ? `This is a friendly reminder that the ${ctx.kind.toLowerCase()} of ${money(ctx.amount)} for ${ctx.student} has not been received yet. The session started ${ctx.days} days ago.`
    : `Our records show the ${ctx.kind.toLowerCase()} of ${money(ctx.amount)} for ${ctx.student} is still outstanding, ${ctx.days} days after the session started. If we do not hear from you, a member of staff will contact you in person.`;
  const text = `Assalamu alaikum ${ctx.parent},\n\n${lead}\n\nReference: ${ctx.receiptNo}\nIf you have already paid, please ignore this message. If you need a payment arrangement, simply reply or speak to the office.\n\nJazakum Allahu khayran,\nNoor Quran School`;
  const html = `<div style="font-family:Arial,sans-serif;font-size:14px;line-height:1.6;color:#1f2d26">
<p>Assalamu alaikum ${ctx.parent},</p><p>${lead}</p>
<p style="background:#f4f6f1;border-radius:8px;padding:10px 14px">Reference: <b>${ctx.receiptNo}</b><br/>Amount due: <b>${money(ctx.amount)}</b></p>
<p>If you have already paid, please ignore this message. If you need a payment arrangement, simply reply or speak to the office.</p>
<p>Jazakum Allahu khayran,<br/><b>Noor Quran School</b></p></div>`;
  const sms = first
    ? `Noor Quran School: reminder — ${ctx.kind} ${money(ctx.amount)} for ${ctx.student} is unpaid (session started ${ctx.days} days ago). Ref ${ctx.receiptNo}. Ignore if already paid.`
    : `Noor Quran School: 2nd reminder — ${ctx.kind} ${money(ctx.amount)} for ${ctx.student} is still unpaid. Our staff will contact you in person. Ref ${ctx.receiptNo}.`;
  return { subject, text, html, sms };
}

/** Claim a stage/channel slot first so concurrent runs can never send twice. */
async function claim(paymentId: number, stage: string, channel: string, recipient: string | null, message: string) {
  const rows = await db.insert(paymentReminders)
    .values({ paymentId, stage, channel, recipient, message, status: "sending" })
    .onConflictDoNothing()
    .returning({ id: paymentReminders.id });
  return rows[0]?.id ?? null;
}

async function finish(id: number, result: DeliveryResult) {
  await db.update(paymentReminders).set({ status: result.status, provider: result.provider, error: result.error ?? null }).where(eq(paymentReminders.id, id));
}

export type ReminderRunSummary = { checked: number; emails: number; sms: number; logged: number; failed: number; inPerson: number; skipped: number };

/**
 * Idempotent: safe to call on every dashboard load, from a cron job, or from the
 * "Run now" button. Each stage + channel is sent at most once per invoice.
 */
export async function runPaymentReminders(today = localDate()): Promise<ReminderRunSummary> {
  const summary: ReminderRunSummary = { checked: 0, emails: 0, sms: 0, logged: 0, failed: 0, inPerson: 0, skipped: 0 };
  const open = (await db.select().from(payments)).filter((item) => !CLOSED_STATUSES.includes(item.status));

  // Payments settled since the in-person task was opened close it automatically.
  const closedIds = (await db.select({ id: payments.id }).from(payments).where(inArray(payments.status, CLOSED_STATUSES))).map((row) => row.id);
  if (closedIds.length) {
    await db.update(paymentReminders)
      .set({ status: "done", outcome: "Paid", completedAt: new Date() })
      .where(and(inArray(paymentReminders.paymentId, closedIds), eq(paymentReminders.stage, "in_person"), eq(paymentReminders.status, "open")));
  }
  if (!open.length) return summary;

  const [studentRows, parentRows, existing, admins] = await Promise.all([
    db.select().from(students),
    db.select().from(users).where(eq(users.role, "parent")),
    db.select().from(paymentReminders).where(inArray(paymentReminders.paymentId, open.map((item) => item.id))),
    db.select({ id: users.id }).from(users).where(eq(users.role, "admin")),
  ]);

  for (const payment of open) {
    const student = studentRows.find((row) => row.id === payment.studentId);
    if (!student) continue;
    const parent = parentRows.find((row) => row.id === student.parentId);
    const days = daysSince(sessionStartOf(payment), today);
    if (!Number.isFinite(days) || days < REMINDER_DAYS[0]) continue;
    summary.checked++;

    if (payment.status === "pending") await db.update(payments).set({ status: "overdue" }).where(eq(payments.id, payment.id));

    const has = (stage: string) => existing.some((row) => row.paymentId === payment.id && row.stage === stage);

    // No parent account on file: nothing can be sent, so the office must follow up in person right away.
    if (!parent) {
      if (!has("in_person")) {
        const id = await claim(payment.id, "in_person", "visit", null, `No parent contact on file for ${student.name}. Automatic reminders cannot be sent — contact the family in person about ${payment.kind} ${money(payment.amount)}.`);
        if (id) {
          await db.update(paymentReminders).set({ status: "open", error: "no_contact" }).where(eq(paymentReminders.id, id));
          summary.inPerson++;
          if (admins.length) await db.insert(notifications).values(admins.map((admin) => ({
            userId: admin.id, studentId: student.id, type: "payment",
            title: `No parent contact for ${student.name}`,
            body: `${payment.kind} (${money(payment.amount)}) is unpaid ${days} days after the session began, and no parent account is linked. Please contact the family in person and add their details.`,
          })));
        }
      }
      continue;
    }
    // Only send the most recent stage that is due. A late first run must not fire
    // the day-5 and day-10 messages at the same moment, so older stages are skipped.
    const dueStages = REMINDER_DAYS.filter((day) => days >= day).map((day) => `day${day}` as "day5" | "day10");
    const latest = dueStages[dueStages.length - 1];
    for (const stage of dueStages) {
      if (has(stage)) continue;
      if (stage !== latest) {
        const id = await claim(payment.id, stage, "skipped", null, `Skipped: invoice was first checked on day ${days}.`);
        if (id) { await db.update(paymentReminders).set({ status: "skipped" }).where(eq(paymentReminders.id, id)); summary.skipped++; }
        continue;
      }
      const message = compose(stage, { parent: parent.name.split(" ")[0], student: student.name, amount: payment.amount, kind: payment.kind, days, receiptNo: payment.receiptNo });

      const emailId = await claim(payment.id, stage, "email", parent.email, message.text);
      if (emailId) {
        const result = await sendEmail(parent.email, message.subject, message.text, message.html);
        await finish(emailId, result);
        if (result.status === "sent") summary.emails++; else if (result.status === "logged") summary.logged++; else summary.failed++;
      }
      const phone = normalizePhone(parent.phone);
      const smsId = await claim(payment.id, stage, "sms", phone ?? parent.phone, message.sms);
      if (smsId) {
        const result = phone ? await sendSms(phone, message.sms) : { status: "failed" as const, provider: "none", error: "Parent has no valid mobile number on file." };
        await finish(smsId, result);
        if (result.status === "sent") summary.sms++; else if (result.status === "logged") summary.logged++; else summary.failed++;
      }
      // Always leave a trace in the parent's in-app inbox too.
      await db.insert(notifications).values({ userId: parent.id, studentId: student.id, title: message.subject, body: message.sms, type: "payment" });
    }

    if (days >= IN_PERSON_DAY && !has("in_person")) {
      const id = await claim(payment.id, "in_person", "visit", parent.phone ?? parent.email, `Contact ${parent.name} in person about ${payment.kind} ${money(payment.amount)} for ${student.name} (${days} days after session start).`);
      if (id) {
        await db.update(paymentReminders).set({ status: "open" }).where(eq(paymentReminders.id, id));
        summary.inPerson++;
        if (admins.length) await db.insert(notifications).values(admins.map((admin) => ({
          userId: admin.id, studentId: student.id, type: "payment",
          title: `In-person follow-up needed: ${parent.name}`,
          body: `${student.name}'s ${payment.kind.toLowerCase()} (${money(payment.amount)}) is unpaid ${days} days after the session began. Both automatic reminders were sent — please contact the parent in person.`,
        })));
      }
    }
  }
  return summary;
}
