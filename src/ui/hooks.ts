import { useEffect, useState, useSyncExternalStore } from 'react';
import { listTabs } from '../core/chrome';
import { DEFAULTS, getSettings, onSettings, type Settings } from '../core/settings';
import type { TabInfo } from '../core/types';

export function useSettings(): Settings {
  const [settings, set] = useState(DEFAULTS);
  useEffect(() => { void getSettings().then(set); return onSettings(set); }, []);
  return settings;
}

export function useTheme(theme: Settings['theme']) {
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: light)');
    const apply = () => { document.documentElement.dataset.theme = theme === 'system' ? (media.matches ? 'light' : 'dark') : theme; };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

/** Refreshes on browser events (debounced), never by polling. */
export function useTabs(): TabInfo[] | undefined {
  const [tabs, setTabs] = useState<TabInfo[]>();
  useEffect(() => {
    let timer: number | undefined;
    const load = () => { void listTabs().then(setTabs); };
    const later = () => { clearTimeout(timer); timer = window.setTimeout(load, 150); };
    const events = [chrome.tabs.onCreated, chrome.tabs.onUpdated, chrome.tabs.onRemoved, chrome.tabs.onMoved, chrome.tabs.onActivated, chrome.tabs.onAttached, chrome.tabs.onDetached, chrome.tabGroups.onCreated, chrome.tabGroups.onUpdated, chrome.tabGroups.onRemoved];
    events.forEach((e) => e.addListener(later));
    load();
    return () => { clearTimeout(timer); events.forEach((e) => e.removeListener(later)); };
  }, []);
  return tabs;
}

const subscribe = (fn: () => void) => { addEventListener('hashchange', fn); return () => removeEventListener('hashchange', fn); };
export function useRoute(): [string, string] {
  const hash = useSyncExternalStore(subscribe, () => location.hash);
  const [, page = 'overview', id = ''] = hash.split('/');
  return [page || 'overview', id];
}
export const go = (path: string) => { location.hash = `/${path}`; };
