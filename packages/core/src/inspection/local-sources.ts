import { posix } from 'node:path';
import ts from 'typescript';
import {
  isIgnoredDirectory,
  readProjectFile,
  relativePath,
  resolveProjectFile,
} from '../filesystem.js';
export interface SourceOptions {
  projectRoot: string;
  excludedRoots?: readonly string[];
  editedText?: (path: string) => string | undefined;
  signal?: AbortSignal;
}

const limit = 1024 * 1024;
const extensions = [
  '.tsx',
  '.ts',
  '.jsx',
  '.js',
  '.mjs',
  '.mts',
  '.cjs',
  '.cts',
];

const substitutes = new Map([
  ['.js', ['.ts', '.tsx']],
  ['.jsx', ['.tsx']],
  ['.mjs', ['.mts']],
  ['.cjs', ['.cts']],
]);

async function aliases(root: string, signal?: AbortSignal) {
  let baseUrl: string | undefined;
  const paths: { prefix: string; wildcard: boolean; targets: string[] }[] = [];
  for (const name of ['tsconfig.json', 'jsconfig.json']) {
    const text = await readProjectFile(root, name, limit, signal);
    if (!text) continue;
    const config = ts.parseConfigFileTextToJson(name, text).config
      ?.compilerOptions;
    if (typeof config?.baseUrl === 'string') baseUrl = config.baseUrl;
    for (const [key, targets] of Object.entries(config?.paths ?? {})) {
      const wildcard = key.endsWith('*');
      const prefix = wildcard ? key.slice(0, -1) : key;
      if (prefix.includes('*') || !Array.isArray(targets)) continue;
      paths.push({
        prefix,
        wildcard,
        targets: targets.filter(
          (t): t is string => typeof t === 'string' && !posix.isAbsolute(t),
        ),
      });
    }
    break;
  }
  paths.sort(
    (a, b) =>
      Number(a.wildcard) - Number(b.wildcard) ||
      b.prefix.length - a.prefix.length,
  );
  return (id: string) => {
    const mapping = paths.find((p) =>
      p.wildcard ? id.startsWith(p.prefix) : id === p.prefix,
    );
    const candidates =
      mapping?.targets.map((t) =>
        posix.join(
          baseUrl ?? '.',
          t.replace('*', () => id.slice(mapping.prefix.length)),
        ),
      ) ?? [];
    if (baseUrl !== undefined) candidates.push(posix.join(baseUrl, id));
    return { candidates, expected: !!mapping || id.startsWith('@/') };
  };
}

export async function localSources(options: SourceOptions) {
  const { projectRoot: root, signal } = options;
  const mappings = await aliases(root, signal);
  const normalized = (path: string) =>
    process.platform === 'win32' ? path.toLowerCase() : path;
  const excluded = (options.excludedRoots ?? []).map((p) =>
    normalized(relativePath(root, p)),
  );

  const resolutions = new Map<string, string | null>();

  function allowed(file: string) {
    const path = normalized(file);
    return (
      !path.includes('\0') &&
      !path.startsWith('public/') &&
      !path.split('/').some(isIgnoredDirectory) &&
      !excluded.some((dir) => path === dir || path.startsWith(dir + '/')) &&
      !/\.d\.[cm]?ts$/u.test(path)
    );
  }
  async function resolve(path: string) {
    if (resolutions.has(path)) return resolutions.get(path);
    if (!allowed(path)) return null;
    const ext = posix.extname(path);

    const candidates = extensions.includes(ext)
      ? [
          ...(substitutes.get(ext) ?? []).map(
            (e) => path.slice(0, -ext.length) + e,
          ),
          path,
        ]
      : [
          ...extensions.map((e) => path + e),
          ...extensions.map((e) => path + '/index' + e),
        ];
    for (const candidate of candidates) {
      signal?.throwIfAborted();
      if (await resolveProjectFile(root, candidate)) {
        resolutions.set(path, candidate);
        return candidate;
      }
    }
    resolutions.set(path, null);
    return null;
  }

  async function read(path: string) {
    const disk = await readProjectFile(root, path, limit, signal).catch(
      (error: unknown) => {
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'EACCES' || code === 'EPERM') return null;
        throw error;
      },
    );
    if (disk === null) return null;
    const text = options.editedText?.(path) ?? disk;
    return Buffer.byteLength(text) > limit ? null : text;
  }

  async function importedFile(path: string, id: string) {
    const { candidates, expected } =
      id.startsWith('./') || id.startsWith('../')
        ? {
            candidates: [posix.join(posix.dirname(path), id)],
            expected: true,
          }
        : mappings(id);
    let child: string | null | undefined;
    for (const candidate of candidates) {
      child = await resolve(candidate);
      if (child) break;
    }

    return { child, expected };
  }
  return { read, importedFile, allowed, extensions };
}
