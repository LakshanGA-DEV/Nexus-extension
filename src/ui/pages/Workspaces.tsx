import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { browserPort, listTabs, openUrl } from '../../core/chrome';
import { db } from '../../core/db';
import * as repo from '../../core/repo';
import { executeRestore, planRestore } from '../../core/restore';
import { searchResources, textMatches } from '../../core/search';
import { setSettings } from '../../core/settings';
import { COLORS, type Color, type Snapshot, type Workspace } from '../../core/types';
import { canonicalize, isWebUrl } from '../../core/url';
import { go, useSettings, useTabs } from '../hooks';
import { Area, Button, Card, Chip, COLOR_HEX, Empty, Favicon, Field, Header, Input, Loading, Modal, Select, useUi } from '../kit';
import { AddLinks, LIST_LIMIT, MoreNote, ResourceRow } from './Vault';

const ICONS = ['🪐', '🧠', '💻', '🎓', '📚', '🔬', '🚀', '🛠️', '💼', '🌱', '♟️', '🎨'];

function WorkspaceForm({ workspace, onClose }: { workspace?: Workspace; onClose: () => void }) {
  const { run } = useUi();
  const [f, setF] = useState({ name: workspace?.name ?? '', description: workspace?.description ?? '', icon: workspace?.icon ?? '🪐', color: workspace?.color ?? ('purple' as Color), tags: workspace?.tags.join(', ') ?? '' });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const data = { ...f, tags: f.tags.split(',') };
      if (workspace) await repo.updateWorkspace(workspace.id, data);
      else go(`workspace/${(await repo.createWorkspace(data)).id}`);
      onClose();
    });
  };
  return (
    <Modal title={workspace ? 'Edit workspace' : 'New workspace'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Name"><Input autoFocus required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Description"><Area value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <Field label="Tags (comma separated)"><Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} /></Field>
        <div className="flex gap-3">
          <Field label="Icon"><Select value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })}>{ICONS.map((i) => <option key={i}>{i}</option>)}</Select></Field>
          <Field label="Color"><Select value={f.color} onChange={(e) => setF({ ...f, color: e.target.value as Color })}>{COLORS.map((c) => <option key={c}>{c}</option>)}</Select></Field>
        </div>
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button type="submit" tone="primary">{workspace ? 'Save' : 'Create'}</Button></div>
      </form>
    </Modal>
  );
}

function Tile({ w }: { w: Workspace }) {
  const count = useLiveQuery(() => db.resources.where('workspaceId').equals(w.id).filter((r) => r.deletedAt === null).count(), [w.id]);
  return (
    <a href={`#/workspace/${w.id}`} className="block rounded-2xl border border-line bg-panel p-4 transition hover:border-accent" style={{ borderTopColor: COLOR_HEX[w.color], borderTopWidth: 3 }}>
      <p className="text-2xl" aria-hidden>{w.icon}</p>
      <h2 className="truncate font-semibold">{w.name}</h2>
      <p className="line-clamp-2 min-h-10 text-muted">{w.description}</p>
      <p className="mt-2 flex flex-wrap gap-1"><Chip>{count ?? 0} resources</Chip>{w.pinned && <Chip>pinned</Chip>}{w.favorite && <Chip>★ favorite</Chip>}{w.archivedAt && <Chip>archived</Chip>}{w.tags.map((t) => <Chip key={t}>#{t}</Chip>)}</p>
    </a>
  );
}
const Grid = ({ list }: { list: Workspace[] }) => <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{list.map((w) => <Tile key={w.id} w={w} />)}</div>;

export function Workspaces() {
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [archived, setArchived] = useState(false);
  const all = useLiveQuery(() => repo.listWorkspaces(true), []);
  const list = all?.filter((w) => (archived ? w.archivedAt : !w.archivedAt) && (!query || textMatches(query, w.name, w.description, w.tags.join(' '))));
  return (
    <div className="space-y-4">
      <Header title="Workspaces" sub="One space per activity"><Button tone="primary" onClick={() => setCreating(true)}>New workspace</Button></Header>
      <div className="flex flex-wrap items-center gap-3">
        <Input className="max-w-xs" aria-label="Search workspaces" placeholder="Search workspaces" value={query} onChange={(e) => setQuery(e.target.value)} />
        <label className="flex items-center gap-2"><input type="checkbox" checked={archived} onChange={(e) => setArchived(e.target.checked)} />Archived</label>
      </div>
      {!list ? <Loading /> : list.length ? <Grid list={list} /> : <Empty title={query ? 'No match' : archived ? 'No archived workspaces' : 'Create your first workspace'} hint={query || archived ? undefined : 'Try "Machine Learning Research" or "College Projects".'} />}
      {creating && <WorkspaceForm onClose={() => setCreating(false)} />}
    </div>
  );
}

export function SnapshotCard({ s }: { s: Snapshot }) {
  const { run, confirm, toast } = useUi();
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const restore = async (target: 'new-window' | 'current-window') => {
    const open = (await chrome.tabs.query({})).map((t) => t.url || t.pendingUrl || '');
    // A new window is a full copy; restoring here only adds what is missing.
    const plan = planRestore(s.tabs, open, target === 'current-window');
    if (!plan.open.length) return toast('All these tabs are already open');
    if (plan.open.length > 20 && !(await confirm({ message: `Open ${plan.open.length} tabs at once?`, action: 'Open tabs' }))) return;
    setBusy(true);
    await run(async () => {
      const r = await executeRestore(browserPort, plan, target);
      toast(`Opened ${r.opened} tabs` + (plan.alreadyOpen.length ? `, ${plan.alreadyOpen.length} already open` : '') + (r.failed.length ? `, ${r.failed.length} failed` : '') + (r.groupsFailed ? `, ${r.groupsFailed} groups not restored` : ''));
    });
    setBusy(false);
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-semibold">{s.name}</h3><p className="text-xs text-muted">{new Date(s.createdAt).toLocaleString()} · {s.tabs.length} tabs</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Button tone="primary" disabled={busy} onClick={() => void restore('new-window')}>Restore all in new window</Button>
          <Button title="Skips addresses that are already open" disabled={busy} onClick={() => void restore('current-window')}>Open missing tabs here</Button>
          <Button aria-label={`Rename snapshot ${s.name}`} onClick={() => setName(s.name)}>Rename</Button>
          <Button tone="danger" aria-label={`Delete snapshot ${s.name}`} onClick={() => void confirm({ message: `Delete snapshot "${s.name}"? This cannot be undone.`, action: 'Delete snapshot' }).then((ok) => { if (ok) void run(() => repo.deleteSnapshot(s.id), 'Deleted'); })}>Delete</Button>
        </div>
      </div>
      <details className="mt-2"><summary className="text-muted">Show tabs</summary>
        <ol className="mt-2 space-y-1">{s.tabs.map((t, i) => <li key={i} className="flex items-center gap-2"><Favicon url={t.url} /><button type="button" className="truncate text-left hover:text-accent-text" onClick={() => void run(() => openUrl(t.url))}>{t.title}</button>{t.pinned && <Chip>pinned</Chip>}{t.group && <Chip>{t.group.title || 'group'}</Chip>}</li>)}</ol>
      </details>
      {name !== null && (
        <Modal title="Rename snapshot" onClose={() => setName(null)}>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); void run(async () => { await repo.renameSnapshot(s.id, name); setName(null); }, 'Renamed'); }}>
            <Field label="New name"><Input autoFocus required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <div className="flex justify-end gap-2"><Button onClick={() => setName(null)}>Cancel</Button><Button type="submit" tone="primary">Save name</Button></div>
          </form>
        </Modal>
      )}
    </Card>
  );
}
const restoreNote = 'Restoring reopens saved web addresses with order, pinning and groups. It does not restore scroll position, form input or back history.';

export function SnapshotsPage() {
  const list = useLiveQuery(() => db.snapshots.orderBy('createdAt').reverse().toArray(), []);
  return (
    <div className="space-y-3">
      <Header title="Session snapshots" sub={restoreNote} />
      <h2 className="sr-only">Saved snapshots</h2>
      {!list ? <Loading /> : list.length ? list.map((s) => <SnapshotCard key={s.id} s={s} />) : <Empty title="No snapshots yet" hint="Save one from a workspace, the tab manager or the popup." />}
    </div>
  );
}

export function WorkspaceDetail({ id }: { id: string }) {
  const { run, confirm, toast } = useUi();
  const { currentWorkspaceId } = useSettings();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [notes, setNotes] = useState<string | null>(null);
  const w = useLiveQuery(async () => (await db.workspaces.get(id)) ?? null, [id]);
  const resources = useLiveQuery(() => searchResources('', { workspaceId: id }, LIST_LIMIT + 1), [id]);
  const snapshots = useLiveQuery(() => db.snapshots.where('workspaceId').equals(id).reverse().sortBy('createdAt'), [id]);
  if (w === undefined) return <Loading />;
  if (w === null) return <Empty title="Workspace not found" />;

  const snapshot = (all: boolean) => run(async () => {
    const here = (await chrome.windows.getCurrent()).id;
    const tabs = (await listTabs()).filter((t) => all || t.windowId === here);
    const { snapshot: s, skipped } = await repo.createSnapshot(id, name.trim() || `Snapshot ${(snapshots?.length ?? 0) + 1}`, tabs);
    setName('');
    toast(`Saved ${s.tabs.length} tabs${skipped ? `, skipped ${skipped} browser pages` : ''}`);
  });
  const update = (patch: Partial<Workspace>, done?: string) => run(() => repo.updateWorkspace(id, patch), done);

  return (
    <div className="space-y-4">
      <Header title={`${w.icon} ${w.name}`} sub={w.description}>
        <Button tone="primary" title="Show only this workspace; nothing closes unless you ask" onClick={() => void run(async () => { await setSettings({ currentWorkspaceId: id }); go(`focus/${id}`); })}>Focus</Button>
        <Button title="Quick saves go to the current workspace" disabled={currentWorkspaceId === id} onClick={() => void run(() => setSettings({ currentWorkspaceId: id }), 'Now your current workspace')}>{currentWorkspaceId === id ? 'Current' : 'Set current'}</Button>
        <Button onClick={() => setEditing(true)}>Edit</Button>
        <Button aria-pressed={w.pinned} onClick={() => void update({ pinned: !w.pinned })}>{w.pinned ? 'Unpin' : 'Pin'}</Button>
        <Button aria-pressed={w.favorite} onClick={() => void update({ favorite: !w.favorite })}>{w.favorite ? '★ Favorite' : '☆ Favorite'}</Button>
        <Button onClick={() => void update({ archivedAt: w.archivedAt ? null : Date.now() }, w.archivedAt ? 'Unarchived' : 'Archived')}>{w.archivedAt ? 'Unarchive' : 'Archive'}</Button>
        <Button tone="danger" onClick={() => void confirm({ message: `Delete "${w.name}"? Its resources and snapshots are kept but unassigned.`, action: 'Delete workspace' }).then((ok) => { if (ok) void run(async () => { await repo.deleteWorkspace(id); go('workspaces'); }); })}>Delete</Button>
      </Header>
      <Card>
        <h2 className="mb-2 font-semibold">Notes</h2>
        <Area aria-label="Workspace notes" value={notes ?? w.notes} onChange={(e) => setNotes(e.target.value)} onBlur={() => { if (notes !== null && notes !== w.notes) void update({ notes }, 'Notes saved'); }} />
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Snapshots</h2>
        <div className="flex flex-wrap gap-2">
          <Input className="max-w-xs" aria-label="Snapshot name" placeholder="Snapshot name, e.g. Literature review" value={name} onChange={(e) => setName(e.target.value)} />
          <Button tone="primary" onClick={() => void snapshot(false)}>Snapshot this window</Button>
          <Button onClick={() => void snapshot(true)}>Snapshot all windows</Button>
        </div>
        <p className="mt-2 text-xs text-muted">{restoreNote}</p>
        <div className="mt-3 space-y-2">{snapshots?.map((s) => <SnapshotCard key={s.id} s={s} />)}</div>
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Resources</h2>
        <AddLinks workspaceId={id} />
        {resources?.length ? <ul className="divide-y divide-line">{resources.slice(0, LIST_LIMIT).map((r) => <ResourceRow key={r.id} r={r} />)}</ul> : <p className="mt-2 text-muted">No resources yet. Save tabs from the tab manager or popup.</p>}
        <MoreNote list={resources} />
      </Card>
      {editing && <WorkspaceForm workspace={w} onClose={() => setEditing(false)} />}
    </div>
  );
}

export function Overview() {
  const workspaces = useLiveQuery(() => repo.listWorkspaces(), []);
  const recent = useLiveQuery(() => searchResources('', {}, 6), []);
  const counts = useLiveQuery(async () => ({ resources: await repo.countResources(), snapshots: await db.snapshots.count(), collections: await db.collections.count() }), []);
  const tabs = useTabs();
  return (
    <div className="space-y-5">
      <Header title="Overview" sub="Your browser. Your knowledge. Your workspace." />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([['Open tabs', tabs?.length, 'tabs'], ['Saved resources', counts?.resources, 'vault'], ['Snapshots', counts?.snapshots, 'snapshots'], ['Collections', counts?.collections, 'collections']] as const).map(([label, n, to]) => (
          <a key={label} href={`#/${to}`} className="rounded-2xl border border-line bg-panel p-4 hover:border-accent"><p className="text-3xl font-semibold">{n ?? '…'}</p><p className="text-muted">{label}</p></a>
        ))}
      </div>
      {workspaces?.length ? <Grid list={workspaces.slice(0, 6)} /> : <Empty title="Start with a workspace" hint="Open Workspaces and create one." />}
      {!!recent?.length && <Card><h2 className="mb-1 font-semibold">Recently saved</h2><ul className="divide-y divide-line">{recent.map((r) => <ResourceRow key={r.id} r={r} />)}</ul></Card>}
    </div>
  );
}

/** A filtered view. Nothing closes unless the user asks, and what closes is snapshotted first. */
export function Focus({ id }: { id: string }) {
  const { run, confirm, toast } = useUi();
  const w = useLiveQuery(async () => (await db.workspaces.get(id)) ?? null, [id]);
  const resources = useLiveQuery(() => searchResources('', { workspaceId: id }, LIST_LIMIT + 1), [id]);
  const tabs = useTabs();
  // Every saved address counts here, not only the listed ones.
  const saved = useLiveQuery(async () => new Set((await db.resources.where('workspaceId').equals(id).filter((r) => r.deletedAt === null).toArray()).map((r) => r.canonicalUrl)), [id]);
  if (w === undefined || !resources || !tabs || !saved) return <Loading />;
  if (w === null) return <Empty title="Workspace not found" />;
  const related = tabs.filter((t) => saved.has(canonicalize(t.url)));
  const others = tabs.filter((t) => isWebUrl(t.url) && !t.pinned && !saved.has(canonicalize(t.url)));
  const setAside = async () => {
    if (!(await confirm({ message: `Save ${others.length} unrelated tabs to a snapshot, then close them? Pinned tabs stay.`, action: 'Set aside' }))) return;
    await run(async () => {
      await repo.createSnapshot(id, `Set aside · ${new Date().toLocaleString()}`, others);
      await chrome.tabs.remove(others.map((t) => t.id));
      toast('Set aside. Restore them any time from this workspace.');
    });
  };
  return (
    <div className="space-y-4">
      <Header title={`${w.icon} Focus: ${w.name}`} sub={w.notes || w.description}>
        <Button tone="primary" onClick={() => go(`workspace/${id}`)}>Exit focus</Button>
        <Button title="Saves these tabs to a snapshot first, then closes them" disabled={!others.length} onClick={() => void setAside()}>Set aside {others.length} other tabs</Button>
      </Header>
      <Card>
        <h2 className="mb-2 font-semibold">Open now</h2>
        {related.length ? <ul>{related.map((t) => <li key={t.id}><Button tone="ghost" onClick={() => void run(() => chrome.tabs.update(t.id, { active: true }))}>{t.title}</Button></li>)}</ul> : <p className="text-muted">None of this workspace's resources are open.</p>}
      </Card>
      <Card><h2 className="mb-1 font-semibold">Resources</h2><ul className="divide-y divide-line">{resources.slice(0, LIST_LIMIT).map((r) => <ResourceRow key={r.id} r={r} />)}</ul><MoreNote list={resources} /></Card>
    </div>
  );
}
