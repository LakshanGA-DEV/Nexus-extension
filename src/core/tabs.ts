import type { TabInfo } from './types';
import { canonicalize, isWebUrl } from './url';

export interface DuplicateGroup { key: string; keep: TabInfo; extras: TabInfo[] }

export function findDuplicates(tabs: TabInfo[], mode: 'smart' | 'exact' = 'smart'): DuplicateGroup[] {
  const groups = new Map<string, TabInfo[]>();
  for (const t of tabs) {
    if (!isWebUrl(t.url) || t.incognito) continue;
    const key = mode === 'exact' ? t.url : canonicalize(t.url);
    groups.set(key, [...(groups.get(key) ?? []), t]);
  }
  const rank = (t: TabInfo) => (t.pinned ? 4e15 : 0) + (t.active ? 2e15 : 0) + (t.lastAccessed ?? 0);
  return [...groups]
    .filter(([, list]) => list.length > 1)
    .map(([key, list]) => {
      const [keep, ...extras] = [...list].sort((a, b) => rank(b) - rank(a));
      return { key, keep: keep!, extras };
    });
}

/** Tabs with no lastAccessed value are "unknown", never treated as inactive. */
export function inactiveTabs(tabs: TabInfo[], days: number, now = Date.now()): TabInfo[] {
  return tabs.filter((t) => !t.active && !t.pinned && t.lastAccessed !== undefined && now - t.lastAccessed >= days * 86_400_000);
}
