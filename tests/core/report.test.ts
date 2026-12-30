import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import {
  createRouteReport,
  ProjectAnalyzer,
} from '../../packages/core/src/index.js';

it('exports an analysis snapshot with relative source paths and no source text or environment values', async () => {
  const root = await mkdtemp(join(tmpdir(), 'routelens-report-'));
  try {
    await mkdir(join(root, 'app', 'api', '[id]'), { recursive: true });
    await writeFile(
      join(root, 'app', 'api', '[id]', 'route.ts'),
      'export const revalidate = 90;\nexport const GET = () => Response.json(process.env.DUMMY_SECRET);',
    );
    await writeFile(
      join(root, 'app', 'layout.tsx'),
      'export default function Layout() {}',
    );
    await writeFile(
      join(root, 'app', 'page.tsx'),
      '"use client";\nexport default function Page() {}',
    );
    await writeFile(
      join(root, 'app', 'route.ts'),
      'export const notAHandler = 1;',
    );
    await writeFile(
      join(root, '.env.local'),
      'DUMMY_SECRET=do-not-serialize\n',
    );
    const analysis = await new ProjectAnalyzer().analyze({
      root,
      appDir: 'app',
      name: 'example',
    });
    const json = JSON.stringify(createRouteReport(analysis));
    const report = JSON.parse(json);
    expect(report).toMatchObject({
      schemaVersion: 1,
      project: { name: 'example', appDir: 'app' },
    });
    expect(report.routes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          urlPattern: '/',
          layouts: [{ path: 'app/layout.tsx', line: 1, column: 1 }],
        }),
        expect.objectContaining({
          urlPattern: '/api/[id]',
          methods: [
            expect.objectContaining({
              name: 'GET',
              source: expect.objectContaining({
                path: 'app/api/[id]/route.ts',
                line: 2,
              }),
            }),
          ],
        }),
      ]),
    );
    expect(report.observations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'revalidate', evidence: '90' }),
      ]),
    );
    expect(report.diagnostics).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: 'conflicting-pattern',
          severity: 'error',
        }),
      ]),
    );
    expect(json).not.toContain(JSON.stringify(root).slice(1, -1));
    expect(json).not.toMatch(/DUMMY_SECRET|do-not-serialize|Response\.json/u);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
