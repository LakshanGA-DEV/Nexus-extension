# Release readiness: NEXUS 0.1.2 (2026-12-23)

## Verdict
**Ready for personal trial as an unpacked extension. Not ready for Chrome Web Store submission** until the manual checks below pass.

## Automated results (final run)
Environment: Ubuntu 24.04, 2 CPU, Node 22.24.0, Playwright 1.63.0 with its Chromium. Headless, except the real keyboard and mouse test, which used a visible browser on a virtual display.

| Command | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx eslint .` | exit 0 |
| `npx vitest run` | 52 passed, 0 failed (4 files, including 11 screen tests) |
| `npm run build` | succeeded |
| `npx playwright test` | 7 passed, 0 failed |
| `npm audit` | 0 vulnerabilities reported |

The end-to-end tests cover: create workspace, open and assign tabs, save resources, tags, collection, notes, search, snapshot, browser restart, restore with order and grouping, export, import into a clean profile with equal data, popup save, a custom title surviving an update, focus mode confirmation, data surviving a stopped service worker, and no axe violations or console errors in both themes.

They also cover real key presses (`Alt+Shift+S`, `Ctrl+Shift+K`), saving from the real popup by keyboard alone, real right-click saves of a page and a link, page descriptions being read, a stopped worker waking for the shortcut and the menu, and restoring two windows with a pinned tab and a collapsed group, and data surviving a killed browser.

## Fixed in 0.1.2 (audit against the original spec)
- Search missed words after about the first 300 in long notes and large snapshots. Existing data is re-indexed on update
- Search filters now apply to tabs, workspaces, collections and snapshots too
- Lists that stop at 500 items now say so, and focus mode counts every saved page
- A full disk gives a clear message; nothing is half-saved
- New: move saved tabs between workspaces, **Empty Trash**, tooltips
- Documents corrected; cloud sync design and spec coverage added

## Fixed in 0.1.1
- **Replace everything** continued even if its safety backup failed. It now stops and changes nothing
- Merging a backup could leave an active page hidden in Trash. It is now brought back
- New: save tabs straight into a collection; rename snapshots

Both fixes have tests that were confirmed to fail on the old code.

## Performance (one run; includes test polling overhead)
| Measure | 500 resources | 5,000 resources |
|---|---|---|
| Parse and preview backup | 0.29 s | 1.5 s |
| Import | 0.85 s | 5.9 s |
| Vault load | 0.26 s | 0.31 s |
| Search | 0.07 to 0.13 s | 0.14 to 0.20 s |
| Popup load | 0.14 s | 0.15 s |
| Vault page memory (JavaScript heap) | 12.4 MB | 12.2 MB |

| Measure | 20 tabs | 50 tabs | 100 tabs |
|---|---|---|---|
| Tab manager | 0.18 s | 0.24 s | 0.29 s |
| Snapshot | 0.09 s | 0.13 s | 0.09 s |
| Restore | 0.90 s | 2.6 s | 4.7 s |

Measured on a 2-CPU Linux machine, not on a Mac.

## Security review (by the AI that helped build it, not independent)
- Source search found no `innerHTML`, `dangerouslySetInnerHTML`, `eval`, `new Function`, `fetch`, `XMLHttpRequest`, `WebSocket` or `sendBeacon` in `src/`
- Only `http`/`https` addresses are saved or opened
- Backups are size-capped (50 MB), rebuilt field by field from an allow-list and applied in one transaction. The checksum detects accidental damage, not deliberate tampering
- Local data and backups are not encrypted
- Addresses are stored whole, so a link containing a token or password is saved with it, and appears in backups

## Verified only partly, or not at all
- Branded Chrome and macOS not tested, including the Mac shortcut `Command+Shift+K`
- A full disk was simulated in a unit test, not produced for real
- Speed with many large snapshots was not measured; snapshot search reads each one in turn
- Screen tests cover the riskiest screens, not every one

## Manual checklist (Chrome on your Mac)
- [ ] Load unpacked; no errors on `chrome://extensions`
- [ ] Popup opens from the icon and **Quick save** saves a real article with its description
- [ ] `Command+Shift+K` and `Alt+Shift+S` work (on a Mac, Alt is Option)
- [ ] Right-click save works for a page and a link
- [ ] Snapshot two windows with a pinned tab and a collapsed group, quit Chrome, restore
- [ ] Leave it idle for a few minutes, then save from the menu
- [ ] Export, then import into a second Chrome profile
- [ ] Both themes look right; keyboard-only navigation works

## Known limitations
- Search matches the start of words only, newest first, with no relevance ranking
- The tabs inside a saved snapshot cannot be edited
- Workspace, focus and collection pages list the newest 500 items
- Collection descriptions cannot be edited in the interface
- Restore does not bring back scroll, form input or history
- Cloud sync and accounts are not implemented; `src/core/sync.ts` holds interfaces and conflict rules only

## Chrome Web Store checklist
- [ ] Manual checklist passed
- [ ] Developer account registered
- [ ] Upload the extension zip (manifest at its root)
- [ ] Single purpose: "Organise browser tabs and saved research into local workspaces"
- [ ] Short description: comes from `description` in the manifest (94 characters; Chrome allows 132)
- [ ] Detailed description, category and language filled in
- [ ] Remote code question answered "No, I am not using remote code"
- [ ] Distribution preferences chosen
- [ ] Justify each permission (table in PRIVACY.md)
- [ ] Publish a privacy policy at a public URL (start from PRIVACY.md) and complete the data-use form
- [ ] Icon: `store-assets/icon-128.png`
- [ ] Screenshots: the drafts in `store-assets/` show test data; retake with your own non-private content at 1280x800
- [ ] Small promo tile: `store-assets/promo-440x280.png`
- [ ] Check the name "NEXUS" is not confusingly close to an existing listing

NEXUS is not on the Chrome Web Store. The source code is public on GitHub.

## Roadmap
| Version | Planned |
|---|---|
| 1.0 | Your manual checks, an independent security review, fixes |
| 1.1 | Advanced focus mode, better session restoration, search ranking, more keyboard shortcuts, workspace templates, better bulk operations, backup reminders |
| 2 (optional cloud) | Accounts, sync between devices, cloud backup, conflict screens, choosing what syncs. See CLOUD_SYNC.md |
| 3 (optional intelligence) | Suggested tags, natural-language search, summaries on request, related resources. Never sends history silently |
