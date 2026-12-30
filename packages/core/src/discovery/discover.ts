import { realpath } from 'node:fs/promises';
import { basename, join } from 'node:path';
import {
  isIgnoredDirectory,
  isMissing,
  readDirectory,
  readProjectFile,
} from '../filesystem.js';
import type { AppDirectory, Project } from '../types/model.js';

export const nextConfigNames = [
  'next.config.js',
  'next.config.mjs',
  'next.config.ts',
] as const;

type Manifest = { name?: unknown } & Partial<
  Record<
    | 'dependencies'
    | 'devDependencies'
    | 'peerDependencies'
    | 'optionalDependencies',
    unknown
  >
>;

async function readManifest(
  root: string,
  signal?: AbortSignal,
): Promise<Manifest | null> {
  try {
    const text = await readProjectFile(
      root,
      'package.json',
      512 * 1024,
      signal,
    );
    if (!text) return null;
    const value: unknown = JSON.parse(text.replace(/^\uFEFF/u, ''));
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Manifest)
      : null;
  } catch (error) {
    if (error instanceof SyntaxError || isInaccessible(error)) return null;
    throw error;
  }
}

function isInaccessible(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'EACCES' || code === 'EPERM';
}

function hasNextDependency(manifest: Manifest | null): boolean {
  return [
    'dependencies',
    'devDependencies',
    'peerDependencies',
    'optionalDependencies',
  ].some((key) => {
    const dependencies = manifest?.[key as keyof Manifest];
    return (
      dependencies !== null &&
      typeof dependencies === 'object' &&
      Object.hasOwn(dependencies, 'next')
    );
  });
}

/** Discover projects without evaluating package scripts or Next configuration. */
export async function discoverProjects(
  workspaceRoots: readonly string[],
  signal?: AbortSignal,
): Promise<Project[]> {
  const projects: Project[] = [];
  const visited = new Set<string>();
  const pending: string[] = [];
  for (const root of workspaceRoots) {
    signal?.throwIfAborted();
    try {
      pending.push(await realpath(root));
    } catch (error) {
      if (!isMissing(error) && !isInaccessible(error)) throw error;
    }
  }
  while (pending.length) {
    const root = pending.pop()!;
    if (visited.has(root)) continue;
    visited.add(root);
    const entries = await readDirectory(root, signal).catch(
      (error: unknown) => {
        if (isInaccessible(error)) return [];
        throw error;
      },
    );
    const directories = entries.filter((entry) => entry.isDirectory());
    const files = new Set(
      entries.filter((entry) => entry.isFile()).map((entry) => entry.name),
    );
    const manifest = files.has('package.json')
      ? await readManifest(root, signal)
      : null;
    const isNext =
      hasNextDependency(manifest) ||
      nextConfigNames.some((file) => files.has(file));
    if (isNext) {
      let appDir: AppDirectory | null = null;
      if (directories.some((entry) => entry.name === 'app')) {
        appDir = 'app';
      } else if (directories.some((entry) => entry.name === 'src')) {
        const src = await readDirectory(join(root, 'src'), signal).catch(
          (error: unknown) => {
            if (isInaccessible(error)) return [];
            throw error;
          },
        );
        if (src.some((entry) => entry.isDirectory() && entry.name === 'app'))
          appDir = 'src/app';
      }
      projects.push({
        root,
        name:
          typeof manifest?.name === 'string' && manifest.name.trim()
            ? manifest.name
            : basename(root),
        appDir,
      });
    }
    for (const { name } of directories) {
      if (
        isIgnoredDirectory(name) ||
        (isNext && (name === 'app' || name === 'src' || name === 'public'))
      )
        continue;
      pending.push(join(root, name));
    }
  }
  return projects.sort(
    (a, b) =>
      a.name.localeCompare(b.name, 'en') || a.root.localeCompare(b.root, 'en'),
  );
}
