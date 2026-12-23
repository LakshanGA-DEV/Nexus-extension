import { beforeEach, describe, expect, it, vi } from 'vitest';
import Dexie from 'dexie';
import { applyImport, exportBackup, parseBackup, previewImport, readAll } from '../../src/core/backup';
import { db, NexusDB } from '../../src/core/db';
import { errorText } from '../../src/core/errors';
import * as repo from '../../src/core/repo';
import { otherMatches, searchResources } from '../../src/core/search';
import { detectConflict, mergeNotes, resolutionFor } from '../../src/core/sync';
import type { TabInfo } from '../../src/core/types';

const tab = (o: Partial<TabInfo>): TabInfo => ({ id: 1, windowId: 1, index: 0, url: 'https://a.com/', title: 'A', pinned: false, active: false, discarded: false, incognito: false, group: null, ...o });
const merge = { mode: 'merge', onConflict: 'keep-local' } as const;
beforeEach(async () => { await db.delete(); await db.open(); });

describe('resources and workspaces', () => {
  it('detects duplicates by canonical URL, even when saved concurrently', async () => {
    const results = await Promise.all([repo.saveResource({ url: 'https://a.com/x?utm_source=1' }), repo.saveResource({ url: 'https://www.a.com/x/' })]);
    expect(results.map((r) => r.status).sort()).toEqual(['created', 'duplicate']);
    expect(await db.resources.count()).toBe(1);
  });
  it('restores a trashed resource instead of duplicating it, keeping notes', async () => {
    const { resource } = await repo.saveResource({ url: 'https://a.com/', notes: 'keep me' });
    await repo.trashResource(resource.id);
    const again = await repo.saveResource({ url: 'https://a.com/', notes: 'typed now', tags: ['new'] });
    expect(again.status).toBe('restored');
    expect(again.resource).toMatchObject({ notes: 'keep me\n\ntyped now', tags: ['new'] });
  });
  it('will not edit one resource onto the address of another', async () => {
    await repo.saveResource({ url: 'https://a.com/' });
    const b = await repo.saveResource({ url: 'https://b.com/' });
    await expect(repo.updateResource(b.resource.id, { url: 'https://www.a.com/' })).rejects.toThrow('already has');
  });
  it('ignores a workspace that no longer exists', async () => {
    const r = await repo.saveResource({ url: 'https://a.com/', workspaceId: 'deleted-workspace' });
    expect(r.resource.workspaceId).toBeNull();
  });
  it('does not count trashed resources', async () => {
    const a = await repo.saveResource({ url: 'https://a.com/' });
    await repo.saveResource({ url: 'https://b.com/' });
    await repo.trashResource(a.resource.id);
    expect(await repo.countResources()).toBe(1);
  });
  it('rejects unsafe URLs', async () => {
    await expect(repo.saveResource({ url: 'javascript:alert(1)' })).rejects.toThrow();
    const { resource } = await repo.saveResource({ url: 'https://a.com/' });
    await expect(repo.updateResource(resource.id, { url: 'data:text/html,x' })).rejects.toThrow();
  });
  it('deleting a workspace keeps its resources and snapshots', async () => {
    const w = await repo.createWorkspace({ name: 'ML' });
    await repo.saveResource({ url: 'https://a.com/', workspaceId: w.id });
    await repo.createSnapshot(w.id, 's', [tab({})]);
    await repo.deleteWorkspace(w.id);
    expect((await db.resources.toArray())[0]?.workspaceId).toBeNull();
    expect((await db.snapshots.toArray())[0]?.workspaceId).toBeNull();
    expect(await db.syncMeta.get(['workspace', w.id])).toMatchObject({ op: 'delete' });
  });
  it('purging removes collection links', async () => {
    const c = await repo.createCollection('c');
    const { resource } = await repo.saveResource({ url: 'https://a.com/' });
    await repo.addToCollection(c.id, resource.id);
    await repo.purgeResource(resource.id);
    expect(await db.collectionResources.count()).toBe(0);
  });
  it('rolls back the record when the transaction fails', async () => {
    await expect(db.transaction('rw', db.tables, async () => { await repo.createWorkspace({ name: 'x' }); throw new Error('interrupted'); })).rejects.toThrow('interrupted');
    expect(await db.workspaces.count()).toBe(0);
    expect(await db.syncMeta.count()).toBe(0);
  });
  it('upgrades a version 1 database: keeps every record and rebuilds search words', async () => {
    const saved = (await repo.saveResource({ url: 'https://a.com/', notes: `${Array.from({ length: 900 }, (_, i) => `w${i}`).join(' ')} needle` })).resource;
    const { snapshot } = await repo.createSnapshot(null, 'S', [tab({})]);
    const v1 = new Dexie('upgrade-test');
    v1.version(1).stores({
      workspaces: 'id, updatedAt', resources: 'id, canonicalUrl, workspaceId, domain, type, createdAt, *tags, *tokens', collections: 'id, name',
      collectionResources: '[collectionId+resourceId], collectionId, resourceId', snapshots: 'id, workspaceId, createdAt', syncMeta: '[entityType+entityId], status',
    });
    await v1.table('resources').add({ ...saved, tokens: saved.tokens.slice(0, 300) });
    await v1.table('snapshots').add(snapshot);
    v1.close();
    const now = new NexusDB('upgrade-test');
    expect(await now.resources.get(saved.id)).toEqual(saved);
    expect(await now.resources.where('tokens').equals('needle').count()).toBe(1);
    expect(await now.snapshots.get(snapshot.id)).toEqual(snapshot);
    await now.delete();
  });
});

describe('snapshots', () => {
  it('are independent and skip browser pages and incognito tabs', async () => {
    const source = [tab({ id: 1, index: 1 }), tab({ id: 2, index: 0, url: 'https://b.com/', pinned: true }), tab({ id: 3, url: 'chrome://settings' }), tab({ id: 4, incognito: true })];
    const one = await repo.createSnapshot(null, 'one', source);
    const two = await repo.createSnapshot(null, 'two', [tab({ url: 'https://c.com/' })]);
    expect(one.skipped).toBe(2);
    expect(one.snapshot.tabs.map((t) => t.url)).toEqual(['https://b.com/', 'https://a.com/']);
    await repo.deleteSnapshot(two.snapshot.id);
    expect((await db.snapshots.get(one.snapshot.id))?.tabs).toHaveLength(2);
    await expect(repo.createSnapshot(null, 'none', [tab({ url: 'chrome://newtab' })])).rejects.toThrow();
  });
});

describe('search', () => {
  it('matches word prefixes over title, URL, tags and notes, newest first, with filters', async () => {
    const w = await repo.createWorkspace({ name: 'ML' });
    await repo.saveResource({ url: 'https://arxiv.org/abs/1706', title: 'Attention Is All You Need', tags: ['transformers'], workspaceId: w.id });
    await repo.saveResource({ url: 'https://github.com/org/vision', title: 'Vision repo', notes: 'attention maps' });
    const c = await repo.createCollection('read');
    expect((await searchResources('atten')).map((r) => r.title)).toEqual(['Vision repo', 'Attention Is All You Need']);
    expect(await searchResources('atten transf')).toHaveLength(1);
    expect(await searchResources('arxiv')).toHaveLength(1);
    expect(await searchResources('atten', { type: 'repository' })).toHaveLength(1);
    expect(await searchResources('', { workspaceId: w.id })).toHaveLength(1);
    expect(await searchResources('atten', { collectionId: c.id })).toHaveLength(0);
    expect(await searchResources('zzz')).toHaveLength(0);
  });
  it('hides trashed and archived resources unless asked', async () => {
    const a = await repo.saveResource({ url: 'https://a.com/' });
    const b = await repo.saveResource({ url: 'https://b.com/' });
    await repo.trashResource(a.resource.id);
    await repo.updateResource(b.resource.id, { archivedAt: 1 });
    expect(await searchResources('')).toHaveLength(0);
    expect(await searchResources('', { view: 'trash' })).toHaveLength(1);
    expect(await searchResources('', { view: 'archived' })).toHaveLength(1);
  });
});

describe('backup', () => {
  const seed = async () => {
    const w = await repo.createWorkspace({ name: 'ML', tags: ['x'] });
    const c = await repo.createCollection('c');
    const { resource } = await repo.saveResource({ url: 'https://a.com/', notes: 'n', workspaceId: w.id });
    await repo.addToCollection(c.id, resource.id);
    await repo.createSnapshot(w.id, 's', [tab({ group: { key: 5, title: 'g', color: 'blue', collapsed: true } })]);
    return { w, c, resource };
  };
  it('round-trips every record exactly', async () => {
    await seed();
    const before = await readAll();
    const file = await exportBackup();
    await db.delete(); await db.open();
    const parsed = await parseBackup(file);
    expect(parsed).toMatchObject({ checksumOk: true, issues: [] });
    await applyImport(parsed.data, merge);
    expect(await readAll()).toEqual(before);
    expect(await searchResources('n')).toHaveLength(1);
    expect(await previewImport(parsed.data)).toEqual({ added: 0, identical: 4, conflicts: 0, sameUrl: 0 });
  });
  it('keeps local edits on merge conflict, and can use imported instead', async () => {
    const { w } = await seed();
    const { data } = await parseBackup(await exportBackup());
    await repo.updateWorkspace(w.id, { name: 'renamed' });
    expect((await previewImport(data)).conflicts).toBe(1);
    await applyImport(data, merge);
    expect((await db.workspaces.get(w.id))?.name).toBe('renamed');
    await applyImport(data, { mode: 'merge', onConflict: 'use-imported' });
    expect((await db.workspaces.get(w.id))?.name).toBe('ML');
  });
  it('merges a same-URL resource without losing notes or collection links', async () => {
    const { c } = await seed();
    const { data } = await parseBackup(await exportBackup());
    await db.delete(); await db.open();
    const local = await repo.saveResource({ url: 'https://a.com/', notes: 'local' });
    await applyImport(data, merge);
    expect(await db.resources.count()).toBe(1);
    expect((await db.resources.get(local.resource.id))?.notes).toBe('local\n\nn');
    expect(await db.collectionResources.get([c.id, local.resource.id])).toBeTruthy();
  });
  it('strips unsafe URLs, unknown keys and dangling references', async () => {
    await seed();
    const file = JSON.parse(await exportBackup());
    file.data.resources.push({ ...file.data.resources[0], id: 'evil-record-1', url: 'javascript:alert(1)' });
    file.data.resources[0].__proto__x = 'junk';
    file.data.resources[0].workspaceId = 'missing-workspace';
    file.data.snapshots[0].tabs.push({ url: 'file:///etc/passwd' });
    const parsed = await parseBackup(JSON.stringify(file));
    expect(parsed.checksumOk).toBe(false);
    expect(parsed.data.resources).toHaveLength(1);
    expect(parsed.data.resources[0]).not.toHaveProperty('__proto__x');
    expect(parsed.data.resources[0]?.workspaceId).toBeNull();
    expect(parsed.data.snapshots[0]?.tabs).toHaveLength(1);
  });
  it('refuses corrupt, foreign and newer files', async () => {
    for (const bad of ['{', '[]', '{"app":"other","data":{}}', '{"app":"nexus","schemaVersion":99,"data":{}}', '{"app":"nexus","schemaVersion":1,"data":{}}']) {
      await expect(parseBackup(bad)).rejects.toThrow();
    }
  });
  it('replace removes local-only records', async () => {
    await seed();
    const { data } = await parseBackup(await exportBackup());
    await repo.createWorkspace({ name: 'local only' });
    await applyImport(data, { mode: 'replace', onConflict: 'keep-local' });
    expect(await db.workspaces.count()).toBe(1);
  });
});

describe('sync rules (no adapter exists yet)', () => {
  it('detects conflicts by revision', () => {
    expect(detectConflict(1, 1, 1)).toBe('in-sync');
    expect(detectConflict(1, 2, 1)).toBe('push');
    expect(detectConflict(1, 1, 3)).toBe('pull');
    expect(detectConflict(1, 2, 3)).toBe('conflict');
  });
  it('never drops note text', () => {
    expect(mergeNotes('a', 'b')).toContain('a');
    expect(mergeNotes('a', 'b')).toContain('b');
    expect(resolutionFor('snapshot')).toBe('keep-both');
  });
});

describe('private windows', () => {
  it('never saves a private-window page', async () => {
    const { captureTab } = await import('../../src/core/chrome');
    await expect(captureTab({ id: 1, url: 'https://secret.example/', incognito: true })).rejects.toThrow('never saved');
    expect(await repo.countResources()).toBe(0);
  });
});

describe('import into Trash', () => {
  it('brings a trashed page back when the backup has it active', async () => {
    const first = await repo.saveResource({ url: 'https://a.com/', notes: 'from backup' });
    const parsed = await parseBackup(await exportBackup());
    await repo.purgeResource(first.resource.id);
    const local = await repo.saveResource({ url: 'https://a.com/', notes: 'local' });
    await repo.trashResource(local.resource.id);
    expect((await applyImport(parsed.data, merge)).written).toBe(1);
    expect(await db.resources.get(local.resource.id)).toMatchObject({ deletedAt: null, notes: 'local\n\nfrom backup' });
  });
});

describe('renaming snapshots', () => {
  it('rejects an empty name and an unknown snapshot', async () => {
    const { snapshot } = await repo.createSnapshot(null, 'Keep', [tab({})]);
    await expect(repo.renameSnapshot(snapshot.id, '  ')).rejects.toThrow('required');
    await expect(repo.renameSnapshot('nope', 'x')).rejects.toThrow('not found');
    await repo.renameSnapshot(snapshot.id, 'Keep');
    expect((await db.snapshots.get(snapshot.id))!.name).toBe('Keep');
  });
});

describe('search reaches everything', () => {
  it('finds a word at the end of a long note and a tab deep in a big snapshot', async () => {
    await repo.saveResource({ url: 'https://a.com/', notes: `${Array.from({ length: 900 }, (_, i) => `w${i}`).join(' ')} needle` });
    expect(await searchResources('needle')).toHaveLength(1);
    const { snapshot } = await repo.createSnapshot(null, 'Big', Array.from({ length: 150 }, (_, i) => tab({ id: i, index: i, url: `https://s${i}.com/p${i}`, title: `Title${i} alpha${i} beta${i}` })));
    expect(otherMatches.snapshot(snapshot, 'beta149', {})).toBe(true);
  });
  it('applies filters to tabs, workspaces, collections and snapshots', async () => {
    const w = await repo.createWorkspace({ name: 'ML' });
    const c = await repo.createCollection('ML');
    const { snapshot: s } = await repo.createSnapshot(w.id, 'ML', [tab({ url: 'https://docs.python.org/' })]);
    const t = tab({ title: 'ML', url: 'https://docs.python.org/x' });
    const seen = (f: Parameters<typeof otherMatches.tab>[2]) => [otherMatches.tab(t, 'ml', f), otherMatches.workspace(w, 'ml', f), otherMatches.collection(c, 'ml', f), otherMatches.snapshot(s, 'ml', f)];
    expect(seen({})).toEqual([true, true, true, true]);
    expect(seen({ domain: 'python' })).toEqual([true, false, false, true]);
    expect(seen({ domain: 'github' })).toEqual([false, false, false, false]);
    expect(seen({ workspaceId: w.id })).toEqual([false, true, false, true]);
    expect(seen({ workspaceId: 'other' })).toEqual([false, false, false, false]);
    expect(seen({ collectionId: c.id })).toEqual([false, false, true, false]);
    expect(seen({ type: 'paper' })).toEqual([false, false, false, false]);
    expect(seen({ since: Date.now() + 1000 })).toEqual([false, false, false, false]);
  });
});

describe('storage full', () => {
  it('explains a wrapped quota error and saves nothing', async () => {
    const add = vi.spyOn(db.syncMeta, 'put').mockImplementation(() => { throw Object.assign(new Error('x'), { name: 'AbortError', inner: { name: 'QuotaExceededError' } }); });
    const error: unknown = await repo.saveResource({ url: 'https://a.com/' }).catch((e: unknown) => e);
    add.mockRestore();
    expect(errorText(error)).toContain('Storage is full');
    expect(await db.resources.count()).toBe(0);
  });
});

it('emptying Trash deletes only trashed resources and their links', async () => {
  const a = (await repo.saveResource({ url: 'https://a.com/' })).resource, b = (await repo.saveResource({ url: 'https://b.com/' })).resource;
  const c = await repo.createCollection('C');
  await repo.addToCollection(c.id, a.id); await repo.addToCollection(c.id, b.id);
  await repo.trashResource(a.id);
  expect(await repo.emptyTrash()).toBe(1);
  expect((await db.resources.toArray()).map((r) => r.id)).toEqual([b.id]);
  expect(await db.collectionResources.count()).toBe(1);
});
