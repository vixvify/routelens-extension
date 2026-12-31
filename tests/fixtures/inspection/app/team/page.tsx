import TeamList from '@/components/TeamList';
import type { User } from '@/components/types';
export default function Team() {
  return <TeamList />;
}
const social = {
  title: 'Our team',
  images: [{ url: '/team.png?preview=private', alt: 'Members' }],
};
const info = {
  title: 'Team',
  description: process.env.EXAMPLE_VALUE,
  openGraph: social,
  other: { example: 'not-exposed' },
} satisfies Metadata;
export { info as metadata };
