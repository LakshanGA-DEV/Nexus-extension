import { expect, test } from '@playwright/test';
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import { launch, serve } from './harness';

for (const [total, tabCounts] of [[500, [20, 50]], [5000, [100]]] as const) test(`${total} resources and ${tabCounts.join(', ')} tabs`, async () => {
  const web = await serve();
  mkdirSync('test-results', { recursive: true });
  const workspaces = Array.from({ length: 30 }, (_, i) => ({ id: `workspace-${String(i).padStart(4, '0')}`, name: `Workspace ${i}`, createdAt: 1, updatedAt: 1 }));
  const words = ['neural', 'graph', 'vision', 'language', 'robot', 'kernel', 'bayes', 'search'];
  const resources = Array.from({ length: total }, (_, i) => ({
    id: `resource-${String(i).padStart(6, '0')}`, url: `https://site${i % 50}.example/${words[i % 8]}/${i}`,
    title: `${words[i % 8]} ${words[(i * 3) % 8]} study ${i}`, tags: [words[(i * 5) % 8]], notes: `note ${i}`,
    workspaceId: workspaces[i % 30]!.id, createdAt: i, updatedAt: i, archivedAt: null, deletedAt: null,
  }));
  const data = { workspaces, resources, collections: [], collectionResources: [], snapshots: [] };
  const file = `test-results/big-${total}.json`;
  writeFileSync(file, JSON.stringify({ app: 'nexus', schemaVersion: 1, checksum: createHash('sha256').update(JSON.stringify(data)).digest('hex'), data }));

  const ext = await launch();
  const results: Record<string, string> = {};
  const time = async (name: string, fn: () => Promise<unknown>) => { const t = Date.now(); await fn(); results[name] = `${Date.now() - t} ms`; };

  let page = await ext.dashboard('backup');
  await time('parse + preview backup', async () => { await page.getByLabel('Choose a NEXUS backup file').setInputFiles(file); await expect(page.getByTestId('preview')).toBeVisible({ timeout: 60_000 }); });
  await time('import resources', async () => { await page.getByRole('button', { name: 'Import', exact: true }).click(); await expect(page.getByText(/Import complete/)).toBeVisible({ timeout: 90_000 }); });
  await page.close();

  await time('dashboard vault load', async () => { page = await ext.dashboard('vault'); await expect(page.getByRole('listitem').filter({ hasText: `study ${total - 1}` })).toBeVisible(); });
  await time('search (rare term)', async () => { await page.getByLabel('Search vault').fill('study 234'); await expect(page.getByRole('button', { name: 'vision bayes study 234', exact: true })).toBeVisible(); });
  await time('search (term matching 1/8 of records)', async () => { await page.getByLabel('Search vault').fill('kernel stu'); await expect(page.getByRole('button', { name: 'vision bayes study 234', exact: true })).toBeHidden(); await expect(page.getByRole('button', { name: /^kernel/ }).first()).toBeVisible(); });
  const cdp = await ext.context.newCDPSession(page);
  await cdp.send('Performance.enable');
  results['vault page JS heap'] = `${((await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'JSHeapUsedSize')!.value / 1048576).toFixed(1)} MB`;
  await time('popup load', async () => { const p = await ext.context.newPage(); await p.goto(`chrome-extension://${ext.id}/popup.html`); await expect(p.getByRole('button', { name: 'Open dashboard ↗' })).toBeVisible(); await p.close(); });
  await page.close();

  for (const n of tabCounts) {
    const windowId = await ext.worker.evaluate(async ([base, count]) => {
      const w = await chrome.windows.create({ url: `${base}/n${count}-0` });
      for (let i = 1; i < count; i++) await chrome.tabs.create({ windowId: w!.id, url: `${base}/n${count}-${i}`, active: false });
      return w!.id!;
    }, [web.a, n] as const);
    await expect.poll(() => ext.worker.evaluate(async (id) => (await chrome.tabs.query({ status: 'complete', windowId: id })).length, windowId), { timeout: 60_000 }).toBe(n);
    await time(`tab manager, ${n} tabs`, async () => { page = await ext.dashboard('tabs'); await expect(page.getByLabel(`Select Page n${n}-${n - 1}`, { exact: true })).toBeVisible(); });
    await page.getByLabel('Search open tabs').fill(`Page n${n}-`);
    await page.getByRole('button', { name: 'Select all shown' }).click();
    await time(`snapshot ${n} tabs`, async () => { await page.getByRole('button', { name: 'Save as snapshot' }).click(); await expect(page.getByText(`Snapshot saved with ${n} tabs`)).toBeVisible(); });
    await page.goto(`chrome-extension://${ext.id}/dashboard.html#/snapshots`);
    await time(`restore ${n} tabs`, async () => {
      await page.getByRole('button', { name: 'Restore all in new window' }).first().click();
      if (n > 20) await page.getByRole('button', { name: 'Open tabs', exact: true }).click();
      await expect(page.getByText(`Opened ${n} tabs`)).toBeVisible({ timeout: 60_000 });
    });
    await page.close();
  }

  console.table(results);
  writeFileSync(`test-results/performance-${total}.json`, JSON.stringify(results, null, 2));
  expect(ext.errors).toEqual([]);
  await ext.context.close();
  web.server.close();
});
