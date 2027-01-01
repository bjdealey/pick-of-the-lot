import { describe, expect, it } from 'vitest';
import type { Ranked } from './judge.ts';
import { inOrder } from './order.ts';
import type { Car, Order } from './types.ts';

const ranked = (id: string, facts: Partial<Car> = {}, score = 50): Ranked => ({
  car: {
    id,
    make: 'Mapleford',
    model: 'Estate',
    variant: '2.0 S 5dr Auto',
    year: 2022,
    mileage: 40_000,
    price: 20_000,
    priceExcludesVat: false,
    registeredOn: null,
    dealer: 'Mapleford Leicester',
    exDemo: false,
    reserved: false,
    options: null,
    firstSeenAt: 0,
    lastSeenAt: 1_000,
    readAt: null,
    goneAt: null,
    removedByUser: false,
    ...facts,
  },
  judgement: {
    score,
    read: false,
    hidden: false,
    mustHaves: [],
    mileage: { kind: 'no-age' },
    price: { kind: 'no-facts' },
  },
});

const ids = (cars: Ranked[], order: Order) => inOrder(cars, order).map(({ car }) => car.id);

describe('inOrder', () => {
  it("puts the highest score first for 'best', then the lower price, then id", () => {
    const cars = [
      ranked('e', {}, 40),
      ranked('d', { price: 21_000 }, 60),
      ranked('c', {}, 60),
      ranked('b', {}, 60),
      ranked('a', {}, 80),
    ];
    expect(ids(cars, 'best')).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it("puts the lowest price first for 'price'", () => {
    const cars = [
      ranked('a', { price: 30_000 }, 90),
      ranked('b', { price: 10_000 }, 10),
      ranked('c', { price: 20_000 }, 50),
    ];
    expect(ids(cars, 'price')).toEqual(['b', 'c', 'a']);
  });

  it("puts the lowest mileage first for 'mileage', none being lower than 0", () => {
    const cars = [
      ranked('a', { mileage: 30_000 }, 90),
      ranked('b', { mileage: 0 }, 10),
      ranked('c', { mileage: 20_000 }, 50),
    ];
    expect(ids(cars, 'mileage')).toEqual(['b', 'c', 'a']);
  });

  it("puts the latest registration first for 'newest'", () => {
    const cars = [
      ranked('a', { registeredOn: '2021-03-01' }, 90),
      ranked('b', { registeredOn: '2024-09-30' }, 10),
      ranked('c', { registeredOn: '2023-01-15' }, 50),
    ];
    expect(ids(cars, 'newest')).toEqual(['b', 'c', 'a']);
  });

  it("puts the car seen most recently first for 'last-seen'", () => {
    const cars = [
      ranked('a', { lastSeenAt: 1_000 }, 90),
      ranked('b', { lastSeenAt: 3_000 }, 10),
      ranked('c', { lastSeenAt: 2_000 }, 50),
    ];
    expect(ids(cars, 'last-seen')).toEqual(['b', 'c', 'a']);
  });

  it.each<Order>(['best', 'price', 'mileage', 'newest', 'last-seen'])(
    "gives a new list for '%s' and leaves the given one as it was",
    (order) => {
      const cars = [
        ranked('b', { price: 30_000, mileage: 30_000, year: 2020, lastSeenAt: 1_000 }, 10),
        ranked('a', { price: 10_000, mileage: 10_000, year: 2024, lastSeenAt: 2_000 }, 90),
      ];
      const given = [...cars];

      const sorted = inOrder(cars, order);

      expect(sorted).not.toBe(cars);
      expect(sorted.map(({ car }) => car.id)).toEqual(['a', 'b']);
      expect(cars).toEqual(given);
    },
  );
});

describe('a car without the fact', () => {
  it("goes last for 'mileage', in the order of 'best' among those without", () => {
    const cars = [
      ranked('a', { mileage: null }, 20),
      ranked('b', { mileage: 90_000 }, 10),
      ranked('c', { mileage: null }, 80),
    ];
    expect(ids(cars, 'mileage')).toEqual(['b', 'c', 'a']);
  });

  it("goes last for 'newest', in the order of 'best' among those without", () => {
    const cars = [
      ranked('a', { year: null }, 20),
      ranked('b', { year: 1965 }, 10),
      ranked('c', { year: null }, 80),
    ];
    expect(ids(cars, 'newest')).toEqual(['b', 'c', 'a']);
  });
});

describe('equal cars', () => {
  it.each<Order>(['price', 'mileage', 'newest', 'last-seen'])(
    "are in the order of 'best' for '%s', however they're given",
    (order) => {
      const cars = [
        ranked('d', {}, 40),
        ranked('c', {}, 70),
        ranked('b', {}, 70),
        ranked('a', {}, 90),
      ];
      expect(ids(cars, order)).toEqual(['a', 'b', 'c', 'd']);
    },
  );
});

describe("a car's age for 'newest'", () => {
  it("is taken from the middle of its year when there's no date of first registration", () => {
    const cars = [
      ranked('before', { registeredOn: '2023-06-30', year: 2023 }),
      ranked('year-only', { year: 2023 }),
      ranked('after', { registeredOn: '2023-07-02', year: 2023 }),
    ];
    expect(ids(cars, 'newest')).toEqual(['after', 'year-only', 'before']);
  });

  it('is taken from the date when there is one, whatever the year says', () => {
    const cars = [
      ranked('a', { registeredOn: '2020-01-01', year: 2025 }),
      ranked('b', { registeredOn: '2024-01-01', year: 2019 }),
    ];
    expect(ids(cars, 'newest')).toEqual(['b', 'a']);
  });

  it('is taken from the year when the date is no date', () => {
    const cars = [
      ranked('a', { registeredOn: 'unknown', year: 2021 }),
      ranked('b', { year: 2022 }),
      ranked('c', { year: 2020 }),
    ];
    expect(ids(cars, 'newest')).toEqual(['b', 'a', 'c']);
  });
});
