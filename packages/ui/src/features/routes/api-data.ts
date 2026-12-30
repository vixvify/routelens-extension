import type { Method, Route } from '@routelens/core/model';
import { byUrl, matchesQuery } from './route-data';

interface ApiEntry {
  key: string;
  route: Route;
  method: Method | null;
}

export function apiEntries(
  routes: Route[],
  query: string,
  methodName: string,
  pattern: string,
): ApiEntry[] {
  const entries: ApiEntry[] = [];
  const handlers = routes
    .filter(
      (route) =>
        route.kind === 'handler' &&
        (!pattern ||
          (pattern === 'dynamic'
            ? route.parameters.length > 0
            : route.urlPattern !== null && !route.parameters.length)),
    )
    .sort(byUrl);
  for (const route of handlers) {
    const methods = route.methods.length ? route.methods : [null];
    for (const method of methods) {
      if (methodName && method?.name !== methodName) continue;
      if (!matchesQuery(route, query, method ? [method] : [])) continue;
      entries.push({ key: `${route.id}:${method?.name ?? ''}`, route, method });
    }
  }
  return entries;
}
