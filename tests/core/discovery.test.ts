import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { discoverProjects } from '../../packages/core/src/index.js';

const fixtureRoot = fileURLToPath(new URL('../fixtures', import.meta.url));

describe('Next.js discovery', () => {
  it('finds distinct projects across nested and overlapping workspace roots', async () => {
    const projects = await discoverProjects([
      fixtureRoot,
      join(fixtureRoot, 'standard'),
    ]);
    expect(projects.map(({ name, appDir }) => [name, appDir])).toEqual([
      ['advanced-fixture', 'app'],
      ['src-app-fixture', 'src/app'],
      ['standard-fixture', 'app'],
    ]);
  });

  it('prefers app over src/app and identifies Pages-only projects', async () => {
    const root = await mkdtemp(join(tmpdir(), 'routelens-discovery-'));
    try {
      for (const dir of [
        'primary/app',
        'primary/src/app',
        'legacy/pages',
        'unrelated/app',
        'dist/ignored/app',
        'broken/app',
      ]) {
        await mkdir(join(root, dir), { recursive: true });
      }
      const manifest = (name: string) =>
        JSON.stringify({ name, dependencies: { next: '16' } });
      await Promise.all([
        writeFile(join(root, 'primary', 'package.json'), manifest('primary')),
        writeFile(join(root, 'legacy', 'package.json'), manifest('legacy')),
        writeFile(
          join(root, 'dist', 'ignored', 'package.json'),
          manifest('ignored'),
        ),
        writeFile(join(root, 'broken', 'package.json'), '{'),
        writeFile(
          join(root, 'broken', 'next.config.mjs'),
          'throw new Error("never execute");',
        ),
      ]);
      const projects = await discoverProjects([root]);
      expect(projects.map(({ name, appDir }) => [name, appDir])).toEqual([
        ['broken', 'app'],
        ['legacy', null],
        ['primary', 'app'],
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('honors cancellation', async () => {
    await expect(
      discoverProjects([fixtureRoot], AbortSignal.abort()),
    ).rejects.toThrow();
  });
});
