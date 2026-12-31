import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
  createRouteReport,
  inspectDependencies,
  ProjectAnalyzer,
} from '../../packages/core/src/index.js';

const project = {
  root: fileURLToPath(new URL('../fixtures/inspection', import.meta.url)),
  appDir: 'app' as const,
  name: 'inspection',
};
async function inspect(
  url: string,
  editedText?: (path: string) => string | undefined,
) {
  const { routes } = await new ProjectAnalyzer().analyze(project);
  const route = routes.find((r) => r.urlPattern === url)!;
  return inspectDependencies({
    route,
    routes,
    projectRoot: project.root,
    editedText,
  });
}
it('follows local components through path aliases and marks a client boundary with its descendants', async () => {
  const result = await inspect('/team');
  expect(result.modules.map((m) => m.source.path).sort()).toEqual([
    'app/layout.tsx',
    'app/team/page.tsx',
    'components/TeamList.tsx',
    'components/data.ts',
  ]);
  expect(
    result.modules.find((m) => m.source.path.endsWith('TeamList.tsx')),
  ).toMatchObject({
    boundary: 'client',
    imports: [{ path: 'components/data.ts' }],
  });
  expect(
    result.modules.find((m) => m.source.path.endsWith('data.ts'))?.boundary,
  ).toBe('inherited');
  expect(result.partial).toBe(false);
});
it('keeps cycles finite, drops type-only imports, stops at server directives and reports skipped paths', async () => {
  const result = await inspect(
    '/team',
    (p) =>
      (
        ({
          'app/team/page.tsx':
            "import '@/components/TeamList'; import '@/components/data'; import '../../../../outside'; import '@/node_modules/pkg';",
          'components/data.ts': "import './TeamList'; import './actions'",
          'components/TeamList.tsx':
            "'use client'; import './data'; import './actions'",
        }) as Record<string, string>
      )[p],
  );
  expect(result.partial).toBe(true);
  expect(
    result.modules.find((m) => m.source.path.endsWith('data.ts'))?.boundary,
  ).toBe('shared');
  expect(
    result.modules.find((m) => m.source.path.endsWith('actions.ts'))?.boundary,
  ).toBe('server');
  expect(result.modules).toHaveLength(5);
});
it('maps handler consumers through shared imports and keeps uncertain requests separate', async () => {
  const result = await inspect('/api/members');
  expect(
    result.consumers.map((c) => [c.kind, c.method, c.pages, c.source.path]),
  ).toEqual([
    ['Fetch', 'GET', ['app/team/page.tsx'], 'components/data.ts'],
    ['Axios', 'PATCH', ['app/team/page.tsx'], 'components/data.ts'],
  ]);
  expect(JSON.stringify(result)).not.toContain('?team=1');
  const changed = await inspect('/api/members', (p) =>
    p === 'components/data.ts'
      ? "fetch('/api/members', {method:'post'});fetch('/api/members', opts);fetch('/api/members', {...options});fetch('https://elsewhere.example/api/members');"
      : undefined,
  );
  expect(changed.consumers.map((c) => c.method)).toEqual(['POST', null, null]);
});
it('includes requests from layouts for both pages and respects exclusion and cancellation', async () => {
  const result = await inspect('/api/members', (p) =>
    p === 'app/layout.tsx' ? "fetch('/api/members');" : undefined,
  );
  expect(
    result.consumers
      .find((c) => c.source.path === 'app/layout.tsx')
      ?.pages.sort(),
  ).toEqual(['app/page.tsx', 'app/team/page.tsx']);
  const { routes } = await new ProjectAnalyzer().analyze(project);
  const options = {
    projectRoot: project.root,
    route: routes.find((r) => r.urlPattern === '/team')!,
    routes,
    excludedRoots: [
      fileURLToPath(
        new URL('../fixtures/inspection/components', import.meta.url),
      ),
    ],
  };
  expect((await inspectDependencies(options)).modules).toHaveLength(2);
  await expect(
    inspectDependencies({ ...options, signal: AbortSignal.abort() }),
  ).rejects.toThrow();
});
it('keeps metadata declarations separate, marks generators and hides unknown values', async () => {
  const analysis = await new ProjectAnalyzer().analyze(project);
  expect(createRouteReport(analysis)).not.toHaveProperty('metadata');
  const fields = analysis.metadata;
  expect(fields.map((f) => [f.key, f.value])).toEqual(
    expect.arrayContaining([
      ['title.template', '%s | Directory'],
      ['title', 'Team'],
      ['description', null],
      ['openGraph.title', 'Our team'],
      ['openGraph.images[0].url', '/team.png'],
      ['generateMetadata', null],
    ]),
  );
  const source = fields.find((f) => f.key === 'openGraph.title')!.source;
  expect(source.path).toBe('app/team/page.tsx');
  const text = await readFile(
    new URL('../fixtures/inspection/app/team/page.tsx', import.meta.url),
    'utf8',
  );
  expect(text.split('\n')[source.line - 1]?.slice(source.column - 1)).toMatch(
    /^title: 'Our team'/u,
  );
  expect(JSON.stringify(fields)).not.toMatch(
    /private|EXAMPLE_VALUE|not-exposed|must never run/,
  );
});
it('traces JS specifiers to TS sources and follows exact, fallback and baseUrl imports', async () => {
  const edits = (p: string) =>
    (
      ({
        'app/team/page.tsx':
          "import '@team'; import '@/lib/actions';import 'components/actions'",
        'components/TeamList.tsx': "'use client';import './data.js'",
      }) as Record<string, string>
    )[p];
  const result = await inspect('/team', edits);
  expect(
    result.modules.find((m) => m.source.path === 'components/data.ts')
      ?.boundary,
  ).toBe('inherited');
  expect(
    result.modules
      .find((m) => m.source.path === 'app/team/page.tsx')
      ?.imports.map((i) => i.path),
  ).toEqual([
    'components/TeamList.tsx',
    'components/actions.ts',
    'components/actions.ts',
  ]);
  expect(result.partial).toBe(false);
  expect((await inspect('/api/members', edits)).consumers).toHaveLength(2);
});
it('resolves local Axios clients and fetch options without attributing external or unknown bases', async () => {
  const result = await inspect('/api/members', (p) =>
    p === 'components/data.ts'
      ? `
 import http from 'axios';
 const api = http.create({baseURL:'/api/'});
 const foreign = http.create({baseURL:'https://example.org'});
 const dynamic = http.create({baseURL: process.env.HOST});
 const opts = {method:'post'} as const;
 api.get('members');
 api.patch('/members?token=hidden', {});
 http.create().delete('/api/members');
 fetch('/api/members',opts);
 foreign.get('/api/members');
 dynamic.get('/api/members');
 api.get('https://example.org/api/members');
 api.get('members',{baseURL:'//example.org'});
 http.get('/api/members',{baseURL: origin});
 function run(api:any) {api.get('/api/members')}
 `
      : undefined,
  );
  expect(result.consumers.map((c) => c.method)).toEqual([
    'GET',
    'PATCH',
    'DELETE',
    'POST',
  ]);
  expect(result.consumers.every((c) => c.target === '/api/members')).toBe(true);
});
it('finds request sites outside the page graph and attributes imported clients only to reachable pages', async () => {
  const edits: Record<string, string> = {
    'components/actions.ts':
      "import axios from 'axios'; const api=axios.create({baseURL:'/api'}); export default api; export const other=axios.create({baseURL:'https://remote.test'});",
    'components/data.ts':
      "import api,{other} from './actions.js'; api.get('members'); other.get('/api/members');function f(api:any){api.get('/api/members')}",
    'app/api/members/route.ts':
      "export function GET(){}; fetch('/api/members',{method:'DELETE'})",
  };
  const result = await inspect('/api/members', (p) => edits[p]);
  expect(result.consumers).toHaveLength(2);
  expect(result.consumers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        method: 'GET',
        kind: 'Axios',
        pages: ['app/team/page.tsx'],
      }),
      expect.objectContaining({ method: 'DELETE', kind: 'Fetch', pages: [] }),
    ]),
  );
  expect(
    (await inspect('/team', (p) => edits[p])).consumers.map((c) => c.method),
  ).toEqual(['GET']);
});
it('can inspect a handler-only project and skips excluded sources', async () => {
  const { routes } = await new ProjectAnalyzer().analyze(project);
  const route = routes.find((r) => r.kind === 'handler')!;
  const options = { route, routes: [route], projectRoot: project.root };
  expect(
    (await inspectDependencies(options)).consumers.map((c) => c.method),
  ).toEqual(['GET', 'PATCH']);
  expect(
    (
      await inspectDependencies({
        ...options,
        excludedRoots: [project.root + '/components'],
      })
    ).consumers,
  ).toEqual([]);
});
