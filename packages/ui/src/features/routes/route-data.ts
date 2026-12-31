import type { Method, Route } from '@routelens/core/model';

export function matchesQuery(
  route: Route,
  query: string,
  methods: readonly Method[] = route.methods,
): boolean {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  if (!words.length) return true;
  const text = [
    route.urlPattern,
    route.source.path,
    `${route.source.path}:${route.source.line}:${route.source.column}`,
    route.kind,
    route.interception,
    ...route.parameters.map(({ name, kind }) => `${name} ${kind}`),
    ...methods.map(
      ({ name, source }) =>
        `${name} ${source.path}:${source.line}:${source.column}`,
    ),
  ]
    .join(' ')
    .toLocaleLowerCase();
  return words.every((word) => text.includes(word));
}

export function byUrl(a: Route, b: Route): number {
  return (
    (a.urlPattern ?? a.directory).localeCompare(b.urlPattern ?? b.directory) ||
    a.source.path.localeCompare(b.source.path)
  );
}

export function pagePattern(route: Route): string {
  if (route.interception) return 'Interception';
  if (route.slots.length) return 'Slot';
  if (!route.urlPattern) return 'Unresolved';
  return route.parameters.length ? 'Dynamic' : 'Static';
}

export function pageEntries(
  routes: readonly Route[],
  query: string,
  pattern: string,
): Route[] {
  return routes
    .filter(
      (route) =>
        route.kind === 'page' &&
        (!pattern || pagePattern(route) === pattern) &&
        matchesQuery(route, query),
    )
    .sort(byUrl);
}

export function slicePage<T>(items: T[], page: number, size: number) {
  const currentPage = Math.min(
    page,
    Math.max(Math.ceil(items.length / size) - 1, 0),
  );
  return {
    currentPage,
    visible: items.slice(currentPage * size, (currentPage + 1) * size),
  };
}

interface Directory {
  name: string;
  path: string;
  routes: Route[];
  children: Map<string, Directory>;
}

export function routeDirectories(appDir: string, routes: Route[]): Directory {
  const root: Directory = {
    name: appDir,
    path: appDir,
    children: new Map(),
    routes: [],
  };
  for (const route of routes) {
    let current = root;
    for (const segment of route.segments) {
      let next = current.children.get(segment);
      if (!next) {
        next = {
          name: segment,
          path: `${current.path}/${segment}`,
          children: new Map(),
          routes: [],
        };
        current.children.set(segment, next);
      }
      current = next;
    }
    current.routes.push(route);
  }
  return root;
}
