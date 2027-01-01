import { describe, expect, it } from 'vitest';
import { comparePrice } from './price.ts';
import type { Car, Judgement } from './types.ts';

const today = Date.UTC(2026, 11, 31);
const msPerDay = 86_400_000;

/** Registered 1,461 and 2,922 days before today: 4 and 8 years to the day. */
const fourYearsAgo = '2022-12-31';
const eightYearsAgo = '2018-12-31';

let cars = 0;
const car = (facts: Partial<Car> = {}): Car => ({
  id: `car-${(cars += 1)}`,
  make: 'Mapleford',
  model: 'Estate',
  variant: '2.0 S 5dr Auto',
  year: null,
  mileage: 40_000,
  price: 20_000,
  priceExcludesVat: false,
  registeredOn: fourYearsAgo,
  dealer: 'Mapleford Leicester',
  exDemo: false,
  reserved: false,
  options: null,
  firstSeenAt: today,
  lastSeenAt: today,
  readAt: null,
  goneAt: null,
  removedByUser: false,
  ...facts,
});

const several = (count: number, facts: Partial<Car> = {}) =>
  Array.from({ length: count }, () => car(facts));

const priced = (...prices: number[]) => prices.map((price) => car({ price }));

const lines = (count: number) => Array.from({ length: count }, (_, i) => `Option ${i}`);

/** The comparison, which these cars must be enough for. */
function compared(subject: Car, others: Car[]) {
  const result = comparePrice(subject, [subject, ...others], today);
  if (result.kind !== 'compared') throw new Error(`Not compared: ${result.kind}`);
  return result;
}

/** The price that the car was held against, with any allowance. */
const heldAgainst = (subject: Car, others: Car[]) =>
  subject.price / (1 + compared(subject, others).diff);

describe('which cars can be compared', () => {
  const others = several(5);
  const judged = (facts: Partial<Car>): Judgement['price'] =>
    comparePrice(car(facts), others, today);

  it("gives 'excludes-vat' for a price without VAT", () => {
    expect(judged({ priceExcludesVat: true })).toEqual({ kind: 'excludes-vat' });
    expect(judged({ priceExcludesVat: true, mileage: null })).toEqual({ kind: 'excludes-vat' });
  });

  it("gives 'no-facts' without a mileage", () => {
    expect(judged({ mileage: null })).toEqual({ kind: 'no-facts' });
  });

  it("gives 'no-facts' without a year or a registration date", () => {
    expect(judged({ year: null, registeredOn: null })).toEqual({ kind: 'no-facts' });
  });

  it('takes a year in place of a registration date', () => {
    expect(judged({ year: 2022, registeredOn: null })).toMatchObject({ kind: 'compared' });
  });
});

describe('similar cars', () => {
  const otherVariant = { variant: '3.0 M Sport 5dr Auto' };

  it('are those of the same model and variant, from 5 of them', () => {
    const others = [...several(5), ...several(3, { ...otherVariant, price: 90_000 })];
    expect(compared(car(), others)).toEqual({
      kind: 'compared',
      diff: 0,
      pounds: 0,
      similar: 5,
      anyVersion: false,
      points: 0,
    });
  });

  it('are those of the same full model, with fewer than 5 of the variant', () => {
    const others = [...several(4), car(otherVariant)];
    expect(compared(car(), others)).toMatchObject({ similar: 5, anyVersion: true });
  });

  it('are too few with fewer than 5 of the model, whose number is given', () => {
    const others = [...several(2), car(otherVariant)];
    expect(comparePrice(car(), others, today)).toEqual({ kind: 'too-few', similar: 3 });
    expect(comparePrice(car(), [], today)).toEqual({ kind: 'too-few', similar: 0 });
  });

  it('never include the car itself', () => {
    const subject = car();
    const all = [subject, ...several(4)];
    expect(comparePrice(subject, all, today)).toEqual({ kind: 'too-few', similar: 4 });
  });

  it.each<[string, Partial<Car>]>([
    ['a gone car', { goneAt: today }],
    ['a price without VAT', { priceExcludesVat: true }],
    ['a car without a mileage', { mileage: null }],
    ['a car without a year or a date', { year: null, registeredOn: null }],
    ['a car not seen for over 30 days', { lastSeenAt: today - 30 * msPerDay - 1 }],
    ['another make', { make: 'Birchwood' }],
    ['another full model', { model: 'Estate Sport' }],
  ])("don't include %s", (_, facts) => {
    const others = [...several(4), car(facts)];
    expect(comparePrice(car(), others, today)).toEqual({ kind: 'too-few', similar: 4 });
  });

  it('include a car last seen 30 days ago', () => {
    const others = [...several(4), car({ lastSeenAt: today - 30 * msPerDay })];
    expect(compared(car(), others).similar).toBe(5);
  });

  it('include a car that the user removed from the shortlist', () => {
    const others = [...several(4), car({ removedByUser: true })];
    expect(compared(car(), others).similar).toBe(5);
  });

  it('are matched whatever the case and spacing of the words', () => {
    const others = several(5, {
      make: 'MAPLEFORD',
      model: ' estate ',
      variant: '2.0  s 5DR auto',
    });
    expect(compared(car(), others)).toMatchObject({ similar: 5, anyVersion: false });
  });

  it('are of any version for a car whose variant is unknown', () => {
    const others = several(5, { variant: '' });
    expect(compared(car({ variant: '' }), others)).toMatchObject({ similar: 5, anyVersion: true });
  });
});

describe('the expected price', () => {
  it('takes 0.5% off each similar price for every 1,000 miles more', () => {
    const others = several(5, { mileage: 30_000 });
    expect(heldAgainst(car(), others)).toBeCloseTo(20_000 * 0.95, 2);
  });

  it('takes 8% off each similar price for every year older', () => {
    const subject = car({ registeredOn: eightYearsAgo });
    expect(heldAgainst(subject, several(5))).toBeCloseTo(20_000 * 0.92 ** 4, 2);
  });

  it('adds to each similar price for fewer miles and a newer car', () => {
    const others = several(5, { mileage: 50_000, registeredOn: eightYearsAgo });
    expect(heldAgainst(car(), others)).toBeCloseTo((20_000 * 1.05) / 0.92 ** 4, 2);
  });

  it('never multiplies a similar price by less than 0.5', () => {
    const others = several(5, { mileage: 10_000 });
    // 190,000 miles more would give 0.05, and 290,000 would give less than nothing.
    expect(heldAgainst(car({ mileage: 200_000 }), others)).toBeCloseTo(10_000, 2);
    expect(heldAgainst(car({ mileage: 300_000 }), others)).toBeCloseTo(10_000, 2);
  });

  it('never multiplies a similar price by more than 1.5', () => {
    const others = several(5, { mileage: 200_000 });
    expect(heldAgainst(car({ mileage: 10_000 }), others)).toBeCloseTo(30_000, 2);
  });

  it('is the middle price of an odd number', () => {
    const others = priced(9_000, 100_000, 21_000, 30_000, 8_000);
    expect(heldAgainst(car(), others)).toBeCloseTo(21_000, 2);
  });

  it('is halfway between the two middle prices of an even number', () => {
    const others = priced(9_000, 100_000, 21_000, 30_000, 8_000, 25_000);
    expect(heldAgainst(car(), others)).toBeCloseTo(23_000, 2);
  });

  it('is the same middle price as sorting finds, whatever their number and order', () => {
    let seed = 1;
    const next = () => (seed = (seed * 48_271) % 2_147_483_647);
    for (let count = 5; count <= 60; count += 1) {
      // Few different prices in one half of the lists, so that many are equal.
      const prices = Array.from({ length: count }, () => 10_000 + (next() % (count % 2 ? 4 : 900)));
      const sorted = [...prices].sort((a, b) => a - b);
      const middle = ((sorted[(count - 1) >> 1] ?? 0) + (sorted[count >> 1] ?? 0)) / 2;
      expect(heldAgainst(car(), priced(...prices))).toBeCloseTo(middle, 2);
    }
  });
});

describe('the allowance for spec', () => {
  const withLines = (...counts: number[]) => counts.map((count) => car({ options: lines(count) }));
  const subjectWith = (count: number) => car({ options: lines(count) });

  it('is 0.5% for each option line over the median of the similar cars', () => {
    const others = withLines(30, 16, 18, 16, 30);
    expect(heldAgainst(subjectWith(22), others)).toBeCloseTo(20_000 * 1.02, 2);
  });

  it('takes the median of the similar cars that have a full spec list', () => {
    const others = [...withLines(16, 16, 18, 30, 30, 3), car()];
    expect(heldAgainst(subjectWith(22), others)).toBeCloseTo(20_000 * 1.02, 2);
  });

  it('counts a list of 15 lines as full', () => {
    const others = withLines(15, 15, 15, 15, 15);
    expect(heldAgainst(subjectWith(17), others)).toBeCloseTo(20_000 * 1.01, 2);
  });

  it('is nothing when this car has no full spec list', () => {
    const others = withLines(15, 15, 15, 15, 15);
    expect(heldAgainst(car(), others)).toBeCloseTo(20_000, 2);
    expect(heldAgainst(subjectWith(14), others)).toBeCloseTo(20_000, 2);
  });

  it('is nothing with fewer than 5 similar cars that have a full spec list', () => {
    const others = [...withLines(15, 15, 15, 15, 14), car()];
    expect(heldAgainst(subjectWith(25), others)).toBeCloseTo(20_000, 2);
  });

  it('is never more than 5%', () => {
    const others = withLines(15, 15, 15, 15, 15);
    expect(heldAgainst(subjectWith(25), others)).toBeCloseTo(21_000, 2);
    expect(heldAgainst(subjectWith(100), others)).toBeCloseTo(21_000, 2);
  });

  it('is never under 0%', () => {
    const others = withLines(30, 30, 30, 30, 30);
    expect(heldAgainst(subjectWith(15), others)).toBeCloseTo(20_000, 2);
  });
});

describe('the difference, pounds and points', () => {
  const others = several(5);

  it.each([
    { price: 25_000, diff: 0.25, pounds: 5_000, points: -40 },
    { price: 24_000, diff: 0.2, pounds: 4_000, points: -40 },
    { price: 23_900, diff: 0.195, pounds: 3_900, points: -39 },
    { price: 21_100, diff: 0.055, pounds: 1_100, points: -11 },
    { price: 21_000, diff: 0.05, pounds: 1_000, points: -10 },
    { price: 20_900, diff: 0.045, pounds: 900, points: -9 },
    { price: 20_000, diff: 0, pounds: 0, points: 0 },
    { price: 19_100, diff: -0.045, pounds: -900, points: 4.5 },
    { price: 19_000, diff: -0.05, pounds: -1_000, points: 5 },
    { price: 18_900, diff: -0.055, pounds: -1_100, points: 5.5 },
    { price: 18_000, diff: -0.1, pounds: -2_000, points: 10 },
    { price: 15_000, diff: -0.25, pounds: -5_000, points: 10 },
  ])('gives $points points at £$price against £20,000', ({ price, diff, pounds, points }) => {
    const result = compared(car({ price }), others);
    // The difference is exact, so that a later "above 5%" isn't true of 5% itself.
    expect(result.diff).toBe(diff);
    expect(result.pounds).toBe(pounds);
    expect(result.points).toBeCloseTo(points, 6);
  });

  it.each([
    [20_049, 0],
    [20_051, 100],
    [19_951, 0],
    [19_949, -100],
    [17_680, -2_300],
  ])('rounds the pounds of £%i to the nearest £100', (price, pounds) => {
    expect(compared(car({ price }), others).pounds).toBe(pounds);
  });

  it('counts the pounds from the expected price with its allowance', () => {
    const subject = car({ price: 22_000, options: lines(25) });
    const result = compared(subject, several(5, { options: lines(15) }));
    expect(result.pounds).toBe(1_000);
  });
});
