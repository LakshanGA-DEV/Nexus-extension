import type { SnapshotTab } from './types';
import { isWebUrl } from './url';

export interface BrowserPort {
  createWindow(url: string): Promise<{ windowId: number; tabId: number }>;
  createTab(windowId: number | undefined, url: string): Promise<{ windowId: number; tabId: number }>;
  pin(tabId: number): Promise<void>;
  group(windowId: number, tabIds: number[], title: string, color: string, collapsed: boolean): Promise<void>;
}
export interface RestorePlan { open: SnapshotTab[]; alreadyOpen: SnapshotTab[]; unsupported: SnapshotTab[] }

export function planRestore(tabs: SnapshotTab[], openUrls: string[], skipOpen: boolean): RestorePlan {
  const have = new Set(openUrls);
  const plan: RestorePlan = { open: [], alreadyOpen: [], unsupported: [] };
  // Chrome keeps pinned tabs at the start of a window, so create them first.
  const ordered = [...tabs].sort((a, b) => a.windowIndex - b.windowIndex || Number(b.pinned) - Number(a.pinned) || a.position - b.position);
  for (const t of ordered) {
    if (!isWebUrl(t.url)) plan.unsupported.push(t);
    else if (skipOpen && have.has(t.url)) plan.alreadyOpen.push(t);
    else plan.open.push(t);
  }
  return plan;
}

export async function executeRestore(port: BrowserPort, plan: RestorePlan, target: 'new-window' | 'current-window') {
  const windows = new Map<number, number>();
  const groups = new Map<string, { windowId: number; tabIds: number[]; tab: SnapshotTab }>();
  const failed: SnapshotTab[] = [];
  let opened = 0;
  for (const tab of plan.open) {
    try {
      const existing = windows.get(tab.windowIndex);
      const made = target === 'new-window' && existing === undefined
        ? await port.createWindow(tab.url)
        : await port.createTab(existing, tab.url);
      windows.set(tab.windowIndex, made.windowId);
      opened++;
      if (tab.pinned) await port.pin(made.tabId);
      else if (tab.group) {
        const key = `${tab.windowIndex}:${tab.group.key}`;
        const g = groups.get(key) ?? { windowId: made.windowId, tabIds: [], tab };
        g.tabIds.push(made.tabId);
        groups.set(key, g);
      }
    } catch {
      failed.push(tab);
    }
  }
  let groupsFailed = 0;
  for (const g of groups.values()) {
    const meta = g.tab.group!;
    try { await port.group(g.windowId, g.tabIds, meta.title, meta.color, meta.collapsed); } catch { groupsFailed++; }
  }
  return { opened, failed, groupsFailed };
}
