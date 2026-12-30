import type { ClientMessage } from '@routelens/core/protocol';

declare function acquireVsCodeApi(): {
  postMessage(message: ClientMessage): void;
};

const host = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;

export function send(message: ClientMessage): void {
  host?.postMessage(message);
}
