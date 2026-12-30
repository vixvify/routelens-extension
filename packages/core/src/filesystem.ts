import { lstat, readdir, readFile, realpath } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import type { Dirent } from 'node:fs';
import type { SourceLocation } from './types/model.js';

const ignoredDirectories = new Set([
  'node_modules',
  'dist',
  'build',
  'coverage',
]);

export function isIgnoredDirectory(name: string): boolean {
  return name.startsWith('.') || ignoredDirectories.has(name);
}

export function isMissing(error: unknown): boolean {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}

export async function readDirectory(
  path: string,
  signal?: AbortSignal,
): Promise<Dirent[]> {
  signal?.throwIfAborted();
  try {
    const entries = await readdir(path, { withFileTypes: true });
    signal?.throwIfAborted();
    return entries.sort((a, b) => a.name.localeCompare(b.name, 'en'));
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
}

export function sourceAt(path: string, line = 1, column = 1): SourceLocation {
  return { path, line, column };
}

export function relativePath(root: string, file: string): string {
  return relative(root, file).split(sep).join('/');
}

export function isInside(root: string, target: string): boolean {
  const path = relative(root, target);
  return path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

/** Recheck the path against the current filesystem before reading or opening it. */
export async function resolveProjectFile(
  root: string,
  path: string,
): Promise<string | null> {
  const parts = path.split('/');
  if (
    parts.some(
      (part) => !part || part === '.' || part === '..' || /[:\\]/u.test(part),
    )
  )
    return null;
  try {
    const base = await realpath(root);
    let current = base;
    for (const [index, part] of parts.entries()) {
      current = join(current, part);
      const info = await lstat(current);
      if (index === parts.length - 1 ? !info.isFile() : !info.isDirectory())
        return null;
    }
    const file = await realpath(current);
    return isInside(base, file) ? file : null;
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}

export async function readProjectFile(
  root: string,
  path: string,
  limit: number,
  signal?: AbortSignal,
): Promise<string | null> {
  signal?.throwIfAborted();
  const file = await resolveProjectFile(root, path);
  if (!file) return null;
  try {
    if ((await lstat(file)).size > limit) return null;
    return await readFile(file, { encoding: 'utf8', signal });
  } catch (error) {
    if (isMissing(error)) return null;
    throw error;
  }
}
