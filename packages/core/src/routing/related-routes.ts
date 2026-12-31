import type { Route, SpecialFileKind } from '../types/model.js';

export function routesForFile(
  routes: readonly Route[],
  path: string,
): { route: Route; relationship: SpecialFileKind }[] {
  const related: { route: Route; relationship: SpecialFileKind }[] = [];
  for (const route of routes) {
    const relationship =
      route.source.path === path
        ? route.kind === 'handler'
          ? 'route'
          : 'page'
        : route.specialFiles.find(({ source }) => source.path === path)?.kind;
    if (relationship) related.push({ route, relationship });
  }
  return related;
}
