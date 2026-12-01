export async function POST() {
  return Response.json(
    { error: "Veuillez utiliser la connexion centrale V3." },
    { status: 410 }
  );
}