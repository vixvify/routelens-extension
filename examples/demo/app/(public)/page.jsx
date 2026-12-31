import Link from 'next/link';

export default function Home() {
  return (
    <main>
      <h1>RouteLens demo</h1>
      <Link href="/dashboard/users/42">User profile</Link>
      <Link href="/docs/getting-started">Read the guide</Link>
    </main>
  );
}
