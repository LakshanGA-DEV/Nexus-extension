import { db } from './db';
import { tokenize } from './text';
import type { Collection, Resource, ResourceType, Snapshot, TabInfo, Workspace } from './types';
import { domainOf } from './url';

export interface Filters {
  type?: ResourceType; workspaceId?: string; collectionId?: string; domain?: string;
  since?: number; view?: 'active' | 'archived' | 'trash';
}

export function matches(r: Resource, f: Filters): boolean {
  const view = f.view ?? 'active';
  if (view === 'trash' ? r.deletedAt === null : r.deletedAt !== null) return false;
  if (view === 'active' && r.archivedAt !== null) return false;
  if (view === 'archived' && r.archivedAt === null) return false;
  if (f.type && r.type !== f.type) return false;
  if (f.workspaceId && r.workspaceId !== f.workspaceId) return false;
  if (f.domain && !r.domain.includes(f.domain.toLowerCase())) return false;
  if (f.since && r.createdAt < f.since) return false;
  return true;
}

/**
 * Word-prefix search over the multi-entry token index. Only primary keys are read
 * for matching; records are then loaded newest-first in chunks until `limit` is met.
 */
export async function searchResources(query: string, filters: Filters = {}, limit = 50): Promise<Resource[]> {
  const terms = tokenize(query).slice(0, 8);
  let ids: Set<string> | null = null;
  for (const term of terms) {
    const keys: Set<string> = new Set((await db.resources.where('tokens').startsWith(term).primaryKeys()) as string[]);
    const previous: string[] | null = ids ? [...(ids as Set<string>)] : null;
    ids = previous ? new Set(previous.filter((k) => keys.has(k))) : keys;
    if (!ids.size) return [];
  }
  if (filters.collectionId) {
    const members = new Set((await db.collectionResources.where('collectionId').equals(filters.collectionId).toArray()).map((l) => l.resourceId));
    const base: string[] = [...(ids ?? members)];
    ids = new Set(base.filter((k) => members.has(k)));
  }
  if (!ids && filters.workspaceId) ids = new Set((await db.resources.where('workspaceId').equals(filters.workspaceId).primaryKeys()) as string[]);

  if (!ids) {
    // UUIDv7 keys: reverse primary order is newest first.
    return db.resources.orderBy('id').reverse().filter((r) => matches(r, filters)).limit(limit).toArray();
  }
  const ordered = [...ids].sort().reverse();
  const out: Resource[] = [];
  for (let i = 0; i < ordered.length && out.length < limit; i += 200) {
    for (const r of await db.resources.bulkGet(ordered.slice(i, i + 200))) {
      if (r && matches(r, filters)) out.push(r);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/** Small-table matching: every query term must prefix some word of the text. */
export function textMatches(query: string, ...parts: string[]): boolean {
  const words = tokenize(...parts);
  return tokenize(query).every((t) => words.some((w) => w.startsWith(t)));
}

/**
 * Everything except resources. A filter that cannot apply to a kind of item hides that kind,
 * so results never include something the filter was meant to exclude.
 */
export const otherMatches = {
  tab: (t: TabInfo, q: string, f: Filters) =>
    !f.type && !f.workspaceId && !f.collectionId && !f.since && inDomain(f, t.url) && textMatches(q, t.title, t.url),
  workspace: (w: Workspace, q: string, f: Filters) =>
    !f.type && !f.collectionId && !f.domain && (!f.workspaceId || w.id === f.workspaceId) && since(f, w.createdAt) && textMatches(q, w.name, w.description, w.notes, w.tags.join(' ')),
  collection: (c: Collection, q: string, f: Filters) =>
    !f.type && !f.workspaceId && !f.domain && (!f.collectionId || c.id === f.collectionId) && since(f, c.createdAt) && textMatches(q, c.name, c.description),
  snapshot: (s: Snapshot, q: string, f: Filters) =>
    !f.type && !f.collectionId && (!f.workspaceId || s.workspaceId === f.workspaceId) && since(f, s.createdAt)
    && (!f.domain || s.tabs.some((t) => inDomain(f, t.url))) && textMatches(q, s.name, ...s.tabs.flatMap((t) => [t.title, t.url])),
};
const since = (f: Filters, at: number) => !f.since || at >= f.since;
const inDomain = (f: Filters, url: string) => !f.domain || domainOf(url).includes(f.domain.toLowerCase());
