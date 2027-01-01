// The toolbar button. It opens the shortlist, or brings the open one to the front. When it can't, the button says so.

/** The press that is being answered. One that comes meanwhile asks for the same, and joins it. */
let answering: Promise<void> | undefined;

export function openShortlist(): Promise<void> {
  answering ??= showShortlist()
    .then(clearFailure, showFailure)
    .finally(() => {
      answering = undefined;
    });
  return answering;
}

// A press opens no page of its own, so a failure is said on the button. The browser keeps that while the worker
// is stopped. The title is what a pointer or a screen reader is told.
// https://developer.chrome.com/docs/extensions/reference/api/action#method-setBadgeText
// https://developer.chrome.com/docs/extensions/reference/api/action#method-setTitle
async function tellOnButton(text: string, title: string): Promise<void> {
  await Promise.all([chrome.action.setBadgeText({ text }), chrome.action.setTitle({ title })]);
}

function showFailure(): Promise<void> {
  return tellOnButton('!', "The shortlist couldn't open. Press to try again.");
}

function clearFailure(): Promise<void> {
  return tellOnButton('', chrome.runtime.getManifest().action?.default_title ?? '');
}

// The extension's own tabs, which chrome.tabs can't look for without the 'tabs' permission.
// https://developer.chrome.com/docs/extensions/reference/api/runtime#method-getContexts
async function findTab(url: string) {
  const [tab] = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] });
  return tab;
}

async function showShortlist(): Promise<void> {
  const url = chrome.runtime.getURL('shortlist.html');
  const open = await findTab(url);
  if (open) {
    await chrome.tabs.update(open.tabId, { active: true });
    // Making the tab active doesn't raise its window.
    await chrome.windows.update(open.windowId, { focused: true });
    return;
  }
  await chrome.tabs.create({ url });
  // A new tab isn't found until its page is there. Until then another press would open a second one, so this
  // one isn't done. It gives up after 2 seconds, in case the tab is closed at once.
  for (let tries = 0; tries < 100 && !(await findTab(url)); tries += 1) {
    await new Promise((done) => setTimeout(done, 20));
  }
}
