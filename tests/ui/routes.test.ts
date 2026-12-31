import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
  discoverProjects,
  ProjectAnalyzer,
} from '../../packages/core/src/index.js';
import { graphStructure } from '../../packages/ui/src/features/graph/structure.js';
import { apiEntries } from '../../packages/ui/src/features/routes/api-data.js';
import {
  matchesQuery,
  pageEntries,
  routeDirectories,
  slicePage,
} from '../../packages/ui/src/features/routes/route-data.js';

async function fixture(name: string) {
  const [project] = await discoverProjects([
    fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)),
  ]);
  if (!project) throw new Error('Missing project fixture');
  return new ProjectAnalyzer().analyze(project);
}

it('shows only pages, with filters for dynamic and advanced patterns', async () => {
  const { routes } = await fixture('advanced');
  const pages = pageEntries(routes, '', '');
  expect(pages).toHaveLength(
    routes.filter(({ kind }) => kind === 'page').length,
  );
  expect(pageEntries(routes, 'contact', '')).toEqual([]);
  expect(
    pageEntries(routes, 'photo', 'Dynamic').map(({ urlPattern }) => urlPattern),
  ).toEqual(['/photo/[id]']);
  expect(pageEntries(routes, '', 'Interception')[0]?.urlPattern).toBeNull();
});

it('shows separate method entries for one endpoint and queries the selected export location', async () => {
  const { routes } = await fixture('src-app');
  const entries = apiEntries(routes, '/api/records', '', 'dynamic');
  expect(
    entries.map(({ route, method }) => [route.urlPattern, method?.name]),
  ).toEqual([
    ['/api/records/[id]', 'GET'],
    ['/api/records/[id]', 'POST'],
    ['/api/records/[id]', 'PATCH'],
    ['/api/records/[id]', 'HEAD'],
  ]);
  expect(new Set(entries.map(({ key }) => key)).size).toBe(4);
  expect(
    apiEntries(routes, 'route.ts:6', 'POST', '')[0]?.method?.source.line,
  ).toBe(6);
  expect(apiEntries(routes, 'route.ts:6', 'GET', '')).toEqual([]);
});

it('keeps grouped handlers outside the page layout chain', async () => {
  const { routes, project } = await fixture('advanced');
  const { edges } = graphStructure(project.appDir, routes);
  expect(edges).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ source: 'app', target: 'group:app/(public)' }),
      expect.objectContaining({
        source: 'group:app/(public)',
        target: 'entry:app/(public)/contact/route.ts',
      }),
      expect.objectContaining({
        source: 'layout:app',
        target: 'entry:app/(public)/about/page.tsx',
        layoutLink: true,
      }),
    ]),
  );
  expect(
    edges.filter(
      ({ target }) => target === 'entry:app/(public)/contact/route.ts',
    ),
  ).toHaveLength(1);
});

it('maps independent root layouts, groups and leaves into a structural graph', async () => {
  const { routes, project } = await fixture('standard');
  const { nodes, edges } = graphStructure(project.appDir, routes);
  expect(nodes.map(({ entry }) => entry.id)).toContain(
    'group:app/(operations)',
  );
  expect(edges).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        source: 'app',
        target: 'group:app/(marketing)',
      }),
      expect.objectContaining({
        source: 'group:app/(marketing)',
        target: 'layout:app/(marketing)',
      }),
      expect.objectContaining({
        source: 'layout:app/(operations)/dashboard',
        target: 'layout:app/(operations)/dashboard/users/[id]',
      }),
      expect.objectContaining({
        source: 'app',
        target: 'entry:app/api/users/[id]/route.ts',
      }),
    ]),
  );
  expect(nodes.filter(({ entry }) => entry.route)).toHaveLength(routes.length);
});

it('preserves filesystem ancestry for slots and unresolved interceptions', async () => {
  const { routes, project } = await fixture('advanced');
  const branch = routeDirectories(project.appDir, routes);
  expect(
    branch.children
      .get('feed')
      ?.children.get('@modal')
      ?.children.get('(..)photo'),
  ).toBeDefined();
  const { nodes, edges } = graphStructure(project.appDir, routes);
  const modal = nodes.find(({ entry }) => entry.route?.interception)?.entry;
  expect(modal?.route?.urlPattern).toBeNull();
  expect(
    edges.some(
      ({ source, target }) =>
        source === 'slot:app/feed/@modal' && target === modal?.id,
    ),
  ).toBe(true);
});

it('searches real method evidence and clamps graph pages after a filter changes', async () => {
  const { routes } = await fixture('src-app');
  const handlers = routes.filter((route) =>
    matchesQuery(route, 'GET records route.ts:5'),
  );
  expect(handlers.map(({ urlPattern }) => urlPattern)).toEqual([
    '/api/records/[id]',
  ]);
  expect(routes.some((route) => matchesQuery(route, 'PUT records'))).toBe(
    false,
  );
  expect(slicePage(handlers, 3, 90)).toEqual({
    currentPage: 0,
    visible: handlers,
  });
});
