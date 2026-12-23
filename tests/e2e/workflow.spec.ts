import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';
import { launch, serve, stopWorker, tabState } from './harness';

const shots = 'test-results/shots';
let web: Awaited<ReturnType<typeof serve>>;
test.beforeAll(async () => { web = await serve(); mkdirSync(shots, { recursive: true }); });
test.afterAll(() => { web.server.close(); });

const violations = async (page: Page) =>
  (await new AxeBuilder({ page: page as never }).analyze()).violations.map((v) => `${v.id}: ${v.help} -> ${v.nodes.slice(0, 2).map((n) => n.target.join(' ')).join(' | ')}`);

test('full workflow, restart, restore, backup round trip', async () => {
  let ext = await launch();

  await test.step('create a workspace', async () => {
    const page = await ext.dashboard('workspaces');
    await page.getByRole('button', { name: 'New workspace' }).click();
    await page.getByLabel('Name').fill('Machine Learning Research');
    await page.getByLabel('Description').fill('Papers and code');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByRole('heading', { name: /Machine Learning Research/ })).toBeVisible();
    await page.close();
  });

  const urls = [`${web.a}/paper`, `${web.a}/docs`, `${web.b}/repo`, `${web.a}/paper?utm_source=x`];
  for (const u of urls) await (await ext.context.newPage()).goto(u);

  await test.step('tab manager: detect duplicates, group, pin, save to workspace', async () => {
    const page = await ext.dashboard('tabs');
    await expect(page.getByRole('heading', { name: 'Duplicates' })).toBeVisible();
    await expect(page.getByText('2 copies')).toBeVisible();
    await page.getByLabel('Target workspace').or(page.getByLabel('Select Page docs')).first().waitFor();
    await page.getByLabel('Select Page docs').check();
    await page.getByLabel('Select Page repo').check();
    await page.getByLabel('Target workspace').selectOption({ label: '🪐 Machine Learning Research' });
    await page.getByRole('button', { name: 'Group in Chrome' }).click();
    await expect.poll(async () => (await tabState(ext.worker)).filter((t) => t.group === 'Machine Learning Research').length).toBe(2);
    await page.getByRole('button', { name: 'Pin Page paper' }).first().click();
    await expect.poll(async () => (await tabState(ext.worker)).filter((t) => t.pinned).length).toBe(1);
    await page.getByLabel('Select Page paper').first().check();
    await page.getByRole('button', { name: 'Save to vault' }).click();
    await expect(page.getByText(/3 saved/)).toBeVisible();
    await page.screenshot({ path: `${shots}/tabs.png` });
    await page.close();
  });

  await test.step('tags, notes, collection, search', async () => {
    const page = await ext.dashboard('collections');
    await page.getByLabel('New collection name').fill('Reading list');
    await page.getByRole('button', { name: 'Create collection' }).click();
    await page.goto(`chrome-extension://${ext.id}/dashboard.html#/vault`);
    await page.getByRole('button', { name: 'Edit Page docs' }).click();
    await page.getByLabel('Tags (comma separated)').fill('transformers, reading');
    await page.getByLabel('Personal notes').fill('compare positional encodings');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.getByLabel('Select Page docs').check();
    await page.getByLabel('Add to collection').selectOption({ label: 'Reading list' });
    await expect(page.getByText('Added to collection')).toBeVisible();
    await page.screenshot({ path: `${shots}/vault.png` });
    await page.goto(`chrome-extension://${ext.id}/dashboard.html#/search`);
    await page.getByLabel('Search everything').fill('positional');
    await expect(page.getByRole('button', { name: 'Page docs', exact: true })).toBeVisible();
    await page.close();
  });

  const before = (await tabState(ext.worker)).filter((t) => t.url.startsWith('http'));
  await test.step('snapshot the workspace', async () => {
    const page = await ext.dashboard('workspaces');
    await page.getByRole('link', { name: /Machine Learning Research/ }).click();
    await page.getByLabel('Snapshot name').fill('Initial research');
    await page.getByRole('button', { name: 'Snapshot all windows' }).click();
    await expect(page.getByRole('heading', { name: 'Initial research' })).toBeVisible();
    await page.screenshot({ path: `${shots}/workspace.png`, fullPage: true });
  });
  expect(ext.errors).toEqual([]);

  await ext.context.close();
  ext = { ...(await launch(ext.profile)) };

  await test.step('data survives a browser restart; restore with order, pinning and group', async () => {
    const page = await ext.dashboard('snapshots');
    await expect(page.getByRole('heading', { name: 'Initial research' })).toBeVisible();
    await page.getByRole('button', { name: 'Restore all in new window' }).click();
    await expect(page.getByText(/Opened 4 tabs/)).toBeVisible();
    await expect.poll(async () => (await tabState(ext.worker)).filter((t) => t.url.startsWith('http')).length).toBeGreaterThanOrEqual(4);
    const restored = (await tabState(ext.worker)).filter((t) => t.url.startsWith('http'));
    const windowId = restored.at(-1)!.windowId;
    const shape = (list: typeof restored) => [...list].sort((x, y) => x.index - y.index).map(({ url, pinned, group }) => ({ url, pinned, group }));
    expect(shape(restored.filter((t) => t.windowId === windowId))).toEqual(shape(before));
    await page.getByRole('button', { name: 'Open missing tabs here' }).click();
    await expect(page.getByText('All these tabs are already open')).toBeVisible();
    await page.screenshot({ path: `${shots}/snapshots.png` });
    await page.close();
  });

  await test.step('works offline', async () => {
    await ext.context.setOffline(true);
    const page = await ext.dashboard('vault');
    await page.getByText('Add links').click();
    await page.getByLabel('Links to add').fill('https://example.org/offline javascript:alert(1)');
    await page.getByRole('button', { name: 'Add to vault' }).click();
    await expect(page.getByText('1 added, 0 already saved, 1 not valid web links')).toBeVisible();
    await ext.context.setOffline(false);
    await page.close();
  });

  let backupPath = '';
  await test.step('export a backup', async () => {
    const page = await ext.dashboard('backup');
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
    backupPath = `${shots}/backup.json`;
    await download.saveAs(backupPath);
    await page.close();
  });
  const exported = JSON.parse(readFileSync(backupPath, 'utf8')).data;
  expect(exported.resources).toHaveLength(4);
  expect(exported.snapshots[0].tabs).toHaveLength(4);
  expect(ext.errors).toEqual([]);
  await ext.context.close();

  await test.step('import into a clean profile and verify integrity', async () => {
    const fresh = await launch();
    const page = await fresh.dashboard('backup');
    await page.getByLabel('Choose a NEXUS backup file').setInputFiles(backupPath);
    await expect(page.getByTestId('preview')).toContainText('1 workspaces, 4 resources, 1 collections, 1 snapshots');
    await page.getByRole('button', { name: 'Import', exact: true }).click();
    await expect(page.getByText(/Import complete/)).toBeVisible();
    const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export backup' }).click()]);
    await download.saveAs(`${shots}/backup2.json`);
    expect(JSON.parse(readFileSync(`${shots}/backup2.json`, 'utf8')).data).toEqual(exported);
    expect(fresh.errors).toEqual([]);
    await fresh.context.close();
  });
});

test('popup, service worker events, focus mode, themes, accessibility', async () => {
  const ext = await launch();
  const target = `${web.a}/popup-target`;
  await (await ext.context.newPage()).goto(target);

  await test.step('popup quick save (active-tab query stubbed: a tab-hosted popup is itself active)', async () => {
    const page = await ext.context.newPage();
    await page.addInitScript(() => {
      const real = chrome.tabs.query.bind(chrome.tabs);
      (chrome.tabs as { query: unknown }).query = async (q: chrome.tabs.QueryInfo) =>
        q.active ? (await real({})).filter((t) => t.url?.includes('popup-target')) : real(q);
    });
    await page.setViewportSize({ width: 370, height: 600 });
    await page.goto(`chrome-extension://${ext.id}/popup.html`);
    await page.getByLabel('Tags').fill('demo');
    await page.getByRole('button', { name: 'Quick save' }).click();
    await expect(page.getByText('✓ In your vault')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Update saved copy' })).toBeVisible();
    await page.screenshot({ path: `${shots}/popup.png` });
    expect(await violations(page)).toEqual([]);

    // A title the user chose must survive "Update saved copy".
    const vault = await ext.dashboard('vault');
    await vault.getByRole('button', { name: 'Edit Page popup-target' }).click();
    await vault.getByLabel('Title').fill('My own title');
    await vault.getByRole('button', { name: 'Save changes' }).click();
    await page.bringToFront();
    await page.getByLabel('Note').fill('second pass');
    await page.getByRole('button', { name: 'Update saved copy' }).click();
    await expect(page.getByText('Saved copy updated')).toBeVisible();
    await expect(vault.getByText('second pass')).toBeVisible();
    await expect(vault.getByRole('button', { name: 'My own title', exact: true })).toBeVisible();
    await vault.close();
    await page.close();
  });

  await test.step('shortcut and context-menu listeners (events dispatched inside the worker)', async () => {
    await ext.worker.evaluate((url) => {
      const clicked = chrome.contextMenus.onClicked as unknown as { dispatch(info: object): void };
      clicked.dispatch({ menuItemId: 'nexus-save-link', linkUrl: url, selectionText: 'Linked page' });
    }, `${web.b}/from-menu`);
    const page = await ext.dashboard('vault');
    await expect(page.getByRole('button', { name: 'Linked page', exact: true })).toBeVisible();
    const commands = await ext.worker.evaluate(async () => (await chrome.commands.getAll()).map((c) => `${c.name}=${c.shortcut}`));
    console.log('registered commands:', commands.join(', '));
    await page.close();
  });

  await test.step('focus mode sets aside unrelated tabs only after confirmation', async () => {
    const page = await ext.dashboard('workspaces');
    await page.getByRole('button', { name: 'New workspace' }).click();
    await page.getByLabel('Name').fill('Focus test');
    await page.getByRole('button', { name: 'Create' }).click();
    await page.getByRole('button', { name: 'Focus', exact: true }).click();
    await page.getByRole('button', { name: 'Set aside 1 other tabs' }).click();
    expect((await tabState(ext.worker)).some((t) => t.url === target)).toBe(true);
    await page.getByRole('button', { name: 'Set aside', exact: true }).click();
    await expect.poll(async () => (await tabState(ext.worker)).some((t) => t.url === target)).toBe(false);
    await page.getByRole('button', { name: 'Exit focus' }).click();
    await expect(page.getByRole('heading', { name: /Set aside/ })).toBeVisible();
    await page.close();
  });

  await test.step('killing the service worker loses nothing', async () => {
    const page = await ext.dashboard('vault');
    await stopWorker(page);
    await page.reload();
    await expect(page.getByRole('button', { name: 'Linked page', exact: true })).toBeVisible();
    await page.close();
  });

  await test.step('accessibility and layout in both themes', async () => {
    const page = await ext.dashboard('overview');
    const problems: string[] = [];
    for (const theme of ['dark', 'light']) {
      await page.goto(`chrome-extension://${ext.id}/dashboard.html#/settings`);
      await page.getByLabel('Theme').selectOption(theme);
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      for (const route of ['overview', 'workspaces', 'tabs', 'vault', 'collections', 'search', 'snapshots', 'backup', 'settings']) {
        await page.goto(`chrome-extension://${ext.id}/dashboard.html#/${route}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        problems.push(...(await violations(page)).map((v) => `[${theme} ${route}] ${v}`));
        if (route === 'overview') await page.screenshot({ path: `${shots}/overview-${theme}.png` });
      }
    }
    await page.setViewportSize({ width: 400, height: 800 });
    for (const route of ['overview', 'tabs', 'vault']) {
      await page.goto(`chrome-extension://${ext.id}/dashboard.html#/${route}`);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `horizontal overflow on ${route}`).toBeLessThanOrEqual(0);
    }
    await page.screenshot({ path: `${shots}/narrow.png` });
    expect(problems).toEqual([]);
  });

  expect(ext.errors).toEqual([]);
  await ext.context.close();
});
