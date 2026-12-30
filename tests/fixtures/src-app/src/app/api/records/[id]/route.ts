async function readRecord() {
  return Response.json({ example: true });
}

export { readRecord as GET };
export async function POST() {
  return Response.json({ created: true });
}
export const PATCH = async () => Response.json({ updated: true });
export const HEAD = () => new Response(null);
export { remove as DELETE } from './store';
export * from './other';
export type { Put as PUT } from './types';
