export function proxy() {
  return Response.json({ example: true });
}

export const config = { matcher: ['/dashboard/:path*'] };
