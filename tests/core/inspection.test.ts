import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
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
