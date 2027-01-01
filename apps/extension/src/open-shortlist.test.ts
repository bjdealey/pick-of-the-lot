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

/** What the toolbar button shows. */
let button: { badge: string; title: string };
const setBadgeText = vi.fn(async ({ text }: chrome.action.BadgeTextDetails) => {
  button.badge = text!;
});
const setTitle = vi.fn(async ({ title }: chrome.action.TitleDetails) => {
  button.title = title;
});
const usual = { badge: '', title: 'Pick of the Lot' };
const failed = { badge: '!', title: "The shortlist couldn't open. Press to try again." };

beforeEach(() => {
  tabs = [];
  button = { ...usual };
  vi.clearAllMocks();
  vi.stubGlobal('chrome', {
    runtime: {
      getURL: (path: string) => `${own}${path}`,
      getContexts,
      getManifest: () => ({ action: { default_title: usual.title } }),
    },
    action: { setBadgeText, setTitle },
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

// The tab or its window can be closed while it's being brought to the front.
test.each([
  ['the tabs are looked for', getContexts],
  ['a new tab is made', create],
])("says on the button that the shortlist couldn't open when it fails as %s", async (_, call) => {
  call.mockRejectedValueOnce(new Error('No tab'));

  await openShortlist();

  expect(button).toEqual(failed);
});

test.each([
  ['the open tab is made active', updateTab],
  ['its window is raised', updateWindow],
])("says on the button that the shortlist couldn't open when it fails as %s", async (_, call) => {
  tabs = [{ tabId: 7, windowId: 3, documentUrl: shortlist }];
  call.mockRejectedValueOnce(new Error('No tab with id: 7.'));

  await openShortlist();

  expect(button).toEqual(failed);
});

test('leaves the message in place until an open works, and then clears it', async () => {
  create
    .mockRejectedValueOnce(new Error('No window'))
    .mockRejectedValueOnce(new Error('No window'));

  await openShortlist();
  expect(button).toEqual(failed);

  await openShortlist();
  expect(button).toEqual(failed);

  await openShortlist();
  expect(button).toEqual(usual);
  expect(create).toHaveBeenCalledTimes(3);
});
