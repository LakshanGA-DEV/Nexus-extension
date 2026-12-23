# NEXUS

[![CI](https://github.com/LakshanGA-DEV/Nexus-extension/actions/workflows/ci.yml/badge.svg)](https://github.com/LakshanGA-DEV/Nexus-extension/actions/workflows/ci.yml)

**Your browser. Your knowledge. Your workspace.**

A local-first Chrome extension (Manifest V3) for managing tabs, research links and working sessions. No server, no account, no analytics, no AI service.

![NEXUS tab manager](docs/store-assets/draft-screenshot-2-tabs.png)

**Status: 0.1.2, a tested release candidate. Not on the Chrome Web Store, and not yet checked by hand in branded Chrome or on macOS.** See [docs/RELEASE.md](docs/RELEASE.md).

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

## How this was built: AI-assisted, human-directed

I built this **with AI assistance**, and I want to be clear about who did what.

- **Me:** the idea, the full specification (features, privacy rules, scope and quality gates), and the decisions along the way.
- **Claude:** most of the code, tests and documentation, written from that specification.
- **Still my job:** checking it by hand in Chrome, and understanding the code well enough to explain and extend it. I don't present it as code I wrote alone.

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
