import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { launch, serve, stopWorker } from './harness';

/** Operating-system key presses and clicks, so Linux with a display and xdotool only. */
const x = (...args: string[]) => execFileSync('xdotool', args);
const available = () => { try { x('version'); return process.platform === 'linux' && !!process.env.DISPLAY; } catch { return false; } };

test('real shortcut, popup and right-click; events wake a stopped worker', async () => {
  test.skip(!available(), 'needs Linux, DISPLAY and xdotool');
  const web = await serve();
  const ext = await launch(undefined, true);
  const page = ext.context.pages()[0]!;
  const vault = await ext.dashboard('vault');
  const saved = (name: string) => vault.getByRole('listitem').filter({ hasText: name });
  const visit = async (p: Page, path: string) => { await p.goto(`${web.a}/${path}`); await p.bringToFront(); await p.waitForTimeout(700); };
  const menu = async (px: number, py: number, itemsUp: number) => {
    const o = await page.evaluate(() => [screenX, screenY + outerHeight - innerHeight] as const);
    x('mousemove', String(o[0] + px), String(o[1] + py), 'click', '3');
    await page.waitForTimeout(700);
    for (let i = 0; i < itemsUp; i++) x('key', 'Up'); // NEXUS sits just above Chrome's own last items
    x('key', 'Return');
  };

  await test.step('Alt+Shift+S saves the page with its description', async () => {
    await visit(page, 'by-shortcut');
    const status = await stopWorker(vault);
    x('key', 'alt+shift+s');
    await expect(saved('Page by-shortcut')).toContainText('About by-shortcut');
    expect(status()).toBe('running');
  });
  await test.step('Ctrl+Shift+K opens the popup; keyboard alone saves', async () => {
    await visit(page, 'by-popup');
    x('key', 'ctrl+shift+k');
    await page.waitForTimeout(1500);
    x('key', 'Tab', 'Tab', 'Tab'); x('type', 'fromkeys'); x('key', 'Tab', 'Tab', 'Return');
    await expect(saved('Page by-popup')).toContainText('About by-popup');
    await expect(saved('Page by-popup')).toContainText('#fromkeys');
    x('key', 'Escape');
  });
  await test.step('right-click saves a page', async () => {
    await visit(page, 'by-menu');
    const status = await stopWorker(vault);
    await menu(500, 400, 3);
    await expect(saved('Page by-menu')).toContainText('About by-menu');
    expect(status()).toBe('running');
  });
  await test.step('right-click saves a link without opening it', async () => {
    await visit(page, 'has-link');
    await page.evaluate((u) => { document.body.innerHTML = `<a href="${u}" style="font-size:60px">link</a>`; }, `${web.b}/by-link`);
    const status = await stopWorker(vault);
    await menu(40, 50, 2);
    await expect(saved('/by-link')).toBeVisible();
    expect(status()).toBe('running');
  });
  expect(ext.errors).toEqual([]);
  await ext.context.close();
  web.server.close();
});
