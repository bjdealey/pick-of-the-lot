import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { rankCars, type Answer, type SavedModel, type SeenCar } from '@pick-of-the-lot/shared';
import { onMessage } from './messages.ts';

// The real one, which a test can make fail as a fault in it would.
vi.mock('@pick-of-the-lot/shared', async (original) => {
  const real = await original<typeof import('@pick-of-the-lot/shared')>();
  return { ...real, rankCars: vi.fn(real.rankCars) };
});

const own = 'chrome-extension://ourid/';
const page = { id: 'ourid', url: `${own}settings.html` };
const content = {
  id: 'ourid',
  url: 'https://www.sytner.co.uk/used-cars',
  tab: { id: 1 } as chrome.tabs.Tab,
};
const invalid = { ok: false, error: 'invalid' };
const failed = { ok: false, error: 'storage' };

const day = 24 * 60 * 60 * 1000;
const now = Date.parse('2026-12-31T12:00:00Z');

/** What is in storage. */
let store: Record<string, unknown>;
const get = vi.fn(async (keys: string | string[]) =>
  Object.fromEntries(
    [keys]
      .flat()
      .filter((key) => key in store)
      .map((key) => [key, structuredClone(store[key])]),
  ),
);
const write = async (items: Record<string, unknown>) => {
  Object.assign(store, structuredClone(items));
};
const set = vi.fn(write);
/** What is kept until the browser closes. */
let session: Record<string, unknown>;

beforeEach(() => {
  store = {};
  session = {};
  get.mockClear();
  set.mockReset().mockImplementation(write);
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
  });
});

afterEach(() => {
  vi.useRealTimers();
});

function send(message: unknown, sender: chrome.runtime.MessageSender = content) {
  return new Promise<Answer<unknown>>((resolve) => {
    onMessage(message, sender, resolve);
  });
}

const seen = (cars: unknown, unreadable: unknown = 0) =>
  send({ type: 'cards-seen', cars, unreadable });
const labelled = (labels: object) => ({ ok: true, value: { labels } });

/** The score that a card's labels start with. */
const scored = (score: number) => ({ kind: 'score', score });

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const x5: SavedModel = {
  id: 'x5',
  make: 'BMW',
  model: 'X5',
  mustHaves: [{ name: 'Tow bar', wordings: ['Tow bar'] }],
};

/** What a card says of a used X5 with few miles. */
const card = (n: number, fields: Partial<SeenCar> = {}): SeenCar => ({
  id: uuid(n),
  make: 'BMW',
  model: 'X5 ESTATE',
  price: 40_000,
  variant: 'xDrive30d M Sport 5dr Auto',
  year: 2025,
  mileage: 5_000,
  dealer: 'Sheffield',
  ...fields,
});
const other = (make: string, model: string, n = 900) => card(n, { make, model });

/** The car that is stored for such a card. */
const stored = (n: number, fields: object = {}) => ({
  ...card(n),
  priceExcludesVat: false,
  registeredOn: null,
  exDemo: false,
  reserved: false,
  options: null,
  firstSeenAt: now,
  lastSeenAt: now,
  readAt: null,
  goneAt: null,
  removedByUser: false,
  ...fields,
});

const byId = <T extends { id: string }>(...cars: T[]) =>
  Object.fromEntries(cars.map((car) => [car.id, car]));
const carIds = () => Object.keys(store.cars as object);

/** Enough different lines for a full spec list. */
const lines = Array.from({ length: 20 }, (_, at) => `Option ${at + 1}`);

test('stores the car of a saved model, and answers with its labels', async () => {
  store.models = [x5];
  expect(await seen([card(1, { mileage: 30_000 })])).toEqual(
    labelled({ [uuid(1)]: [scored(45), { kind: 'heavy-miles' }, { kind: 'unread' }] }),
  );
  expect(store.cars).toEqual(byId(stored(1, { mileage: 30_000 })));
});

test('merges a card into the stored car, and keeps what a card does not say', async () => {
  const before = stored(1, {
    price: 42_000,
    options: lines,
    priceExcludesVat: false,
    registeredOn: '2025-03-01',
    firstSeenAt: now - 5 * day,
    lastSeenAt: now - 2 * day,
    readAt: now - 2 * day,
    removedByUser: true,
    later: 1,
  });
  store = { models: [x5], cars: byId(before) };
  expect(await seen([card(1)])).toEqual(
    labelled({ [uuid(1)]: [{ kind: 'missing', name: 'Tow bar', more: 0 }] }),
  );
  expect(store.cars).toEqual(byId({ ...before, price: 40_000, lastSeenAt: now }));
});

test('compares a price with all the stored cars', async () => {
  const similar = [2, 3, 4, 5, 6].map((n) => stored(n, { price: 30_000 }));
  store = { models: [x5], cars: byId(...similar) };
  expect(await seen([card(1)])).toEqual(
    labelled({ [uuid(1)]: [scored(45), { kind: 'pricey' }, { kind: 'unread' }] }),
  );
});

test('judges with the mileage numbers from Settings', async () => {
  store = { models: [x5], settings: { normalMiles: 1_000, heavyMiles: 2_000 } };
  expect(await seen([card(1)])).toEqual(
    labelled({ [uuid(1)]: [scored(60), { kind: 'heavy-miles' }, { kind: 'unread' }] }),
  );
});

test("takes from a card only a card's facts", async () => {
  const gone = stored(1, { goneAt: now - day });
  store = { models: [x5], cars: byId(gone) };
  const sent = { ...card(1), options: ['Tow bar'], priceExcludesVat: true, goneAt: null, x: 1 };
  expect(await seen([sent])).toEqual(labelled({ [uuid(1)]: [] }));
  expect(store.cars).toEqual(byId(gone));
});

test('takes a card with only what every car has', async () => {
  store.models = [x5];
  const sent = { id: uuid(1), make: 'BMW', model: 'X5', price: 40_000 };
  expect(await seen([sent])).toEqual(labelled({ [uuid(1)]: [scored(85), { kind: 'unread' }] }));
  expect(store.cars).toEqual(
    byId(stored(1, { model: 'X5', variant: '', year: null, mileage: null, dealer: '' })),
  );
});

test("updates when a gone car was last seen, but doesn't bring it back or label it", async () => {
  const gone = stored(1, { lastSeenAt: now - 3 * day, firstSeenAt: now - 9 * day });
  store = { models: [x5], cars: byId({ ...gone, goneAt: now - 2 * day }) };
  expect(await seen([card(1, { mileage: 30_000 }), card(2)])).toEqual(
    labelled({ [uuid(1)]: [], [uuid(2)]: [scored(85), { kind: 'unread' }] }),
  );
  expect((store.cars as Record<string, unknown>)[uuid(1)]).toEqual({
    ...gone,
    mileage: 30_000,
    lastSeenAt: now,
    goneAt: now - 2 * day,
  });
});

/** A car that has gone, that the user removed, and whose car page was read, last seen this long ago. */
const removed = (ago: number) =>
  stored(1, {
    options: lines,
    firstSeenAt: now - 60 * day,
    lastSeenAt: now - ago,
    readAt: now - ago,
    goneAt: now - ago,
    removedByUser: true,
    later: 1,
  });

test('stores a car not seen for 30 days as a new one, before any write has deleted it', async () => {
  store = { models: [x5], cars: byId(removed(30 * day)) };
  expect(await seen([card(1)])).toEqual(labelled({ [uuid(1)]: [scored(85), { kind: 'unread' }] }));
  expect(store.cars).toEqual(byId(stored(1)));
});

test('keeps what is stored for a car seen just under 30 days ago', async () => {
  const before = removed(30 * day - 1);
  store = { models: [x5], cars: byId(before) };
  expect(await seen([card(1)])).toEqual(labelled({ [uuid(1)]: [] }));
  expect(store.cars).toEqual(byId({ ...before, lastSeenAt: now }));
});

test('keeps only the make and model of other cars', async () => {
  store.models = [x5];
  expect(await seen([other('Audi', 'A4 SALOON'), other('BMW', 'X50')])).toEqual(labelled({}));
  expect(store.seenModels).toEqual([
    { make: 'Audi', model: 'A4 SALOON' },
    { make: 'BMW', model: 'X50' },
  ]);
  expect(store).not.toHaveProperty('cars');
});

test('keeps no names of the cars of saved models', async () => {
  store.models = [x5];
  await seen([card(1)]);
  expect(store).not.toHaveProperty('seenModels');
});

test('puts the newest names first, without repeats, whatever their case', async () => {
  store.seenModels = [
    { make: 'Audi', model: 'A4', later: 1 },
    { make: 'BMW', model: 'X1' },
  ];
  await seen([other('MINI', 'HATCH'), other('AUDI', 'a4', 901), other('Mini', 'Hatch', 902)]);
  expect(store.seenModels).toEqual([
    { make: 'MINI', model: 'HATCH' },
    { make: 'AUDI', model: 'a4', later: 1 },
    { make: 'BMW', model: 'X1' },
  ]);
});

test('keeps 500 names at most, and drops the oldest', async () => {
  const names = Array.from({ length: 500 }, (_, at) => ({ make: 'Audi', model: `M${at}` }));
  store.seenModels = names;
  await seen([other('MINI', 'HATCH')]);
  expect(store.seenModels).toEqual([{ make: 'MINI', model: 'HATCH' }, ...names.slice(0, 499)]);
});

test('writes nothing when there is nothing new', async () => {
  store.seenModels = [{ make: 'Audi', model: 'A4' }];
  expect(await seen([other('Audi', 'A4')])).toEqual(labelled({}));
  expect(await seen([])).toEqual(labelled({}));
  expect(set).not.toHaveBeenCalled();
});

test('deletes the cars not seen for 30 days when it writes', async () => {
  const old = stored(2, { lastSeenAt: now - 30 * day });
  const recent = stored(3, { lastSeenAt: now - 30 * day + 1 });
  store = { models: [x5], cars: byId(old, recent) };
  await seen([card(1)]);
  expect(carIds().sort()).toEqual([uuid(1), uuid(3)]);
});

test('keeps 1,000 cars, the most recently seen ones', async () => {
  const cars = Array.from({ length: 1000 }, (_, at) =>
    stored(at + 2, { lastSeenAt: now - at - 1 }),
  );
  store = { models: [x5], cars: byId(...cars) };
  await seen([card(1)]);
  expect(carIds()).toHaveLength(1000);
  expect(carIds()).toContain(uuid(1));
  expect(carIds()).not.toContain(uuid(1001));
});

/** Cars of about 90,000 bytes each, so that 90 of them are over 8 MB. */
const heavy = Array.from({ length: 90 }, (_, at) =>
  stored(at + 2, {
    lastSeenAt: now - at - 1,
    options: Array.from({ length: 300 }, (_, line) => `${line} ${'x'.repeat(295)}`),
  }),
);

test.each<[string, () => Promise<Answer<unknown>>]>([
  ['cards are seen', () => seen([card(1)])],
  ['a model is removed', () => send({ type: 'remove-model', id: 'a4' }, page)],
  ["a model's name changes", () => send({ type: 'save-model', model: { ...x5, id: 'a4' } }, page)],
])('keeps the cars under 8 MB when %s', async (_, act) => {
  const a4 = { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [] };
  store = { models: [x5, a4], cars: byId(...heavy) };
  expect((await act()).ok).toBe(true);
  expect(Buffer.byteLength(JSON.stringify(store.cars))).toBeLessThan(8_000_000);
  expect(carIds()).toContain(uuid(2));
  expect(carIds()).not.toContain(uuid(91));
});

test('takes 100 cars', async () => {
  store.models = [x5];
  expect((await seen(Array.from({ length: 100 }, (_, at) => card(at + 1)))).ok).toBe(true);
  expect(carIds()).toHaveLength(100);
});

test("answers 'invalid' to 101 cars, and writes nothing", async () => {
  store.models = [x5];
  expect(await seen(Array.from({ length: 101 }, (_, at) => card(at + 1)))).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test.each<[string, unknown]>([
  ['that is null', null],
  ['that is text', uuid(2)],
  ['without an id', { ...card(2), id: undefined }],
  ['whose id is not a UUID', { ...card(2), id: 'abc' }],
  ['whose id has capitals', { ...card(2), id: 'ABCDEF00-0000-4000-8000-000000000002' }],
  ['without a make', { ...card(2), make: undefined }],
  ['with an empty model', { ...card(2), model: ' ' }],
  ['without a price', { ...card(2), price: undefined }],
  ['with a price of 0', { ...card(2), price: 0 }],
  ['with a price that is text', { ...card(2), price: '40000' }],
  ['with an endless price', { ...card(2), price: Number.POSITIVE_INFINITY }],
  ['with a variant that is a number', { ...card(2), variant: 5 }],
  ['with a year that is text', { ...card(2), year: '2025' }],
  ['with half a year', { ...card(2), year: 2025.5 }],
  ['with a mileage under 0', { ...card(2), mileage: -1 }],
  ['with a mileage of null', { ...card(2), mileage: null }],
  ['with a dealer that is a list', { ...card(2), dealer: ['Sheffield'] }],
])("answers 'invalid' for a car %s, and writes nothing", async (_, broken) => {
  store.models = [x5];
  expect(await seen([card(1), broken, other('Audi', 'A4')])).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test.each<[string, unknown, unknown]>([
  ['no cars', undefined, 0],
  ['cars that are not a list', card(1), 0],
  ['no count of unreadable cards', [], undefined],
  ['a count that is text', [], '1'],
  ['a count under 0', [], -1],
  ['half a card', [], 0.5],
])("answers 'invalid' to %s, and writes nothing", async (_, cars, unreadable) => {
  expect(await send({ type: 'cards-seen', cars, unreadable })).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test('takes cards-seen only from a tab on the site', async () => {
  expect(await send({ type: 'cards-seen', cars: [card(1)], unreadable: 0 }, page)).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test('notes since when no card could be read, until a later good one', async () => {
  store.readTrouble = { carPagesSince: 5, later: 1 };
  expect(await seen([], 3)).toEqual(labelled({}));
  expect(store.readTrouble).toEqual({ cardsSince: now, carPagesSince: 5, later: 1 });

  vi.setSystemTime(now + day);
  set.mockClear();
  await seen([], 1);
  await seen([]);
  expect(set).not.toHaveBeenCalled();

  await seen([other('Audi', 'A4')], 1);
  expect(store.readTrouble).toEqual({ cardsSince: null, carPagesSince: 5, later: 1 });
});

test('notes no trouble while cards can be read', async () => {
  store.models = [x5];
  await seen([card(1)], 2);
  expect(store).not.toHaveProperty('readTrouble');
});

/** Refuses a write of the cars, as a full storage does. */
const full = async (items: Record<string, unknown>) => {
  if ('cars' in items) throw new Error('QUOTA_BYTES quota exceeded');
  await write(items);
};

test('notes since when cars could not be saved, until a later save', async () => {
  store = { models: [x5], readTrouble: { cardsSince: null, carPagesSince: 5 } };
  set.mockImplementation(full);
  expect(await seen([card(1), other('Audi', 'A4')])).toEqual(failed);
  const since = { cardsSince: null, carPagesSince: 5, savingSince: now };
  expect(store.readTrouble).toEqual(since);
  expect(store).not.toHaveProperty('cars');

  vi.setSystemTime(now + day);
  expect(await seen([card(1)])).toEqual(failed);
  expect(store.readTrouble).toEqual(since);

  set.mockImplementation(write);
  await seen([other('MINI', 'HATCH')]);
  expect(store.readTrouble).toEqual(since);
  expect((await seen([card(1)])).ok).toBe(true);
  expect(store.readTrouble).toEqual({ ...since, savingSince: null });
  expect(carIds()).toEqual([uuid(1)]);
});

test('answers storage when nothing can be written', async () => {
  store.models = [x5];
  set.mockRejectedValue(new Error('full'));
  expect(await seen([card(1)])).toEqual(failed);
});

test('notes no saving trouble when no car was to be saved', async () => {
  set.mockRejectedValueOnce(new Error('full'));
  expect(await seen([other('Audi', 'A4')])).toEqual(failed);
  expect(store).toEqual({});
});

test('gives the same stored result for a message sent twice as once', async () => {
  store.models = [x5];
  const send = () => seen([card(1), other('Audi', 'A4'), other('BMW', 'X1', 901)]);
  const first = await send();
  const once = structuredClone(store);
  expect(await send()).toEqual(first);
  expect(store).toEqual(once);
});

/** The same cards from the same tab, which asks for their labels again. */
const seenAgain = (cars: unknown, unreadable: unknown = 0) =>
  send({ type: 'cards-seen', cars, unreadable, again: true });
const carPage = (result: object) => send({ type: 'car-page-seen', id: uuid(1), result });

test('changes nothing of a car when a stale card of it is sent again, days after its page was read', async () => {
  store.models = [x5];
  await seen([card(1)]);

  // The car page, in another tab, says a lower price. The first tab still shows the old one.
  vi.setSystemTime(now + day);
  await carPage({ kind: 'car', car: card(1, { price: 38_000, options: lines }) });
  const read = structuredClone(store.cars);

  vi.setSystemTime(now + 9 * day);
  set.mockClear();
  expect(await seenAgain([card(1)])).toEqual(
    labelled({ [uuid(1)]: [{ kind: 'missing', name: 'Tow bar', more: 0 }] }),
  );
  expect(store.cars).toEqual(read);
  expect(set).not.toHaveBeenCalled();
});

test('adds the cars of a model saved since their cards were first sent', async () => {
  const before = stored(2, { lastSeenAt: now - 3 * day, firstSeenAt: now - 3 * day, later: 1 });
  store = { models: [x5], cars: byId(before) };
  expect(await seenAgain([card(1), card(2, { price: 45_000 })])).toEqual(
    labelled({
      [uuid(1)]: [scored(85), { kind: 'unread' }],
      [uuid(2)]: [scored(85), { kind: 'unread' }],
    }),
  );
  expect(store.cars).toEqual(byId(stored(1), before));
});

test('does not add again a car that was just deleted as not used', async () => {
  store = { models: [x5], cars: byId(stored(1)) };
  await carPage({ kind: 'not-used' });
  expect(await seenAgain([card(1), card(2)])).toEqual(
    labelled({ [uuid(2)]: [scored(85), { kind: 'unread' }] }),
  );
  expect(carIds()).toEqual([uuid(2)]);
});

test('does not add a car that was found not to be used before its model was saved', async () => {
  await carPage({ kind: 'not-used' });
  store.models = [x5];
  expect(await seenAgain([card(1)])).toEqual(labelled({}));
  expect(store).not.toHaveProperty('cars');
});

test('does not bring back a car unseen for 30 days when its card is sent again', async () => {
  const old = stored(1, { lastSeenAt: now - 30 * day });
  store = { models: [x5], cars: byId(old) };
  expect(await seenAgain([card(1)])).toEqual(labelled({}));
  expect(store.cars).toEqual(byId(old));
});

test('leaves the names and the troubles as they are when cards are sent again', async () => {
  store = { models: [x5], readTrouble: { cardsSince: 5 }, cars: byId(stored(1)) };
  await seenAgain([card(1), other('Audi', 'A4')], 2);
  await seenAgain([], 2);
  expect(set).not.toHaveBeenCalled();
});

test('notes since when a car that is sent again could not be saved', async () => {
  store.models = [x5];
  set.mockImplementation(full);
  expect(await seenAgain([card(1)])).toEqual(failed);
  expect(store.readTrouble).toEqual({ savingSince: now });
});

test("answers 'invalid' to a mark that is not true or false, and writes nothing", async () => {
  store.models = [x5];
  expect(await send({ type: 'cards-seen', cars: [card(1)], unreadable: 0, again: 'yes' })).toEqual(
    invalid,
  );
  expect(set).not.toHaveBeenCalled();
});

const shortlist = { id: 'ourid', url: `${own}shortlist.html` };
const setRemoved = (id: unknown, removed: unknown) =>
  send({ type: 'set-removed', id, removed }, shortlist);
const done = { ok: true, value: null };

test('takes a car off the shortlist and puts it back, changing nothing else of it', async () => {
  const before = stored(1, { options: lines, lastSeenAt: now - 2 * day, later: 1 });
  const beside = stored(2, { later: 2 });
  store = { models: [x5], cars: byId(before, beside) };

  expect(await setRemoved(uuid(1), true)).toEqual(done);
  expect(store.cars).toEqual(byId({ ...before, removedByUser: true }, beside));

  expect(await setRemoved(uuid(1), false)).toEqual(done);
  expect(store.cars).toEqual(byId(before, beside));
});

test.each([true, false])('gives the same result when set-removed %s is sent twice', async (to) => {
  store = { models: [x5], cars: byId(stored(1, { removedByUser: !to })) };
  expect(await setRemoved(uuid(1), to)).toEqual(done);
  const once = structuredClone(store);
  expect(await setRemoved(uuid(1), to)).toEqual(done);
  expect(store).toEqual(once);
});

test('keeps a removed car removed when its card and its page are seen again', async () => {
  store = { models: [x5], cars: byId(stored(1)) };
  await setRemoved(uuid(1), true);

  vi.setSystemTime(now + day);
  await seen([card(1)]);
  const page = { kind: 'car', car: card(1, { options: lines }) };
  await send({ type: 'car-page-seen', id: uuid(1), result: page });

  expect(store.cars).toEqual(
    byId(
      stored(1, { options: lines, lastSeenAt: now + day, readAt: now + day, removedByUser: true }),
    ),
  );
});

test.each<[string, unknown, unknown]>([
  ['no id', undefined, true],
  ['an id that is not a UUID', 'abc', true],
  ['an id that is a name of every object', '__proto__', true],
  ['the id of no stored car', uuid(2), true],
  ['the id of a broken entry', uuid(3), true],
  ['the id of a car unseen for 30 days', uuid(4), true],
  ['no removed', uuid(1), undefined],
  ['a removed that is text', uuid(1), 'true'],
])("answers 'invalid' to set-removed with %s, and writes nothing", async (_, id, removed) => {
  const broken = { ...stored(3), price: 'much' };
  const old = stored(4, { lastSeenAt: now - 30 * day });
  store = { models: [x5], cars: byId(stored(1), broken as never, old) };
  expect(await setRemoved(id, removed)).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test('answers storage when a car cannot be removed, and changes nothing', async () => {
  store = { models: [x5], cars: byId(stored(1)) };
  set.mockRejectedValue(new Error('full'));
  expect(await setRemoved(uuid(1), true)).toEqual(failed);
  expect(store).toEqual({ models: [x5], cars: byId(stored(1)) });
});

test("takes set-removed only from the extension's own pages", async () => {
  store = { models: [x5], cars: byId(stored(1)) };
  expect(await send({ type: 'set-removed', id: uuid(1), removed: true }, content)).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

const unworked = { ok: false, error: 'failed' };

/** Makes the next working out of labels throw, after the cars are saved. */
const ranking = () =>
  vi.mocked(rankCars).mockImplementationOnce(() => {
    throw new TypeError('made up');
  });
const readingSettings = () => {
  const real = get.getMockImplementation()!;
  get.mockImplementation(async (keys) => {
    if (keys !== 'settings') return real(keys);
    get.mockImplementation(real);
    throw new Error('made up');
  });
};

test.each([
  ['the ranking throws', ranking],
  ['the settings cannot be read', readingSettings],
])("answers 'failed' and notes since when, when %s after the save", async (_, fail) => {
  store = { models: [x5], readTrouble: { carPagesSince: 5, later: 1 } };
  fail();
  expect(await seen([card(1)])).toEqual(unworked);
  expect(carIds()).toEqual([uuid(1)]);
  expect(store.readTrouble).toEqual({ carPagesSince: 5, later: 1, labelsSince: now });
});

test('notes since when labels could not be worked out, until a later read that can', async () => {
  store.models = [x5];
  ranking();
  await seen([card(1)]);
  vi.setSystemTime(now + day);
  ranking();
  await seen([card(1)]);
  expect(store.readTrouble).toEqual({ labelsSince: now });

  // No car of a saved model is on this page, so no labels were worked out.
  expect(await seen([other('MINI', 'HATCH')])).toEqual(labelled({}));
  expect(store.readTrouble).toEqual({ labelsSince: now });

  expect((await seen([card(1)])).ok).toBe(true);
  expect(store.readTrouble).toEqual({ labelsSince: null });
});

test('notes the same of cards that are sent again, and clears it with them', async () => {
  store = { models: [x5], cars: byId(stored(1)) };
  ranking();
  expect(await seenAgain([card(1)])).toEqual(unworked);
  expect(store.readTrouble).toEqual({ labelsSince: now });

  expect((await seenAgain([card(1)])).ok).toBe(true);
  expect(store.readTrouble).toEqual({ labelsSince: null });
});

test('writes nothing of labels when they can be worked out', async () => {
  store.models = [x5];
  await seen([card(1)]);
  expect(store).not.toHaveProperty('readTrouble');
});

test('notes no trouble with labels when it is the save that fails', async () => {
  store.models = [x5];
  set.mockImplementation(full);
  expect(await seen([card(1)])).toEqual(failed);
  expect(store.readTrouble).toEqual({ savingSince: now });
});
