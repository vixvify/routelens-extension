import type { ClientMessage } from '@routelens/core/protocol';

declare function acquireVsCodeApi(): {
  postMessage(message: ClientMessage): void;
  getState(): { view?: string } | undefined;
  setState(state: { view: string }): void;
};

const host = typeof acquireVsCodeApi === 'function' ? acquireVsCodeApi() : null;

export function send(message: ClientMessage): void {
  host?.postMessage(message);
}

export function readView(): string | undefined {
  return host?.getState()?.view;
}

export function saveView(view: string): void {
  host?.setState({ view });
}
