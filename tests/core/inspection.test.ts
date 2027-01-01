import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
  createRouteReport,
  ProjectAnalyzer,
} from '../../packages/core/src/index.js';

const project = {
  root: fileURLToPath(new URL('../fixtures/inspection', import.meta.url)),
  appDir: 'app' as const,
  name: 'inspection',
};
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
