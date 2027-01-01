import { expect, it } from 'vitest';
import { parseClientMessage } from '../../packages/core/src/types/protocol.js';

it('validates intent, identity, snapshot and source location fields', () => {
  const source = { path: 'app/page.tsx', line: 1, column: 1 };
  expect(
    parseClientMessage({ type: 'openSource', source, snapshot: 2 }),
  ).toEqual({ type: 'openSource', source, snapshot: 2 });
  expect(
    parseClientMessage({
      type: 'findRouteLinks',
      routeId: source.path,
      snapshot: 2,
      path: '../outside',
    }),
  ).toEqual({ type: 'findRouteLinks', routeId: source.path, snapshot: 2 });
  expect(
    parseClientMessage({ type: 'findRouteLinks', routeId: source.path }),
  ).toBeNull();
  expect(
    parseClientMessage({
      type: 'selectRoute',
      routeId: source.path,
      snapshot: 0,
    }),
  ).toBeNull();
  expect(
    parseClientMessage({
      type: 'openSource',
      source: { ...source, line: -1 },
      snapshot: 2,
    }),
  ).toBeNull();
  expect(
    parseClientMessage({
      type: 'executeCommand',
      command: 'workbench.action.closeActiveEditor',
    }),
  ).toBeNull();
  expect(
    parseClientMessage({ type: 'selectProject', projectId: ['local'] }),
  ).toBeNull();
  expect(parseClientMessage(null)).toBeNull();
});
it('accepts component inspection only for route identities and a valid snapshot', () => {
  const request = {
    type: 'inspectComponents',
    routeId: 'app/page.tsx',
    snapshot: 2,
  };
  expect(parseClientMessage({ ...request, path: '../outside.ts' })).toEqual(
    request,
  );
  expect(
    parseClientMessage({ ...request, type: 'inspectDependencies' }),
  ).toBeNull();
  expect(parseClientMessage({ ...request, snapshot: 0 })).toBeNull();
  expect(parseClientMessage({ ...request, routeId: '' })).toBeNull();
});
