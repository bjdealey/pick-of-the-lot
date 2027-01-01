import { beforeEach, expect, test, vi } from 'vitest';
import {
  addCarPage,
  parseCars,
  parseModels,
  parseSettings,
  readSettings,
  saveCarPage,
  saveModel,
  saveSettings,
} from './stored.ts';

const get = vi.fn();
const set = vi.fn();
const defaults = { normalMiles: 10_000, heavyMiles: 15_000 };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal('chrome', { storage: { local: { get, set } } });
});

test('reads what this version saves', async () => {
  get.mockResolvedValue({ settings: { normalMiles: 8_000, heavyMiles: 20_000 } });
  expect(await readSettings()).toEqual({ normalMiles: 8_000, heavyMiles: 20_000 });
  expect(get).toHaveBeenCalledWith('settings');
});

test.each([undefined, null, 'x', 5, true, [], {}])(
  'takes the defaults when %j is stored',
  (stored) => {
    expect(parseSettings(stored)).toEqual(defaults);
  },
);

test.each([
  [{ normalMiles: 12_000 }, { normalMiles: 12_000, heavyMiles: 15_000 }],
  [{ heavyMiles: 20_000 }, { normalMiles: 10_000, heavyMiles: 20_000 }],
  [
    { normalMiles: '8000', heavyMiles: 20_000 },
    { normalMiles: 10_000, heavyMiles: 20_000 },
  ],
  [
    { normalMiles: 8_000, heavyMiles: null },
    { normalMiles: 8_000, heavyMiles: 15_000 },
  ],
])('falls back field by field: %j', (stored, settings) => {
  expect(parseSettings(stored)).toEqual(settings);
});

test.each([999, 50_001, 1_000.5, -10_000, Number.NaN, Number.POSITIVE_INFINITY])(
  'does not take %d as a number of miles',
  (miles) => {
    expect(parseSettings({ normalMiles: miles, heavyMiles: 20_000 }).normalMiles).toBe(10_000);
    expect(parseSettings({ normalMiles: 2_000, heavyMiles: miles }).heavyMiles).toBe(15_000);
  },
);

test('takes the smallest and the largest number', () => {
  expect(parseSettings({ normalMiles: 1_000, heavyMiles: 50_000 })).toEqual({
    normalMiles: 1_000,
    heavyMiles: 50_000,
  });
});

test.each([
  { normalMiles: 20_000 },
  { heavyMiles: 5_000 },
  { normalMiles: 12_000, heavyMiles: 12_000 },
])('takes both defaults when normal is not below heavy: %j', (stored) => {
  expect(parseSettings(stored)).toEqual(defaults);
});

test('ignores what another version added', () => {
  expect(parseSettings({ normalMiles: 8_000, heavyMiles: 20_000, later: 1 })).toEqual({
    normalMiles: 8_000,
    heavyMiles: 20_000,
  });
});

test('keeps the fields it does not know when it writes', async () => {
  get.mockResolvedValue({ settings: { normalMiles: 9_000, later: { a: 1 } } });
  await saveSettings({ normalMiles: 8_000, heavyMiles: 20_000 });
  expect(set).toHaveBeenCalledWith({
    settings: { normalMiles: 8_000, heavyMiles: 20_000, later: { a: 1 } },
  });
});

test.each([undefined, 'x', [1, 2]])('writes over %j', async (stored) => {
  get.mockResolvedValue({ settings: stored });
  await saveSettings({ normalMiles: 8_000, heavyMiles: 20_000 });
  expect(set).toHaveBeenCalledWith({ settings: { normalMiles: 8_000, heavyMiles: 20_000 } });
});

const towbar = { name: 'Towbar', wordings: ['Towbar', 'Tow bar'] };
const x5 = { id: 'x5', make: 'BMW', model: 'X5', mustHaves: [towbar] };
const a4 = { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [] };

test.each([undefined, null, 'x', 5, {}, []])('has no models when %j is stored', (stored) => {
  expect(parseModels(stored)).toEqual([]);
});

test.each([
  null,
  'x',
  {},
  { ...x5, id: '' },
  { ...x5, id: 5 },
  { ...x5, make: ' ' },
  { ...x5, make: undefined },
  { ...x5, model: '' },
  { ...x5, model: ['X5'] },
])('drops the broken model %j, and keeps the others', (broken) => {
  expect(parseModels([x5, broken, a4])).toEqual([x5, a4]);
});

test.each([undefined, 'x', {}])('takes a model whose must-haves are %j', (mustHaves) => {
  expect(parseModels([{ ...a4, mustHaves }])).toEqual([a4]);
});

test.each([null, 'Towbar', {}, { wordings: ['Towbar'] }, { name: ' - ', wordings: [' - '] }])(
  'drops the broken must-have %j, and keeps the others',
  (broken) => {
    expect(parseModels([{ ...x5, mustHaves: [broken, towbar] }])).toEqual([x5]);
  },
);

test.each([
  [undefined, ['Towbar']],
  ['Tow bar', ['Towbar']],
  [[], ['Towbar']],
  [['Towbar', 5, '', null, 'Tow bar'], towbar.wordings],
  [['Tow bar'], towbar.wordings],
  [['Tow bar', 'Towbar'], towbar.wordings],
])('keeps the good wordings of %j, the name first', (wordings, kept) => {
  const [model] = parseModels([{ ...x5, mustHaves: [{ name: 'Towbar', wordings }] }]);
  expect(model?.mustHaves).toEqual([{ name: 'Towbar', wordings: kept }]);
});

test('leaves out of a model what another version added', () => {
  const stored = { ...x5, later: 1, mustHaves: [{ ...towbar, weight: 2 }] };
  expect(parseModels([stored])).toEqual([x5]);
});

const id = '00000000-0000-4000-8000-000000000001';
const otherId = '00000000-0000-4000-8000-000000000002';
/** A car as this version saves it, with every field given. */
const car = {
  id,
  make: 'BMW',
  model: 'X5 ESTATE',
  variant: 'xDrive30d M Sport 5dr Auto',
  year: 2024,
  mileage: 12_000,
  price: 45_000,
  priceExcludesVat: true,
  registeredOn: '2024-03-01',
  dealer: 'Sheffield',
  exDemo: true,
  reserved: true,
  options: ['Tow bar'],
  firstSeenAt: 1_000,
  lastSeenAt: 2_000,
  readAt: 1_500,
  goneAt: 1_700,
  removedByUser: true,
};
/** A car of which only what every car has was stored. */
const bare = { make: 'BMW', model: 'X5', price: 20_000, lastSeenAt: 2_000 };
const bareCar = {
  ...bare,
  id,
  variant: '',
  year: null,
  mileage: null,
  priceExcludesVat: false,
  registeredOn: null,
  dealer: '',
  exDemo: false,
  reserved: false,
  options: null,
  firstSeenAt: 2_000,
  readAt: null,
  goneAt: null,
  removedByUser: false,
};

test.each([undefined, null, 'x', 5, {}, []])('has no cars when %j is stored', (stored) => {
  expect(parseCars(stored)).toEqual({});
});

test('reads a car that this version saved', () => {
  expect(parseCars({ [id]: car })).toEqual({ [id]: car });
});

test.each([
  null,
  'x',
  {},
  { ...car, make: ' ' },
  { ...car, model: 5 },
  { ...car, price: 0 },
  { ...car, price: '45000' },
  { ...car, lastSeenAt: undefined },
])('drops the broken car %j, and keeps the others', (broken) => {
  expect(parseCars({ [id]: car, [otherId]: broken })).toEqual({ [id]: car });
});

test.each(['x', id.slice(1), `${id}0`, id.replace('4000', 'ABCD')])(
  'drops a car stored under %j, which is not an id',
  (key) => {
    expect(parseCars({ [key]: car })).toEqual({});
  },
);

test('takes the id that the car is stored under', () => {
  expect(parseCars({ [id]: { ...car, id: 'javascript:alert(1)' } })).toEqual({ [id]: car });
});

test('falls back for what was not stored', () => {
  expect(parseCars({ [id]: bare })).toEqual({ [id]: bareCar });
});

test('falls back field by field', () => {
  const stored = {
    ...bare,
    variant: 5,
    year: '2024',
    mileage: -1,
    priceExcludesVat: 'yes',
    registeredOn: 'March',
    dealer: null,
    exDemo: 1,
    reserved: {},
    options: 'Tow bar',
    firstSeenAt: '1000',
    readAt: Number.NaN,
    goneAt: 'x',
    removedByUser: 'true',
  };
  expect(parseCars({ [id]: stored })).toEqual({ [id]: bareCar });
});

test('keeps the option lines that are text', () => {
  const options = ['Tow bar', 5, null, 'Heated seats'];
  expect(parseCars({ [id]: { ...car, options } })[id]?.options).toEqual([
    'Tow bar',
    'Heated seats',
  ]);
});

test('leaves out of a car what another version added', () => {
  expect(parseCars({ [id]: { ...car, later: 1 } })).toEqual({ [id]: car });
});

test('keeps the fields it does not know of a must-have that is renamed', async () => {
  const other = { name: 'Massage seats', wordings: ['Massage seats'], weight: 1 };
  get.mockResolvedValue({ models: [{ ...x5, mustHaves: [{ ...towbar, weight: 2 }, other] }] });
  const renamed = { name: 'Hitch', wordings: ['Hitch'] };
  await saveModel({ ...x5, mustHaves: [renamed, { name: other.name, wordings: other.wordings }] });
  expect(set).toHaveBeenCalledWith({
    models: [{ ...x5, mustHaves: [{ ...renamed, weight: 2 }, other] }],
  });
});

test('gives a new must-have none of a removed one’s fields', async () => {
  get.mockResolvedValue({ models: [{ ...x5, mustHaves: [{ ...towbar, weight: 2 }] }] });
  const added = { name: 'Hitch', wordings: ['Hitch'] };
  const more = { name: 'Sunroof', wordings: ['Sunroof'] };
  await saveModel({ ...x5, mustHaves: [added, more] });
  expect(set).toHaveBeenCalledWith({ models: [{ ...x5, mustHaves: [added, more] }] });
});

const now = Date.parse('2026-12-31T12:00:00Z');

/** A stored car that was seen an hour ago, and the storage that it is in, which has no room for the cars. */
function fullStorage(readTrouble: object): void {
  const seen = { ...bare, lastSeenAt: now - 60 * 60 * 1000 };
  get.mockResolvedValue({ models: [x5], cars: { [id]: seen }, readTrouble });
  set.mockImplementation(async (items: object) => {
    if ('cars' in items) throw new Error('QUOTA_BYTES quota exceeded');
  });
  const session = { get: vi.fn().mockResolvedValue({}), set: vi.fn() };
  vi.stubGlobal('chrome', { storage: { local: { get, set }, session } });
}

test.each(['gone', 'not-used'] as const)(
  'notes since when a car could not be saved, when its page says %s',
  async (kind) => {
    fullStorage({ carPagesSince: 5, later: 1 });
    await expect(saveCarPage(id, { kind }, now)).rejects.toThrow('quota');
    expect(set).toHaveBeenLastCalledWith({
      readTrouble: { carPagesSince: 5, later: 1, savingSince: now },
    });
  },
);

test.each(['gone', 'not-used'] as const)(
  'keeps when the saving trouble began, when a %s car cannot be saved either',
  async (kind) => {
    fullStorage({ savingSince: 7 });
    await expect(saveCarPage(id, { kind }, now)).rejects.toThrow('quota');
    expect(set).toHaveBeenLastCalledWith({ readTrouble: { savingSince: 7 } });
  },
);

test.each(['gone', 'not-used'] as const)(
  'ends a saving trouble when what a %s page says is saved',
  async (kind) => {
    fullStorage({ savingSince: 7, later: 1 });
    set.mockReset();
    await saveCarPage(id, { kind }, now);
    expect(set).toHaveBeenCalledTimes(1);
    expect(set.mock.calls[0]?.[0]).toMatchObject({
      readTrouble: { savingSince: null, later: 1 },
      cars: expect.any(Object),
    });
  },
);

test.each(['car', 'gone'] as const)(
  'writes nothing for a stored car when a %s page is sent again, and gives it back',
  async (kind) => {
    const entry = { ...bare, lastSeenAt: now - 60 * 60 * 1000 };
    get.mockResolvedValue({ models: [x5], cars: { [id]: entry } });
    const result = kind === 'car' ? { kind, car: { ...bare, id, price: 1 } } : { kind };

    const found = await addCarPage(id, result, now);
    expect(found.car).toEqual(parseCars({ [id]: entry })[id]);
    expect(found.cars).toEqual(parseCars({ [id]: entry }));
    expect(set).not.toHaveBeenCalled();
  },
);
