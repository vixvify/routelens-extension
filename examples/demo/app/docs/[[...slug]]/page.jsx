export default async function Docs({ params }) {
  const { slug = [] } = await params;
  return (
    <main>
      <h1>Docs</h1>
      <p>{slug.join('/') || 'Index'}</p>
    </main>
  );
}
