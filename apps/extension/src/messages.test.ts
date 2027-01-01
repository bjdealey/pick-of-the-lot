import { beforeEach, expect, test, vi } from 'vitest';
import type { Answer } from '@pick-of-the-lot/shared';
import { onMessage } from './messages.ts';
import { listener, type Handler, type Handlers } from './router.ts';

const own = 'chrome-extension://ourid/';
const page = { id: 'ourid', url: `${own}settings.html` };
const content = {
  id: 'ourid',
  url: 'https://www.sytner.co.uk/used-cars',
  tab: { id: 1 } as chrome.tabs.Tab,
};
const save = { type: 'save-settings', settings: { normalMiles: 8_000, heavyMiles: 20_000 } };
const invalid = { ok: false, error: 'invalid' };
const done = { ok: true, value: null };

/** What is in storage, and each call to it in order. Every call takes a while, as in a browser. */
let store: Record<string, unknown>;
let calls: string[];
const later = () => new Promise((resolve) => setTimeout(resolve, 1));
const get = vi.fn(async (key: string) => {
  calls.push('get');
  await later();
  return key in store ? { [key]: structuredClone(store[key]) } : {};
});
const set = vi.fn(async (items: Record<string, unknown>) => {
  calls.push('set');
  await later();
  Object.assign(store, structuredClone(items));
});

beforeEach(() => {
  store = {};
  calls = [];
  get.mockClear();
  set.mockClear();
  vi.stubGlobal('chrome', {
    runtime: { id: 'ourid', getURL: (path: string) => `${own}${path}` },
    storage: { local: { get, set } },
  });
});

function send(
  message: unknown,
  sender: chrome.runtime.MessageSender = page,
  take = onMessage,
): Promise<Answer<unknown>> {
  return new Promise((resolve) => {
    take(message, sender, resolve);
  });
}

test('stores the mileage numbers from the settings page', async () => {
  expect(await send(save)).toEqual(done);
  expect(store.settings).toEqual({ normalMiles: 8_000, heavyMiles: 20_000 });
});

test('takes the smallest and the largest number', async () => {
  const settings = { normalMiles: 1_000, heavyMiles: 50_000 };
  expect(await send({ type: 'save-settings', settings })).toEqual(done);
  expect(store.settings).toEqual(settings);
});

test('stores only the two numbers, and keeps the fields it does not know', async () => {
  store.settings = { later: 1 };
  const settings = { normalMiles: 8_000, heavyMiles: 20_000, extra: 'x' };
  expect(await send({ type: 'save-settings', settings })).toEqual(done);
  expect(store.settings).toEqual({ normalMiles: 8_000, heavyMiles: 20_000, later: 1 });
});

test('gives the same result when sent twice', async () => {
  expect(await send(save)).toEqual(done);
  expect(await send(save)).toEqual(done);
  expect(store.settings).toEqual(save.settings);
});

test.each([
  undefined,
  null,
  'x',
  [8_000, 20_000],
  {},
  { normalMiles: 8_000 },
  { heavyMiles: 20_000 },
  { normalMiles: 999, heavyMiles: 20_000 },
  { normalMiles: 8_000, heavyMiles: 50_001 },
  { normalMiles: 8_000.5, heavyMiles: 20_000 },
  { normalMiles: '8000', heavyMiles: 20_000 },
  { normalMiles: Number.NaN, heavyMiles: 20_000 },
  { normalMiles: 20_000, heavyMiles: 20_000 },
  { normalMiles: 20_000, heavyMiles: 8_000 },
])("answers 'invalid' for %j, and writes nothing", async (settings) => {
  expect(await send({ type: 'save-settings', settings })).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test.each([
  undefined,
  null,
  'save-settings',
  {},
  { type: 1 },
  { type: 'no-such-type' },
  { type: 'toString' },
])("answers 'invalid' for the message %j", async (message) => {
  expect(await send(message)).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test.each<[string, chrome.runtime.MessageSender]>([
  ["another extension's id", { ...page, id: 'other' }],
  ['no id', { url: page.url }],
  ['no address', { id: 'ourid' }],
  ['the content script', content],
  ["another extension's page", { id: 'ourid', url: 'chrome-extension://other/settings.html' }],
  ['a web page', { id: 'ourid', url: `https://example.com/${own}` }],
])('refuses a settings message with %s', async (_, sender) => {
  expect(await send(save, sender)).toEqual(invalid);
  expect(get).not.toHaveBeenCalled();
  expect(set).not.toHaveBeenCalled();
});

/** Adds to a stored list: a read and then a write. */
const append: Handler['handle'] = async ({ item }) => {
  const { list } = await chrome.storage.local.get('list');
  await chrome.storage.local.set({ list: [...((list as unknown[]) ?? []), item] });
  return { ok: true, value: null };
};

/** Two message types that write the same key, one from the content script and one from a page. */
const adds: Handlers = {
  add: { from: 'content', handle: append },
  'add-from-page': { from: 'page', handle: append },
};

test('takes a content message from a tab on the site', async () => {
  const take = listener(adds);
  expect(await send({ type: 'add', item: 'a' }, content, take)).toEqual(done);
  expect(store.list).toEqual(['a']);
});

test.each<[string, chrome.runtime.MessageSender]>([
  ["another extension's id", { ...content, id: 'other' }],
  ['no tab', { id: 'ourid', url: content.url }],
  ['no address', { id: 'ourid', tab: content.tab }],
  ["an extension's page", { ...page, tab: content.tab }],
  ['a tab without https', { ...content, url: 'http://www.sytner.co.uk/used-cars' }],
  ['a tab on a longer name', { ...content, url: 'https://www.sytner.co.uk.example.com/' }],
  ['a tab on another name', { ...content, url: 'https://sytner.co.uk/used-cars' }],
])('refuses a content message with %s', async (_, sender) => {
  expect(await send({ type: 'add', item: 'a' }, sender, listener(adds))).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test('does two writes at once one after the other, and loses neither', async () => {
  const take = listener(adds);
  const answers = await Promise.all([
    send({ type: 'add', item: 'a' }, content, take),
    send({ type: 'add', item: 'b' }, content, take),
  ]);
  expect(answers).toEqual([done, done]);
  expect(store.list).toEqual(['a', 'b']);
  expect(calls).toEqual(['get', 'set', 'get', 'set']);
});

test('puts writes of different messages in one line', async () => {
  const take = listener(adds);
  const answers = await Promise.all([
    send({ type: 'add', item: 'a' }, content, take),
    send({ type: 'add-from-page', item: 'b' }, page, take),
  ]);
  expect(answers).toEqual([done, done]);
  expect(store.list).toEqual(['a', 'b']);
  expect(calls).toEqual(['get', 'set', 'get', 'set']);
});

test.each([
  ['reading', get, 'failed'],
  ['writing', set, 'storage'],
])('answers for what failed when %s fails, and does the next write', async (_, call, error) => {
  call.mockRejectedValueOnce(new Error('full'));
  const failed = send(save);
  const next = send(save);
  expect(await failed).toEqual({ ok: false, error });
  expect(await next).toEqual(done);
  expect(store.settings).toEqual(save.settings);
});

test('keeps the channel open for an answer that comes later, and only then', async () => {
  const sendResponse = vi.fn();
  expect(onMessage(save, page, sendResponse)).toBe(true);
  await vi.waitFor(() => expect(sendResponse).toHaveBeenCalledWith(done));
  expect(onMessage({ type: 'no-such-type' }, page, sendResponse)).toBe(false);
});
