export async function GET(_request, { params }) {
  const { id } = await params;
  return Response.json({ id });
}

export async function PATCH(_request, { params }) {
  const { id } = await params;
  return Response.json({ id, updated: true });
}
