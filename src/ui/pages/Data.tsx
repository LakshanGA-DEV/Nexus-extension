import { useState } from 'react';
import { applyImport, exportBackup, MAX_BACKUP_BYTES, parseBackup, previewImport, type ImportOptions, type ParsedBackup, type Preview } from '../../core/backup';
import { setSettings, type Settings } from '../../core/settings';
import { useSettings } from '../hooks';
import { Button, Card, Field, Header, Input, Select, useUi } from '../kit';

async function download(prefix = 'nexus-backup') {
  const url = URL.createObjectURL(new Blob([await exportBackup()], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${prefix}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function Backup() {
  const { run, confirm, toast } = useUi();
  const [pending, setPending] = useState<{ parsed: ParsedBackup; preview: Preview; file: string }>();
  const [opts, setOpts] = useState<ImportOptions>({ mode: 'merge', onConflict: 'keep-local' });
  const load = (file: File | undefined) => run(async () => {
    setPending(undefined);
    if (!file) return;
    if (file.size > MAX_BACKUP_BYTES) throw new Error('Backup is larger than 50 MB');
    const parsed = await parseBackup(await file.text());
    setPending({ parsed, preview: await previewImport(parsed.data), file: file.name });
  });
  const apply = async () => {
    if (opts.mode === 'replace') {
      if (!(await confirm({ message: 'Replace deletes everything currently in NEXUS before importing. A safety backup of your current data downloads first.', action: 'Replace my data', typeToConfirm: 'REPLACE' }))) return;
    }
    await run(async () => {
      // If the safety backup fails, this throws and nothing is replaced.
      if (opts.mode === 'replace') await download('nexus-before-replace');
      const { written } = await applyImport(pending!.parsed.data, opts);
      setPending(undefined);
      toast(`Import complete: ${written} records written`);
    });
  };
  const d = pending?.parsed.data;
  return (
    <div className="space-y-4">
      <Header title="Backup & restore" sub="Your data as one JSON file. It is not encrypted, so store it somewhere private." />
      <Card><h2 className="mb-2 font-semibold">Export</h2><Button tone="primary" onClick={() => void run(() => download(), 'Backup downloaded')}>Export backup</Button></Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">Import</h2>
        <Field label="Choose a NEXUS backup file"><input type="file" accept="application/json,.json" onChange={(e) => { void load(e.target.files?.[0]); e.target.value = ''; }} /></Field>
        {pending && d && (
          <div className="space-y-3" data-testid="preview">
            <p><strong>{pending.file}</strong>: {d.workspaces.length} workspaces, {d.resources.length} resources, {d.collections.length} collections, {d.snapshots.length} snapshots.</p>
            <p>{pending.preview.added} new · {pending.preview.identical} identical · {pending.preview.conflicts} differ from yours · {pending.preview.sameUrl} same page already saved</p>
            {pending.parsed.issues.map((i) => <p key={i} className="text-danger">⚠ {i}</p>)}
            <div className="flex flex-wrap gap-3">
              <Field label="Mode"><Select value={opts.mode} onChange={(e) => setOpts({ ...opts, mode: e.target.value as ImportOptions['mode'] })}><option value="merge">Merge (recommended)</option><option value="replace">Replace everything</option></Select></Field>
              {opts.mode === 'merge' && <Field label="When a record differs"><Select value={opts.onConflict} onChange={(e) => setOpts({ ...opts, onConflict: e.target.value as ImportOptions['onConflict'] })}><option value="keep-local">Keep mine</option><option value="use-imported">Use the imported one</option></Select></Field>}
            </div>
            <div className="flex gap-2"><Button tone="primary" onClick={() => void apply()}>Import</Button><Button onClick={() => setPending(undefined)}>Cancel</Button></div>
          </div>
        )}
      </Card>
    </div>
  );
}

export function SettingsPage() {
  const s = useSettings();
  const { run } = useUi();
  const save = (p: Partial<Settings>) => void run(() => setSettings(p), 'Saved');
  return (
    <div className="max-w-2xl space-y-4">
      <Header title="Settings" />
      <Card className="space-y-3">
        <Field label="Theme"><Select value={s.theme} onChange={(e) => save({ theme: e.target.value as Settings['theme'] })}><option value="system">System</option><option value="dark">Dark</option><option value="light">Light</option></Select></Field>
        <Field label="A tab is inactive after (days)"><Input type="number" min={1} max={365} key={s.inactiveDays} defaultValue={s.inactiveDays} onBlur={(e) => { const n = Number(e.target.value); if (n >= 1 && n <= 365) save({ inactiveDays: Math.round(n) }); }} /></Field>
      </Card>
      <Card><h2 className="font-semibold">Keyboard shortcuts</h2><p className="text-muted">Suggested: Ctrl/⌘+Shift+K opens NEXUS, Alt+Shift+S saves the page, / searches on this dashboard. Chrome may leave a shortcut unassigned if it is taken; change them at chrome://extensions/shortcuts.</p></Card>
      <Card><h2 className="font-semibold">Privacy</h2><p className="text-muted">Data stays in this Chrome profile. NEXUS has no server, analytics or AI service, and its pages are blocked from making network connections. Local data is not encrypted.</p></Card>
      <Card><h2 className="font-semibold">Synchronization and account</h2><p className="text-muted">Not implemented. Cloud sync and accounts are a future, opt-in capability; nothing is uploaded today. Use Backup &amp; restore to move data between computers.</p></Card>
    </div>
  );
}
