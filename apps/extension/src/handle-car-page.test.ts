import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  defaultSettings,
  judge,
  rankCars,
  verdictsFor,
  type Answer,
  type Car,
  type CarPageNote,
  type SavedModel,
  type SeenCar,
  type Settings,
} from '@pick-of-the-lot/shared';
import { onMessage } from './messages.ts';

// The real one, which a test can make fail as a fault in it would.
vi.mock('@pick-of-the-lot/shared', async (original) => {
  const real = await original<typeof import('@pick-of-the-lot/shared')>();
  return { ...real, judge: vi.fn(real.judge) };
});

const own = 'chrome-extension://ourid/';
const page = { id: 'ourid', url: `${own}settings.html` };
const invalid = { ok: false, error: 'invalid' };
const failed = { ok: false, error: 'storage' };

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const content = {
  id: 'ourid',
  url: `https://www.sytner.co.uk/vehicle-details/${uuid(1)}`,
  tab: { id: 1 } as chrome.tabs.Tab,
};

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

const seen = (result: unknown, id: unknown = uuid(1)) =>
  send({ type: 'car-page-seen', id, result });
/** The same page from the same tab, which asks for its note again. */
const seenAgain = (result: unknown) =>
  send({ type: 'car-page-seen', id: uuid(1), result, again: true });
const note = (value: object) => ({ ok: true, value });
const none = note({ kind: 'none' });

const mustHave = (name: string) => ({ name, wordings: [name] });
const x5: SavedModel = {
  id: 'x5',
  make: 'BMW',
  model: 'X5',
  mustHaves: [mustHave('Tow bar'), mustHave('Heated seats'), mustHave('Panoramic roof')],
};

/** Enough different lines for a full spec list. */
const lines = Array.from({ length: 20 }, (_, at) => `Option ${at + 1}`);

/** What the car page of a used X5 says. */
const car = (fields: Partial<SeenCar> = {}): SeenCar => ({
  id: uuid(1),
  make: 'BMW',
  model: 'X5 ESTATE',
  price: 40_000,
  variant: 'xDrive30d M Sport 5dr Auto',
  year: 2025,
  mileage: 5_000,
  registeredOn: '2025-03-01',
  dealer: 'Sheffield',
  priceExcludesVat: true,
  exDemo: true,
  reserved: true,
  options: ['Heated Seats', 'Alarm'],
  ...fields,
});
const read = (fields: Partial<SeenCar> = {}) => ({ kind: 'car', car: car(fields) });

/** The car as it is stored once its page has been read. */
const stored = (fields: object = {}) => ({
  ...car(),
  firstSeenAt: now,
  lastSeenAt: now,
  readAt: now,
  goneAt: null,
  removedByUser: false,
  ...fields,
});

/** The car as it is stored when only its card has been seen. */
const fromCard = (fields: object = {}) =>
  stored({
    registeredOn: null,
    priceExcludesVat: false,
    exDemo: false,
    reserved: false,
    options: null,
    firstSeenAt: now - 5 * day,
    lastSeenAt: now - 2 * day,
    readAt: null,
    ...fields,
  });

const byId = <T extends { id: string }>(...cars: T[]) =>
  Object.fromEntries(cars.map((one) => [one.id, one]));

/** The verdicts on the page of `car()`, with no other car stored. */
const verdicts = (fields: object = {}) => ({
  score: { shown: 80, tone: 'good' },
  price: { words: 'Not compared', tone: 'neutral' },
  mileage: { words: 'Normal miles', tone: 'good' },
  mustHaves: { words: 'Not listed: Tow bar +1', tone: 'caution' },
  ...fields,
});

/** Other X5s like this one, stored with this price: enough to compare a price with. */
const others = (price: number) =>
  Array.from({ length: 5 }, (_, at) =>
    stored({ id: uuid(at + 2), price, priceExcludesVat: false }),
  );

/** The verdicts in the answer to the page of a car that has its VAT in the price, so that it's compared. */
async function verdictsWithVat() {
  const answer = await seen(read({ priceExcludesVat: false }));
  const { value } = answer as { value: Extract<CarPageNote, { kind: 'read' }> };
  return value.verdicts;
}

test('stores what the page of a saved model says, and answers with what to note', async () => {
  store.models = [x5];
  expect(await seen(read())).toEqual(
    note({
      kind: 'read',
      options: 2,
      missing: [],
      notListed: ['Tow bar', 'Panoramic roof'],
      verdicts: verdicts(),
    }),
  );
  expect(store.cars).toEqual(byId(stored()));
});

test('names what a full spec list lacks as missing', async () => {
  store.models = [x5];
  const options = [...lines, 'Heated Seats'];
  expect(await seen(read({ options }))).toEqual(
    note({
      kind: 'read',
      options: 21,
      missing: ['Tow bar', 'Panoramic roof'],
      notListed: [],
      verdicts: verdicts({ score: null, mustHaves: { words: 'Missing: Tow bar +1', tone: 'bad' } }),
    }),
  );
});

test('reads a car of a model without must-haves', async () => {
  store.models = [{ ...x5, mustHaves: [] }];
  expect(await seen(read({ options: [] }))).toEqual(
    note({
      kind: 'read',
      options: 0,
      missing: [],
      notListed: [],
      verdicts: verdicts({
        score: { shown: 90, tone: 'good' },
        mustHaves: { words: 'None set', tone: 'neutral' },
      }),
    }),
  );
  expect(store.cars).toEqual(byId(stored({ options: [] })));
});

test('adds to what a card said, and brings a gone car back', async () => {
  const before = fromCard({ goneAt: now - day, removedByUser: true, later: 1 });
  store = { models: [x5], cars: byId(before) };
  expect((await seen(read())).ok).toBe(true);
  expect(store.cars).toEqual(
    byId(stored({ firstSeenAt: now - 5 * day, removedByUser: true, later: 1 })),
  );
});

test('keeps what the page leaves out', async () => {
  store = { models: [x5], cars: byId(fromCard()) };
  const sent = { id: uuid(1), make: 'BMW', model: 'X5', price: 39_000, options: [] };
  expect((await seen({ kind: 'car', car: sent })).ok).toBe(true);
  expect(store.cars).toEqual(
    byId(fromCard({ ...sent, lastSeenAt: now, readAt: now, firstSeenAt: now - 5 * day })),
  );
});

test("takes from the message only a car's facts", async () => {
  store.models = [x5];
  const sent = { ...car(), registration: 'AB12 CDE', vin: 'X', goneAt: 1, removedByUser: true };
  expect((await seen({ kind: 'car', car: sent })).ok).toBe(true);
  expect(store.cars).toEqual(byId(stored()));
});

test('stores each option line once', async () => {
  store.models = [x5];
  const answer = await seen(read({ options: ['Alarm', 'ALARM', ' ', 'Tow bar'] }));
  expect(answer).toEqual(
    note({
      kind: 'read',
      options: 2,
      missing: [],
      notListed: ['Heated seats', 'Panoramic roof'],
      verdicts: verdicts({ mustHaves: { words: 'Not listed: Heated seats +1', tone: 'caution' } }),
    }),
  );
  expect(store.cars).toEqual(byId(stored({ options: ['Alarm', 'Tow bar'] })));
});

test('takes 300 option lines of 300 characters', async () => {
  store.models = [x5];
  const options = Array.from({ length: 300 }, (_, at) => `${at} `.padEnd(300, 'x'));
  expect(await seen(read({ options }))).toMatchObject({ value: { options: 300 } });
});

test('stores a car not seen for 30 days as a new one', async () => {
  const old = fromCard({ lastSeenAt: now - 30 * day, removedByUser: true, later: 1 });
  store = { models: [x5], cars: byId(old) };
  expect((await seen(read())).ok).toBe(true);
  expect(store.cars).toEqual(byId(stored()));
});

test('judges the price against the other stored cars', async () => {
  store.models = [x5];
  expect((await verdictsWithVat()).price).toEqual({ words: 'Not compared', tone: 'neutral' });

  store.cars = byId(...others(60_000));
  expect((await verdictsWithVat()).price).toEqual({ words: 'Good price', tone: 'good' });

  store.cars = byId(...others(20_000));
  expect((await verdictsWithVat()).price).toEqual({ words: 'Pricey for spec', tone: 'bad' });
});

test('judges the mileage by the saved numbers', async () => {
  store.models = [x5];
  expect((await verdictsWithVat()).mileage).toEqual({ words: 'Normal miles', tone: 'good' });

  store.settings = { normalMiles: 1_000, heavyMiles: 2_000 };
  expect((await verdictsWithVat()).mileage).toEqual({ words: 'Heavy miles', tone: 'bad' });
});

test('gives the score and verdicts that the shortlist gives for the same car', async () => {
  const settings: Settings = { normalMiles: 2_000, heavyMiles: 4_000 };
  // One that is gone isn't compared with, and one of another model is neither judged nor compared with.
  const unused = [
    stored({ id: uuid(7), price: 1_000, priceExcludesVat: false, goneAt: now }),
    stored({ id: uuid(8), model: 'X1', price: 1_000, priceExcludesVat: false }),
  ];
  store = { models: [x5], settings, cars: byId(...others(42_000), ...unused) };
  const given = await verdictsWithVat();

  const all = Object.values(store.cars as Record<string, Car>);
  const ranked = rankCars(all, [x5], all, settings, now);
  const same = ranked.find((one) => one.car.id === uuid(1))!;
  expect(given).toEqual(verdictsFor(same.judgement));
  expect(given.score?.shown).toBe(Math.round(same.judgement.score));
  // Both differ from what they'd be alone and with the usual numbers.
  expect(given).not.toEqual(verdictsFor(judge(same.car, x5, [], defaultSettings, now)));
});

test('never stores a car of no saved model', async () => {
  store.models = [x5];
  expect(await seen(read({ model: 'X50' }))).toEqual(none);
  expect(set).not.toHaveBeenCalled();
});

test('marks a stored car gone, and keeps when it first went', async () => {
  const before = fromCard({ later: 1 });
  store = { models: [x5], cars: byId(before) };
  expect(await seen({ kind: 'gone' })).toEqual(note({ kind: 'gone' }));
  expect(store.cars).toEqual(byId({ ...before, goneAt: now, lastSeenAt: now }));

  vi.setSystemTime(now + day);
  expect(await seen({ kind: 'gone' })).toEqual(note({ kind: 'gone' }));
  expect(store.cars).toEqual(byId({ ...before, goneAt: now, lastSeenAt: now + day }));
});

test.each<[string, object]>([
  ['nothing is stored', {}],
  ['the car was not seen for 30 days', byId(fromCard({ lastSeenAt: now - 30 * day }))],
])('writes nothing for a gone car when %s', async (_, cars) => {
  store = { models: [x5], cars };
  expect(await seen({ kind: 'gone' })).toEqual(none);
  expect(set).not.toHaveBeenCalled();
});

test('deletes a stored car that is not a used one, and no other', async () => {
  const other = fromCard({ id: uuid(2) });
  store = { models: [x5], cars: byId(fromCard(), other) };
  expect(await seen({ kind: 'not-used' })).toEqual(none);
  expect(store.cars).toEqual(byId(other));

  set.mockClear();
  expect(await seen({ kind: 'not-used' })).toEqual(none);
  expect(set).not.toHaveBeenCalled();
});

test.each<[string, unknown]>([
  ['a good read', read()],
  ['gone', { kind: 'gone' }],
  ['not-used', { kind: 'not-used' }],
  ['other-page', { kind: 'other-page' }],
  ['unreadable', { kind: 'unreadable' }],
])("answers 'none' to %s with no saved models", async (_, result) => {
  expect(await seen(result)).toEqual(none);
  expect(store).not.toHaveProperty('cars');
});

test("answers 'reload' to another page's data, and changes nothing", async () => {
  store = { models: [x5], cars: byId(fromCard()), readTrouble: { carPagesSince: 5 } };
  const before = structuredClone(store);
  expect(await seen({ kind: 'other-page' })).toEqual(note({ kind: 'reload' }));
  expect(set).not.toHaveBeenCalled();
  expect(store).toEqual(before);
});

test('notes since when car pages could not be read, until a later good read', async () => {
  store = { models: [x5], readTrouble: { cardsSince: 5, later: 1 } };
  expect(await seen({ kind: 'unreadable' })).toEqual(note({ kind: 'unreadable' }));
  expect(store.readTrouble).toEqual({ cardsSince: 5, carPagesSince: now, later: 1 });

  vi.setSystemTime(now + day);
  set.mockClear();
  await seen({ kind: 'unreadable' });
  await seen({ kind: 'other-page' });
  await seen({ kind: 'gone' });
  await seen({ kind: 'not-used' });
  expect(set).not.toHaveBeenCalled();

  await seen(read());
  expect(store.readTrouble).toEqual({ cardsSince: 5, carPagesSince: null, later: 1 });
});

test('clears the trouble on a good read of a car that is not stored', async () => {
  store = { models: [x5], readTrouble: { carPagesSince: 5 } };
  await seen(read({ model: 'X1' }));
  expect(store.readTrouble).toEqual({ carPagesSince: null });
  expect(store).not.toHaveProperty('cars');
});

test('notes since when a car could not be saved, until a later save', async () => {
  store = { models: [x5], readTrouble: { carPagesSince: 5 } };
  set.mockImplementation(async (items) => {
    if ('cars' in items) throw new Error('QUOTA_BYTES quota exceeded');
    await write(items);
  });
  expect(await seen(read())).toEqual(failed);
  expect(store.readTrouble).toEqual({ carPagesSince: null, savingSince: now });
  expect(store).not.toHaveProperty('cars');

  set.mockImplementation(write);
  expect((await seen(read())).ok).toBe(true);
  expect(store.readTrouble).toEqual({ carPagesSince: null, savingSince: null });
});

test('gives the same result for a message sent twice as once', async () => {
  store.models = [x5];
  const first = await seen(read());
  const once = structuredClone(store);
  expect(await seen(read())).toEqual(first);
  expect(store).toEqual(once);
});

test.each<[string, unknown, unknown]>([
  ['no id', read(), null],
  ['an id that is not a UUID', { kind: 'gone' }, 'abc'],
  ['an id with capitals', { kind: 'unreadable' }, 'ABCDEF00-0000-4000-8000-000000000001'],
  ["another car's id", read(), uuid(2)],
  ['no result', undefined, uuid(1)],
  ['a result that is text', 'gone', uuid(1)],
  ['a result of no known kind', { kind: 'sold' }, uuid(1)],
  ['a car result without a car', { kind: 'car' }, uuid(1)],
])("answers 'invalid' to %s, and writes nothing", async (_, result, id) => {
  store = { models: [x5], cars: byId(fromCard()) };
  expect(await send({ type: 'car-page-seen', id, result })).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test.each<[string, object]>([
  ['without a make', { make: undefined }],
  ['with a price that is text', { price: '40000' }],
  ['with a variant that is a number', { variant: 5 }],
  ['with half a year', { year: 2025.5 }],
  ['with a mileage under 0', { mileage: -1 }],
  ['with a dealer that is a list', { dealer: ['Sheffield'] }],
  ['with a VAT flag that is text', { priceExcludesVat: 'no' }],
  ['with an ex-demonstrator flag that is a number', { exDemo: 1 }],
  ['with a reserved flag of null', { reserved: null }],
  ['with a date that has a time', { registeredOn: '2025-03-01T00:00:00' }],
  ['with a date that is a number', { registeredOn: 2025 }],
  ['without options', { options: undefined }],
  ['with options that are text', { options: 'Tow bar' }],
  ['with an option that is a number', { options: ['Alarm', 5] }],
  ['with 301 options', { options: Array.from({ length: 301 }, (_, at) => `Option ${at}`) }],
  ['with an option of 301 characters', { options: ['x'.repeat(301)] }],
])("answers 'invalid' for a car %s, and writes nothing", async (_, broken) => {
  store = { models: [x5], readTrouble: { carPagesSince: 5 } };
  expect(await seen({ kind: 'car', car: { ...car(), ...broken } })).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test('takes car-page-seen only from a tab on the site', async () => {
  store.models = [x5];
  const message = { type: 'car-page-seen', id: uuid(1), result: read() };
  expect(await send(message, page)).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test("answers 'failed', not 'storage', when the note cannot be worked out after the save", async () => {
  store.models = [x5];
  vi.mocked(judge).mockImplementationOnce(() => {
    throw new TypeError('made up');
  });
  expect(await seen({ kind: 'car', car: car({ options: lines }) })).toEqual({
    ok: false,
    error: 'failed',
  });
  expect(Object.keys(store.cars as object)).toEqual([uuid(1)]);
  expect(store).not.toHaveProperty('readTrouble');
});

/** The note on the stored car of `stored()`: its full facts, not what the tab sends. */
const storedNote = note({
  kind: 'read',
  options: 2,
  missing: [],
  notListed: ['Tow bar', 'Panoramic roof'],
  verdicts: verdicts(),
});

test.each<[string, unknown]>([
  ['a good read', read({ price: 1_000, options: ['Tow bar'] })],
  ['gone', { kind: 'gone' }],
])(
  'writes nothing for a stored car when %s is sent again, and notes what is stored',
  async (_, result) => {
    store = { models: [x5], cars: byId(stored()), readTrouble: { carPagesSince: 5 } };
    const before = structuredClone(store);
    vi.setSystemTime(now + 3 * day);

    expect(await seenAgain(result)).toEqual(storedNote);
    expect(set).not.toHaveBeenCalled();
    expect(store).toEqual(before);
  },
);

test.each<[string, unknown]>([
  ['a good read', read()],
  ['gone', { kind: 'gone' }],
])('notes a stored car that has gone as gone when %s is sent again', async (_, result) => {
  store = { models: [x5], cars: byId(stored({ goneAt: now - day })) };
  const before = structuredClone(store);

  expect(await seenAgain(result)).toEqual(note({ kind: 'gone' }));
  expect(set).not.toHaveBeenCalled();
  expect(store).toEqual(before);
});

test('follows the saved must-haves and the other stored cars when a page is sent again', async () => {
  store = {
    models: [{ ...x5, mustHaves: [mustHave('Alarm')] }],
    cars: byId(stored({ priceExcludesVat: false }), ...others(60_000)),
  };
  expect(await seenAgain(read())).toMatchObject({
    value: {
      notListed: [],
      verdicts: { price: { words: 'Good price' }, mustHaves: { words: 'Listed' } },
    },
  });
  expect(set).not.toHaveBeenCalled();
});

test.each<[string, object]>([
  ['nothing is stored', {}],
  ['the car was not seen for 30 days', byId(fromCard({ lastSeenAt: now - 30 * day }))],
])('takes a good read sent again as a first message when %s', async (_, cars) => {
  store = { models: [x5], cars, readTrouble: { carPagesSince: 5 } };

  expect(await seenAgain(read())).toEqual(storedNote);
  expect(store.cars).toEqual(byId(stored()));
  expect(store.readTrouble).toEqual({ carPagesSince: null });
});

test('never stores a car of no saved model that is sent again', async () => {
  store.models = [x5];
  expect(await seenAgain(read({ model: 'X50' }))).toEqual(none);
  expect(set).not.toHaveBeenCalled();
});

test('writes nothing for a car that is not stored when gone is sent again', async () => {
  store.models = [x5];
  expect(await seenAgain({ kind: 'gone' })).toEqual(none);
  expect(set).not.toHaveBeenCalled();
});

describe.each<[string, Record<string, unknown>]>([
  ['a stored car', byId(fromCard())],
  ['a car that is not stored', {}],
])('with %s', (_, cars) => {
  test.each([
    ['other-page', { kind: 'reload' }],
    ['unreadable', { kind: 'unreadable' }],
    ['not-used', { kind: 'none' }],
  ])('answers %s sent again as the first time, and writes nothing', async (kind, value) => {
    store = { models: [x5], cars };
    const before = structuredClone(store);

    expect(await seenAgain({ kind })).toEqual(note(value));
    expect(set).not.toHaveBeenCalled();
    expect(store).toEqual(before);
    // Nor is the id noted as one that isn't a used car.
    expect(session).toEqual({});
  });
});

test.each<[string, unknown]>([
  ['a good read', read()],
  ['gone', { kind: 'gone' }],
  ['not-used', { kind: 'not-used' }],
  ['other-page', { kind: 'other-page' }],
  ['unreadable', { kind: 'unreadable' }],
])("answers 'none' to %s sent again with no saved models", async (_, result) => {
  expect(await seenAgain(result)).toEqual(none);
  expect(set).not.toHaveBeenCalled();
});

test('takes a message with an again of false as a first one', async () => {
  store = { models: [x5], cars: byId(fromCard()) };
  const message = { type: 'car-page-seen', id: uuid(1), result: { kind: 'gone' }, again: false };
  expect(await send(message)).toEqual(note({ kind: 'gone' }));
  expect(store.cars).toEqual(byId(fromCard({ goneAt: now, lastSeenAt: now })));
});

test.each(['yes', 1, 0, null, {}])(
  "answers 'invalid' to an again of %j, and writes nothing",
  async (again) => {
    store.models = [x5];
    expect(await send({ type: 'car-page-seen', id: uuid(1), result: read(), again })).toEqual(
      invalid,
    );
    expect(set).not.toHaveBeenCalled();
  },
);
