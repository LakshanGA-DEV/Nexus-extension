# NEXUS architecture

## Product specification (MVP)
Tab manager, duplicate review, workspaces, snapshots with unchangeable tabs, resource vault, tags, collections,
quick capture, unified search, focus view, backup/restore, dark and light themes. No account, no
server, no network requests of its own. Cloud sync is **not implemented**; see [CLOUD_SYNC.md](CLOUD_SYNC.md).
How this compares with the original spec: [SPEC_COVERAGE.md](SPEC_COVERAGE.md).

## Components
```mermaid
flowchart LR
  subgraph UI[Extension pages]
    P[Popup]
    D[Dashboard]
  end
  SW[MV3 service worker<br/>commands + context menus]
  subgraph CORE[src/core - framework free]
    R[Repositories]
    S[Search]
    B[Backup]
    RS[Restore planner]
    U[URL rules]
  end
  IDB[(IndexedDB / Dexie<br/>authoritative data)]
  CS[(chrome.storage.local<br/>settings)]
  API[chrome.tabs / tabGroups / windows / sessions / scripting]
  Sync[SyncAdapter interface<br/>no implementation]
  P --> CORE
  D --> CORE
  SW --> CORE
  R --> IDB
  R -.change metadata.-> IDB
  P --> CS
  D --> CS
  P --> API
  D --> API
  SW --> API
  Sync -.future.-> IDB
```

### Interface structure
| Entry | Screens | Shared parts |
|---|---|---|
| `src/popup/main.tsx` | Popup | `ui/kit.tsx`: buttons, fields, dialogs, confirmation, messages, error screen |
| `src/dashboard/main.tsx` (hash routes) | Overview, workspaces, workspace detail, tab manager, vault, collections, search, snapshots, backup, settings, focus | `ui/hooks.ts`: settings, theme, live tab list, route |

Screens never touch IndexedDB for writes; they call `src/core/repo.ts` or `backup.ts`.

## Data flow
1. A user action (popup, dashboard, shortcut, context menu) calls a repository function.
2. The repository writes the record and its `syncMeta` row in **one IndexedDB transaction**.
3. Open pages re-query through Dexie `liveQuery`. Nothing is cached in the service worker.

## Database (`nexus`, version 2)
| Table | Key | Indexes | Notes |
|---|---|---|---|
| workspaces | id | updatedAt | name, description, notes, icon, color, tags, favorite, pinned, archivedAt |
| resources | id | canonicalUrl, workspaceId, domain, type, createdAt, *tags, *tokens | url, title, description, notes; archivedAt, deletedAt (trash); tokens are search words derived from the text |
| collections | id | name | |
| collectionResources | [collectionId+resourceId] | collectionId, resourceId | join table, no copied resource data |
| snapshots | id | workspaceId, createdAt | tabs embedded |
| syncMeta | [entityType+entityId] | status | rev, remoteRev, op (`upsert`/`delete` tombstone) |

Decisions:
- **IDs** are UUIDv7: globally unique, and primary-key order is creation order, so "newest first"
  needs no in-memory sort. A future server reconciles on ID + revision, not timestamps.
- **Snapshot tabs are embedded** rather than a separate table: a snapshot's tabs never change (only its name can) and are always
  read whole, so embedding makes independence and atomicity automatic.
- **Settings** live in `chrome.storage.local` (small, needed before the database opens).
- Timestamps are UTC epoch milliseconds; formatting to local time happens in the UI.

## Migration strategy
Version 2 kept the same tables and rebuilt `tokens`, because version 1 indexed only the first 300 words of a
resource. A test upgrades a real version 1 database and checks that no record changes.

Never edit a released `version(n)` block. Add `version(n+1).stores(...).upgrade(...)`; Dexie runs it
in one transaction, so a failed upgrade leaves the old data. Backups carry `schemaVersion`; an older
file would be upgraded in `parseBackup` (only version 1 exists today), and a newer one is refused.

## Permission matrix
| Permission | Why | What it cannot do / note |
|---|---|---|
| tabs | Read titles and URLs of open tabs (list, search, duplicates, snapshots) | Chrome shows this as "Read your browsing history". NEXUS does not call the history API. |
| tabGroups | Read and set group title/colour | |
| sessions | List and reopen recently closed tabs (Chrome returns at most 25) | |
| storage | Settings | |
| unlimitedStorage | Exempts IndexedDB from the storage quota and eviction | |
| activeTab + scripting | Read description/type of the current page, only after a user gesture | No standing access to any site |
| contextMenus | "Save to NEXUS" on pages and links | |
| favicon | Show site icons from Chrome's own cache | No request to the site |

Not requested: host permissions, content scripts, history, bookmarks, clipboard, alarms.

## Local-first and future sync
Everything works offline because nothing uses the network. Every write also records its change in `syncMeta`, so
sync can be added without changing how data is stored. The design, conflict rules and open decisions are in
[CLOUD_SYNC.md](CLOUD_SYNC.md). **No end-to-end encryption is claimed.**

## Security model
| Threat | Control |
|---|---|
| Malicious backup file | Size cap, strict per-field validation, records rebuilt from a whitelist, only http/https URLs, one transaction |
| Script injection via titles/notes | React text rendering only; no `innerHTML`/`eval`; CSP `script-src 'self'; object-src 'none'` |
| Unsafe URL opening | Saved addresses are checked with `isWebUrl` when stored, imported and opened |
| Storage full | The write is rolled back and the user is told nothing was saved |
| Page-controlled metadata | Treated as untrusted text, length-capped |
| Cross-extension messages | No external messaging declared |
| Local data at rest | **Not encrypted.** Anyone with access to the OS profile can read it, including backup files |

Private (incognito) windows: Chrome keeps the extension off there unless the user enables it. Even then, NEXUS
never lists, saves or snapshots private tabs.

## Testing strategy
| Level | Tool | Covers |
|---|---|---|
| Unit and integration | Vitest, fake-indexeddb | URL rules, repositories, search and filters, restore planning, backup, database upgrade, full storage, conflict rules, worker handlers |
| Screens | React Testing Library, jsdom | Confirmations, renaming, moving, collections, Trash, replace import |
| Browser | Playwright with the built extension | Full workflow, restart, killed browser, stopped worker, two-window restore, offline, accessibility (axe), 20 to 100 tabs, 500 and 5,000 resources |
| Real input | Playwright and xdotool (Linux only) | Real shortcuts, popup and right-click menu |

## Main risks
| Risk | Mitigation |
|---|---|
| Restoration is URL-level, not a session clone (no scroll, forms, history) | Say so in the UI |
| Tab and group IDs change after restart | Never persist them as identity |
| Word-prefix search, not substring or fuzzy | Documented; revisit in V1.1 |
| Testing Chromium differs from branded Chrome | Manual checklist in RELEASE.md |

## Prerequisites
Node 22+, Chrome 121+ (for `tabs.Tab.lastAccessed`).
