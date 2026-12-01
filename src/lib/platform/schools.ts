/** Initial schools; future schools are stored in the schools table. */
export const INITIAL_SCHOOLS = [
  { slug: "otrojah", name: "Otrojah", arabicName: "الأترجة", audience: "Jeunes et non-arabophones", legacyPath: "/dashboard" },
  { slug: "ahl-alquran", name: "Ahl Al-Quran", arabicName: "أهل القرآن", audience: "Adultes arabophones", legacyPath: "/ahl-alquran" },
] as const;
export type InitialSchoolSlug = (typeof INITIAL_SCHOOLS)[number]["slug"];
export function initialSchool(slug: string) { return INITIAL_SCHOOLS.find(s => s.slug === slug); }
