import { expect, test } from '@playwright/test';
import { spawnSync } from 'node:child_process';
import { launch } from './harness';

test('saved data survives the browser being killed', async () => {
  test.skip(process.platform === 'win32', 'uses pkill');
  const ext = await launch();
  const page = await ext.dashboard('vault');
  await page.getByText('Add links').click();
  await page.getByLabel('Links to add').fill('https://example.org/before-crash');
  await page.getByRole('button', { name: 'Add to vault' }).click();
  await expect(page.getByText('1 added')).toBeVisible();
  const closed = ext.context.waitForEvent('close');
  expect(spawnSync('pkill', ['-9', '-f', `user-data-dir=${ext.profile}`]).status).toBe(0);
  await closed;

  const again = await launch(ext.profile);
  const vault = await again.dashboard('vault');
  await expect(vault.getByRole('listitem').filter({ hasText: 'before-crash' })).toBeVisible();
  expect(again.errors).toEqual([]);
  await again.context.close();
});
