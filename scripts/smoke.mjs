import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { clearTimeout, setTimeout } from 'node:timers';
import { fileURLToPath, URL } from 'node:url';

const executable = process.env.ROUTELENS_VSCODE_EXECUTABLE;
if (!executable)
  throw new Error('Set ROUTELENS_VSCODE_EXECUTABLE to the VS Code executable.');

const root = fileURLToPath(new URL('..', import.meta.url));
const profile = await mkdtemp(join(tmpdir(), 'routelens-smoke-'));
try {
  const workspace = join(profile, 'workspace');
  await cp(join(root, 'tests', 'fixtures', 'standard'), workspace, {
    recursive: true,
  });
  const settings = join(profile, 'profile', 'User');
  await mkdir(settings, { recursive: true });
  await writeFile(
    join(settings, 'settings.json'),
    JSON.stringify({
      'chat.disableAIFeatures': true,
      'telemetry.telemetryLevel': 'off',
    }),
  );
  const args = [
    workspace,
    '--user-data-dir',
    join(profile, 'profile'),
    '--extensions-dir',
    join(profile, 'extensions'),
    '--disable-extensions',
    '--disable-workspace-trust',
    '--skip-welcome',
    '--skip-release-notes',
    `--extensionDevelopmentPath=${join(root, 'packages', 'extension')}`,
    `--extensionTestsPath=${join(root, 'tests', 'extension', 'smoke.cjs')}`,
  ];
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(executable, args, { stdio: 'inherit', env });
  const timeout = setTimeout(() => child.kill(), 90_000);
  const code = await new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', resolve);
  }).finally(() => clearTimeout(timeout));
  if (code !== 0)
    throw new Error(`Extension host tests exited with status ${code}.`);
} finally {
  await rm(profile, {
    recursive: true,
    force: true,
    maxRetries: 4,
    retryDelay: 200,
  });
}
