/**
 * Cloud sync is NOT implemented. These are the seams a future adapter plugs into,
 * plus the conflict rules, which are pure and tested now.
 */
import type { EntityType } from './types';

export interface SyncChange { entityType: EntityType; entityId: string; rev: number; baseRev: number | null; record: unknown | null }
export interface SyncAdapter {
  push(changes: SyncChange[]): Promise<{ accepted: string[]; conflicts: SyncChange[] }>;
  pull(checkpoint: string | null): Promise<{ changes: SyncChange[]; checkpoint: string }>;
  deleteRemoteData(): Promise<void>;
}

export type Decision = 'push' | 'pull' | 'in-sync' | 'conflict';

/** Uses revisions, not clocks. `base` is the revision both sides last agreed on. */
export function detectConflict(base: number, local: number, remote: number): Decision {
  const localChanged = local > base, remoteChanged = remote > base;
  if (localChanged && remoteChanged) return 'conflict';
  return localChanged ? 'push' : remoteChanged ? 'pull' : 'in-sync';
}

export type Resolution = 'keep-both' | 'merge-fields' | 'ask-user';

/** Never silently discard user data. */
export function resolutionFor(type: EntityType): Resolution {
  if (type === 'snapshot') return 'keep-both'; // tabs are immutable; a renamed copy is still worth keeping
  if (type === 'collectionResource') return 'merge-fields';
  return 'ask-user'; // names and user-written notes
}

export function mergeNotes(local: string, remote: string): string {
  if (!remote || local.includes(remote)) return local;
  if (!local || remote.includes(local)) return remote;
  return `${local}\n\n--- other device ---\n${remote}`;
}
