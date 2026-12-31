import { beforeEach, expect, test, vi } from 'vitest';
import type { Answer, SavedModel } from '@pick-of-the-lot/shared';
import { onMessage } from './messages.ts';

const own = 'chrome-extension://ourid/';
const page = { id: 'ourid', url: `${own}settings.html` };
const content = {
  id: 'ourid',
  url: 'https://www.sytner.co.uk/used-cars',
  tab: { id: 1 } as chrome.tabs.Tab,
};
const invalid = { ok: false, error: 'invalid' };
const limit = { ok: false, error: 'limit' };
const done = { ok: true, value: null };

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
const set = vi.fn(async (items: Record<string, unknown>) => {
  Object.assign(store, structuredClone(items));
});

beforeEach(() => {
  store = {};
  get.mockClear();
  set.mockClear();
  vi.stubGlobal('chrome', {
    runtime: { id: 'ourid', getURL: (path: string) => `${own}${path}` },
    storage: { local: { get, set } },
  });
});

function send(message: unknown, sender: chrome.runtime.MessageSender = page) {
  return new Promise<Answer<unknown>>((resolve) => {
    onMessage(message, sender, resolve);
  });
}

const save = (model: unknown) => send({ type: 'save-model', model });
const remove = (id: unknown) => send({ type: 'remove-model', id });

const names = (count: number) => Array.from({ length: count }, (_, at) => `Option ${at + 1}`);
const mustHave = (name: string, ...others: string[]) => ({ name, wordings: [name, ...others] });

const x5: SavedModel = { id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] };
const x5Estate: SavedModel = { id: 'x5-estate', make: 'BMW', model: 'X5 Estate', mustHaves: [] };
const a4: SavedModel = { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [mustHave('Towbar')] };

/** A stored car, seen lately: one that doesn't say when it was seen is broken, and a write of the cars drops it. */
const car = (make: string, model: string) => ({
  make,
  model,
  price: 20_000,
  lastSeenAt: Date.now(),
});
const cars = {
  estate: car('BMW', 'X5 ESTATE'),
  diesel: car('BMW', 'X5 DIESEL ESTATE'),
  saloon: car('Audi', 'A4 SALOON'),
};

/** Ten saved models. */
const ten = Array.from({ length: 10 }, (_, at) => ({ ...x5, id: `id-${at}`, model: `M${at}` }));

test('saves a new model after the others', async () => {
  expect(await save(x5)).toEqual(done);
  expect(await save(a4)).toEqual(done);
  expect(store.models).toEqual([x5, a4]);
});

test('changes a model by its id, in its place', async () => {
  store.models = [x5, a4];
  const changed = { ...x5, mustHaves: [mustHave('Panoramic roof', 'Panoramic sunroof')] };
  expect(await save(changed)).toEqual(done);
  expect(store.models).toEqual([changed, a4]);
});

test('trims what it saves, and stores only what a model has', async () => {
  const sent = {
    id: 'x5',
    make: ' BMW ',
    model: ' X5 ',
    mustHaves: [{ name: ' Towbar ', wordings: ['Towbar ', ' Tow bar'], extra: 1 }],
    extra: 1,
  };
  expect(await save(sent)).toEqual(done);
  expect(store.models).toEqual([{ ...x5, mustHaves: [mustHave('Towbar', 'Tow bar')] }]);
});

test('takes a 10th model, and answers limit to an 11th', async () => {
  store.models = ten.slice(0, 9);
  expect(await save(ten[9])).toEqual(done);
  set.mockClear();
  expect(await save(x5)).toEqual(limit);
  expect(set).not.toHaveBeenCalled();
  expect(store.models).toEqual(ten);
});

test('changes one of ten models', async () => {
  store.models = ten;
  expect(await save({ ...ten[3], model: 'X5' })).toEqual(done);
  expect(store.models).toHaveLength(10);
});

test('takes 20 must-haves and 10 wordings', async () => {
  const [name = '', ...others] = names(10);
  const mustHaves = [
    mustHave(name, ...others),
    ...names(20)
      .slice(1)
      .map((one) => mustHave(one)),
  ];
  expect(await save({ ...x5, mustHaves })).toEqual(done);
  expect(store.models).toEqual([{ ...x5, mustHaves }]);
});

test.each<[string, object]>([
  ['a 21st must-have', { mustHaves: names(21).map((name) => mustHave(name)) }],
  ['an 11th wording', { mustHaves: [mustHave('Towbar', ...names(10))] }],
])('answers limit to %s, and writes nothing', async (_, fields) => {
  expect(await save({ ...x5, ...fields })).toEqual(limit);
  expect(set).not.toHaveBeenCalled();
});

test.each<[string, unknown]>([
  ['no model', undefined],
  ['a list', [x5]],
  ['no id', { ...x5, id: undefined }],
  ['an empty id', { ...x5, id: '' }],
  ['an id that is a number', { ...x5, id: 5 }],
  ['an empty make', { ...x5, make: '' }],
  ['a make of spaces', { ...x5, make: '  ' }],
  ['no make', { ...x5, make: undefined }],
  ['an empty model', { ...x5, model: '' }],
  ['a model of spaces', { ...x5, model: ' ' }],
  ['a model that is a number', { ...x5, model: 5 }],
  ['no must-haves', { ...x5, mustHaves: undefined }],
  ['a must-have that is text', { ...x5, mustHaves: ['Towbar'] }],
  ['a must-have with no name', { ...x5, mustHaves: [{ wordings: ['Towbar'] }] }],
  ['a must-have with no wordings', { ...x5, mustHaves: [{ name: 'Towbar', wordings: [] }] }],
  ['wordings that are text', { ...x5, mustHaves: [{ name: 'Towbar', wordings: 'Towbar' }] }],
  ['an empty wording', { ...x5, mustHaves: [mustHave('Towbar', '')] }],
  ['a wording with no letter or digit', { ...x5, mustHaves: [mustHave('Towbar', ' - ')] }],
  ['an empty name', { ...x5, mustHaves: [mustHave('')] }],
  [
    'a name that is not the first wording',
    { ...x5, mustHaves: [{ name: 'Towbar', wordings: ['Tow bar', 'Towbar'] }] },
  ],
])("answers 'invalid' for %s, and writes nothing", async (_, model) => {
  expect(await save(model)).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test.each([undefined, null, '', ' ', 5, ['x5']])(
  "answers 'invalid' to remove the id %j, and writes nothing",
  async (id) => {
    store.models = [x5];
    expect(await remove(id)).toEqual(invalid);
    expect(set).not.toHaveBeenCalled();
  },
);

test.each<[string, object]>([
  ['save-model', { model: x5 }],
  ['remove-model', { id: 'x5' }],
])('takes %s only from the extension pages', async (type, payload) => {
  store.models = [a4];
  expect(await send({ type, ...payload }, content)).toEqual(invalid);
  expect(set).not.toHaveBeenCalled();
});

test('removes a model and its cars, and no others', async () => {
  store = { models: [x5, a4], cars };
  expect(await remove('x5')).toEqual(done);
  expect(store.models).toEqual([a4]);
  expect(store.cars).toEqual({ saloon: cars.saloon });
});

test('keeps the cars of a removed model that match another saved model', async () => {
  store = { models: [x5, x5Estate, a4], cars };
  expect(await remove('x5-estate')).toEqual(done);
  expect(store.cars).toEqual(cars);
});

test.each<[string, object, object]>([
  ['model', { model: 'X5 Estate' }, { estate: cars.estate, saloon: cars.saloon }],
  ['make', { make: 'Audi' }, { saloon: cars.saloon }],
])('deletes the cars that match no saved model after a changed %s', async (_, fields, kept) => {
  store = { models: [x5, a4], cars };
  expect(await save({ ...x5, ...fields })).toEqual(done);
  expect(store.cars).toEqual(kept);
});

test.each<[string, SavedModel]>([
  ['its must-haves change', { ...x5, mustHaves: [mustHave('Towbar')] }],
  ['only the case changes', { ...x5, make: 'Bmw', model: 'x5' }],
  ['another model is added', x5Estate],
])('leaves the cars alone when %s', async (_, model) => {
  store = { models: [x5], cars };
  expect(await save(model)).toEqual(done);
  expect(store.cars).toEqual(cars);
});

test.each<[string, () => Promise<Answer<unknown>>]>([
  ['adding a model', () => save(x5Estate)],
  ['changing a model', () => save({ ...x5, model: 'X5 Estate' })],
  ['removing a model', () => remove('x5')],
])('gives the same stored result for %s twice as once', async (_, act) => {
  store = { models: [x5, a4], cars };
  expect(await act()).toEqual(done);
  const once = structuredClone(store);
  expect(await act()).toEqual(done);
  expect(store).toEqual(once);
});

test('keeps the fields it does not know when it changes a model', async () => {
  const stored = {
    ...x5,
    later: 1,
    mustHaves: [{ ...mustHave('Towbar'), weight: 2 }, mustHave('Heated seats')],
  };
  store = { models: [stored, { ...a4, later: 2 }], cars: { estate: { ...cars.estate, later: 3 } } };
  const mustHaves = [mustHave('Towbar', 'Tow bar'), mustHave('Head-up display')];
  expect(await save({ ...x5, model: 'X5 Estate', mustHaves })).toEqual(done);
  expect(store.models).toEqual([
    {
      ...x5,
      model: 'X5 Estate',
      later: 1,
      mustHaves: [{ ...mustHaves[0], weight: 2 }, mustHaves[1]],
    },
    { ...a4, later: 2 },
  ]);
  expect(store.cars).toEqual({ estate: { ...cars.estate, later: 3 } });
});

test('keeps the entries that it cannot read when it writes', async () => {
  const broken = { id: 'later', models: ['X5', 'X6'] };
  store.models = [broken, x5];
  expect(await save(a4)).toEqual(done);
  expect(await remove('x5')).toEqual(done);
  expect(store.models).toEqual([broken, a4]);
});

test('does not count an entry that it cannot read towards the ten', async () => {
  store.models = [null, ...ten.slice(0, 9)];
  expect(await save(x5)).toEqual(done);
});

test('saves the first model over stored values of the wrong kind', async () => {
  store = { models: 'x', cars: [1] };
  expect(await save(x5)).toEqual(done);
  expect(store.models).toEqual([x5]);
});

test('changes the models and the cars in one write', async () => {
  store = { models: [x5], cars };
  set.mockRejectedValueOnce(new Error('full'));
  expect(await remove('x5')).toEqual({ ok: false, error: 'storage' });
  expect(store).toEqual({ models: [x5], cars });
  expect(await remove('x5')).toEqual(done);
  expect(set).toHaveBeenLastCalledWith({ models: [], cars: {} });
});
