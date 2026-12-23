/** Thin adapter over chrome.* so the rest of core stays testable. */
import type { BrowserPort } from './restore';
import { saveResource, type ResourceInput, type SaveResult } from './repo';
import type { Color, TabInfo } from './types';
import { isWebUrl } from './url';

export async function listTabs(): Promise<TabInfo[]> {
  const [tabs, groups] = await Promise.all([chrome.tabs.query({}), chrome.tabGroups.query({})]);
  const byId = new Map(groups.map((g) => [g.id, g]));
  // Private-window tabs are never listed, saved or closed by NEXUS.
  return tabs.filter((t) => !t.incognito).map((t) => {
    const g = byId.get(t.groupId);
    return {
      id: t.id!, windowId: t.windowId, index: t.index, url: t.url || t.pendingUrl || '', title: t.title ?? '',
      pinned: t.pinned, active: t.active, discarded: t.discarded, incognito: t.incognito, lastAccessed: t.lastAccessed,
      group: g ? { key: g.id, title: g.title ?? '', color: g.color as Color, collapsed: g.collapsed } : null,
    };
  });
}

export const browserPort: BrowserPort = {
  async createWindow(url) {
    const w = await chrome.windows.create({ url, focused: false });
    return { windowId: w!.id!, tabId: w!.tabs![0]!.id! };
  },
  async createTab(windowId, url) {
    const t = await chrome.tabs.create({ windowId, url, active: false });
    return { windowId: t.windowId, tabId: t.id! };
  },
  async pin(tabId) { await chrome.tabs.update(tabId, { pinned: true }); },
  async group(windowId, tabIds, title, color, collapsed) {
    const groupId = await chrome.tabs.group({ tabIds: tabIds as [number, ...number[]], createProperties: { windowId } });
    await chrome.tabGroups.update(groupId, { title, color: color as Color, collapsed });
  },
};

/** Reads description and og:type. Needs activeTab (a user gesture); returns {} when refused. */
export async function pageMetadata(tabId: number): Promise<{ description?: string; ogType?: string }> {
  try {
    const [res] = await chrome.scripting.executeScript({
      target: { tabId },
      func: () => ({
        description: (document.querySelector<HTMLMetaElement>('meta[name="description"], meta[property="og:description"]')?.content ?? '').slice(0, 2000),
        ogType: (document.querySelector<HTMLMetaElement>('meta[property="og:type"]')?.content ?? '').slice(0, 50),
      }),
    });
    return res?.result ?? {};
  } catch {
    return {};
  }
}

export async function captureTab(tab: { id?: number; url?: string; title?: string; incognito?: boolean }, extra: Partial<ResourceInput> = {}): Promise<SaveResult> {
  if (tab.incognito) throw new Error('Private-window pages are never saved');
  if (!isWebUrl(tab.url)) throw new Error('This page cannot be saved (only http and https pages)');
  const meta = tab.id !== undefined ? await pageMetadata(tab.id) : {};
  return saveResource({ url: tab.url, title: tab.title, ...meta, ...extra });
}

export function faviconUrl(pageUrl: string): string {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', pageUrl);
  u.searchParams.set('size', '32');
  return u.toString();
}

export async function openUrl(url: string): Promise<void> {
  if (!isWebUrl(url)) throw new Error('Blocked unsafe URL');
  await chrome.tabs.create({ url });
}
