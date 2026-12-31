import { beforeEach, expect, test, vi } from 'vitest';
import { parseSettings, readSettings, saveSettings } from './stored.ts';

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
