export interface Settings {
  theme: 'system' | 'dark' | 'light';
  currentWorkspaceId: string | null;
  inactiveDays: number;
}
export const DEFAULTS: Settings = { theme: 'system', currentWorkspaceId: null, inactiveDays: 7 };

export async function getSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get('settings');
  return { ...DEFAULTS, ...(stored.settings as Partial<Settings> | undefined) };
}
export async function setSettings(patch: Partial<Settings>): Promise<void> {
  await chrome.storage.local.set({ settings: { ...(await getSettings()), ...patch } });
}
export function onSettings(fn: (s: Settings) => void): () => void {
  const listener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
    if (area === 'local' && changes.settings) fn({ ...DEFAULTS, ...(changes.settings.newValue as Partial<Settings>) });
  };
  chrome.storage.onChanged.addListener(listener);
  return () => chrome.storage.onChanged.removeListener(listener);
}
