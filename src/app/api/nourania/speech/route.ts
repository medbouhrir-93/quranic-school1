import { getCurrentUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Tells the tutor whether a server-side speech service is configured at all. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  return Response.json({ configured: Boolean(process.env.OPENAI_API_KEY) });
}

/**
 * Transcribes a short clip of a student saying a letter or word. The clip is passed
 * straight to the speech service and is never stored. The expected answer is NOT sent
 * as a hint, so the service cannot simply echo what the student was supposed to say.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const key = process.env.OPENAI_API_KEY;
  if (!key) return Response.json({ error: "not_configured" }, { status: 501 });
  try {
    const form = await request.formData();
    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size < 200) return Response.json({ error: "No audio received." }, { status: 400 });
    if (audio.size > 2_000_000) return Response.json({ error: "The clip is too long." }, { status: 413 });
    const upstream = new FormData();
    upstream.append("file", audio, "clip.webm");
    upstream.append("model", "gpt-4o-mini-transcribe");
    upstream.append("language", "ar");
    const response = await fetch("https://api.openai.com/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: upstream, signal: AbortSignal.timeout(25000) });
    const data = await response.json() as { text?: string; error?: { message?: string } };
    if (!response.ok) return Response.json({ error: data.error?.message?.slice(0, 160) ?? `Speech service error ${response.status}` }, { status: 502 });
    return Response.json({ text: data.text ?? "" });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message.slice(0, 160) : "Speech request failed" }, { status: 502 });
  }
}
