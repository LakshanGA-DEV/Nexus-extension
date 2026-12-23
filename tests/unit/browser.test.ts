import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMenus, MENU_LINK, onCommand, onMenuClick } from '../../src/background/handlers';
import { db } from '../../src/core/db';
import { executeRestore, planRestore, type BrowserPort } from '../../src/core/restore';
import { findDuplicates, inactiveTabs } from '../../src/core/tabs';
import type { SnapshotTab, TabInfo } from '../../src/core/types';

const tab = (o: Partial<TabInfo>): TabInfo => ({ id: 1, windowId: 1, index: 0, url: 'https://a.com/', title: 'A', pinned: false, active: false, discarded: false, incognito: false, group: null, ...o });
const snap = (o: Partial<SnapshotTab>): SnapshotTab => ({ url: 'https://a.com/', title: 'A', windowIndex: 0, position: 0, pinned: false, group: null, ...o });

describe('tab analysis', () => {
  it('keeps the pinned copy of a duplicate', () => {
    const [g] = findDuplicates([tab({ id: 1, lastAccessed: 9 }), tab({ id: 2, pinned: true }), tab({ id: 3, url: 'https://a.com/#top' })]);
    expect(g?.keep.id).toBe(2);
    expect(g?.extras.map((t) => t.id).sort()).toEqual([1, 3]);
    expect(findDuplicates([tab({}), tab({ id: 3, url: 'https://a.com/#top' })], 'exact')).toHaveLength(0);
  });
  it('never calls a tab inactive without a last-accessed time', () => {
    const day = 86_400_000;
    const list = [tab({ id: 1, lastAccessed: 0 }), tab({ id: 2 }), tab({ id: 3, lastAccessed: 0, pinned: true }), tab({ id: 4, lastAccessed: 9 * day })];
    expect(inactiveTabs(list, 7, 10 * day).map((t) => t.id)).toEqual([1]);
  });
});

describe('restore', () => {
  const fakePort = (fail: string[] = []) => {
    const log: string[] = [];
    let id = 0;
    const port: BrowserPort = {
      async createWindow(url) { log.push(`window ${url}`); return { windowId: 100 + ++id, tabId: id }; },
      async createTab(windowId, url) { if (fail.includes(url)) throw new Error('nope'); log.push(`tab ${windowId} ${url}`); return { windowId: windowId ?? 1, tabId: ++id }; },
      async pin(t) { log.push(`pin ${t}`); },
      async group(w, ids, title) { log.push(`group ${w} ${ids.join(',')} ${title}`); },
    };
    return { port, log };
  };
  const g = { key: 7, title: 'read', color: 'blue' as const, collapsed: false };

  it('orders pinned first, skips open and unsupported URLs', () => {
    const plan = planRestore([snap({ position: 1, url: 'https://b.com/' }), snap({ position: 2, url: 'https://c.com/', pinned: true }), snap({ url: 'chrome://x' }), snap({})], ['https://a.com/'], true);
    expect(plan.open.map((t) => t.url)).toEqual(['https://c.com/', 'https://b.com/']);
    expect(plan.alreadyOpen).toHaveLength(1);
    expect(plan.unsupported).toHaveLength(1);
  });
  it('recreates windows and groups, and reports failures', async () => {
    const { port, log } = fakePort(['https://bad.com/']);
    const plan = planRestore([snap({ url: 'https://1.com/', group: g }), snap({ url: 'https://2.com/', position: 1, group: g }), snap({ url: 'https://bad.com/', position: 2 }), snap({ url: 'https://3.com/', windowIndex: 1 })], [], false);
    const result = await executeRestore(port, plan, 'new-window');
    expect(result).toMatchObject({ opened: 3, groupsFailed: 0 });
    expect(result.failed).toHaveLength(1);
    expect(log).toEqual(['window https://1.com/', 'tab 101 https://2.com/', 'window https://3.com/', 'group 101 1,2 read']);
  });
});

describe('service worker handlers', () => {
  const chromeFake = () => ({
    storage: { local: { get: vi.fn(async () => ({})) } },
    scripting: { executeScript: vi.fn(async () => { throw new Error('restricted'); }) },
    tabs: { query: vi.fn(async () => [{ id: 1, url: 'https://a.com/', title: 'A' }]) },
    action: { setBadgeText: vi.fn(), setBadgeBackgroundColor: vi.fn(), setTitle: vi.fn() },
    contextMenus: { removeAll: vi.fn(), create: vi.fn() },
  });
  let fake: ReturnType<typeof chromeFake>;
  beforeEach(async () => { await db.delete(); await db.open(); fake = chromeFake(); vi.stubGlobal('chrome', fake); });

  it('saves on the shortcut even when metadata cannot be read, and is repeatable', async () => {
    await onCommand('save-page');
    await onCommand('save-page');
    expect(await db.resources.count()).toBe(1);
    expect(fake.action.setTitle).toHaveBeenLastCalledWith({ title: 'NEXUS: already saved' });
  });
  it('saves a context-menu link without fetching it, and flags unsafe links', async () => {
    await onMenuClick({ menuItemId: MENU_LINK, linkUrl: 'https://b.com/p', selectionText: 'B page' } as chrome.contextMenus.OnClickData);
    expect((await db.resources.toArray())[0]).toMatchObject({ title: 'B page', description: '' });
    await onMenuClick({ menuItemId: MENU_LINK, linkUrl: 'javascript:1' } as chrome.contextMenus.OnClickData);
    expect(fake.action.setBadgeText).toHaveBeenLastCalledWith({ text: '!' });
    expect(await db.resources.count()).toBe(1);
  });
  it('clears menus before creating them', async () => {
    await createMenus();
    expect(fake.contextMenus.removeAll).toHaveBeenCalledBefore(fake.contextMenus.create);
  });
});
