// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { exportBackup } from '../../src/core/backup';
import { db } from '../../src/core/db';
import * as repo from '../../src/core/repo';
import type { TabInfo } from '../../src/core/types';
import { UiProvider } from '../../src/ui/kit';
import { Backup, SettingsPage } from '../../src/ui/pages/Data';
import { TabsPage } from '../../src/ui/pages/Tabs';
import { LIST_LIMIT, MoreNote, Vault } from '../../src/ui/pages/Vault';
import { SnapshotsPage } from '../../src/ui/pages/Workspaces';
import { stubChrome } from './chrome-stub';

const show = (ui: ReactNode) => render(<UiProvider>{ui}</UiProvider>);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const openTab = (id: number, title: string, url: string) => ({ id, windowId: 1, index: id, url, title, pinned: false, active: false, discarded: false, incognito: false, groupId: -1 });
const info = (o: Partial<TabInfo>): TabInfo => ({ id: 1, windowId: 1, index: 0, url: 'https://a.com/', title: 'A', pinned: false, active: false, discarded: false, incognito: false, group: null, ...o });

beforeEach(async () => { stubChrome(); await db.delete(); await db.open(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('snapshots', () => {
  it('renames a snapshot and leaves its tabs alone', async () => {
    const { snapshot } = await repo.createSnapshot(null, 'Old name', [info({})]);
    show(<SnapshotsPage />);
    await screen.findByRole('heading', { name: 'Old name' });
    click('Rename snapshot Old name');
    type('New name', 'Literature review');
    click('Save name');
    await screen.findByRole('heading', { name: 'Literature review' });
    expect((await db.snapshots.get(snapshot.id))!.tabs).toEqual(snapshot.tabs);
  });
  it('does not delete when the confirmation is cancelled', async () => {
    await repo.createSnapshot(null, 'Keep me', [info({})]);
    show(<SnapshotsPage />);
    await screen.findByRole('heading', { name: 'Keep me' });
    click('Delete snapshot Keep me');
    click('Cancel');
    expect(await db.snapshots.count()).toBe(1);
  });
});

describe('tab manager', () => {
  it('saves selected tabs straight into a collection, including one already in the vault', async () => {
    const stub = stubChrome([openTab(1, 'One', 'https://one.com/'), openTab(2, 'Two', 'https://two.com/'), openTab(3, 'Settings', 'chrome://settings/')]);
    const c = await repo.createCollection('Reading');
    await repo.saveResource({ url: 'https://one.com/', notes: 'mine' });
    show(<TabsPage />);
    for (const t of ['One', 'Two', 'Settings']) fireEvent.click(await screen.findByLabelText(`Select ${t}`));
    await screen.findByRole('option', { name: 'Reading' });
    type('Save to collection', c.id);
    await screen.findByText('Added to Reading: 1 saved, 1 already in vault, 1 unsupported');
    expect(await db.collectionResources.where('collectionId').equals(c.id).count()).toBe(2);
    expect((await db.resources.where('canonicalUrl').equals('https://one.com/').first())!.notes).toBe('mine');
    expect(stub.tabs.remove).not.toHaveBeenCalled();
  });
  it('moves an already saved tab to the chosen workspace only after asking', async () => {
    stubChrome([openTab(1, 'One', 'https://one.com/')]);
    const from = await repo.createWorkspace({ name: 'From' }), to = await repo.createWorkspace({ name: 'To' });
    const { resource } = await repo.saveResource({ url: 'https://one.com/', workspaceId: from.id, notes: 'mine' });
    const where = async () => (await db.resources.get(resource.id))!.workspaceId;
    show(<TabsPage />);
    fireEvent.click(await screen.findByLabelText('Select One'));
    await screen.findByRole('option', { name: /To/ });
    type('Target workspace', to.id);
    click('Save to vault');
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    await screen.findByText(/left unchanged/);
    expect(await where()).toBe(from.id);
    click('Save to vault');
    fireEvent.click(await screen.findByRole('button', { name: 'Move' }));
    await screen.findByText(/1 moved here/);
    expect(await where()).toBe(to.id);
    expect((await db.resources.get(resource.id))!.notes).toBe('mine');
  });
  it('closes tabs only after confirmation', async () => {
    const stub = stubChrome([openTab(1, 'One', 'https://one.com/')]);
    show(<TabsPage />);
    fireEvent.click(await screen.findByLabelText('Select One'));
    click('Close');
    expect(stub.tabs.remove).not.toHaveBeenCalled();
    click('Close tabs');
    await waitFor(() => expect(stub.tabs.remove).toHaveBeenCalledWith([1]));
  });
});

describe('vault', () => {
  it('moves to Trash, then restores', async () => {
    await repo.saveResource({ url: 'https://a.com/', title: 'Paper' });
    show(<Vault />);
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Paper' }));
    await screen.findByText('Nothing here yet');
    click('Trash');
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    await waitFor(async () => expect(await repo.countResources()).toBe(1));
  });
  it('shows page text as text, never as HTML', async () => {
    await repo.saveResource({ url: 'https://a.com/', title: '<img src=x onerror=alert(1)>' });
    const { container } = show(<Vault />);
    await screen.findByRole('button', { name: '<img src=x onerror=alert(1)>' });
    expect(container.querySelector('[onerror]')).toBeNull();
  });
});

it('says so when a long list is cut off', () => {
  const list = (n: number) => Array.from({ length: n }) as never[];
  const { rerender, container } = render(<MoreNote list={list(LIST_LIMIT)} />);
  expect(container.textContent).toBe('');
  rerender(<MoreNote list={list(LIST_LIMIT + 1)} />);
  expect(container.textContent).toContain('Showing the newest 500');
});

describe('replace import', () => {
  const start = async () => {
    await repo.saveResource({ url: 'https://imported.com/' });
    const text = await exportBackup();
    await db.resources.clear();
    await repo.saveResource({ url: 'https://local.com/' });
    show(<Backup />);
    fireEvent.change(screen.getByLabelText('Choose a NEXUS backup file'), { target: { files: [{ name: 'b.json', size: text.length, text: async () => text }] } });
    await screen.findByTestId('preview');
    type('Mode', 'replace');
    click('Import');
    return within(await screen.findByRole('dialog'));
  };
  const urls = async () => (await db.resources.toArray()).map((r) => r.url);

  it('needs the typed word, then replaces', async () => {
    URL.createObjectURL = vi.fn(() => 'blob:x');
    URL.revokeObjectURL = vi.fn();
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const dialog = await start();
    expect((dialog.getByRole('button', { name: 'Replace my data' }) as HTMLButtonElement).disabled).toBe(true);
    type(/Type REPLACE/, 'REPLACE');
    click('Replace my data');
    await screen.findByText(/Import complete/);
    expect(await urls()).toEqual(['https://imported.com/']);
  });
  it('keeps local data when the safety backup fails', async () => {
    URL.createObjectURL = vi.fn(() => { throw new Error('disk full'); });
    await start();
    type(/Type REPLACE/, 'REPLACE');
    click('Replace my data');
    await screen.findByText('disk full');
    expect(await urls()).toEqual(['https://local.com/']);
  });
});

it('settings say plainly that sync does not exist', () => {
  show(<SettingsPage />);
  expect(screen.getByText(/Not implemented\. Cloud sync/)).toBeTruthy();
});
