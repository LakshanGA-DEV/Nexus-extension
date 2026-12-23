# Spec coverage and phase reports

Checked against the original "Master Engineering Prompt" on 2026-12-23, version 0.1.2.
**Done** means built and covered by an automated test or a check named in RELEASE.md. **Partial** and **Not done** say what is missing.

## Coverage
| Spec section | Status | Notes |
|---|---|---|
| 3 Local core | Done | IndexedDB, `chrome.storage.local`, repository layer, offline test |
| 3 Sync engine | Partial | Change tracking and conflict rules only. No checkpoints, retries, status or manual sync |
| 3 Cloud infrastructure | Not done, by design | See CLOUD_SYNC.md |
| 4 Tab management | Done | Includes moving saved tabs between workspaces, after asking |
| 5 Workspaces | Done | Icon, colour, tags, pin, favourite, archive, search |
| 5 Restoration and snapshots | Done | Order, pins, groups, several windows. Web pages that no longer exist open with their own error page |
| 6 Resource vault | Done | All 11 types. Collection descriptions cannot be edited in the interface |
| 6 Quick capture | Done | Popup, shortcut, right-click |
| 7 Unified search | Done | Start-of-word matching. Archived and trashed resources are searched from the vault's own views |
| 8 Focus mode | Done | A focused page, not a blocker. "Advanced focus" is V1.1 |
| 9 Session recovery | Done | Preview, merge by default, typed confirmation for replace |
| 10 Intelligence | Not done, by design | V3. No AI service is contacted |
| 11 Interface | Done | Sync settings and account are honest "not implemented" notes, not controls |
| 13 Manifest V3 | Done | Stopped worker is woken by the shortcut and menu in a test |
| 14 Data model | Done | Differences are listed below |
| 15 Cloud-ready design | Done as a design | CLOUD_SYNC.md |
| 16 Security and privacy | Partial | Reviewed by the AI that helped build it. No independent review |
| 17 Performance | Done | 20, 50, 100 tabs; 500 and 5,000 resources with 30 workspaces |
| 18 Testing | Partial | Branded Chrome and macOS not tested. A full disk is simulated, not real |
| 19 Release preparation | Partial | Store screenshots need retaking with real content |

## Data model differences from the spec
| Spec | NEXUS | Why |
|---|---|---|
| Snapshot tab as its own table | Stored inside the snapshot | Always read together; one snapshot cannot affect another |
| `tab_count` | Counted from the tabs | Cannot go out of date |
| Resource `favicon` | Read from Chrome's icon cache | No duplicate data, no request to the site |
| Settings table | One object in `chrome.storage.local` | Small, and the theme is needed early |
| Collection resource `id` | The pair (collection, resource) is the key | Prevents duplicates |
| `sync_status`, `local_version`, `remote_version` | `status`, `rev`, `remoteRev` | Same meaning |

## Phase reports
| Phase | Work completed | Main files | Checked by | Remaining |
|---|---|---|---|---|
| 0 Audit | Environment and repository checked | `docs/AUDIT.md` | Version commands, GitHub repository list | None |
| 1 Architecture | Chrome APIs checked in official docs; design written | `docs/ARCHITECTURE.md` | Reading the documentation | None |
| 2 Foundation | Manifest, worker, pages, database, themes | `public/manifest.json`, `src/background`, `src/core/db.ts`, `src/ui/kit.tsx` | Extension loads in Chromium; data survives restart | None |
| 3 Tabs | List, search, duplicates, inactive, groups | `src/core/tabs.ts`, `src/ui/pages/Tabs.tsx` | Unit, screen and browser tests | None |
| 4 Workspaces | Create to archive, snapshots, restore | `src/core/repo.ts`, `restore.ts`, `Workspaces.tsx` | Restart and two-window restore tests | None |
| 5 Vault | Capture, metadata, tags, collections, Trash | `src/core/repo.ts`, `chrome.ts`, `Vault.tsx` | Real shortcut and right-click tests | Collection descriptions |
| 6 Search and focus | Unified search, filters, focus page | `src/core/search.ts`, `Search.tsx` | Unit and scale tests | Ranking (V1.1) |
| 7 Backup | Export, validate, preview, merge, replace | `src/core/backup.ts`, `Data.tsx` | Round trip into a clean profile gives equal data | None |
| 8 Cloud-ready | Interface, conflict rules, design | `src/core/sync.ts`, `docs/CLOUD_SYNC.md` | Conflict-rule unit tests; offline test | Everything in "Not built" |
| 9 Quality | Types, lint, tests, speed, accessibility, security | `tests/`, `docs/RELEASE.md` | Commands in RELEASE.md | Mac check, independent review |
| 10 Release | Build, guides, store checklist | `docs/` | Zip matches the tested build | Manual checklist; not published |
