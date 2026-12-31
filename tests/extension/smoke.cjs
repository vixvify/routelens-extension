const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const vscode = require('vscode');

exports.run = async function run() {
  const extension = vscode.extensions.getExtension('routelens-local.routelens');
  assert.ok(
    extension,
    'RouteLens must be installed as a development extension',
  );
  const assets = path.join(extension.extensionPath, 'dist', 'webview');
  await Promise.all(
    ['main.js', 'main.css'].map((file) => fs.access(path.join(assets, file))),
  );

  await vscode.commands.executeCommand('routelens.openInspector');
  assert.equal(inspectorTabs().length, 1);
  await vscode.commands.executeCommand('routelens.openInspector');
  assert.equal(
    inspectorTabs().length,
    1,
    'opening the inspector twice reuses its tab',
  );

  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  assert.ok(workspace);
  const route = 'app/(marketing)/about/page.jsx';
  const go = (id) => vscode.commands.executeCommand('routelens.goToRoute', id);
  assert.equal(
    await go(route),
    true,
    'RouteLens discovers source in the fixture',
  );
  assert.equal(
    vscode.window.activeTextEditor?.document.uri.fsPath,
    path.join(workspace, route),
  );

  // Accept the first actual Quick Pick result in the isolated development host.
  const pending = vscode.commands.executeCommand('routelens.findRouteLinks');
  let finished = false;
  void pending.then(() => {
    finished = true;
  });
  await eventually(async () => {
    if (!finished)
      await vscode.commands.executeCommand(
        'workbench.action.acceptSelectedQuickOpenItem',
      );
    return finished;
  }, 'incoming link picker opened');
  assert.equal(await pending, true);
  assert.equal(
    vscode.window.activeTextEditor?.document.uri.fsPath,
    path.join(workspace, 'components/navigation.tsx'),
  );
  assert.match(
    vscode.window.activeTextEditor.document.lineAt(
      vscode.window.activeTextEditor.selection.active.line,
    ).text,
    /pathname: '\/about'/,
  );

  const added = 'app/live-route/page.ts';
  const renamed = 'app/renamed-route/page.ts';
  const hasRoute = (id) =>
    vscode.commands.executeCommand('routelens.showRoute', id);
  await fs.mkdir(path.dirname(path.join(workspace, added)), {
    recursive: true,
  });
  await fs.writeFile(
    path.join(workspace, added),
    'export default function Page() {}',
  );
  await eventually(
    () => hasRoute(added),
    'new route discovered after creation',
  );
  await fs.rename(
    path.dirname(path.join(workspace, added)),
    path.dirname(path.join(workspace, renamed)),
  );
  await eventually(() => hasRoute(renamed), 'renamed directory discovered');
  await fs.rm(path.join(workspace, renamed));
  await eventually(
    async () => !(await hasRoute(renamed)),
    'deleted route removed',
  );
  assert.equal(
    await go('../package.json'),
    false,
    'navigation only accepts discovered route IDs',
  );
  assert.ok(
    (await vscode.commands.getCommands()).includes('routelens.exportReport'),
  );
  const commands = await vscode.commands.getCommands();
  for (const command of [
    'routelens.findRoutesForFile',
    'routelens.findRouteByUrl',
    'routelens.findRouteLinks',
  ]) {
    assert.ok(commands.includes(command), `${command} must be registered`);
  }
  assert.equal(
    await vscode.commands.executeCommand('routelens.findRouteLinks', {
      routeId: route,
      snapshot: 0,
    }),
    false,
    'stale link search requests do not open a picker',
  );

  const apiPath = path.join(workspace, 'app', 'active-api', 'route.ts');
  await fs.mkdir(path.dirname(apiPath), { recursive: true });
  await fs.writeFile(apiPath, 'export const helper = 1;');
  const apiUri = vscode.Uri.file(apiPath);
  const problems = () =>
    vscode.languages
      .getDiagnostics(apiUri)
      .filter((item) => item.source === 'RouteLens');
  await eventually(
    () => problems().some(({ code }) => code === 'no-http-methods'),
    'Problems Panel receives a route diagnostic',
  );

  await fs.writeFile(
    apiPath,
    'export function GET() { return new Response(null); }',
  );
  await eventually(
    () => !problems().length,
    'outdated diagnostic clears after a saved edit',
  );
  await vscode.workspace.openTextDocument(apiUri);
  const lenses = async () =>
    (
      await vscode.commands.executeCommand(
        'vscode.executeCodeLensProvider',
        apiUri,
        4,
      )
    ).filter((lens) => lens.command?.command === 'routelens.showRoute');
  const [lens] = await lenses();
  assert.match(lens?.command?.title ?? '', /GET/);
  assert.equal(
    await vscode.commands.executeCommand(
      lens.command.command,
      ...lens.command.arguments,
    ),
    true,
  );
  assert.equal(inspectorTabs().length, 1);
  const config = vscode.workspace.getConfiguration('routelens.codeLens');
  await config.update('enabled', false, vscode.ConfigurationTarget.Global);
  assert.equal((await lenses()).length, 0, 'CodeLens follows its setting');
};

function inspectorTabs() {
  return vscode.window.tabGroups.all
    .flatMap((group) => group.tabs)
    .filter(
      (tab) =>
        tab.input instanceof vscode.TabInputWebview &&
        tab.label === 'RouteLens',
    );
}

async function eventually(check, message) {
  for (let attempts = 0; attempts < 50; attempts++) {
    if (await check()) return;
    await delay(100);
  }
  assert.fail(message);
}
