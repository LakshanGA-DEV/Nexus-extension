import { expect, test } from '@playwright/test';
import { launch, serve } from './harness';

test('two windows restore separately, with a collapsed group and a pinned tab', async () => {
  const web = await serve();
  const ext = await launch();
  const layout = () => ext.worker.evaluate(async () => {
    const groups = new Map((await chrome.tabGroups.query({})).map((g) => [g.id, `${g.title}/${g.color}/${g.collapsed ? 'collapsed' : 'open'}`]));
    const windows = await chrome.windows.getAll({ populate: true });
    return windows.map((w) => w.tabs!.map((t) => ({ url: (t.url || t.pendingUrl)!.replace(/^https?:..[^/]+/, ''), pinned: t.pinned, group: groups.get(t.groupId) ?? null })))
      .filter((tabs) => tabs[0]!.url.startsWith('/w')).map((tabs) => JSON.stringify(tabs)).sort();
  });
  await ext.worker.evaluate(async (base) => {
    const one = (await chrome.windows.create({ url: [`${base}/w1a`, `${base}/w1b`, `${base}/w1c`, `${base}/w1d`] }))!;
    await chrome.tabs.update(one.tabs![0]!.id!, { pinned: true });
    const id = await chrome.tabs.group({ tabIds: [one.tabs![1]!.id!, one.tabs![2]!.id!], createProperties: { windowId: one.id } });
    await chrome.tabs.update(one.tabs![3]!.id!, { active: true });
    await chrome.tabGroups.update(id, { title: 'Papers', color: 'green', collapsed: true });
    await chrome.windows.create({ url: [`${base}/w2a`, `${base}/w2b`] });
  }, web.a);
  await expect.poll(() => ext.worker.evaluate(async () => (await chrome.tabs.query({ status: 'complete' })).filter((t) => t.url?.includes('/w')).length)).toBe(6);
  const before = await layout();
  expect(before).toHaveLength(2);
  expect(before[0]).toContain('Papers/green/collapsed');

  let page = await ext.dashboard('tabs');
  await page.getByLabel('Search open tabs').fill('Page w');
  await page.getByRole('button', { name: 'Select all shown' }).click();
  await page.getByRole('button', { name: 'Save as snapshot' }).click();
  await expect(page.getByText('Snapshot saved with 6 tabs')).toBeVisible();
  await page.close();
  await ext.worker.evaluate(async () => { for (const w of await chrome.windows.getAll({ populate: true })) if (w.tabs!.some((t) => t.url?.includes('/w1') || t.url?.includes('/w2'))) await chrome.windows.remove(w.id!); });
  expect(await layout()).toEqual([]);

  page = await ext.dashboard('snapshots');
  await page.getByRole('button', { name: 'Restore all in new window' }).click();
  await expect(page.getByText(/^Opened 6 tabs$/)).toBeVisible();
  await expect.poll(layout).toEqual(before);
  expect(ext.errors).toEqual([]);
  await ext.context.close();
  web.server.close();
});
