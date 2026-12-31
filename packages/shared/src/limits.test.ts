import { describe, expect, it } from 'vitest';
import { keptCars } from './limits.ts';
import type { Car, CarId } from './types.ts';

const day = 24 * 60 * 60 * 1000;
const now = 100 * day;
/** The issue's 8 MB, read as the smaller of its two meanings. */
const eightMegabytes = 8_000_000;

const idOf = (n: number): CarId => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const car = (n: number, changes: Partial<Car> = {}): Car => ({
  id: idOf(n),
  make: 'Mapleford',
  model: 'Estate',
  variant: '2.0 S',
  year: 2025,
  mileage: 12_000,
  price: 30_000,
  priceExcludesVat: false,
  registeredOn: null,
  dealer: '',
  exDemo: false,
  reserved: false,
  options: null,
  firstSeenAt: now,
  lastSeenAt: now,
  readAt: null,
  goneAt: null,
  removedByUser: false,
  ...changes,
});

const stored = (...cars: Car[]): Record<CarId, Car> =>
  Object.fromEntries(cars.map((each) => [each.id, each]));

const keptIds = (cars: Record<CarId, Car>) => Object.keys(keptCars(cars, now)).sort();

const bytesOf = (cars: Record<CarId, Car>) => new TextEncoder().encode(JSON.stringify(cars)).length;

/** Two cars, the second seen longer ago, which together take this many bytes as JSON. */
function twoCarsOfSize(size: number): Record<CarId, Car> {
  const newer = car(1, { dealer: 'x'.repeat(4_000_000) });
  const older = car(2, { lastSeenAt: now - day });
  const padding = size - bytesOf(stored(newer, older));
  return stored(newer, { ...older, dealer: 'x'.repeat(padding) });
}

describe('keptCars and the 30 days', () => {
  it('keeps a car seen just under 30 days ago', () => {
    const cars = stored(car(1, { lastSeenAt: now - 30 * day + 1 }));
    expect(keptCars(cars, now)).toEqual(cars);
  });

  it('drops a car not seen for 30 days', () => {
    expect(keptCars(stored(car(1, { lastSeenAt: now - 30 * day })), now)).toEqual({});
  });

  it('goes by when a car was last seen, not first seen', () => {
    const cars = stored(car(1, { firstSeenAt: now - 90 * day }));
    expect(keptCars(cars, now)).toEqual(cars);
  });

  it('drops an old car that the user removed or that has gone', () => {
    const lastSeenAt = now - 31 * day;
    const cars = stored(
      car(1, { lastSeenAt, removedByUser: true }),
      car(2, { lastSeenAt, goneAt: lastSeenAt }),
    );
    expect(keptCars(cars, now)).toEqual({});
  });
});

describe('keptCars and the 1,000 cars', () => {
  // The higher the number, the longer ago it was seen.
  const cars = (count: number) =>
    Array.from({ length: count }, (_, n) => car(n, { lastSeenAt: now - n }));

  it('keeps 1,000 cars', () => {
    expect(keptIds(stored(...cars(1000)))).toHaveLength(1000);
  });

  it('drops the least recently seen beyond 1,000, wherever it is stored', () => {
    const kept = keptIds(stored(...cars(1002).reverse()));
    expect(kept).toEqual(cars(1000).map((each) => each.id));
  });
});

describe('keptCars and the 8 MB', () => {
  it('keeps cars that take just under 8 MB as JSON', () => {
    const cars = twoCarsOfSize(eightMegabytes - 1);
    expect(bytesOf(cars)).toBe(eightMegabytes - 1);
    expect(keptCars(cars, now)).toEqual(cars);
  });

  it('drops the least recently seen car when they would take 8 MB', () => {
    expect(keptIds(twoCarsOfSize(eightMegabytes))).toEqual([idOf(1)]);
  });

  it('counts bytes, not characters', () => {
    // 4.2 million characters each, and twice as many bytes.
    const dealer = '£'.repeat(2_100_000);
    const cars = stored(car(1, { dealer }), car(2, { dealer, lastSeenAt: now - day }));
    expect(keptIds(cars)).toEqual([idOf(1)]);
  });

  it('keeps no car seen longer ago than one that did not fit', () => {
    const dealer = 'x'.repeat(5_000_000);
    const cars = stored(
      car(1, { dealer }),
      car(2, { dealer, lastSeenAt: now - day }),
      car(3, { lastSeenAt: now - 2 * day }),
    );
    expect(keptIds(cars)).toEqual([idOf(1)]);
  });

  it('does not change the cars it was given', () => {
    const cars = twoCarsOfSize(eightMegabytes);
    keptCars(cars, now);
    expect(Object.keys(cars)).toHaveLength(2);
  });
});
