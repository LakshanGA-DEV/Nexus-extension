# Privacy and permissions

## What is stored
In this Chrome profile only: workspaces, saved addresses with title, description, tags and notes, collections, and session snapshots (IndexedDB); theme, current workspace and similar settings (`chrome.storage.local`).

## What leaves your computer
NEXUS has no server, telemetry, ads or AI service, and no network calls in its source. Its pages' content security policy limits connections to the extension itself. Links you open load normally in Chrome.

## What is not protected
Local data and backup files are **not encrypted**. Anyone with access to your computer profile or a backup file can read them. Addresses are stored whole, so avoid saving links that contain passwords or access tokens.

## Deleting your data
Deleting a resource moves it to Trash, where it stays until you use **Delete forever** or **Empty Trash**. Removing the extension removes everything it stored. Backup files you downloaded are yours to delete.

After a permanent delete, NEXUS keeps the record's random ID and the time, but not its address, title or notes. This is for possible future sync and never leaves your computer.

## Permissions
| Permission | Why |
|---|---|
| `tabs` | Read tab titles and addresses for the tab manager, search and snapshots |
| `tabGroups` | Read and recreate tab groups |
| `sessions` | List and reopen recently closed tabs |
| `storage` | Settings |
| `unlimitedStorage` | Stop the saved database hitting quota or being evicted |
| `activeTab` | Temporary access to the page you chose to save |
| `scripting` | Read that page's description and type |
| `contextMenus` | The two "Save to NEXUS" menu items |
| `favicon` | Show site icons from Chrome's cache |

NEXUS asks for no host permissions and runs no content scripts on the sites you visit. It reads a page only when you save it. Private-window tabs are never listed or saved. Chrome's install warning will still mention browsing history because of `tabs`.
