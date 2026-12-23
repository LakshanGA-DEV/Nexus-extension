import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useEffect, useState } from 'react';
import { browserPort, captureTab } from '../../core/chrome';
import { db } from '../../core/db';
import { addToCollection, createSnapshot, listWorkspaces, updateResource } from '../../core/repo';
import { findDuplicates, inactiveTabs } from '../../core/tabs';
import { textMatches } from '../../core/search';
import type { TabInfo } from '../../core/types';
import { domainOf, isWebUrl } from '../../core/url';
import { useSettings, useTabs } from '../hooks';
import { Button, Card, Chip, COLOR_HEX, Empty, Favicon, Header, Input, Loading, Select, useUi } from '../kit';

const activate = async (t: TabInfo) => { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); };
const ago = (t?: number) => {
  if (t === undefined) return 'last access unknown';
  const m = Math.max(0, Math.round((Date.now() - t) / 60000));
  return m < 1 ? 'used just now' : m < 60 ? `used ${m} min ago` : m < 1440 ? `used ${Math.round(m / 60)} h ago` : `used ${Math.round(m / 1440)} d ago`;
};

function RecentlyClosed() {
  const { run } = useUi();
  const [items, setItems] = useState<chrome.sessions.Session[]>([]);
  const load = useCallback(() => { void chrome.sessions.getRecentlyClosed({ maxResults: 10 }).then(setItems); }, []);
  useEffect(() => { load(); chrome.sessions.onChanged.addListener(load); return () => chrome.sessions.onChanged.removeListener(load); }, [load]);
  if (!items.length) return null;
  return (
    <Card>
      <h2 className="mb-2 font-semibold">Recently closed (from Chrome)</h2>
      <ul className="space-y-1">{items.map((s) => {
        const id = s.tab?.sessionId ?? s.window?.sessionId;
        return (
          <li key={id} className="flex items-center justify-between gap-2">
            <span className="truncate">{s.tab ? s.tab.title || s.tab.url : `Window with ${s.window?.tabs?.length ?? 0} tabs`}</span>
            <Button onClick={() => void run(() => chrome.sessions.restore(id), 'Restored')}>Reopen</Button>
          </li>
        );
      })}</ul>
    </Card>
  );
}

export function TabsPage() {
  const tabs = useTabs();
  const { run, confirm, toast } = useUi();
  const { inactiveDays, currentWorkspaceId } = useSettings();
  const workspaces = useLiveQuery(() => listWorkspaces(), []);
  const collections = useLiveQuery(() => db.collections.orderBy('name').toArray(), []);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'window' | 'domain' | 'recent'>('window');
  const [onlyInactive, setInactive] = useState(false);
  const [mode, setMode] = useState<'smart' | 'exact'>('smart');
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [target, setTarget] = useState<string | null>(null);
  if (!tabs) return <Loading />;

  const workspace = workspaces?.find((w) => w.id === (target ?? currentWorkspaceId));
  const own = chrome.runtime.getURL('');
  let shown = (onlyInactive ? inactiveTabs(tabs, inactiveDays) : tabs).filter((t) => !query || t.url.toLowerCase().includes(query.toLowerCase()) || textMatches(query, t.title, t.url));
  if (sort === 'domain') shown = [...shown].sort((a, b) => domainOf(a.url).localeCompare(domainOf(b.url)));
  if (sort === 'recent') shown = [...shown].sort((a, b) => (b.lastAccessed ?? -1) - (a.lastAccessed ?? -1));
  const chosen = tabs.filter((t) => selected.has(t.id));
  const duplicates = findDuplicates(tabs, mode);
  const windows = [...new Set(tabs.map((t) => t.windowId))];
  const sections = sort === 'window' ? windows.map((w, i) => ({ title: `Window ${i + 1}`, list: shown.filter((t) => t.windowId === w) })).filter((s) => s.list.length) : [{ title: 'Tabs', list: shown }];
  const toggle = (id: number) => setSelected((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n; });

  const close = async (list: TabInfo[], what: string) => {
    if (!list.length || !(await confirm({ message: `Close ${list.length} ${what}? You can reopen recent ones from "Recently closed".`, action: 'Close tabs' }))) return;
    await run(() => chrome.tabs.remove(list.map((t) => t.id)), `Closed ${list.length}`);
    setSelected(new Set());
  };
  const save = (collectionId?: string) => run(async () => {
    let created = 0, known = 0, skipped = 0, moved = 0;
    const elsewhere: string[] = [];
    for (const t of chosen) {
      if (!isWebUrl(t.url)) { skipped++; continue; }
      const r = await captureTab(t, { workspaceId: workspace?.id ?? null });
      if (collectionId) await addToCollection(collectionId, r.resource.id);
      if (r.status !== 'duplicate') { created++; continue; }
      known++;
      if (workspace && r.resource.workspaceId !== workspace.id && !elsewhere.includes(r.resource.id)) elsewhere.push(r.resource.id);
    }
    if (workspace && elsewhere.length && (await confirm({ message: `${elsewhere.length} already saved outside "${workspace.name}". Move to this workspace? Notes and tags are kept.`, action: 'Move' }))) {
      for (const id of elsewhere) await updateResource(id, { workspaceId: workspace.id });
      moved = elsewhere.length;
    }
    const into = collections?.find((c) => c.id === collectionId)?.name;
    toast(`${into ? `Added to ${into}: ` : ''}${created} saved, ${known} already in vault${moved ? ` (${moved} moved here)` : into ? '' : ' (left unchanged)'}${skipped ? `, ${skipped} unsupported` : ''}`);
  });
  const group = () => run(async () => {
    for (const w of windows) {
      const ids = chosen.filter((t) => t.windowId === w && !t.pinned).map((t) => t.id);
      if (ids.length) await browserPort.group(w, ids, workspace?.name ?? 'NEXUS', workspace?.color ?? 'purple', false);
    }
  }, 'Grouped (pinned tabs cannot be grouped)');
  const snapshot = () => run(async () => {
    const { snapshot: s, skipped } = await createSnapshot(workspace?.id ?? null, `${workspace?.name ?? 'Tabs'} · ${new Date().toLocaleString()}`, chosen);
    toast(`Snapshot saved with ${s.tabs.length} tabs${skipped ? `, ${skipped} skipped` : ''}`);
  });

  return (
    <div className="space-y-4">
      <Header title="Tab manager" sub={`${tabs.length} tabs in ${windows.length} window${windows.length > 1 ? 's' : ''}`} />
      <div className="flex flex-wrap gap-2">
        <Input className="max-w-xs" aria-label="Search open tabs" placeholder="Search title or URL" value={query} onChange={(e) => setQuery(e.target.value)} />
        <Select aria-label="Sort tabs" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
          <option value="window">By window</option><option value="domain">By domain</option><option value="recent">Recently used</option>
        </Select>
        <label className="flex items-center gap-2"><input type="checkbox" checked={onlyInactive} onChange={(e) => setInactive(e.target.checked)} />Inactive {inactiveDays}+ days</label>
        <Button onClick={() => setSelected(new Set(shown.filter((t) => !t.url.startsWith(own)).map((t) => t.id)))}>Select all shown</Button>
      </div>

      {chosen.length > 0 && (
        <Card className="sticky top-2 z-10 flex flex-wrap items-center gap-2 border-accent">
          <strong>{chosen.length} selected</strong>
          <Select aria-label="Target workspace" value={workspace?.id ?? ''} onChange={(e) => setTarget(e.target.value)}>
            <option value="">No workspace</option>{workspaces?.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
          </Select>
          <Button tone="primary" onClick={() => void save()}>Save to vault</Button>
          {!!collections?.length && (
            <Select aria-label="Save to collection" value="" onChange={(e) => void save(e.target.value)}>
              <option value="" disabled>Save to collection…</option>{collections.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          )}
          <Button onClick={() => void snapshot()}>Save as snapshot</Button>
          <Button title="Uses the chosen workspace's name and colour" onClick={() => void group()}>Group in Chrome</Button>
          <Button tone="danger" onClick={() => void close(chosen, 'selected tabs')}>Close</Button>
          <Button tone="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
        </Card>
      )}

      {duplicates.length > 0 && (
        <Card>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">Duplicates</h2>
            <div className="flex gap-2">
              <Select aria-label="Duplicate matching" value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="smart">Ignore tracking and anchors</option><option value="exact">Exact URL only</option>
              </Select>
              <Button onClick={() => void close(duplicates.flatMap((d) => d.extras).filter((t) => !t.pinned), 'extra copies (pinned tabs are kept)')}>Close extra copies</Button>
            </div>
          </div>
          <ul className="space-y-1">{duplicates.map((d) => <li key={d.key} className="flex justify-between gap-2"><span className="truncate">{d.keep.title || d.key}</span><Chip>{d.extras.length + 1} copies</Chip></li>)}</ul>
        </Card>
      )}

      {!shown.length && <Empty title="No tabs match" hint="Clear the search or the inactive filter." />}
      {sections.map((s) => (
        <Card key={s.title}>
          <h2 className="mb-2 font-semibold">{s.title}</h2>
          <ul className="divide-y divide-line">{s.list.map((t) => (
            <li key={t.id} className="flex items-center gap-3 py-1.5">
              <input type="checkbox" aria-label={`Select ${t.title}`} checked={selected.has(t.id)} onChange={() => toggle(t.id)} />
              <Favicon url={t.url} />
              <button type="button" className="min-w-0 flex-1 text-left hover:text-accent-text" onClick={() => void run(() => activate(t))}>
                <span className="block truncate" title={t.url}>{t.title || t.url}</span>
                <span className="block truncate text-xs text-muted">{domainOf(t.url)} · {ago(t.lastAccessed)}{t.discarded ? ' · unloaded' : ''}</span>
              </button>
              {t.group && <span className="rounded-full border px-2 text-xs" style={{ borderColor: COLOR_HEX[t.group.color] }}>{t.group.title || 'group'}</span>}
              <Button tone="ghost" aria-label={`${t.pinned ? 'Unpin' : 'Pin'} ${t.title}`} onClick={() => void run(() => chrome.tabs.update(t.id, { pinned: !t.pinned }))}>{t.pinned ? 'Unpin' : 'Pin'}</Button>
              <Button tone="ghost" title="Close this tab" aria-label={`Close ${t.title}`} onClick={() => void run(() => chrome.tabs.remove(t.id), 'Tab closed')}>✕</Button>
            </li>
          ))}</ul>
        </Card>
      ))}
      <RecentlyClosed />
    </div>
  );
}
