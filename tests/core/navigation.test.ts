import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  discoverProjects,
  RouteLinkIndex,
  RouteMatcher,
  routesForFile,
  scanProject,
  urlPath,
} from '../../packages/core/src/index.js';
import { inspectNavigationLinks } from '../../packages/core/src/parser/navigation-links.js';

async function fixture(name: string) {
  const [project] = await discoverProjects([
    fileURLToPath(new URL(`../fixtures/${name}`, import.meta.url)),
  ]);
  if (!project) throw new Error('Missing navigation fixture');
  const analysis = await scanProject(project);
  return { project, routes: analysis.routes };
}

describe('lookup from a URL or source file', () => {
  it('resolves a pasted URL, decodes a parameter and handles required and optional catch-alls', async () => {
    const { routes } = await fixture('standard');
    const lookup = new RouteMatcher(routes);
    const path = urlPath(
      'http://localhost:3000/dashboard/users/Nina%20A/?tab=info#name',
    );
    expect(path).toBe('/dashboard/users/Nina%20A');
    expect(lookup.match(path ?? '')[0]).toMatchObject({
      route: { urlPattern: '/dashboard/users/[id]' },
      parameters: [{ name: 'id', value: 'Nina A' }],
    });
    expect(lookup.match('/docs')[0]?.parameters).toEqual([
      { name: 'slug', value: [] },
    ]);
    expect(lookup.match('/files/a/b')[0]?.parameters).toEqual([
      { name: 'path', value: ['a', 'b'] },
    ]);
    expect(lookup.match('/files')).toEqual([]);
    expect(urlPath('//unrelated.test/about')).toBeNull();
    expect(urlPath('/docs/%ZZ')).toBeNull();
  });

  it('uses static precedence and retains competing primary routes at the same specificity', async () => {
    const { routes } = await fixture('standard');
    const dynamic = routes.find(
      (route) => route.urlPattern === '/dashboard/users/[id]',
    );
    if (!dynamic) throw new Error('Missing dynamic fixture route');
    const settings = {
      ...dynamic,
      id: 'settings',
      urlPattern: '/dashboard/users/settings',
      parameters: [],
    };
    const alternate = { ...dynamic, id: 'alternate' };
    const lookup = new RouteMatcher([...routes, settings, alternate]);
    expect(
      lookup.match('/dashboard/users/settings').map(({ route }) => route.id),
    ).toEqual(['settings']);
    expect(
      lookup.match('/dashboard/users/42').map(({ route }) => route.id),
    ).toEqual([dynamic.id, alternate.id]);
  });

  it('omits slot and interception variants and returns real filesystem relationships', async () => {
    const { routes } = await fixture('advanced');
    const lookup = new RouteMatcher(routes);
    expect(lookup.match('/feed/details')).toEqual([]);
    expect(lookup.match('/photo/42')[0]?.route.source.path).toBe(
      'app/photo/[id]/page.tsx',
    );
    const { routes: standard } = await fixture('standard');
    expect(
      routesForFile(standard, 'app/(marketing)/layout.tsx')
        .map(({ route, relationship }) => [route.urlPattern, relationship])
        .sort(),
    ).toEqual([
      ['/', 'layout'],
      ['/about', 'layout'],
    ]);
    expect(
      routesForFile(standard, 'app/(operations)/dashboard/not-found.tsx')[0]
        ?.relationship,
    ).toBe('not-found');
    expect(routesForFile(standard, 'components/navigation.tsx')).toEqual([]);
  });
});

describe('incoming navigation links', () => {
  it('finds aliases, anchors, router methods and redirects outside the app directory', async () => {
    const { project, routes } = await fixture('standard');
    const route = routes.find(
      ({ urlPattern }) => urlPattern === '/dashboard/users/[id]',
    );
    if (!route) throw new Error('Missing target route');
    const index = new RouteLinkIndex();
    const links = await index.find({
      projectRoot: project.root,
      excludedRoots: [],
      route,
      routes,
    });
    expect(links.map(({ kind, confidence }) => [kind, confidence])).toEqual([
      ['Link', 'matched'],
      ['Anchor', 'matched'],
      ['Push', 'matched'],
      ['Replace', 'matched'],
      ['Replace', 'matched'],
      ['Prefetch', 'matched'],
      ['Redirect', 'matched'],
      ['Permanent redirect', 'matched'],
      ['Push', 'possible'],
    ]);
    expect(links[0]?.source).toMatchObject({
      path: 'components/navigation.tsx',
      line: 16,
    });
    expect(links[1]?.target).toEqual({ path: '/dashboard/users/8' });
    const about = routes.find(({ urlPattern }) => urlPattern === '/about');
    if (!about) throw new Error('Missing about page');
    expect(
      await index.find({
        projectRoot: project.root,
        excludedRoots: [],
        route: about,
        routes,
      }),
    ).toMatchObject([{ kind: 'Link', target: { path: '/about' } }]);
  });

  it('ignores shadowed router bindings, ambiguous props and external or relative URLs', () => {
    const source = [
      "import Link from 'next/link';",
      "import * as nav from 'next/navigation';",
      'const router = nav.useRouter();',
      "router.replace('/about');",
      "function local(router: {replace(path: string): void}) { router.replace('/ignored'); }",
      "function Shadow(Link: any) { return <Link href='/ignored' />; }",
      "function Spread(props: Record<string, string>) { return <Link href='/ignored' {...props} />; }",
      "nav.redirect('https://other.test/about');",
      "const noop = <a href='../about' />;",
      "const object = { replace: (value: string) => value }; object.replace('/ignored');",
    ].join('\n');
    expect(
      inspectNavigationLinks('navigation.tsx', source).map(
        ({ kind, target }) => [kind, target],
      ),
    ).toEqual([['Replace', { path: '/about' }]]);
  });

  it('refreshes changed files on demand and skips generated directories and other projects', async () => {
    const root = await mkdtemp(join(tmpdir(), 'routelens-link-index-'));
    try {
      await mkdir(join(root, 'app'));
      await mkdir(join(root, 'dist'));
      await mkdir(join(root, 'apps', 'other'), { recursive: true });
      await writeFile(join(root, 'app', 'page.tsx'), '');
      const source =
        "import Link from 'next/link'; const node = <Link href='/' />;";
      const file = join(root, 'nav.tsx');
      await Promise.all([
        writeFile(file, source),
        writeFile(join(root, 'dist', 'nav.tsx'), source),
        writeFile(join(root, 'apps', 'other', 'nav.tsx'), source),
      ]);
      const { routes } = await scanProject({
        root,
        name: 'test',
        appDir: 'app',
      });
      const [route] = routes;
      if (!route) throw new Error('Missing route');
      const index = new RouteLinkIndex();
      const options = {
        projectRoot: root,
        excludedRoots: [join(root, 'apps', 'other')],
        routes,
        route,
      };
      expect(
        (await index.find(options)).map(({ source }) => source.path),
      ).toEqual(['nav.tsx']);
      const dirty = await index.find({
        ...options,
        editedText: (path) =>
          path === 'nav.tsx'
            ? "const menu = {href:'/'}; navigate('/');"
            : undefined,
      });
      expect(dirty.map(({ kind, confidence }) => [kind, confidence])).toEqual([
        ['Href property', 'possible'],
        ['Path literal', 'possible'],
      ]);
      expect(await index.find(options)).toMatchObject([
        { kind: 'Link', confidence: 'matched' },
      ]);
      await writeFile(file, source.replace("href='/'", "href='/missing'"));
      expect(await index.find(options)).toEqual([]);
      await expect(
        index.find({ ...options, signal: AbortSignal.abort() }),
      ).rejects.toThrow();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

it('finds browser navigation, forms, requests and menu targets without treating shadowed APIs as globals', () => {
  const text = [
    "import client from 'axios';",
    "const menu = [{ href: '/about' }];",
    "window.history.pushState(null, '', '/docs/a');",
    "history.replaceState({}, '', '/docs/b');",
    "window.location.href = '/about?source=home';",
    "location.assign('/docs');",
    "window.location.replace('/about');",
    "const form = <form action='/api/users/7' />;",
    "fetch('/api/users/42');",
    "client.post('/api/users/7', {});",
    "function fake(fetch: any, window: any, history: any) { fetch('/fake'); window.location.replace('/fake'); history.pushState(null, '', '/fake'); }",
    "const other = {replace() {}}; other.replace('/fake'); fetch('https://example.com/api/users/7');",
  ].join('\n');
  expect(
    inspectNavigationLinks('menu.tsx', text).map((link) => [
      link.kind,
      link.target,
    ]),
  ).toEqual([
    ['Href property', { path: '/about' }],
    ['Push state', { path: '/docs/a' }],
    ['Replace state', { path: '/docs/b' }],
    ['Location', { path: '/about' }],
    ['Location', { path: '/docs' }],
    ['Location', { path: '/about' }],
    ['Form', { path: '/api/users/7' }],
    ['Fetch', { path: '/api/users/42' }],
    ['Axios', { path: '/api/users/7' }],
  ]);
});

it('traces const segments, concatenation, branches and catch-all targets from JS and TS', async () => {
  const { routes } = await fixture('standard');
  const text = [
    "import {useRouter} from 'next/navigation';",
    "const r=useRouter(); const base='/dashboard/users';",
    "r.replace(base + '/' + id);",
    'r.push(`${base}/${id}?tab=${tab}`);',
    "r.replace(ok ? '/about' : '/docs/start');",
    "r.push(`/files/${path.join('/')}`);",
    "const node=<a href='/about'/>;",
  ].join('\n');
  const links = inspectNavigationLinks('app/page.js', text);
  expect(links.map((link) => link.target)).toEqual([
    { template: ['dashboard', 'users', null], label: '/dashboard/users/${…}' },
    { template: ['dashboard', 'users', null], label: '/dashboard/users/${…}' },
    { path: '/about' },
    { path: '/docs/start' },
    { template: ['files', null], label: '/files/${…}' },
    { path: '/about' },
  ]);
  const { matchesRouteTemplate } =
    await import('../../packages/core/src/routing/match-url.js');
  expect(
    routes
      .filter((route) => matchesRouteTemplate(route, ['files', null]))
      .map((r) => r.urlPattern),
  ).toEqual(['/files/[...path]']);
  expect(
    routes
      .filter((route) => matchesRouteTemplate(route, ['docs', 'a', null]))
      .map((r) => r.urlPattern),
  ).toEqual(['/docs/[[...slug]]']);
});
it('retains local Axios links with a static base and excludes remote clients', () => {
  const links = inspectNavigationLinks(
    'calls.ts',
    `
 import axios from 'axios';
 const local=axios.create({baseURL:'/api'});
 const remote=axios.create({baseURL:'https://remote.test'});
 local.patch('people/7?draft=true',{});
 remote.get('/api/people/7');
 `,
  );
  expect(links).toMatchObject([
    { kind: 'Axios', target: { path: '/api/people/7' } },
  ]);
});
