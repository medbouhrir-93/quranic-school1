import { exportSchoolCsv } from "@/lib/csv-export";
import { importOtrojahCsv } from "@/lib/csv-import";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { csvColumns, previewCsv } from "@/lib/csv-preview";

export const dynamic = "force-dynamic";

async function authorized(school: string | null): Promise<boolean> {
  if (school === "otrojah") return (await getCurrentUser())?.role === "admin";
  if (school === "ahl-alquran") return (await getAqUser())?.role === "admin";
  return false;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const school = url.searchParams.get("school");
  const kind = url.searchParams.get("kind");
  const columns = csvColumns(school, kind);
  if (!columns) return Response.json({ error: "Invalid school or kind" }, { status: 400 });
  if (!(await authorized(school))) return Response.json({ error: "Forbidden" }, { status: 403 });
  const exportMode = url.searchParams.get("action") === "export";
  const csv = exportMode ? await exportSchoolCsv(school as "otrojah" | "ahl-alquran", kind as "students" | "teachers" | "parents" | "assistants") : `${columns.join(",")}\r\n`;
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${school}-${kind}-${exportMode ? "export" : "template"}.csv"`, "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const school = url.searchParams.get("school");
  const kind = url.searchParams.get("kind");
  const columns = csvColumns(school, kind);
  if (!columns) return Response.json({ error: "Invalid school or kind" }, { status: 400 });
  if (!(await authorized(school))) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (Number(request.headers.get("content-length") || 0) > 2_000_000) return Response.json({ error: "CSV exceeds 2 MB" }, { status: 413 });
  const csv = await request.text();
  if (csv.length > 2_000_000) return Response.json({ error: "CSV exceeds 2 MB" }, { status: 413 });
  try {
    return Response.json(previewCsv(csv, columns, kind ?? ""), { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Invalid CSV" }, { status: 400 });
  }
}

/** Explicit commit endpoint. Preview requests remain read-only. */
export async function PUT(request: Request) {
  const url = new URL(request.url);
  const school = url.searchParams.get("school");
  const kind = url.searchParams.get("kind");
  if (!csvColumns(school, kind)) return Response.json({ error: "Invalid school or kind" }, { status: 400 });
  if (!(await authorized(school))) return Response.json({ error: "Forbidden" }, { status: 403 });
  if (school !== "otrojah" || !["students", "teachers", "assistants"].includes(kind ?? "")) {
    return Response.json({ error: "Account-based CSV imports are not enabled until secure invitations are implemented." }, { status: 501 });
  }
  if (Number(request.headers.get("content-length") || 0) > 2_000_000) return Response.json({ error: "CSV exceeds 2 MB" }, { status: 413 });
  const csv = await request.text();
  if (csv.length > 2_000_000) return Response.json({ error: "CSV exceeds 2 MB" }, { status: 413 });
  try {
    return Response.json(await importOtrojahCsv(kind!, csv), { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Import rejected" }, { status: 409 });
  }
}
