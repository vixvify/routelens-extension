import * as vscode from 'vscode';
import { createRouteReport } from '@routelens/core';
import type { AnalysisService } from '../services/analysis-service';

export async function exportRouteReport(
  service: AnalysisService,
): Promise<void> {
  await service.ensure();
  const { state, selectedProject } = service;
  if (
    !vscode.workspace.isTrusted ||
    state.status !== 'ready' ||
    !selectedProject
  ) {
    void vscode.window.showInformationMessage(
      'Select an App Router project to export its route report.',
    );
    return;
  }
  const destination = await vscode.window.showSaveDialog({
    title: 'Export RouteLens report',
    defaultUri: vscode.Uri.joinPath(
      vscode.Uri.file(selectedProject.root),
      'routelens-report.json',
    ),
    filters: { JSON: ['json'] },
    saveLabel: 'Export report',
  });
  if (!destination || destination.scheme !== 'file') return;

  try {
    const report = createRouteReport(state.analysis);
    const bytes = Buffer.from(`${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await vscode.workspace.fs.writeFile(destination, bytes);
    void vscode.window.showInformationMessage('RouteLens report exported.');
  } catch {
    void vscode.window.showErrorMessage(
      'RouteLens could not write the report. Check the destination and try again.',
    );
  }
}
