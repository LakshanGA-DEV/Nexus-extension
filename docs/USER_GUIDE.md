# User guide

## Install
1. Unzip `nexus-0.1.2-extension.zip` into a folder you will keep (Chrome loads it from there).
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Choose **Load unpacked** and select the folder that contains `manifest.json`.
4. Pin NEXUS from the puzzle-piece menu.

## Update
1. Export a backup.
2. Replace the files **inside the same folder** with the new version. Using a new folder can give the extension a new ID and an empty start.
3. Press the reload arrow on the NEXUS card at `chrome://extensions`.

## Everyday use
| Task | How |
|---|---|
| Save the current page | Popup > **Quick save**, `Alt+Shift+S`, or right-click > **Save page to NEXUS** |
| Save a link without opening it | Right-click the link > **Save link to NEXUS** |
| Add many links | Resource vault > **Add links**, one per line |
| Organise tabs | Tab manager > tick tabs > save, snapshot, group or close |
| Move saved tabs to another workspace | Tab manager > tick tabs > choose the workspace > **Save to vault** > **Move** |
| Clean up duplicates | Tab manager > **Duplicates**. Choose the matching rule, then **Close extra copies** (pinned tabs are kept) |
| Find unused tabs | Tab manager > **Inactive**. Set the number of days in Settings |
| Update a page you already saved | Popup > **Update saved copy** adds your tags and note |
| Archive | **Archive** on a resource or workspace hides it without deleting |
| Change theme | Settings > **Theme** |
| Make a workspace | Workspaces > **New workspace** |
| Choose where quick saves go | Popup > **Current workspace** |
| Save a session | Popup > **Snapshot window**, or the workspace page |
| Put resources in a collection | Vault > tick resources > **Add to collection** |
| Save open tabs into a collection | Tab manager > tick tabs > **Save to collection** (create the collection first) |
| Rename a snapshot | **Rename** on the snapshot |
| Focus on one workspace | Workspace > **Focus**. **Set aside** snapshots the other tabs, then closes them, after you confirm |
| Search | Dashboard **Search**, or press `/`. It matches the start of words. A filter also hides kinds of items it cannot apply to: for example, a type filter shows only resources |

A page description is read only when you save from the popup, shortcut or page menu. Saving from the tab manager normally stores only title and address. Archived and deleted resources are not in Search; use the **Archived** and **Trash** views in the vault.

## Restoring a session
- **Restore all in new window** opens a full copy.
- **Open missing tabs here** skips addresses already open.

Restore reopens web addresses with order, pinning and groups. It cannot bring back scroll position, form input, back history, logins that expired, or browser pages such as `chrome://`.

## Delete and recovery
| Deleted | Can you get it back? |
|---|---|
| Resource | Yes: Vault > **Trash** > **Restore** |
| Resource removed with **Delete forever** or **Empty Trash** | Only from a backup |
| Workspace | Its resources and snapshots stay, unassigned. The workspace itself only from a backup |
| Snapshot or collection | Only from a backup (collection resources stay in the vault) |
| Tab closed one at a time with ✕ (no confirmation) or in bulk | **Recently closed** in the tab manager (Chrome keeps at most 25) |

## Backup and restore
1. **Backup & restore > Export backup** downloads one JSON file. It is **not encrypted**.
2. To import, choose the file and read the preview.
3. **Merge** (default) keeps your data. For records that differ, choose **Keep mine** or **Use the imported one**.
4. **Replace everything** asks you to type `REPLACE` and first starts a download of your current data. If that backup cannot be created, nothing is replaced. Still check the file is in Downloads.

**Export before removing the extension. Removing it deletes all NEXUS data.** An unpacked extension loaded from a different folder can get a different ID and start empty, so keep the folder in place and keep backups.

Theme and other settings are not part of the backup.

## Troubleshooting
| Problem | Fix |
|---|---|
| Shortcut does nothing | Assign it at `chrome://extensions/shortcuts` |
| "This page cannot be saved" | Only `http` and `https` pages can be saved |
| Badge shows `!` | Hover the icon to read the reason |
| Right-click menu missing | Reload NEXUS at `chrome://extensions` |
| Load unpacked fails | Pick the folder with `manifest.json`, and check Chrome is 121+ |
| "Storage is full" | Nothing was saved. Free disk space and try again |
| A long list stops | Workspace, focus and collection pages show the newest 500. Use the vault filters |
| Private windows | NEXUS does not list or save private-window tabs |
| Something looks broken | Export a backup first, then reload the extension and note errors on `chrome://extensions` |
