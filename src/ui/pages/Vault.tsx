import { useLiveQuery } from 'dexie-react-hooks';
import { useState, type FormEvent } from 'react';
import { openUrl } from '../../core/chrome';
import { db } from '../../core/db';
import * as repo from '../../core/repo';
import { searchResources, type Filters } from '../../core/search';
import { RESOURCE_TYPES, type Resource, type ResourceType } from '../../core/types';
import { isWebUrl } from '../../core/url';
import { Area, Button, Card, Chip, Empty, Favicon, Field, Header, Input, Loading, Modal, Select, useUi } from '../kit';

export function ResourceEditor({ resource, onClose }: { resource: Resource; onClose: () => void }) {
  const { run } = useUi();
  const workspaces = useLiveQuery(() => repo.listWorkspaces(true), []);
  const collections = useLiveQuery(() => db.collections.orderBy('name').toArray(), []);
  const member = useLiveQuery(async () => new Set((await db.collectionResources.where('resourceId').equals(resource.id).toArray()).map((l) => l.collectionId)), [resource.id]);
  const [form, setForm] = useState({ title: resource.title, url: resource.url, description: resource.description, type: resource.type, notes: resource.notes, tags: resource.tags.join(', '), workspaceId: resource.workspaceId ?? '' });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      await repo.updateResource(resource.id, { ...form, type: form.type as ResourceType, tags: form.tags.split(','), workspaceId: form.workspaceId || null });
      onClose();
    }, 'Saved');
  };
  return (
    <Modal title="Edit resource" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Title"><Input value={form.title} onChange={set('title')} /></Field>
        <Field label="URL"><Input type="url" required value={form.url} onChange={set('url')} /></Field>
        <Field label="Description"><Area value={form.description} onChange={set('description')} /></Field>
        <Field label="Personal notes"><Area value={form.notes} onChange={set('notes')} /></Field>
        <Field label="Tags (comma separated)"><Input value={form.tags} onChange={set('tags')} /></Field>
        <div className="flex flex-wrap gap-3">
          <Field label="Type"><Select value={form.type} onChange={set('type')}>{RESOURCE_TYPES.map((t) => <option key={t}>{t}</option>)}</Select></Field>
          <Field label="Workspace"><Select value={form.workspaceId} onChange={set('workspaceId')}><option value="">None</option>{workspaces?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select></Field>
        </div>
        {!!collections?.length && (
          <fieldset><legend className="text-muted">Collections</legend>{collections.map((c) => (
            <label key={c.id} className="mr-4 inline-flex items-center gap-1">
              <input type="checkbox" checked={member?.has(c.id) ?? false} onChange={(e) => void run(() => (e.target.checked ? repo.addToCollection : repo.removeFromCollection)(c.id, resource.id))} />{c.name}
            </label>
          ))}</fieldset>
        )}
        <p className="text-xs text-muted">Saved {new Date(resource.createdAt).toLocaleString()} · updated {new Date(resource.updatedAt).toLocaleString()}</p>
        <div className="flex justify-end gap-2"><Button onClick={onClose}>Cancel</Button><Button tone="primary" type="submit">Save changes</Button></div>
      </form>
    </Modal>
  );
}

export const LIST_LIMIT = 500;
/** Lists fetch one extra item, so a cut-off list says so. */
export const MoreNote = ({ list }: { list: Resource[] | undefined }) =>
  (list?.length ?? 0) > LIST_LIMIT ? <p className="mt-2 text-muted">Showing the newest {LIST_LIMIT}. Use the Resource vault and its filters to see the rest.</p> : null;

export function ResourceRow({ r, selected, onSelect, extra }: { r: Resource; selected?: boolean; onSelect?: () => void; extra?: React.ReactNode }) {
  const { run, confirm } = useUi();
  const [editing, setEditing] = useState(false);
  return (
    <li className="flex flex-wrap items-start gap-3 py-2 sm:flex-nowrap">
      {onSelect && <input type="checkbox" className="mt-1" aria-label={`Select ${r.title}`} checked={selected} onChange={onSelect} />}
      <span className="mt-1"><Favicon url={r.url} /></span>
      <div className="min-w-0 flex-1 basis-52">
        <button type="button" title={r.url} className="block max-w-full truncate text-left font-medium hover:text-accent-text" onClick={() => void run(() => openUrl(r.url))}>{r.title}</button>
        <p className="truncate text-xs text-muted">{r.domain}{r.description ? ` · ${r.description}` : ''}</p>
        {r.notes && <p className="line-clamp-2 text-xs">📝 {r.notes}</p>}
        <p className="mt-1 flex flex-wrap gap-1"><Chip>{r.type}</Chip>{r.tags.map((t) => <Chip key={t}>#{t}</Chip>)}</p>
      </div>
      <div className="ml-auto flex flex-wrap justify-end gap-1">
        {r.deletedAt === null ? <>
          <Button tone="ghost" aria-label={`Edit ${r.title}`} onClick={() => setEditing(true)}>Edit</Button>
          <Button tone="ghost" onClick={() => void run(() => repo.updateResource(r.id, { archivedAt: r.archivedAt ? null : Date.now() }))}>{r.archivedAt ? 'Unarchive' : 'Archive'}</Button>
          <Button tone="ghost" aria-label={`Delete ${r.title}`} onClick={() => void run(() => repo.trashResource(r.id), 'Moved to Trash')}>Delete</Button>
        </> : <>
          <Button onClick={() => void run(() => repo.restoreResource(r.id), 'Restored')}>Restore</Button>
          <Button tone="danger" onClick={() => void confirm({ message: `Permanently delete "${r.title}"? This cannot be undone.`, action: 'Delete forever' }).then((ok) => { if (ok) void run(() => repo.purgeResource(r.id), 'Deleted'); })}>Delete forever</Button>
        </>}
        {extra}
      </div>
      {editing && <ResourceEditor resource={r} onClose={() => setEditing(false)} />}
    </li>
  );
}

export function AddLinks({ workspaceId }: { workspaceId: string | null }) {
  const { run, toast } = useUi();
  const [text, setText] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const lines = text.split(/\s+/).filter(Boolean);
      const bad = lines.filter((l) => !isWebUrl(l));
      let created = 0, known = 0;
      for (const url of lines.filter(isWebUrl)) (await repo.saveResource({ url, workspaceId })).status === 'duplicate' ? known++ : created++;
      setText(bad.join('\n'));
      toast(`${created} added, ${known} already saved${bad.length ? `, ${bad.length} not valid web links` : ''}`);
    });
  };
  return (
    <details>
      <summary className="text-accent-text">Add links</summary>
      <form onSubmit={submit} className="mt-2 space-y-2">
        <Area aria-label="Links to add" placeholder="One http(s) link per line" value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" tone="primary">Add to vault</Button>
      </form>
    </details>
  );
}

export function FilterBar({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const workspaces = useLiveQuery(() => repo.listWorkspaces(true), []);
  const collections = useLiveQuery(() => db.collections.orderBy('name').toArray(), []);
  const [days, setDays] = useState('');
  const patch = (p: Partial<Filters>) => onChange({ ...filters, ...p });
  return (
    <div className="flex flex-wrap gap-2">
      <Select aria-label="Type" value={filters.type ?? ''} onChange={(e) => patch({ type: (e.target.value || undefined) as ResourceType | undefined })}><option value="">All types</option>{RESOURCE_TYPES.map((t) => <option key={t}>{t}</option>)}</Select>
      <Select aria-label="Workspace filter" value={filters.workspaceId ?? ''} onChange={(e) => patch({ workspaceId: e.target.value || undefined })}><option value="">All workspaces</option>{workspaces?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}</Select>
      <Select aria-label="Collection filter" value={filters.collectionId ?? ''} onChange={(e) => patch({ collectionId: e.target.value || undefined })}><option value="">All collections</option>{collections?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
      <Select aria-label="Date saved" value={days} onChange={(e) => { setDays(e.target.value); patch({ since: e.target.value ? Date.now() - Number(e.target.value) * 86_400_000 : undefined }); }}><option value="">Any date</option><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option></Select>
      <Input className="max-w-40" aria-label="Domain filter" placeholder="Domain" value={filters.domain ?? ''} onChange={(e) => patch({ domain: e.target.value || undefined })} />
    </div>
  );
}

export function Vault() {
  const { run, confirm, toast } = useUi();
  const [query, setQuery] = useState('');
  const [filters, setFilters] = useState<Filters>({ view: 'active' });
  const [limit, setLimit] = useState(50);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const list = useLiveQuery(() => searchResources(query, filters, limit + 1), [query, filters, limit]);
  const workspaces = useLiveQuery(() => repo.listWorkspaces(), []);
  const collections = useLiveQuery(() => db.collections.orderBy('name').toArray(), []);
  const shown = list?.slice(0, limit);
  const ids = [...selected];
  const bulk = (fn: (id: string) => Promise<unknown>, done: string) => run(async () => { for (const id of ids) await fn(id); setSelected(new Set()); }, done);

  return (
    <div className="space-y-4">
      <Header title="Resource vault" sub="Everything you've saved">
        {(['active', 'archived', 'trash'] as const).map((v) => <Button key={v} tone={filters.view === v ? 'primary' : 'plain'} aria-pressed={filters.view === v} onClick={() => { setFilters({ ...filters, view: v }); setSelected(new Set()); }}>{v[0]!.toUpperCase() + v.slice(1)}</Button>)}
      </Header>
      <Input aria-label="Search vault" placeholder="Search title, URL, tags, description, notes" value={query} onChange={(e) => setQuery(e.target.value)} />
      <FilterBar filters={filters} onChange={setFilters} />
      <AddLinks workspaceId={filters.workspaceId ?? null} />
      {ids.length > 0 && filters.view !== 'trash' && (
        <Card className="flex flex-wrap items-center gap-2 border-accent">
          <strong>{ids.length} selected</strong>
          <Select aria-label="Move to workspace" value="" onChange={(e) => void bulk((id) => repo.updateResource(id, { workspaceId: e.target.value === 'none' ? null : e.target.value }), 'Moved')}>
            <option value="" disabled>Move to workspace…</option><option value="none">No workspace</option>{workspaces?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
          <Select aria-label="Add to collection" value="" onChange={(e) => void bulk((id) => repo.addToCollection(e.target.value, id), 'Added to collection')}>
            <option value="" disabled>Add to collection…</option>{collections?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </Select>
          <Button tone="danger" onClick={() => void confirm({ message: `Move ${ids.length} resources to Trash?`, action: 'Move to Trash' }).then((ok) => { if (ok) void bulk(repo.trashResource, 'Moved to Trash'); })}>Delete</Button>
        </Card>
      )}
      {filters.view === 'trash' && !!shown?.length && (
        <Button tone="danger" onClick={() => void confirm({ message: 'Permanently delete everything in Trash, including items hidden by the current search or filters? This cannot be undone.', action: 'Empty Trash' }).then((ok) => { if (ok) void run(async () => toast(`Deleted ${await repo.emptyTrash()} resources`)); })}>Empty Trash…</Button>
      )}
      {!shown ? <Loading /> : !shown.length ? <Empty title="Nothing here yet" hint="Use Quick save in the popup, press Alt+Shift+S, or add links above." /> : (
        <Card><ul className="divide-y divide-line">{shown.map((r) => <ResourceRow key={r.id} r={r} selected={selected.has(r.id)} onSelect={() => setSelected((s) => { const n = new Set(s); if (!n.delete(r.id)) n.add(r.id); return n; })} />)}</ul></Card>
      )}
      {(list?.length ?? 0) > limit && <Button onClick={() => setLimit((l) => l + 50)}>Load more</Button>}
    </div>
  );
}

export function Collections() {
  const { run, confirm } = useUi();
  const [name, setName] = useState('');
  const [open, setOpen] = useState<string>();
  const [rename, setRename] = useState('');
  const collections = useLiveQuery(() => db.collections.orderBy('name').toArray(), []);
  const current = collections?.find((c) => c.id === open);
  const items = useLiveQuery(() => (open ? searchResources('', { collectionId: open }, LIST_LIMIT + 1) : Promise.resolve([])), [open]);
  return (
    <div className="space-y-4">
      <Header title="Collections" sub="Group resources across workspaces" />
      <form className="flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); void run(async () => { const c = await repo.createCollection(name); setName(''); setOpen(c.id); setRename(c.name); }); }}>
        <Input aria-label="New collection name" placeholder="New collection name" value={name} onChange={(e) => setName(e.target.value)} />
        <Button type="submit" tone="primary">Create collection</Button>
      </form>
      {!collections ? <Loading /> : !collections.length ? <Empty title="No collections yet" /> : (
        <div className="flex flex-wrap gap-2">{collections.map((c) => <Button key={c.id} tone={c.id === open ? 'primary' : 'plain'} onClick={() => { setOpen(c.id); setRename(c.name); }}>{c.name}</Button>)}</div>
      )}
      {current && (
        <Card>
          <form className="mb-3 flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run(() => repo.renameCollection(current.id, rename), 'Renamed'); }}>
            <Input className="max-w-xs" aria-label="Collection name" value={rename} onChange={(e) => setRename(e.target.value)} />
            <Button type="submit">Rename</Button>
            <Button tone="danger" onClick={() => void confirm({ message: `Delete the collection "${current.name}"? Its resources stay in the vault.`, action: 'Delete collection' }).then((ok) => { if (ok) void run(() => repo.deleteCollection(current.id), 'Deleted'); })}>Delete</Button>
          </form>
          {items?.length ? (
            <ul className="divide-y divide-line">{items.slice(0, LIST_LIMIT).map((r) => <ResourceRow key={r.id} r={r} extra={<Button tone="ghost" onClick={() => void run(() => repo.removeFromCollection(current.id, r.id))}>Remove</Button>} />)}</ul>
          ) : <Empty title="Empty collection" hint="Add resources from the vault: select them, then Add to collection." />}
          <MoreNote list={items} />
        </Card>
      )}
    </div>
  );
}
