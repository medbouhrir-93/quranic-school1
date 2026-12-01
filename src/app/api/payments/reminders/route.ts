import { desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { paymentReminders, payments } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { messagingConfig } from "@/lib/messaging";
import { runPaymentReminders, IN_PERSON_DAY, REMINDER_DAYS } from "@/lib/payment-reminders";
import { localDate } from "@/lib/planner";

export const dynamic = "force-dynamic";

function config() {
  const { email, sms } = messagingConfig();
  return { email, sms, reminderDays: REMINDER_DAYS, inPersonDay: IN_PERSON_DAY };
}

async function snapshot() {
  const [reminders, paymentRows] = await Promise.all([
    db.select().from(paymentReminders).orderBy(desc(paymentReminders.createdAt)),
    db.select().from(payments),
  ]);
  return { reminders, payments: paymentRows };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return Response.json({ error: "Only administrators can view payment follow-up." }, { status: 403 });
  return Response.json({ config: config(), ...(await snapshot()) });
}

/** Run the reminder engine. Admins can trigger it; a scheduler can too with `Authorization: Bearer $CRON_SECRET`. */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  const viaCron = Boolean(secret) && request.headers.get("authorization") === `Bearer ${secret}`;
  if (!viaCron) {
    const user = await getCurrentUser();
    if (!user || user.role !== "admin") return Response.json({ error: "Only administrators can run payment reminders." }, { status: 403 });
  }
  try {
    const summary = await runPaymentReminders();
    return Response.json({ summary, config: config(), ...(await snapshot()) });
  } catch (error) {
    console.error("Payment reminder run failed", error);
    return Response.json({ error: "The reminder run failed. Please try again." }, { status: 500 });
  }
}

const OUTCOMES: Record<string, string> = {
  paid: "Paid in person",
  promised: "Promised to pay",
  plan: "Payment plan agreed",
  unreachable: "Could not reach parent",
  other: "Other",
};

/** Log the result of an in-person contact. "unreachable" keeps the task open for another attempt. */
export async function PATCH(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") return Response.json({ error: "Only administrators can log parent contacts." }, { status: 403 });
  const body = await request.json().catch(() => ({})) as { id?: number; outcome?: string; note?: string };
  const id = Number(body.id);
  const outcome = body.outcome ?? "";
  if (!id || !OUTCOMES[outcome]) return Response.json({ error: "Choose a valid contact outcome." }, { status: 400 });
  const [task] = await db.select().from(paymentReminders).where(eq(paymentReminders.id, id));
  if (!task || task.stage !== "in_person") return Response.json({ error: "Follow-up task not found." }, { status: 404 });

  const stamp = `${localDate()} · ${user.name}: ${OUTCOMES[outcome]}${body.note?.trim() ? ` — ${body.note.trim()}` : ""}`;
  const note = task.note ? `${task.note}\n${stamp}` : stamp;
  const stillOpen = outcome === "unreachable";
  const [updated] = await db.update(paymentReminders).set({
    note, outcome: OUTCOMES[outcome], completedBy: user.id,
    status: stillOpen ? "open" : "done",
    completedAt: stillOpen ? null : new Date(),
  }).where(eq(paymentReminders.id, id)).returning();

  let payment = null;
  if (outcome === "paid") {
    [payment] = await db.update(payments).set({ status: "paid", method: "Cash", paidAt: localDate() }).where(eq(payments.id, task.paymentId)).returning();
  }
  return Response.json({ reminder: updated, payment });
}
