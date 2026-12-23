import { captureTab } from '../core/chrome';
import { errorText } from '../core/errors';
import { saveResource } from '../core/repo';
import { getSettings } from '../core/settings';

export const MENU_PAGE = 'nexus-save-page';
export const MENU_LINK = 'nexus-save-link';

/** removeAll first, so running this twice is harmless. */
export async function createMenus(): Promise<void> {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: MENU_PAGE, title: 'Save page to NEXUS', contexts: ['page'] });
  chrome.contextMenus.create({ id: MENU_LINK, title: 'Save link to NEXUS', contexts: ['link'] });
}

async function badge(ok: boolean, title: string): Promise<void> {
  await chrome.action.setBadgeBackgroundColor({ color: ok ? '#7c3aed' : '#dc2626' });
  await chrome.action.setBadgeText({ text: ok ? '✓' : '!' });
  await chrome.action.setTitle({ title: `NEXUS: ${title}` });
  setTimeout(() => void chrome.action.setBadgeText({ text: '' }), 2500);
}

async function report(save: () => Promise<{ status: string }>): Promise<void> {
  try {
    const { status } = await save();
    await badge(true, status === 'duplicate' ? 'already saved' : 'saved');
  } catch (e) {
    await badge(false, errorText(e));
  }
}

export async function onCommand(command: string, tab?: chrome.tabs.Tab): Promise<void> {
  if (command !== 'save-page') return;
  const active = tab ?? (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0];
  if (!active) return;
  const { currentWorkspaceId } = await getSettings();
  await report(() => captureTab(active, { workspaceId: currentWorkspaceId }));
}

export async function onMenuClick(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab): Promise<void> {
  if (tab?.incognito) return badge(false, 'private-window pages are never saved');
  const { currentWorkspaceId } = await getSettings();
  if (info.menuItemId === MENU_LINK) {
    // The linked page is never fetched, so only what Chrome gives us is stored.
    await report(() => saveResource({ url: info.linkUrl ?? '', title: info.selectionText, workspaceId: currentWorkspaceId }));
  } else if (info.menuItemId === MENU_PAGE && tab) {
    await report(() => captureTab(tab, { workspaceId: currentWorkspaceId }));
  }
}
