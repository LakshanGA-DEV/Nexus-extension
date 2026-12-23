import { db, touch, write } from './db';
import { newId } from './ids';
import { indexTokens, normalizeTags } from './text';
import type { Collection, Color, Resource, ResourceType, Snapshot, SnapshotTab, TabInfo, Workspace } from './types';
import { canonicalize, classify, domainOf, isWebUrl } from './url';

const clip = (s: string, n: number) => s.trim().slice(0, n);
const required = (s: string, what: string) => {
  const v = clip(s, 200);
  if (!v) throw new Error(`${what} name is required`);
  return v;
};

// ---- Workspaces ----
export type WorkspaceInput = Partial<Pick<Workspace, 'description' | 'notes' | 'icon' | 'color' | 'tags' | 'favorite' | 'pinned'>> & { name: string };

export function createWorkspace(input: WorkspaceInput): Promise<Workspace> {
  const now = Date.now();
  const w: Workspace = {
    id: newId(), name: required(input.name, 'Workspace'), description: clip(input.description ?? '', 2000),
    notes: (input.notes ?? '').slice(0, 20000), icon: input.icon ?? '🪐', color: (input.color ?? 'purple') as Color,
    tags: normalizeTags(input.tags ?? []), favorite: input.favorite ?? false, pinned: input.pinned ?? false,
    createdAt: now, updatedAt: now, archivedAt: null,
  };
  return write(async () => { await db.workspaces.add(w); await touch('workspace', w.id); return w; });
}

export function updateWorkspace(id: string, patch: Partial<Omit<Workspace, 'id' | 'createdAt'>>): Promise<void> {
  return write(async () => {
    const w = await db.workspaces.get(id);
    if (!w) throw new Error('Workspace not found');
    const next = { ...w, ...patch, updatedAt: Date.now() };
    next.name = required(next.name, 'Workspace');
    next.tags = normalizeTags(next.tags);
    await db.workspaces.put(next);
    await touch('workspace', id);
  });
}

/** Removes only the workspace. Its resources and snapshots are kept, unassigned. */
export function deleteWorkspace(id: string): Promise<void> {
  return write(async () => {
    for (const r of await db.resources.where('workspaceId').equals(id).toArray()) {
      await db.resources.update(r.id, { workspaceId: null, updatedAt: Date.now() });
      await touch('resource', r.id);
    }
    for (const s of await db.snapshots.where('workspaceId').equals(id).toArray()) {
      await db.snapshots.update(s.id, { workspaceId: null });
      await touch('snapshot', s.id);
    }
    await db.workspaces.delete(id);
    await touch('workspace', id, 'delete');
  });
}

export async function listWorkspaces(includeArchived = false): Promise<Workspace[]> {
  const all = await db.workspaces.toArray();
  return all
    .filter((w) => includeArchived || w.archivedAt === null)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || Number(b.favorite) - Number(a.favorite) || a.name.localeCompare(b.name));
}

// ---- Resources ----
export interface ResourceInput {
  url: string; title?: string; description?: string; type?: ResourceType; ogType?: string;
  notes?: string; workspaceId?: string | null; tags?: string[];
}
export type SaveResult = { status: 'created' | 'duplicate' | 'restored'; resource: Resource };

function withDerived(r: Omit<Resource, 'tokens' | 'canonicalUrl' | 'domain'>): Resource {
  return { ...r, canonicalUrl: canonicalize(r.url), domain: domainOf(r.url), tokens: indexTokens(r) };
}

/** A remembered "current workspace" may have been deleted since. */
async function knownWorkspace(id: string | null | undefined): Promise<string | null> {
  return id && (await db.workspaces.get(id)) ? id : null;
}

/** Saved resources that are not in Trash. */
export function countResources(): Promise<number> {
  return db.resources.filter((r) => r.deletedAt === null).count();
}

export function saveResource(input: ResourceInput): Promise<SaveResult> {
  if (!isWebUrl(input.url)) return Promise.reject(new Error('Only http and https pages can be saved'));
  return write(async (): Promise<SaveResult> => {
    const existing = await db.resources.where('canonicalUrl').equals(canonicalize(input.url)).first();
    if (existing) {
      if (existing.deletedAt === null) return { status: 'duplicate', resource: existing };
      // Keep what was stored and add what the user typed this time.
      const added = (input.notes ?? '').trim();
      const restored = withDerived({
        ...existing, deletedAt: null, updatedAt: Date.now(),
        notes: added && !existing.notes.includes(added) ? [existing.notes, added].filter(Boolean).join('\n\n') : existing.notes,
        tags: normalizeTags([...existing.tags, ...(input.tags ?? [])]),
        workspaceId: (await knownWorkspace(input.workspaceId)) ?? existing.workspaceId,
      });
      await db.resources.put(restored);
      await touch('resource', restored.id);
      return { status: 'restored', resource: restored };
    }
    const now = Date.now();
    const r = withDerived({
      id: newId(), url: input.url, title: clip(input.title ?? '', 500) || input.url,
      description: clip(input.description ?? '', 2000), type: input.type ?? classify(input.url, input.ogType),
      notes: (input.notes ?? '').slice(0, 20000), workspaceId: await knownWorkspace(input.workspaceId),
      tags: normalizeTags(input.tags ?? []), createdAt: now, updatedAt: now, archivedAt: null, deletedAt: null,
    });
    await db.resources.add(r);
    await touch('resource', r.id);
    return { status: 'created', resource: r };
  });
}

export function updateResource(id: string, patch: Partial<Pick<Resource, 'title' | 'url' | 'description' | 'type' | 'notes' | 'workspaceId' | 'tags' | 'archivedAt' | 'deletedAt'>>): Promise<void> {
  if (patch.url !== undefined && !isWebUrl(patch.url)) return Promise.reject(new Error('Only http and https URLs are allowed'));
  return write(async () => {
    const r = await db.resources.get(id);
    if (!r) throw new Error('Resource not found');
    const next = { ...r, ...patch, updatedAt: Date.now() };
    if (patch.url !== undefined && canonicalize(patch.url) !== r.canonicalUrl) {
      const clash = await db.resources.where('canonicalUrl').equals(canonicalize(patch.url)).first();
      if (clash) throw new Error('Another saved resource (or one in Trash) already has this address');
    }
    next.tags = normalizeTags(next.tags);
    next.title = clip(next.title, 500) || next.url;
    await db.resources.put(withDerived(next));
    await touch('resource', id);
  });
}

export const trashResource = (id: string) => updateResource(id, { deletedAt: Date.now() });
export const restoreResource = (id: string) => updateResource(id, { deletedAt: null });

/** Permanent. The UI only offers these from Trash, after a confirmation. */
export function purgeResource(id: string): Promise<void> {
  return write(async () => {
    for (const link of await db.collectionResources.where('resourceId').equals(id).toArray()) {
      await db.collectionResources.delete([link.collectionId, id]);
      await touch('collectionResource', `${link.collectionId}:${id}`, 'delete');
    }
    await db.resources.delete(id);
    await touch('resource', id, 'delete');
  });
}

export async function emptyTrash(): Promise<number> {
  const ids = (await db.resources.filter((r) => r.deletedAt !== null).primaryKeys()) as string[];
  await write(async () => { for (const id of ids) await purgeResource(id); });
  return ids.length;
}

// ---- Collections ----
export function createCollection(name: string, description = ''): Promise<Collection> {
  const now = Date.now();
  const c: Collection = { id: newId(), name: required(name, 'Collection'), description: clip(description, 2000), createdAt: now, updatedAt: now };
  return write(async () => { await db.collections.add(c); await touch('collection', c.id); return c; });
}
export function renameCollection(id: string, name: string): Promise<void> {
  return write(async () => {
    await db.collections.update(id, { name: required(name, 'Collection'), updatedAt: Date.now() });
    await touch('collection', id);
  });
}
export function deleteCollection(id: string): Promise<void> {
  return write(async () => {
    for (const l of await db.collectionResources.where('collectionId').equals(id).toArray()) {
      await db.collectionResources.delete([id, l.resourceId]);
      await touch('collectionResource', `${id}:${l.resourceId}`, 'delete');
    }
    await db.collections.delete(id);
    await touch('collection', id, 'delete');
  });
}
export function addToCollection(collectionId: string, resourceId: string): Promise<void> {
  return write(async () => {
    if (!(await db.collections.get(collectionId)) || !(await db.resources.get(resourceId))) throw new Error('Collection or resource not found');
    await db.collectionResources.put({ collectionId, resourceId, createdAt: Date.now() });
    await touch('collectionResource', `${collectionId}:${resourceId}`);
  });
}
export function removeFromCollection(collectionId: string, resourceId: string): Promise<void> {
  return write(async () => {
    await db.collectionResources.delete([collectionId, resourceId]);
    await touch('collectionResource', `${collectionId}:${resourceId}`, 'delete');
  });
}

// ---- Snapshots (tabs never change once written; only the name can) ----
export function tabsToSnapshot(tabs: TabInfo[]): { tabs: SnapshotTab[]; skipped: number } {
  const usable = tabs.filter((t) => isWebUrl(t.url) && !t.incognito);
  const windows = [...new Set(usable.map((t) => t.windowId))];
  const out = usable
    .map((t) => ({
      url: t.url, title: clip(t.title, 500) || t.url, windowIndex: windows.indexOf(t.windowId),
      position: t.index, pinned: t.pinned, group: t.group ? { ...t.group } : null,
    }))
    .sort((a, b) => a.windowIndex - b.windowIndex || a.position - b.position);
  return { tabs: out, skipped: tabs.length - usable.length };
}

export async function createSnapshot(workspaceId: string | null, name: string, source: TabInfo[]): Promise<{ snapshot: Snapshot; skipped: number }> {
  const { tabs, skipped } = tabsToSnapshot(source);
  if (!tabs.length) throw new Error('No web tabs to save (browser pages cannot be restored)');
  const snapshot: Snapshot = { id: newId(), workspaceId, name: required(name, 'Snapshot'), createdAt: Date.now(), schemaVersion: 1, tabs };
  await write(async () => { await db.snapshots.add(snapshot); await touch('snapshot', snapshot.id); });
  return { snapshot, skipped };
}

export function renameSnapshot(id: string, name: string): Promise<void> {
  return write(async () => {
    if (!(await db.snapshots.update(id, { name: required(name, 'Snapshot') }))) {
      if (!(await db.snapshots.get(id))) throw new Error('Snapshot not found');
      return;
    }
    await touch('snapshot', id);
  });
}

export function deleteSnapshot(id: string): Promise<void> {
  return write(async () => { await db.snapshots.delete(id); await touch('snapshot', id, 'delete'); });
}
