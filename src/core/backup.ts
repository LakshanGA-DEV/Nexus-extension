import { db, touch, write } from './db';
import { indexTokens, normalizeTags } from './text';
import { COLORS, RESOURCE_TYPES, type Collection, type CollectionResource, type Color, type Resource, type Snapshot, type SnapshotTab, type Workspace } from './types';
import { canonicalize, domainOf, isWebUrl } from './url';

export const SCHEMA_VERSION = 1;
export const MAX_BACKUP_BYTES = 50 * 1024 * 1024;

export interface BackupData {
  workspaces: Workspace[]; resources: Resource[]; collections: Collection[];
  collectionResources: CollectionResource[]; snapshots: Snapshot[];
}
export interface ParsedBackup { data: BackupData; issues: string[]; checksumOk: boolean }

async function sha256(text: string): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function readAll(): Promise<BackupData> {
  return db.transaction('r', db.tables, async () => ({
    workspaces: await db.workspaces.toArray(),
    // Tokens are derived, so they are not exported.
    resources: (await db.resources.toArray()).map((r) => ({ ...r, tokens: [] })),
    collections: await db.collections.toArray(),
    collectionResources: await db.collectionResources.toArray(),
    snapshots: await db.snapshots.toArray(),
  }));
}

export async function exportBackup(): Promise<string> {
  const data = await readAll();
  return JSON.stringify({ app: 'nexus', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), checksum: await sha256(JSON.stringify(data)), data });
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);
const optNum = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const color = (v: unknown): Color => (COLORS as readonly unknown[]).includes(v) ? (v as Color) : 'grey';
const tags = (v: unknown) => normalizeTags(Array.isArray(v) ? v.filter((t): t is string => typeof t === 'string') : []);
const validId = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-zA-Z-]{8,64}$/.test(v);

/** Every record is rebuilt field by field; unknown keys never reach the database. */
export async function parseBackup(text: string): Promise<ParsedBackup> {
  if (text.length > MAX_BACKUP_BYTES) throw new Error('Backup is larger than 50 MB');
  let root: unknown;
  try { root = JSON.parse(text); } catch { throw new Error('Not a valid JSON file'); }
  if (!isObj(root) || root.app !== 'nexus' || !isObj(root.data)) throw new Error('Not a NEXUS backup');
  if (typeof root.schemaVersion !== 'number' || root.schemaVersion < 1) throw new Error('Missing schema version');
  if (root.schemaVersion > SCHEMA_VERSION) throw new Error('Backup was made by a newer NEXUS. Update the extension first.');
  const raw = root.data;
  const issues: string[] = [];
  const checksumOk = root.checksum === (await sha256(JSON.stringify(raw)));
  if (!checksumOk) issues.push('Checksum mismatch: the file was edited or damaged after export.');

  function table<T>(name: keyof BackupData, build: (o: Obj) => T | null, key: (t: T) => string): T[] {
    const list = raw[name];
    if (!Array.isArray(list)) throw new Error(`Backup is missing the "${name}" list`);
    const out = new Map<string, T>();
    let bad = 0, dup = 0;
    for (const item of list) {
      const rec = isObj(item) ? build(item) : null;
      if (!rec) bad++;
      else if (out.has(key(rec))) dup++;
      else out.set(key(rec), rec);
    }
    if (bad) issues.push(`${bad} invalid ${name} record(s) skipped.`);
    if (dup) issues.push(`${dup} repeated ${name} record(s) skipped.`);
    return [...out.values()];
  }

  const workspaces = table<Workspace>('workspaces', (o) => validId(o.id) && str(o.name, 200).trim() ? {
    id: o.id, name: str(o.name, 200), description: str(o.description, 2000), notes: str(o.notes, 20000),
    icon: str(o.icon, 8) || '🪐', color: color(o.color), tags: tags(o.tags), favorite: o.favorite === true, pinned: o.pinned === true,
    createdAt: num(o.createdAt), updatedAt: num(o.updatedAt), archivedAt: optNum(o.archivedAt),
  } : null, (w) => w.id);
  const wsIds = new Set(workspaces.map((w) => w.id));
  const wsRef = (v: unknown) => (validId(v) && wsIds.has(v) ? v : null);

  const resources = table<Resource>('resources', (o) => {
    if (!validId(o.id) || !isWebUrl(o.url)) return null;
    const base = {
      id: o.id, url: o.url, title: str(o.title, 500) || o.url, description: str(o.description, 2000),
      type: RESOURCE_TYPES.includes(o.type as Resource['type']) ? (o.type as Resource['type']) : 'bookmark' as const,
      notes: str(o.notes, 20000), workspaceId: wsRef(o.workspaceId), tags: tags(o.tags),
      createdAt: num(o.createdAt), updatedAt: num(o.updatedAt), archivedAt: optNum(o.archivedAt), deletedAt: optNum(o.deletedAt),
    };
    return { ...base, canonicalUrl: canonicalize(base.url), domain: domainOf(base.url), tokens: [] };
  }, (r) => r.id);

  const collections = table<Collection>('collections', (o) => validId(o.id) && str(o.name, 200).trim() ? {
    id: o.id, name: str(o.name, 200), description: str(o.description, 2000), createdAt: num(o.createdAt), updatedAt: num(o.updatedAt),
  } : null, (c) => c.id);
  const colIds = new Set(collections.map((c) => c.id));
  const resIds = new Set(resources.map((r) => r.id));
  const collectionResources = table<CollectionResource>('collectionResources', (o) =>
    validId(o.collectionId) && validId(o.resourceId) && colIds.has(o.collectionId) && resIds.has(o.resourceId)
      ? { collectionId: o.collectionId, resourceId: o.resourceId, createdAt: num(o.createdAt) } : null,
    (l) => `${l.collectionId}:${l.resourceId}`);

  let badTabs = 0;
  const snapshots = table<Snapshot>('snapshots', (o) => {
    if (!validId(o.id) || !Array.isArray(o.tabs)) return null;
    const list: SnapshotTab[] = [];
    for (const t of o.tabs) {
      if (!isObj(t) || !isWebUrl(t.url)) { badTabs++; continue; }
      const g = isObj(t.group) ? { key: num(t.group.key), title: str(t.group.title, 200), color: color(t.group.color), collapsed: t.group.collapsed === true } : null;
      list.push({ url: t.url, title: str(t.title, 500) || t.url, windowIndex: num(t.windowIndex), position: num(t.position), pinned: t.pinned === true, group: g });
    }
    return { id: o.id, workspaceId: wsRef(o.workspaceId), name: str(o.name, 200) || 'Imported snapshot', createdAt: num(o.createdAt), schemaVersion: 1, tabs: list };
  }, (s) => s.id);
  if (badTabs) issues.push(`${badTabs} snapshot tab(s) with unsafe or invalid URLs removed.`);

  return { data: { workspaces, resources, collections, collectionResources, snapshots }, issues, checksumOk };
}

export interface Preview { added: number; identical: number; conflicts: number; sameUrl: number }
type Named = 'workspaces' | 'resources' | 'collections' | 'snapshots';
const NAMED: Named[] = ['workspaces', 'collections', 'resources', 'snapshots'];
const ENTITY = { workspaces: 'workspace', resources: 'resource', collections: 'collection', snapshots: 'snapshot' } as const;

const comparable = (o: object) => JSON.stringify(Object.entries(o).filter(([k]) => k !== 'tokens').sort(([a], [b]) => a.localeCompare(b)));

export async function previewImport(data: BackupData): Promise<Preview> {
  const p: Preview = { added: 0, identical: 0, conflicts: 0, sameUrl: 0 };
  for (const name of NAMED) {
    const found = await db.table(name).bulkGet(data[name].map((r) => r.id));
    for (const [i, rec] of data[name].entries()) {
      const local = found[i] as object | undefined;
      if (local) { if (comparable(local) === comparable(rec)) p.identical++; else p.conflicts++; continue; }
      if (name === 'resources' && (await db.resources.where('canonicalUrl').equals((rec as Resource).canonicalUrl).count())) p.sameUrl++;
      else p.added++;
    }
  }
  return p;
}

export interface ImportOptions { mode: 'merge' | 'replace'; onConflict: 'keep-local' | 'use-imported' }

/** Runs in one transaction: any failure leaves the database exactly as it was. */
export async function applyImport(data: BackupData, opts: ImportOptions): Promise<{ written: number }> {
  return write(async () => {
    let written = 0;
    if (opts.mode === 'replace') {
      for (const name of NAMED) for (const id of await db.table(name).toCollection().primaryKeys()) await touch(ENTITY[name], id as string, 'delete');
      for (const t of [db.workspaces, db.resources, db.collections, db.collectionResources, db.snapshots]) await t.clear();
    }
    const remap = new Map<string, string>(); // imported resource id -> existing id with the same URL
    for (const name of NAMED) {
      for (const rec of data[name]) {
        let next: { id: string } = rec;
        const local = await db.table(name).get(rec.id);
        if (local && (comparable(local) === comparable(rec) || opts.onConflict === 'keep-local')) continue;
        if (name === 'resources') {
          const r = rec as Resource;
          if (!local && opts.mode === 'merge') {
            const twin = await db.resources.where('canonicalUrl').equals(r.canonicalUrl).first();
            if (twin) {
              remap.set(r.id, twin.id);
              // Never lose imported notes or tags.
              const notes = r.notes && !twin.notes.includes(r.notes) ? [twin.notes, r.notes].filter(Boolean).join('\n\n') : twin.notes;
              // An active imported page must not end up hidden in Trash.
              const deletedAt = r.deletedAt === null ? null : twin.deletedAt;
              const merged = { ...twin, deletedAt, notes, tags: normalizeTags([...twin.tags, ...r.tags]) };
              if (comparable(merged) !== comparable(twin)) {
                await db.resources.put({ ...merged, updatedAt: Date.now(), tokens: indexTokens(merged) });
                await touch('resource', twin.id);
                written++;
              }
              continue;
            }
          }
          next = { ...r, tokens: indexTokens(r) } as Resource;
        }
        await db.table(name).put(next);
        await touch(ENTITY[name], next.id);
        written++;
      }
    }
    for (const l of data.collectionResources) {
      const resourceId = remap.get(l.resourceId) ?? l.resourceId;
      await db.collectionResources.put({ ...l, resourceId });
      await touch('collectionResource', `${l.collectionId}:${resourceId}`);
    }
    return { written };
  });
}
