import type { Parameter } from '../types/model.js';

const parameterName = '[^./\\[\\]][^/\\[\\]]*';
const optionalCatchAll = new RegExp(
  `^\\[\\[\\.\\.\\.(${parameterName})\\]\\]$`,
  'u',
);
const catchAll = new RegExp(`^\\[\\.\\.\\.(${parameterName})\\]$`, 'u');
const dynamic = new RegExp(`^\\[(${parameterName})\\]$`, 'u');
const intercept = /^(?:\(\.\.\.\)|\(\.\.\)\(\.\.\)|\(\.\.\)|\(\.\))/u;

interface Projection {
  urlPattern: string | null;
  groups: string[];
  slots: string[];
  interception: string | null;
  parameters: Parameter[];
  invalid: string | null;
}

export function projectSegments(segments: readonly string[]): Projection {
  const projection: Projection = {
    urlPattern: null,
    groups: [],
    slots: [],
    interception: null,
    parameters: [],
    invalid: null,
  };
  const publicSegments: string[] = [];
  for (const [index, segment] of segments.entries()) {
    if (segment.startsWith('@')) {
      projection.slots.push(segments.slice(0, index + 1).join('/'));
      continue;
    }
    if (intercept.test(segment)) {
      projection.interception ??= segment;
      continue;
    }
    if (segment.startsWith('(') && segment.endsWith(')')) {
      projection.groups.push(segments.slice(0, index + 1).join('/'));
      continue;
    }
    if (projection.interception) continue;
    const optional = optionalCatchAll.exec(segment)?.[1];
    const required = catchAll.exec(segment)?.[1];
    const single = dynamic.exec(segment)?.[1];
    const name = optional ?? required ?? single;
    if (!name && (segment.includes('[') || segment.includes(']'))) {
      projection.invalid = `Unrecognized bracket syntax in "${segment}".`;
      break;
    }
    if (
      projection.parameters.some((parameter) => parameter.kind !== 'dynamic')
    ) {
      projection.invalid = `The catch-all segment must be the last URL segment (found "${segment}" after it).`;
      break;
    }
    if (name) {
      if (projection.parameters.some((parameter) => parameter.name === name)) {
        projection.invalid = `The parameter "${name}" appears more than once in this route.`;
        break;
      }
      projection.parameters.push({
        name,
        kind: optional
          ? 'optional-catch-all'
          : required
            ? 'catch-all'
            : 'dynamic',
      });
    }
    publicSegments.push(segment.replaceAll('%5F', '_'));
  }
  if (!projection.interception && !projection.invalid) {
    projection.urlPattern = `/${publicSegments.join('/')}`;
  }
  return projection;
}
