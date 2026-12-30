const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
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
