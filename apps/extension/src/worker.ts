// The service worker. It is the only part that contacts a site, and the browser lets it reach only
// the ones in .factory/product.json. It stops when idle, so it keeps nothing in memory.
import { onMessage } from './messages.ts';

// Added as the worker starts, so that a message can wake it.
chrome.runtime.onMessage.addListener(onMessage);
chrome.action.onClicked.addListener(() => {
  void chrome.runtime.openOptionsPage();
});
