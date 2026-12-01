/**
 * Outbound parent messaging.
 *
 * Email → Resend   (RESEND_API_KEY, optional EMAIL_FROM)
 * SMS   → Twilio   (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER)
 *
 * When a provider is not configured the message is NOT delivered. It is recorded
 * with status "logged" so the school can see exactly what would have been sent,
 * and the UI states clearly that delivery is off.
 */

export type DeliveryStatus = "sent" | "failed" | "logged";
export type DeliveryResult = { status: DeliveryStatus; provider: string; error?: string };

export function messagingConfig() {
  return {
    email: Boolean(process.env.RESEND_API_KEY),
    sms: Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_FROM_NUMBER),
    emailFrom: process.env.EMAIL_FROM || "Noor Quran School <onboarding@resend.dev>",
  };
}

/** Twilio requires E.164 numbers, e.g. "+1 555 010 2001" → "+15550102001". */
export function normalizePhone(phone: string | null | undefined) {
  if (!phone) return null;
  const cleaned = phone.replace(/[^\d+]/g, "");
  if (cleaned.replace(/\D/g, "").length < 8) return null;
  return cleaned.startsWith("+") ? cleaned : `+${cleaned}`;
}

export async function sendEmail(to: string, subject: string, text: string, html: string): Promise<DeliveryResult> {
  const config = messagingConfig();
  if (!config.email) return { status: "logged", provider: "none", error: "Email provider not configured (set RESEND_API_KEY)." };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: config.emailFrom, to: [to], subject, text, html }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({})) as { message?: string };
      return { status: "failed", provider: "resend", error: body.message ?? `Resend error ${response.status}` };
    }
    return { status: "sent", provider: "resend" };
  } catch (error) {
    return { status: "failed", provider: "resend", error: error instanceof Error ? error.message : "Email request failed" };
  }
}

export async function sendSms(to: string, body: string): Promise<DeliveryResult> {
  const config = messagingConfig();
  if (!config.sms) return { status: "logged", provider: "none", error: "SMS provider not configured (set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM_NUMBER)." };
  const sid = process.env.TWILIO_ACCOUNT_SID!;
  try {
    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ To: to, From: process.env.TWILIO_FROM_NUMBER!, Body: body }),
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({})) as { message?: string };
      return { status: "failed", provider: "twilio", error: data.message ?? `Twilio error ${response.status}` };
    }
    return { status: "sent", provider: "twilio" };
  } catch (error) {
    return { status: "failed", provider: "twilio", error: error instanceof Error ? error.message : "SMS request failed" };
  }
}
