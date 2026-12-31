'use client';

import NextLink from 'next/link';
import {
  redirect as go,
  permanentRedirect,
  useRouter as useNavigation,
} from 'next/navigation';

const profile = '/dashboard/users/42';
export function Menu({ id }: { id: string }) {
  const router = useNavigation();
  const { replace: swap } = router;
  return (
    <nav>
      <NextLink href={profile}>Profile</NextLink>
      <NextLink replace href={{ pathname: '/about', query: { from: 'nav' } }}>
        About
      </NextLink>
      <a href="/dashboard/users/8#profile">Details</a>
      <button onClick={() => router.push('/dashboard/users/9')}>Push</button>
      <button onClick={() => router.replace('/dashboard/users/10')}>
        Replace
      </button>
      <button onClick={() => swap('/dashboard/users/11')}>Swap</button>
      <button onClick={() => router.prefetch('/dashboard/users/12')}>
        Prefetch
      </button>
      <button onClick={() => router.push(`/dashboard/users/${id}`)}>
        Select user
      </button>
      <button onClick={() => go('/dashboard/users/13')}>Redirect</button>
      <button onClick={() => permanentRedirect('/dashboard/users/14')}>
        Permanent
      </button>
    </nav>
  );
}
