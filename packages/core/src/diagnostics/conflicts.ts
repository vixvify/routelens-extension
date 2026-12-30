import type { Diagnostic, Route } from '../types/model.js';

const parameterSegment = /^\[(?:\[)?(?:\.\.\.)?/u;

export function detectConflicts(routes: readonly Route[]): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const byPattern = new Map<string, Route>();
  const byDynamicPrefix = new Map<string, { segment: string; route: Route }>();
  const reportedDynamic = new Set<string>();

  const report = (code: string, message: string, a: Route, b: Route) => {
    diagnostics.push({
      code,
      severity: 'error',
      message,
      evidence: `${a.source.path} ↔ ${b.source.path}`,
      source: b.source,
      routeIds: [a.id, b.id],
    });
  };

  for (const route of routes) {
    if (!route.urlPattern || route.slots.length) continue;
    const parts = route.urlPattern.slice(1).split('/').filter(Boolean);
    const normalized: string[] = [];
    const paramPrefixes: { prefix: string; segment: string }[] = [];
    for (const segment of parts) {
      // Keep literal segments distinct from these shape markers.
      const marker = segment.startsWith('[[...')
        ? '[[…]]'
        : segment.startsWith('[...')
          ? '[…]'
          : '[]';
      const isParameter = parameterSegment.test(segment);
      normalized.push(isParameter ? marker : segment);
      if (isParameter)
        paramPrefixes.push({ prefix: normalized.join('/'), segment });
    }
    const pattern = normalized.join('/');
    const duplicate = byPattern.get(pattern);
    if (duplicate) {
      report(
        'conflicting-pattern',
        `Two primary entries claim the same URL pattern (${route.urlPattern}).`,
        duplicate,
        route,
      );
    } else {
      byPattern.set(pattern, route);
    }
    for (const { prefix, segment } of paramPrefixes) {
      const previous = byDynamicPrefix.get(prefix);
      if (!previous) {
        byDynamicPrefix.set(prefix, { segment, route });
      } else if (
        !duplicate &&
        segment !== previous.segment &&
        !reportedDynamic.has(prefix)
      ) {
        reportedDynamic.add(prefix);
        report(
          'conflicting-parameter-name',
          `Use the same parameter name at this URL position (${previous.segment} and ${segment}).`,
          previous.route,
          route,
        );
      }
    }
  }

  for (const [pattern, route] of byPattern) {
    if (
      !route.parameters.some(
        (parameter) => parameter.kind === 'optional-catch-all',
      )
    )
      continue;
    const base = pattern.slice(0, -'[[…]]'.length).replace(/\/$/u, '');
    const parent = byPattern.get(base);
    if (parent) {
      report(
        'optional-catch-all-overlap',
        'An optional catch-all also resolves its parent URL. Remove the duplicate entry or make the catch-all required.',
        parent,
        route,
      );
    }
    const required = byPattern.get(`${base ? `${base}/` : ''}[…]`);
    if (required) {
      report(
        'catch-all-overlap',
        'A URL position cannot contain both required and optional catch-all entries.',
        required,
        route,
      );
    }
  }
  return diagnostics;
}
