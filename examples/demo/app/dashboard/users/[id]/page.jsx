export default async function User({ params }) {
  const { id } = await params;
  return (
    <main>
      <p>User {id}</p>
      <a href="/">Home</a>
      <a href={`/api/users/${id}`}>User data</a>
    </main>
  );
}
