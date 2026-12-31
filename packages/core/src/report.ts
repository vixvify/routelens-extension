import type { Analysis } from './types/model.js';

export function createRouteReport(
  analysis: Analysis,
): { schemaVersion: 1 } & Omit<Analysis, 'metadata'> {
  const { project, routes, files, diagnostics, observations, slots } = analysis;
  return {
    schemaVersion: 1,
    project,
    routes,
    files,
    diagnostics,
    observations,
    slots,
  };
}
