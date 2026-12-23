import Dexie, { type EntityTable, type Table } from 'dexie';
import { indexTokens } from './text';
import type { Collection, CollectionResource, EntityType, Resource, Snapshot, SyncMeta, Workspace } from './types';

export class NexusDB extends Dexie {
  workspaces!: EntityTable<Workspace, 'id'>;
  resources!: EntityTable<Resource, 'id'>;
  collections!: EntityTable<Collection, 'id'>;
  collectionResources!: Table<CollectionResource, [string, string]>;
  snapshots!: EntityTable<Snapshot, 'id'>;
  syncMeta!: Table<SyncMeta, [string, string]>;

  constructor(name = 'nexus') {
    super(name);
    // Released versions are frozen: add version(2) with an upgrade() rather than editing this block.
    this.version(1).stores({
      workspaces: 'id, updatedAt',
      resources: 'id, canonicalUrl, workspaceId, domain, type, createdAt, *tags, *tokens',
      collections: 'id, name',
      collectionResources: '[collectionId+resourceId], collectionId, resourceId',
      snapshots: 'id, workspaceId, createdAt',
      syncMeta: '[entityType+entityId], status',
    });
    // Version 1 indexed only the first 300 words of a resource. Same tables; rebuild the search words.
    this.version(2).upgrade((tx) => tx.table('resources').toCollection().modify((r: Resource) => { r.tokens = indexTokens(r); }));
  }
}

export const db = new NexusDB();

/** All writes go through here so a record and its sync metadata commit together. */
export function write<T>(fn: () => PromiseLike<T>): Promise<T> {
  return db.transaction('rw', db.tables, fn);
}

export async function touch(entityType: EntityType, entityId: string, op: 'upsert' | 'delete' = 'upsert'): Promise<void> {
  const prev = await db.syncMeta.get([entityType, entityId]);
  await db.syncMeta.put({
    entityType, entityId, op, status: 'pending', updatedAt: Date.now(),
    rev: (prev?.rev ?? 0) + 1, remoteRev: prev?.remoteRev ?? null, lastSyncedAt: prev?.lastSyncedAt ?? null,
  });
}
