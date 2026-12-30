# NEXUS

[![CI](https://github.com/LakshanGA-DEV/Nexus-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/LakshanGA-DEV/Nexus-extension/actions/workflows/ci.yml)

**Your browser. Your knowledge. Your workspace.**

A local-first Chrome extension (Manifest V3) for managing tabs, research links and working sessions. No server, no account, no analytics, no AI service.

**[Live preview](https://nexus-preview-theta.vercel.app/)** (in the browser, with sample tabs) · **[See it in action](docs/store-assets)**: screenshots of the extension.

![NEXUS tab manager](docs/store-assets/draft-screenshot-2-tabs.png)

**Status: 0.1.2, a tested release candidate. Not on the Chrome Web Store, and not yet checked by hand in branded Chrome or on macOS.** See [docs/RELEASE.md](docs/RELEASE.md).

## Landing page

Open [landing.html](landing.html) from this folder in your browser. It is not part of the extension package. Everything on it moves and can be tried out.

![NEXUS landing page](docs/store-assets/landing-page.webp)

<details>
<summary>On a phone</summary>

<img src="docs/store-assets/landing-page-phone.webp" alt="NEXUS landing page on a phone" width="300">

</details>

## Features

- Tab manager: search, sort, duplicates, inactive tabs, pin, group, move to a workspace, save to a collection, bulk close with confirmation, reopen recently closed
- Workspaces with icon, colour, tags, notes, pin, favourite, archive and focus mode
- Session snapshots, which can be renamed, that restore addresses, order, pinning and tab groups
- Resource vault with tags, notes, collections, archive and Trash
- Search across open tabs, resources, notes, workspaces, collections and snapshots, with filters
- Quick save from the popup, `Alt+Shift+S` or the right-click menu
- JSON backup with preview, merge or replace
- Dark and light themes, reduced-motion support

Cloud sync, accounts and AI features are **not implemented**.

## Tech stack

TypeScript, React, Tailwind CSS, Dexie (IndexedDB), Chrome Manifest V3, Vite. Tests: Vitest, React Testing Library, Playwright, axe.

## Install (unpacked)

```bash
git clone https://github.com/LakshanGA-DEV/Nexus-extension.git
cd Nexus-extension
npm ci
npm run build
```

Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and pick the `dist` folder. Needs Chrome 121 or later.

## Documentation

- [User guide](docs/USER_GUIDE.md): use, backup, recovery, troubleshooting
- [Privacy and permissions](docs/PRIVACY.md)
- [Development](docs/DEVELOPMENT.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Cloud sync design](docs/CLOUD_SYNC.md) (future, not built)
- [Spec coverage and phase reports](docs/SPEC_COVERAGE.md)
- [Release readiness](docs/RELEASE.md): test results, limitations, checklists, roadmap

## License

MIT
