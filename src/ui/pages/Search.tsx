import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { db } from '../../core/db';
import { otherMatches, searchResources, type Filters } from '../../core/search';
import { useTabs } from '../hooks';
import { Button, Card, Chip, Empty, Favicon, Header, Input, useUi } from '../kit';
import { FilterBar, ResourceRow } from './Vault';

export function Search() {
  const { run } = useUi();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>({});
  const tabs = useTabs();
  const active = !!query.trim() || Object.values(filters).some(Boolean);
  const results = useLiveQuery(async () => {
    if (!active) return null;
    // Cursor filters: non-matching rows are never collected in memory.
    const [resources, workspaces, collections, snapshots] = await Promise.all([
      searchResources(query, filters, 50),
      db.workspaces.filter((w) => otherMatches.workspace(w, query, filters)).toArray(),
      db.collections.filter((c) => otherMatches.collection(c, query, filters)).toArray(),
      db.snapshots.filter((x) => otherMatches.snapshot(x, query, filters)).reverse().limit(30).toArray(),
    ]);
    return { resources, workspaces, collections, snapshots };
  }, [query, filters, active]);
  const tags = useLiveQuery(async () => ((await db.resources.orderBy('tags').uniqueKeys()) as string[]).slice(0, 10), []);
  const openTabs = active ? (tabs ?? []).filter((t) => otherMatches.tab(t, query, filters)) : [];
  const nothing = results && !openTabs.length && !results.resources.length && !results.workspaces.length && !results.collections.length && !results.snapshots.length;

  return (
    <div className="space-y-4">
      <Header title="Search" sub="Tabs, resources, notes, workspaces, collections and snapshots. Matches the start of words." />
      <Input autoFocus aria-label="Search everything" placeholder="Search everything" value={query} onChange={(e) => setQuery(e.target.value)} />
      <FilterBar filters={filters} onChange={setFilters} />
      {!active && <Empty title="Type to search" hint="Try a title, a domain, a tag or a word from your notes." />}
      {!active && !!tags?.length && <div className="flex flex-wrap gap-2">{tags.map((t) => <Button key={t} onClick={() => setQuery(t)}>#{t}</Button>)}</div>}
      {nothing && <Empty title="No results" hint="Try fewer words or remove a filter." />}
      {!!openTabs.length && <Card><h2 className="font-semibold">Open tabs</h2><ul>{openTabs.slice(0, 30).map((t) => <li key={t.id} className="flex items-center gap-2"><Favicon url={t.url} /><Button tone="ghost" className="truncate" onClick={() => void run(async () => { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); })}>{t.title}</Button></li>)}</ul></Card>}
      {!!results?.workspaces.length && <Card><h2 className="font-semibold">Workspaces</h2><ul>{results.workspaces.map((w) => <li key={w.id}><a className="text-accent-text underline" href={`#/workspace/${w.id}`}>{w.icon} {w.name}</a></li>)}</ul></Card>}
      {!!results?.resources.length && <Card><h2 className="font-semibold">Resources</h2><ul className="divide-y divide-line">{results.resources.map((r) => <ResourceRow key={r.id} r={r} />)}</ul></Card>}
      {!!results?.collections.length && <Card><h2 className="font-semibold">Collections</h2><ul>{results.collections.map((c) => <li key={c.id}><a className="text-accent-text underline" href="#/collections">{c.name}</a></li>)}</ul></Card>}
      {!!results?.snapshots.length && <Card><h2 className="font-semibold">Snapshots</h2><ul>{results.snapshots.map((s) => <li key={s.id}><a className="text-accent-text underline" href={s.workspaceId ? `#/workspace/${s.workspaceId}` : '#/snapshots'}>{s.name}</a> <Chip>{s.tabs.length} tabs</Chip></li>)}</ul></Card>}
    </div>
  );
}
