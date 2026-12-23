import { useLiveQuery } from 'dexie-react-hooks';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { captureTab, listTabs } from '../core/chrome';
import { createSnapshot, listWorkspaces, updateResource } from '../core/repo';
import { db } from '../core/db';
import { setSettings } from '../core/settings';
import { findDuplicates } from '../core/tabs';
import { normalizeTags } from '../core/text';
import type { Resource } from '../core/types';
import { canonicalize, isWebUrl } from '../core/url';
import { useSettings, useTheme } from '../ui/hooks';
import { Button, ErrorBoundary, Favicon, Field, Input, Select, UiProvider, useUi } from '../ui/kit';
import '../ui/styles.css';

function Popup() {
  const settings = useSettings();
  useTheme(settings.theme);
  const { run, toast } = useUi();
  const [tab, setTab] = useState<chrome.tabs.Tab>();
  const [dupes, setDupes] = useState(0);
  const [tags, setTags] = useState('');
  const [note, setNote] = useState('');
  const workspaces = useLiveQuery(() => listWorkspaces(), []);
  const saved = useLiveQuery(async (): Promise<Resource | null> => {
    if (!tab?.url) return null;
    return (await db.resources.where('canonicalUrl').equals(canonicalize(tab.url)).filter((r) => r.deletedAt === null).first()) ?? null;
  }, [tab?.url]);

  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true }).then(([t]) => setTab(t));
    void listTabs().then((t) => setDupes(findDuplicates(t).reduce((n, g) => n + g.extras.length, 0)));
  }, []);

  const open = (path = 'overview') => run(() => chrome.tabs.create({ url: chrome.runtime.getURL(`dashboard.html#/${path}`) }));
  const saveable = isWebUrl(tab?.url);
  const current = workspaces?.find((w) => w.id === settings.currentWorkspaceId);

  const save = () => run(async () => {
    const result = await captureTab(tab!, { workspaceId: current?.id ?? null, tags: normalizeTags(tags), notes: note });
    if (result.status === 'duplicate') return toast('Already saved. Use "Update saved copy" to add your changes.');
    setTags(''); setNote('');
    toast(result.status === 'restored' ? 'Restored from Trash ✓' : 'Saved ✓');
  });
  const update = () => run(async () => {
    const r = saved!;
    await updateResource(r.id, {
      tags: [...r.tags, ...normalizeTags(tags)],
      notes: [r.notes, note].filter(Boolean).join('\n\n'), workspaceId: current?.id ?? r.workspaceId,
    });
    setTags(''); setNote('');
  }, 'Saved copy updated ✓');

  return (
    <main className="orbit space-y-3 p-4">
      <header className="flex items-center justify-between">
        <h1 className="text-lg font-bold tracking-widest"><span className="text-accent-text">NEX</span><span className="text-cyan">US</span></h1>
        <Button tone="ghost" onClick={() => void open()}>Open dashboard ↗</Button>
      </header>
      <Field label="Current workspace">
        <Select className="w-full" value={current?.id ?? ''} onChange={(e) => void run(() => setSettings({ currentWorkspaceId: e.target.value || null }))}>
          <option value="">None</option>
          {workspaces?.map((w) => <option key={w.id} value={w.id}>{w.icon} {w.name}</option>)}
        </Select>
      </Field>
      <section className="rounded-xl border border-line bg-panel p-3" aria-label="Current tab">
        <div className="flex items-center gap-2">
          {tab?.url && <Favicon url={tab.url} />}
          <p className="truncate font-medium">{tab?.title || 'Current tab'}</p>
        </div>
        <p className="truncate text-xs text-muted">{tab?.url}</p>
        {saved && <p className="mt-1 text-xs text-cyan">✓ In your vault</p>}
        {tab && !saveable && <p className="mt-1 text-xs text-muted">Browser and extension pages can't be saved.</p>}
      </section>
      <Input aria-label="Tags" placeholder="Tags, comma separated" value={tags} onChange={(e) => setTags(e.target.value)} />
      <Input aria-label="Note" placeholder="Add a note" value={note} onChange={(e) => setNote(e.target.value)} />
      <Button tone="primary" className="w-full" disabled={!saveable} onClick={() => void (saved ? update() : save())}>
        {saved ? 'Update saved copy' : 'Quick save'}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={!tab} onClick={() => void run(async () => setTab(await chrome.tabs.update(tab!.id!, { pinned: !tab!.pinned })))}>{tab?.pinned ? 'Unpin tab' : 'Pin tab'}</Button>
        <Button onClick={() => void run(async () => {
          const windowId = tab!.windowId;
          const { snapshot, skipped } = await createSnapshot(current?.id ?? null, `${current?.name ?? 'Window'} · ${new Date().toLocaleString()}`, (await listTabs()).filter((t) => t.windowId === windowId));
          toast(`Snapshot of ${snapshot.tabs.length} tabs saved${skipped ? `, ${skipped} skipped` : ''} ✓`);
        })}>Snapshot window</Button>
      </div>
      <Button tone="ghost" className="w-full" onClick={() => void open('tabs')}>{dupes ? `Review ${dupes} duplicate tab${dupes > 1 ? 's' : ''}` : 'Manage tabs'}</Button>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><ErrorBoundary><UiProvider><Popup /></UiProvider></ErrorBoundary></StrictMode>);
