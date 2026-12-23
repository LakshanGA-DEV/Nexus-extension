export type ResourceType =
  | 'article' | 'paper' | 'repository' | 'documentation' | 'video' | 'course'
  | 'tutorial' | 'blog' | 'tool' | 'opportunity' | 'bookmark';
export const RESOURCE_TYPES: ResourceType[] = ['article','paper','repository','documentation','video','course','tutorial','blog','tool','opportunity','bookmark'];
export const COLORS = ['grey','blue','red','yellow','green','pink','purple','cyan','orange'] as const;
export type Color = (typeof COLORS)[number];

export interface Workspace {
  id: string; name: string; description: string; notes: string; icon: string; color: Color;
  tags: string[]; favorite: boolean; pinned: boolean;
  createdAt: number; updatedAt: number; archivedAt: number | null;
}
export interface Resource {
  id: string; title: string; url: string; canonicalUrl: string; domain: string;
  description: string; type: ResourceType; notes: string; workspaceId: string | null;
  tags: string[]; tokens: string[];
  createdAt: number; updatedAt: number; archivedAt: number | null; deletedAt: number | null;
}
export interface SnapshotGroup { key: number; title: string; color: Color; collapsed: boolean }
export interface SnapshotTab {
  url: string; title: string; windowIndex: number; position: number; pinned: boolean; group: SnapshotGroup | null;
}
export interface Snapshot {
  id: string; workspaceId: string | null; name: string; createdAt: number; schemaVersion: number; tabs: SnapshotTab[];
}
export interface Collection { id: string; name: string; description: string; createdAt: number; updatedAt: number }
export interface CollectionResource { collectionId: string; resourceId: string; createdAt: number }
export type EntityType = 'workspace' | 'resource' | 'snapshot' | 'collection' | 'collectionResource';
export interface SyncMeta {
  entityType: EntityType; entityId: string; rev: number; remoteRev: number | null;
  op: 'upsert' | 'delete'; status: 'pending' | 'synced' | 'conflict'; updatedAt: number; lastSyncedAt: number | null;
}
export interface TabInfo {
  id: number; windowId: number; index: number; url: string; title: string; pinned: boolean; active: boolean;
  discarded: boolean; incognito: boolean; lastAccessed?: number; group: SnapshotGroup | null;
}
