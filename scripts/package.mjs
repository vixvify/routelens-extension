import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import vsce from '@vscode/vsce';

const root = fileURLToPath(new URL('..', import.meta.url));
const extension = join(root, 'packages', 'extension');
const artifacts = join(root, '.artifacts');
const manifest = JSON.parse(
  await readFile(join(extension, 'package.json'), 'utf8'),
);
delete manifest.scripts;
delete manifest.dependencies;
delete manifest.devDependencies;
manifest.files = [
  'README.md',
  'CHANGELOG.md',
  'LICENSE',
  'NOTICE',
  'dist/**',
  'licenses/**',
  'media/**',
];
await mkdir(artifacts, { recursive: true });
const stage = await mkdtemp(join(artifacts, 'vsix-'));
try {
  const files = [
    ['README.md', 'README.md'],
    ['CHANGELOG.md', 'CHANGELOG.md'],
    ['LICENSE', 'LICENSE'],
    ['NOTICE', 'NOTICE'],
    ['packages/extension/media/activity.svg', 'media/activity.svg'],
    ['packages/extension/dist/extension.cjs', 'dist/extension.cjs'],
    ['packages/extension/dist/webview/main.js', 'dist/webview/main.js'],
    ['packages/extension/dist/webview/main.css', 'dist/webview/main.css'],
    [
      'packages/extension/dist/webview/third-party-licenses.md',
      'licenses/webview.md',
    ],
    [
      'packages/core/node_modules/typescript/LICENSE.txt',
      'licenses/typescript.txt',
    ],
    [
      'packages/core/node_modules/typescript/ThirdPartyNoticeText.txt',
      'licenses/typescript-notices.txt',
    ],
    [
      'packages/ui/node_modules/tailwindcss/LICENSE',
      'licenses/tailwindcss.txt',
    ],
  ];
  for (const [source, destination] of files) {
    const output = join(stage, destination);
    await mkdir(dirname(output), { recursive: true });
    await copyFile(join(root, source), output);
  }
  await writeFile(
    join(stage, 'package.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  await vsce.createVSIX({
    cwd: stage,
    packagePath: join(artifacts, `routelens-${manifest.version}.vsix`),
    dependencies: false,
    allowMissingRepository: true,
    rewriteRelativeLinks: false,
  });
} finally {
  if (dirname(stage) === artifacts)
    await rm(stage, { recursive: true, force: true });
}
