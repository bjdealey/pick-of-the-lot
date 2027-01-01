import { beforeEach, expect, test, vi } from 'vitest';
import { openShortlist } from './open-shortlist.ts';

const own = 'chrome-extension://ourid/';
const shortlist = `${own}shortlist.html`;

/** The tabs that show a page of the extension. */
let tabs: { tabId: number; windowId: number; documentUrl: string }[];
const getContexts = vi.fn(async (filter: chrome.runtime.ContextFilter) =>
  tabs.filter(
    (tab) => filter.contextTypes?.includes('TAB') && filter.documentUrls?.includes(tab.documentUrl),
  ),
);
const create = vi.fn(async ({ url }: chrome.tabs.CreateProperties) => {
  tabs.push({ tabId: tabs.length + 1, windowId: 1, documentUrl: url! });
});
const updateTab = vi.fn(async () => undefined);
const updateWindow = vi.fn(async () => undefined);

beforeEach(() => {
  tabs = [];
  vi.clearAllMocks();
  vi.stubGlobal('chrome', {
    runtime: { getURL: (path: string) => `${own}${path}`, getContexts },
    tabs: { create, update: updateTab },
    windows: { update: updateWindow },
  });
});

test('opens the shortlist in a new tab when none is open', async () => {
  await openShortlist();

  expect(create).toHaveBeenCalledExactlyOnceWith({ url: shortlist });
  expect(updateTab).not.toHaveBeenCalled();
  expect(updateWindow).not.toHaveBeenCalled();
});

test('brings the open shortlist and its window to the front, and opens no second one', async () => {
  tabs = [{ tabId: 7, windowId: 3, documentUrl: shortlist }];

  await openShortlist();

  expect(updateTab).toHaveBeenCalledExactlyOnceWith(7, { active: true });
  expect(updateWindow).toHaveBeenCalledExactlyOnceWith(3, { focused: true });
  expect(create).not.toHaveBeenCalled();
});

test('does not take another page of the extension for the shortlist', async () => {
  tabs = [{ tabId: 7, windowId: 3, documentUrl: `${own}settings.html` }];

  await openShortlist();

  expect(create).toHaveBeenCalledExactlyOnceWith({ url: shortlist });
  expect(updateTab).not.toHaveBeenCalled();
});

test('opens one tab when the button is pressed again before the page is there', async () => {
  // As Chrome does: the new tab is listed only once its page is there.
  create.mockImplementationOnce(async ({ url }) => {
    setTimeout(() => tabs.push({ tabId: 7, windowId: 3, documentUrl: url! }), 50);
  });

  const first = openShortlist();
  await new Promise((done) => setTimeout(done, 10));
  await Promise.all([first, openShortlist()]);

  expect(create).toHaveBeenCalledTimes(1);

  await openShortlist();

  expect(create).toHaveBeenCalledTimes(1);
  expect(updateTab).toHaveBeenLastCalledWith(7, { active: true });
});
