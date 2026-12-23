import { vi } from 'vitest';

const event = () => ({ addListener: vi.fn(), removeListener: vi.fn() });

/** Only what the screens call. Real Chrome behaviour is covered by the end-to-end tests. */
export function stubChrome(tabs: Partial<chrome.tabs.Tab>[] = []) {
  const stub = {
    runtime: { getURL: (p: string) => `chrome-extension://test${p.startsWith('/') ? p : `/${p}`}` },
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(async () => {}) }, onChanged: event() },
    tabs: {
      query: vi.fn(async () => tabs), update: vi.fn(), remove: vi.fn(async () => {}), create: vi.fn(),
      onCreated: event(), onUpdated: event(), onRemoved: event(), onMoved: event(), onActivated: event(), onAttached: event(), onDetached: event(),
    },
    tabGroups: { query: vi.fn(async () => []), onCreated: event(), onUpdated: event(), onRemoved: event() },
    sessions: { getRecentlyClosed: vi.fn(async () => []), onChanged: event() },
    scripting: { executeScript: vi.fn(async () => { throw new Error('no access'); }) },
  };
  vi.stubGlobal('chrome', stub);
  // jsdom may not implement modal dialogs.
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', ''); };
  return stub;
}
