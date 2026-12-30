import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  discoverProjects,
  ProjectAnalyzer,
  resolveProjectFile,
} from '../../packages/core/src/index.js';

const fixture = fileURLToPath(new URL('../fixtures/src-app', import.meta.url));

async function analyzeFixture() {
  const [project] = await discoverProjects([fixture]);
  if (!project) throw new Error('AST fixture missing');
  return new ProjectAnalyzer().analyze(project);
}

describe('TypeScript source analysis', () => {
  it('finds local HTTP value exports and reports ambiguous external exports with evidence', async () => {
    const analysis = await analyzeFixture();
    const handler = analysis.routes.find((route) => route.kind === 'handler');
    expect(handler?.urlPattern).toBe('/api/records/[id]');
    expect(
      handler?.methods.map(({ name, source }) => [name, source.line]),
    ).toEqual([
      ['GET', 5],
      ['POST', 6],
      ['PATCH', 9],
      ['HEAD', 10],
    ]);
    expect(handler?.methodAnalysis).toBe('partial');
    expect(analysis.diagnostics.map(({ code }) => code)).toEqual([
      'wildcard-handler-export',
      'unresolved-handler-export',
    ]);
    expect(
      analysis.diagnostics.some(({ evidence }) => evidence.includes('DELETE')),
    ).toBe(true);
  });

  it('reports rendering evidence without copying arbitrary source values or running imports', async () => {
    const { observations } = await analyzeFixture();
    expect(observations.map(({ name, evidence }) => [name, evidence])).toEqual(
      expect.arrayContaining([
        ['use client', 'File-level directive'],
        ['dynamic', 'force-dynamic'],
        ['revalidate', '60'],
        ['preferredRegion', 'Explicit declaration with an unresolved value'],
        ['generateStaticParams', 'Explicit source export'],
        ['cookies', 'Call to named import from next/headers'],
      ]),
    );
    expect(
      observations.every(
        ({ source }) =>
          source.line > 0 && source.path === 'src/app/rendering/page.tsx',
      ),
    ).toBe(true);
    expect(JSON.stringify(observations)).not.toContain('EXAMPLE_REGION');
  });

  it('updates methods after edits and skips a method supplied only by a default export', async () => {
    const root = await mkdtemp(join(tmpdir(), 'routelens-ast-'));
    const app = join(root, 'app');
    try {
      await mkdir(app);
      const file = join(app, 'route.ts');
      const analyzer = new ProjectAnalyzer();
      const project = { root, appDir: 'app' as const, name: 'fixture' };
      await writeFile(
        file,
        'export default function GET() {}\nconst POST = () => {};',
      );
      const before = await analyzer.analyze(project);
      expect(before.routes[0]?.methods).toEqual([]);
      expect(before.diagnostics[0]).toMatchObject({
        code: 'no-http-methods',
        severity: 'warning',
      });
      await writeFile(
        file,
        'export function OPTIONS() {}\nexport const DELETE = () => new Response(null);',
      );
      const after = await analyzer.analyze(project);
      expect(after.routes[0]?.methods.map(({ name }) => name)).toEqual([
        'DELETE',
        'OPTIONS',
      ]);
      expect(after.diagnostics).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('uses literal pageExtensions and warns if configuration is dynamic', async () => {
    const root = await mkdtemp(join(tmpdir(), 'routelens-config-'));
    const app = join(root, 'app');
    try {
      await mkdir(app);
      await writeFile(
        join(app, 'page.web.tsx'),
        'export default function Page() {}',
      );
      const config = join(root, 'next.config.mjs');
      const analyzer = new ProjectAnalyzer();
      const project = { root, appDir: 'app' as const, name: 'fixture' };
      await writeFile(
        config,
        'export default { pageExtensions: ["web.tsx"] };',
      );
      expect((await analyzer.analyze(project)).routes[0]?.source.path).toBe(
        'app/page.web.tsx',
      );
      await writeFile(
        config,
        'const config = { pageExtensions: ["web.tsx"] }; export default config;',
      );
      expect((await analyzer.analyze(project)).routes[0]?.source.path).toBe(
        'app/page.web.tsx',
      );
      await writeFile(
        config,
        'const config = { pageExtensions: ["web.tsx"] }; config.pageExtensions.push("mdx"); export default config;',
      );
      expect((await analyzer.analyze(project)).diagnostics[0]?.code).toBe(
        'unresolved-page-extensions',
      );
      await writeFile(
        config,
        'export default loadConfig({ pageExtensions: ["web.tsx"] });',
      );
      const partial = await analyzer.analyze(project);
      expect(partial.routes).toEqual([]);
      expect(partial.diagnostics[0]).toMatchObject({
        code: 'unresolved-page-extensions',
        severity: 'warning',
      });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('rejects traversal and links outside the project when resolving source', async () => {
    const root = await mkdtemp(join(tmpdir(), 'routelens-path-'));
    const project = join(root, 'workspace');
    try {
      await mkdir(join(project, 'app'), { recursive: true });
      await mkdir(join(root, 'outside'));
      await writeFile(
        join(root, 'outside', 'route.ts'),
        'export function GET() {}',
      );
      await symlink(
        join(root, 'outside'),
        join(project, 'app', 'linked'),
        'junction',
      );
      expect(
        await resolveProjectFile(project, '../outside/route.ts'),
      ).toBeNull();
      expect(
        await resolveProjectFile(project, 'app/linked/route.ts'),
      ).toBeNull();
      expect(
        (
          await new ProjectAnalyzer().analyze({
            root: project,
            name: 'fixture',
            appDir: 'app',
          })
        ).routes,
      ).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
