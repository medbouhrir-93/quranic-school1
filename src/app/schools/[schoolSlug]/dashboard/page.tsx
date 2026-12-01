import { notFound, redirect } from "next/navigation";
import { getLegacyAccess, allowedLegacySchool } from "@/lib/platform/access";
import { initialSchool } from "@/lib/platform/schools";

export const dynamic = "force-dynamic";
export default async function SchoolDashboard({ params }: { params: Promise<{ schoolSlug: string }> }) {
  const { schoolSlug } = await params;
  const school = initialSchool(schoolSlug);
  if (!school) notFound();
  const access = await getLegacyAccess();
  if (!access.hasAccess) redirect("/login");
  if (!allowedLegacySchool(schoolSlug, access)) redirect("/portal");
  redirect(school.legacyPath);
}
