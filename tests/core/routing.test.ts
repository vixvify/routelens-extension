import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  discoverProjects,
  scanProject,
} from '../../packages/core/src/index.js';

const fixtureRoot = fileURLToPath(new URL('../fixtures', import.meta.url));

async function scanFixture(name: string) {
  const [project] = await discoverProjects([join(fixtureRoot, name)]);
  if (!project) throw new Error(`Fixture project "${name}" missing.`);
  return scanProject(project);
}

describe('App Router scanning', () => {
  it('projects routes from conventional files and resolves parameter kinds', async () => {
    const { routes } = await scanFixture('standard');
    expect(routes.map((route) => route.urlPattern).sort()).toEqual([
      '/',
      '/_health',
      '/about',
      '/api/users/[id]',
      '/dashboard/users/[id]',
      '/docs/[[...slug]]',
      '/files/[...path]',
    ]);
    expect(
      routes.find((route) => route.urlPattern === '/dashboard/users/[id]')
        ?.parameters,
    ).toEqual([{ name: 'id', kind: 'dynamic' }]);
    expect(
      routes.find((route) => route.urlPattern === '/docs/[[...slug]]')
        ?.parameters,
    ).toEqual([{ name: 'slug', kind: 'optional-catch-all' }]);
    expect(
      routes.find((route) => route.urlPattern === '/files/[...path]')
        ?.parameters,
    ).toEqual([{ name: 'path', kind: 'catch-all' }]);
    expect(routes.find((route) => route.kind === 'handler')?.layouts).toEqual(
      [],
    );
  });

  it('reports actual root layouts, nested layouts and special files in branch order', async () => {
    const { routes, files } = await scanFixture('standard');
    const user = routes.find(
      (route) => route.urlPattern === '/dashboard/users/[id]',
    );
    const about = routes.find((route) => route.urlPattern === '/about');
    expect(user?.layouts.map(({ path }) => path)).toEqual([
      'app/(operations)/dashboard/layout.tsx',
      'app/(operations)/dashboard/users/[id]/layout.tsx',
    ]);
    expect(about?.layouts.map(({ path }) => path)).toEqual([
      'app/(marketing)/layout.tsx',
    ]);
    expect(user?.specialFiles.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining([
        'template',
        'loading',
        'error',
        'not-found',
        'global-error',
      ]),
    );
    expect(files.map(({ kind }) => kind)).toEqual(
      expect.arrayContaining(['page', 'layout', 'route']),
    );
  });

  it('uses project-relative src/app paths', async () => {
    const { routes } = await scanFixture('src-app');
    expect(routes.find((route) => route.urlPattern === '/')).toMatchObject({
      urlPattern: '/',
      source: { path: 'src/app/page.tsx' },
      layouts: [{ path: 'src/app/layout.tsx' }],
    });
  });

  it('reports advanced branches without inventing interception URLs or slot conflicts', async () => {
    const { routes, files, diagnostics, slots } = await scanFixture('advanced');
    const modal = routes.find((route) => route.interception);
    expect(modal).toMatchObject({
      urlPattern: null,
      slots: ['feed/@modal'],
      interception: '(..)photo',
    });
    expect(modal?.specialFiles.some((file) => file.kind === 'default')).toBe(
      true,
    );
    expect(
      routes.find((route) => route.slots.length && !route.interception)
        ?.urlPattern,
    ).toBe('/feed/details');
    expect(files.some((file) => file.kind === 'default')).toBe(true);
    expect(slots).toEqual([
      {
        directory: 'app/feed/@modal',
        ownerDirectory: 'app/feed',
        fallback: { path: 'app/feed/@modal/default.tsx', line: 1, column: 1 },
      },
    ]);
    expect(diagnostics.map(({ code }) => code)).toEqual(
      expect.arrayContaining(['parallel-route', 'intercepting-route']),
    );
    expect(diagnostics.every(({ severity }) => severity === 'info')).toBe(true);
  });

  it('reports confirmed conflicts and keeps uncertainty at warning severity', async () => {
    const root = await mkdtemp(join(tmpdir(), 'routelens-conflicts-'));
    try {
      const files = [
        '(one)/shared/page.tsx',
        '(two)/shared/route.js',
        'members/[id]/page.tsx',
        'members/[name]/edit/page.tsx',
        'docs/page.tsx',
        'docs/[[...slug]]/page.tsx',
        'docs/[...rest]/page.tsx',
        'files/[...path]/more/page.tsx',
        'unknown/[[id]]/page.tsx',
        'build/page.tsx',
        'ambiguous/page.tsx',
        'ambiguous/page.js',
      ];
      for (const file of files) {
        const full = join(root, 'app', file);
        await mkdir(dirname(full), { recursive: true });
        await writeFile(full, '');
      }
      const { diagnostics, routes } = await scanProject({
        root,
        name: 'temp',
        appDir: 'app',
      });
      expect(diagnostics.map(({ code, severity }) => [code, severity])).toEqual(
        expect.arrayContaining([
          ['conflicting-pattern', 'error'],
          ['conflicting-parameter-name', 'error'],
          ['optional-catch-all-overlap', 'error'],
          ['catch-all-overlap', 'error'],
          ['invalid-pattern', 'error'],
          ['invalid-pattern', 'warning'],
          ['ambiguous-convention-file', 'warning'],
        ]),
      );
      expect(
        routes.find((route) => route.urlPattern === '/build'),
      ).toBeDefined();
      expect(
        routes.some((route) => route.urlPattern?.includes('ambiguous')),
      ).toBe(false);
      expect(
        routes.find((route) => route.directory.endsWith('/more'))?.urlPattern,
      ).toBeNull();
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('reflects file creation, rename and deletion on later scans', async () => {
    const root = await mkdtemp(join(tmpdir(), 'routelens-changes-'));
    try {
      const project = { root, name: 'temp', appDir: 'app' as const };
      const old = join(root, 'app', 'old');
      const destination = join(root, 'app', 'new');
      await mkdir(old, { recursive: true });
      expect((await scanProject(project)).routes).toHaveLength(0);
      await writeFile(join(old, 'page.tsx'), '');
      expect((await scanProject(project)).routes[0]?.urlPattern).toBe('/old');
      await rename(old, destination);
      expect((await scanProject(project)).routes[0]?.urlPattern).toBe('/new');
      await rm(join(destination, 'page.tsx'));
      expect((await scanProject(project)).routes).toHaveLength(0);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
