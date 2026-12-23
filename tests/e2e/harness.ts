import { chromium, expect, type BrowserContext, type Page, type Worker } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const DIST = resolve(import.meta.dirname, '../../dist');

export function serve(): Promise<{ server: Server; a: string; b: string }> {
  const server = createServer((req, res) => {
    const name = decodeURIComponent((req.url ?? '/').split('?')[0]!.slice(1)) || 'home';
    res.setHeader('content-type', 'text/html');
    res.end(`<title>Page ${name}</title><meta name="description" content="About ${name}"><h1>${name}</h1>`);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => {
    const { port } = server.address() as { port: number };
    done({ server, a: `http://127.0.0.1:${port}`, b: `http://localhost:${port}` });
  }));
}

export interface Ext { context: BrowserContext; worker: Worker; id: string; errors: string[]; dashboard(route: string): Promise<Page> }

export async function launch(profile = mkdtempSync(join(tmpdir(), 'nexus-')), visible = false): Promise<Ext & { profile: string }> {
  const context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium', acceptDownloads: true, headless: !visible, viewport: visible ? null : { width: 1280, height: 800 },
    args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`, ...(visible ? ['--window-size=1200,850', '--window-position=0,0'] : [])],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  const id = new URL(worker.url()).host;
  const errors: string[] = [];
  const watch = (p: Page) => {
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => { if (m.type() === 'error' && p.url().startsWith('chrome-extension:')) errors.push(m.text()); });
  };
  context.on('page', watch);
  const dashboard = async (route: string) => {
    const page = await context.newPage();
    await page.goto(`chrome-extension://${id}/dashboard.html#/${route}`);
    return page;
  };
  return { context, worker, id, errors, dashboard, profile };
}

export const tabState = (worker: Worker) => worker.evaluate(async () => {
  const groups = new Map((await chrome.tabGroups.query({})).map((g) => [g.id, g.title]));
  return (await chrome.tabs.query({})).map((t) => ({ url: t.url || t.pendingUrl || '', windowId: t.windowId, index: t.index, pinned: t.pinned, group: groups.get(t.groupId) ?? null }));
});

/** Stops the extension worker, waits until Chrome reports it stopped, and returns its live status. */
export async function stopWorker(page: Page): Promise<() => string> {
  const cdp = await page.context().newCDPSession(page);
  let status = '';
  cdp.on('ServiceWorker.workerVersionUpdated', (e) => { status = e.versions[0]?.runningStatus ?? status; });
  await cdp.send('ServiceWorker.enable');
  await expect.poll(() => status).toBe('running');
  await cdp.send('ServiceWorker.stopAllWorkers');
  await expect.poll(() => status).toBe('stopped');
  return () => status;
}
