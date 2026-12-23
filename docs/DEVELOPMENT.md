# Development

Requires Node 22+.

```bash
npm ci
npx playwright install chromium   # once, for end-to-end tests
npm run typecheck
npm run lint
npm test                          # unit, integration and screen tests (Vitest)
npm run build                     # type check, pages, then service worker into dist/
npm run test:e2e                  # loads dist/ into Chromium; build first
node scripts/icons.mjs            # regenerate icons from scripts/icon.svg
```

The real keyboard and mouse test runs only on Linux with a display and `xdotool`, and is skipped elsewhere, including on a Mac. A skipped test is not a pass.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, all tests and the build on every pull request and push to `main`.

To work on it in Chrome, load `dist/` as an unpacked extension and press its reload arrow after each build.

| Path | Contents |
|---|---|
| `src/core` | Data, search, duplicates, restore, backup. Testable without a browser |
| `src/background` | Service worker and its event handlers |
| `src/ui`, `src/popup`, `src/dashboard` | React screens |
| `tests/unit`, `tests/component`, `tests/e2e` | Tests |

Rules: all writes go through `write()` in `db.ts`. Never edit a released Dexie schema version; add the next one with an `upgrade()`. Register service-worker listeners at the top level and keep no state in memory there.
