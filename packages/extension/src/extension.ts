import * as vscode from 'vscode';
import { Inspector } from './webview/inspector';

export function activate(context: vscode.ExtensionContext): void {
  const inspector = new Inspector(context.extensionUri);
  context.subscriptions.push(
    inspector,
    vscode.commands.registerCommand('routelens.openInspector', () =>
      inspector.show(),
    ),
  );
}
