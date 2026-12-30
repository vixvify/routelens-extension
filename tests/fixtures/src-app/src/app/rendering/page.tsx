'use client';
import { cookies as requestCookies } from 'next/headers';

export const dynamic = 'force-dynamic';
export const revalidate = 60;
export const preferredRegion = process.env.EXAMPLE_REGION;

export function generateStaticParams() {
  return [{ id: 'example' }];
}

export default async function RenderingExample() {
  const cookies = await requestCookies();
  return <main>{cookies.size}</main>;
}
