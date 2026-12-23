import { createMenus, onCommand, onMenuClick } from './handlers';

// Listeners are registered synchronously at top level so Chrome can wake the worker for them.
// No state is kept in memory between events.
chrome.runtime.onInstalled.addListener(() => void createMenus());
chrome.runtime.onStartup.addListener(() => void chrome.action.setBadgeText({ text: '' }));
chrome.commands.onCommand.addListener((command, tab) => void onCommand(command, tab));
chrome.contextMenus.onClicked.addListener((info, tab) => void onMenuClick(info, tab));
