import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Answer } from '@pick-of-the-lot/shared';
import { onMessage } from './messages.ts';

const own = 'chrome-extension://ourid/';
const page = { id: 'ourid', url: `${own}settings.html` };
const content = {
  id: 'ourid',
  url: 'https://www.sytner.co.uk/used-cars',
  tab: { id: 1 } as chrome.tabs.Tab,
};
const day = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-31T12:00:00Z');

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const x5 = { id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] };
const card = { id: uuid(1), make: 'BMW', model: 'X5 ESTATE', price: 45_000, mileage: 18_000 };
const read = { ...card, options: ['Tow Bar', 'Heated Seats'] };

/** What is in storage. */
let store: Record<string, unknown>;
const readStore = async (keys: string | string[]) =>
  Object.fromEntries(
    [keys]
      .flat()
      .filter((key) => key in store)
      .map((key) => [key, structuredClone(store[key])]),
  );
const get = vi.fn(readStore);
const write = async (items: Record<string, unknown>) => {
  Object.assign(store, structuredClone(items));
};
const set = vi.fn(write);
/** What is kept until the browser closes. */
let session: Record<string, unknown>;

const siteTabs = async () => [{ id: 1 }, { id: 2 }] as chrome.tabs.Tab[];
const query = vi.fn(siteTabs);
const sendToTab = vi.fn(async (_tab: number, _message: unknown): Promise<unknown> => undefined);

beforeEach(() => {
  store = {};
  session = {};
  get.mockReset().mockImplementation(readStore);
  set.mockReset().mockImplementation(write);
  query.mockReset().mockImplementation(siteTabs);
  sendToTab.mockReset().mockResolvedValue(undefined);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(now);
  vi.stubGlobal('chrome', {
    runtime: { id: 'ourid', getURL: (path: string) => `${own}${path}` },
    storage: {
      local: { get, set },
      session: {
        get: async (key: string) =>
          key in session ? { [key]: structuredClone(session[key]) } : {},
        set: async (items: Record<string, unknown>) => {
          Object.assign(session, structuredClone(items));
        },
      },
    },
    tabs: { query, sendMessage: sendToTab },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function send(message: unknown, sender: chrome.runtime.MessageSender = page) {
  return new Promise<Answer<unknown>>((resolve) => {
    onMessage(message, sender, resolve);
  });
}

/** Lets what the worker doesn't wait for run. */
const settled = () => new Promise((done) => setTimeout(done, 0));

/** What each tab was sent by this message, as [tab, message]. */
async function toldBy(message: unknown, sender: chrome.runtime.MessageSender = page) {
  sendToTab.mockClear();
  await send(message, sender);
  await settled();
  return sendToTab.mock.calls;
}

const both = [
  [1, { type: 'judgements-changed' }],
  [2, { type: 'judgements-changed' }],
];

const saveModel = (model: object = x5) => ({ type: 'save-model', model });
const settings = (normalMiles: number, heavyMiles: number) => ({
  type: 'save-settings',
  settings: { normalMiles, heavyMiles },
});
const carPage = (result: object, id = card.id) => ({ type: 'car-page-seen', id, result });
const goodRead = carPage({ kind: 'car', car: read });

/** Follows the X5, and has the card's car stored from its card. */
async function haveCar(): Promise<void> {
  await send(saveModel());
  await send({ type: 'cards-seen', cars: [card], unreadable: 0 }, content);
  await settled();
}

test('tells each tab on the site after a model is saved or changed', async () => {
  expect(await toldBy(saveModel())).toEqual(both);
  expect(query).toHaveBeenCalledWith({ url: 'https://www.sytner.co.uk/*' });

  const mustHaves = [{ name: 'Tow bar', wordings: ['Tow bar'] }];
  expect(await toldBy(saveModel({ ...x5, mustHaves }))).toEqual(both);
});

test('tells the tabs after a model is removed', async () => {
  await send(saveModel());
  expect(await toldBy({ type: 'remove-model', id: 'x5' })).toEqual(both);
});

test('tells the tabs after the mileage numbers are changed', async () => {
  expect(await toldBy(settings(8_000, 20_000))).toEqual(both);
  expect(await toldBy(settings(8_000, 25_000))).toEqual(both);
});

test('tells the tabs after a car is read', async () => {
  await haveCar();
  expect(await toldBy(goodRead, content)).toEqual(both);
});

test('tells the tabs after a car that was not stored is read', async () => {
  await send(saveModel());
  expect(await toldBy(goodRead, content)).toEqual(both);
});

test('tells the tabs after a stored car is gone', async () => {
  await haveCar();
  expect(await toldBy(carPage({ kind: 'gone' }), content)).toEqual(both);
});

test('tells the tabs after a stored car turns out not to be a used one', async () => {
  await haveCar();
  expect(await toldBy(carPage({ kind: 'not-used' }), content)).toEqual(both);
});

test.each([
  ['the same model saved again', () => saveModel(), page],
  ['a model that is not there removed', () => ({ type: 'remove-model', id: 'a4' }), page],
  ['a refused model', () => saveModel({ id: 'a4' }), page],
  ['refused mileage numbers', () => settings(20_000, 8_000), page],
  ['a refused car page', () => carPage({ kind: 'car', car: card }), content],
  ['a page that could not be read', () => carPage({ kind: 'unreadable' }), content],
  ['a page that is another page', () => carPage({ kind: 'other-page' }), content],
  ['a car that is not stored, gone', () => carPage({ kind: 'gone' }, uuid(2)), content],
  ['a car that is not stored, not used', () => carPage({ kind: 'not-used' }, uuid(2)), content],
  [
    'a read car of no saved model',
    () => carPage({ kind: 'car', car: { ...read, make: 'Audi', model: 'A4' } }),
    content,
  ],
])('sends nothing for %s', async (_, message, sender) => {
  await haveCar();
  expect(await toldBy(message(), sender)).toEqual([]);
});

test('sends nothing for the same mileage numbers saved again', async () => {
  await send(settings(8_000, 20_000));
  await settled();
  expect(await toldBy(settings(8_000, 20_000))).toEqual([]);
});

test('sends nothing when a car is read again, or gone again, and only the time differs', async () => {
  await haveCar();
  await send(goodRead, content);
  vi.setSystemTime(now + day);
  expect(await toldBy(goodRead, content)).toEqual([]);

  await send(carPage({ kind: 'gone' }), content);
  vi.setSystemTime(now + 2 * day);
  expect(await toldBy(carPage({ kind: 'gone' }), content)).toEqual([]);
});

const again = (result: object, id = card.id) => ({ ...carPage(result, id), again: true });

test.each([
  ['a good read of a stored car', () => again({ kind: 'car', car: read })],
  ['a gone page of a stored car', () => again({ kind: 'gone' })],
  ['a page that is not of a used car', () => again({ kind: 'not-used' })],
  ['a page that could not be read', () => again({ kind: 'unreadable' })],
  ['a page that is another page', () => again({ kind: 'other-page' })],
  ['a gone page of a car that is not stored', () => again({ kind: 'gone' }, uuid(2))],
])('sends nothing for %s that is sent again, which wrote nothing', async (_, message) => {
  await haveCar();
  await send(goodRead, content);
  await settled();
  set.mockClear();

  expect(await toldBy(message(), content)).toEqual([]);
  expect(set).not.toHaveBeenCalled();
});

test('tells the tabs once when a page sent again stores its car, so that two tabs stop', async () => {
  await send(saveModel());
  await settled();
  const sentAgain = again({ kind: 'car', car: read });

  // The first of two tabs on the same car stores it. What each of them then sends tells nobody.
  expect(await toldBy(sentAgain, content)).toEqual(both);
  expect(await toldBy(sentAgain, content)).toEqual([]);
  expect(await toldBy(sentAgain, content)).toEqual([]);
});

test('sends nothing for the cards that a tab sends, or every tab would ask again forever', async () => {
  await send(saveModel());
  await settled();
  const cards = { type: 'cards-seen', cars: [card], unreadable: 0 };
  expect(await toldBy(cards, content)).toEqual([]);
});

test('sends nothing when the change could not be saved', async () => {
  set.mockRejectedValue(new Error('full'));
  expect(await send(saveModel())).toEqual({ ok: false, error: 'storage' });
  await settled();
  expect(sendToTab).not.toHaveBeenCalled();
});

test('passes over a tab that has gone or does not answer, without an error', async () => {
  sendToTab.mockImplementation(async (tab) => {
    if (tab === 1) throw new Error('Could not establish connection. Receiving end does not exist.');
    return undefined;
  });
  expect(await send(saveModel())).toEqual({ ok: true, value: null });
  await settled();
  expect(sendToTab.mock.calls).toEqual(both);
});

test('answers without waiting for a tab, and takes the next message', async () => {
  sendToTab.mockImplementation(() => new Promise(() => {}));
  expect(await send(saveModel())).toEqual({ ok: true, value: null });
  expect(await send(settings(8_000, 20_000))).toEqual({ ok: true, value: null });
});

test('answers that it saved, and tells the tabs, when what changed can not be read back', async () => {
  await haveCar();
  set.mockImplementationOnce(async (items) => {
    await write(items);
    get.mockRejectedValueOnce(new Error('busy'));
  });
  sendToTab.mockClear();

  expect(await send(settings(8_000, 20_000))).toEqual({ ok: true, value: null });
  await settled();
  expect(sendToTab.mock.calls).toEqual(both);
});
