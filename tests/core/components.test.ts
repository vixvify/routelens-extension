import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
  inspectComponents,
  ProjectAnalyzer,
} from '../../packages/core/src/index.js';
const project = {
  root: fileURLToPath(new URL('../fixtures/inspection', import.meta.url)),
  name: 'inspection',
  appDir: 'app' as const,
};
async function inspect(
  edits: Record<string, string> = {},
  excludedRoots: string[] = [],
  signal?: AbortSignal,
) {
  const { routes } = await new ProjectAnalyzer().analyze(project);
  const route = routes.find((r) => r.urlPattern === '/team')!;
  return inspectComponents({
    route,
    projectRoot: project.root,
    editedText: (path) => edits[path],
    excludedRoots,
    signal,
  });
}
it('lists only page JSX and follows just the components referenced by that JSX', async () => {
  const result = await inspect({
    'app/team/page.tsx': `import List from '@team'; import {unused} from './missing';
 function Unused(){return <NotOnPage/>}
 const Badge=()=> <strong>Staff</strong>;
 export default function Team(){return <main><List/><List/><Badge/></main>}`,
    'app/layout.tsx': 'export default function Layout(){return <Navigation/>}',
    'components/TeamList.tsx': `import {format} from './data.js';
 function Avatar(){return <img/>}
 export default function TeamList(){return [1,2].map(id=><Avatar key={id}/>) }`,
  });
  expect(result.roots.map((c) => [c.name, c.count])).toEqual([
    ['List', 2],
    ['Badge', 1],
  ]);
  expect(result.roots[0]?.source).toMatchObject({
    path: 'app/team/page.tsx',
    line: 4,
  });
  const list = result.definitions[result.roots[0]!.definition!]!;
  expect(list.source.path).toBe('components/TeamList.tsx');
  expect(list.children.map((c) => c.name)).toEqual(['Avatar']);
  expect(result.definitions).toHaveLength(3);
  expect(result.partial).toBe(false);
});
it('follows namespace tags, named re-exports, aliases and recursive references once', async () => {
  const result = await inspect({
    'app/team/page.tsx':
      "import * as UI from '@/lib/data.js';const Page=()=> <UI.Card/>;export default Page",
    'components/data.ts': "export {default as Card} from './TeamList.js'",
    'components/TeamList.tsx': 'export default function Card(){return <Card/>}',
  });
  expect(result.roots[0]).toMatchObject({ name: 'UI.Card', definition: 0 });
  expect(result.definitions).toHaveLength(1);
  expect(result.definitions[0]?.children[0]).toMatchObject({
    name: 'Card',
    definition: 0,
  });
  expect(result.partial).toBe(false);
});
it('keeps unresolved tags at their usage, skips excluded paths and honors cancellation', async () => {
  const result = await inspect({}, [project.root + '/components']);
  expect(result.roots).toMatchObject([
    { name: 'TeamList', source: { path: 'app/team/page.tsx' } },
  ]);
  expect(result.definitions).toEqual([]);
  expect(result.partial).toBe(true);
  await expect(inspect({}, [], AbortSignal.abort())).rejects.toThrow();
});
it('distinguishes empty JSX, unresolved pages, and external components', async () => {
  const page = (code: string) => inspect({ 'app/team/page.tsx': code });
  expect(await page('export default () => <div/>')).toMatchObject({
    roots: [],
    partial: false,
  });
  expect(await page('export default buildPage()')).toMatchObject({
    roots: [],
    partial: true,
  });
  const result = await page(
    "import Link from 'next/link';export default () => <Link href='/'/>",
  );
  expect(result.roots.map((c) => c.name)).toEqual(['Link']);
  expect(result.definitions).toEqual([]);
});
