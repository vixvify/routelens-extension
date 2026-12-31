import { isPrimaryRoute } from '../types/model.js';
import type { Parameter, Route } from '../types/model.js';

type Segment =
  { text: string; rank: 4 } | { parameter: Parameter; rank: 1 | 2 | 3 };

export interface RouteMatch {
  route: Route;
  parameters: { name: string; value: string | string[] }[];
}

function pathSegments(pathname: string): string[] | null {
  if (
    !pathname.startsWith('/') ||
    pathname.includes('//') ||
    pathname.includes('\\')
  )
    return null;
  const trimmed = pathname.slice(1).replace(/\/$/u, '');
  try {
    return trimmed ? trimmed.split('/').map(decodeURIComponent) : [];
  } catch {
    return null;
  }
}

export function localPath(value: string): string | null {
  const path = value.split(/[?#]/u, 1)[0];
  if (!path || /\s/u.test(path) || path.includes('\0') || !pathSegments(path))
    return null;
  return path.replace(/\/$/u, '') || '/';
}

export function urlPath(value: string): string | null {
  const input = value.trim();
  if (!/^https?:\/\//iu.test(input)) return localPath(input);
  try {
    return localPath(new URL(input).pathname);
  } catch {
    return null;
  }
}

function patternSegments(route: Route): Segment[] {
  const parameters = new Map(
    route.parameters.map((parameter) => [
      parameter.kind === 'dynamic'
        ? `[${parameter.name}]`
        : parameter.kind === 'catch-all'
          ? `[...${parameter.name}]`
          : `[[...${parameter.name}]]`,
      parameter,
    ]),
  );
  return (route.urlPattern ?? '')
    .split('/')
    .filter(Boolean)
    .map((text) => {
      const parameter = parameters.get(text);
      if (parameter)
        return {
          parameter,
          rank:
            parameter.kind === 'dynamic'
              ? 3
              : parameter.kind === 'catch-all'
                ? 2
                : 1,
        };
      try {
        return { text: decodeURIComponent(text), rank: 4 };
      } catch {
        return { text, rank: 4 };
      }
    });
}

function match(
  segments: Segment[],
  path: string[],
): RouteMatch['parameters'] | null {
  const parameters: RouteMatch['parameters'] = [];
  for (const [index, segment] of segments.entries()) {
    const part = path[index];
    if (segment.rank === 4) {
      if (part !== segment.text) return null;
    } else if (segment.rank === 3) {
      if (part === undefined) return null;
      parameters.push({ name: segment.parameter.name, value: part });
    } else {
      const rest = path.slice(index);
      if (segment.rank === 2 && !rest.length) return null;
      parameters.push({ name: segment.parameter.name, value: rest });
      return parameters;
    }
  }
  return segments.length === path.length ? parameters : null;
}

function precedence(left: Segment[], right: Segment[]): number {
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const difference = (left[index]?.rank ?? 5) - (right[index]?.rank ?? 5);
    if (difference) return difference;
  }
  return 0;
}

export class RouteMatcher {
  private readonly entries: { route: Route; segments: Segment[] }[];

  constructor(routes: readonly Route[]) {
    this.entries = routes
      .filter(isPrimaryRoute)
      .map((route) => ({ route, segments: patternSegments(route) }));
  }

  match(pathname: string): RouteMatch[] {
    const path = pathSegments(pathname);
    if (!path) return [];
    let best: Segment[] | undefined;
    const found: RouteMatch[] = [];
    for (const { route, segments } of this.entries) {
      const priority = best ? precedence(segments, best) : 1;
      if (priority < 0) continue;
      const parameters = match(segments, path);
      if (!parameters) continue;
      if (priority > 0) {
        best = segments;
        found.length = 0;
      }
      found.push({ route, parameters });
    }
    return found;
  }
}

/** A template is a candidate when a substitution occupies a dynamic segment. */
export function matchesRouteTemplate(
  route: Route,
  template: readonly (string | null)[],
): boolean {
  if (!isPrimaryRoute(route)) return false;
  const pattern = patternSegments(route);
  for (const [index, segment] of pattern.entries()) {
    if (segment.rank <= 2)
      return template.length >= index + (segment.rank === 2 ? 1 : 0);
    if (
      index >= template.length ||
      (segment.rank === 4 && segment.text !== template[index])
    )
      return false;
  }
  return pattern.length === template.length;
}
