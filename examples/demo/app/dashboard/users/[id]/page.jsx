import UserActions from '../../../_components/UserActions';
export const metadata = {
  title: 'User profile',
  openGraph: {
    title: 'Team member',
    description: 'View this profile in the team directory.',
  },
};
export default async function User({ params }) {
  const { id } = await params;
  return (
    <main>
      <p>User {id}</p>
      <UserActions id={id} />
      <a href="/">Home</a>
      <a href={`/api/users/${id}`}>User data</a>
    </main>
  );
}
