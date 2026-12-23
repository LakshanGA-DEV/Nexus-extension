# Cloud sync design (future)

**Status: not implemented.** NEXUS uploads nothing today. This document says what already exists, how sync would work, and what must be decided before any of it is built.

## What exists now
| Piece | State |
|---|---|
| Globally unique record IDs (UUIDv7) | Built |
| Change tracking: every write updates a `syncMeta` row in the same transaction (`rev`, `op`, `status`, `updatedAt`) | Built and tested |
| Delete markers: a permanent delete leaves a `syncMeta` row with `op: 'delete'` | Built |
| `SyncAdapter` interface (`push`, `pull`, `deleteRemoteData`) | Types only |
| Conflict detection by revision (`detectConflict`), per-type rule (`resolutionFor`), note merging (`mergeNotes`) | Pure functions, tested, not called by the app |
| Checkpoints, retries, sync log, status display, manual or automatic sync, accounts, server | **Not built** |

## Rules any implementation must keep
1. IndexedDB stays the main copy. The app never waits for the network.
2. Off until the user opts in, after seeing what is sent, where it is stored and which account holds it.
3. Signing out, expired credentials or a failed sync never delete or change local data.
4. Conflicting user data is never dropped silently.
5. `chrome.storage.sync` is not used for the database; its quotas are far too small.

## Proposed flow
1. **Push:** read `syncMeta` rows with `status: 'pending'`, send each record with its `rev` and the last agreed remote revision. The server applies a change only if that base revision is still current; otherwise it returns a conflict.
2. **Pull:** ask for changes after the saved checkpoint, apply them in one local transaction, then save the new checkpoint in that same transaction. A crash repeats the page instead of skipping it.
3. **Repeat safely:** the pair (record ID, revision) identifies a change, so sending it twice has no extra effect.
4. **Retry:** wait longer after each failure, with a random delay and an upper limit. Service workers stop when idle, so scheduled retries need `chrome.alarms` (a new permission), not timers.
5. **Show it:** last success, pending count, last error and a **Sync now** button, backed by a local log of recent attempts.

## Conflicts
Revisions decide whether there is a conflict. Clocks do not, because device clocks disagree.

| Data | When both sides changed |
|---|---|
| Workspace, collection and resource fields | Ask the user, showing both versions |
| Notes | Merge when one contains the other; otherwise keep both texts with a divider |
| Snapshots | Keep both. Their tabs never change; only the name can |
| Collection membership | Combine both sides |
| Deleted here, edited there | Ask the user; keep the edited copy until they answer |

## Server (one option: Supabase with PostgreSQL)
- One table per entity plus an owner column, with row-level security limiting every row to its owner. Test that a second account cannot read it.
- The server assigns the ordering used for checkpoints.
- Delete markers are kept long enough for offline devices to see them. A device offline for longer does a full comparison.
- Before deploying: check hosting cost limits, row-level security and runaway functions.

## Encryption
| Option | Protects against | Cost |
|---|---|---|
| HTTPS plus provider disk encryption | Network eavesdropping, stolen disks | The provider can read the data |
| Encrypting on the device with a passphrase | The provider reading titles, addresses and notes | A lost passphrase means lost cloud data; no server-side search |

Recommendation: decide this **before** the first upload, because saved addresses reveal browsing habits. **NEXUS must not claim end-to-end encryption** until the full design is built and independently reviewed.

## User controls required at launch
Choose which types sync · pause · disconnect the account (local data stays) · delete all cloud data and confirm it is gone · export at any time.

## Build order
1. Decide on encryption and write the server access tests.
2. Add local checkpoint and log tables (a new database version).
3. Build against an in-memory fake server: conflicts, retries, duplicates, crashes mid-page.
4. Connect the real server, opt-in, with one data type.
5. Test two real devices, including offline edits on both.
