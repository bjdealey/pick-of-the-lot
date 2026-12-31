import { describe, expect, it } from 'vitest';
import { reasonsFor } from './reasons.ts';
import type { Judgement, MustHaveState } from './types.ts';

/** A read car with no must-haves. */
const judgement = (facts: Partial<Judgement> = {}): Judgement => ({
  score: 90,
  read: true,
  hidden: false,
  mustHaves: [],
  mileage: { kind: 'judged', perYear: 8_000, band: 'normal', points: 0 },
  price: { kind: 'too-few', similar: 3 },
  ...facts,
});

const mileageReason = (mileage: Judgement['mileage']) => reasonsFor(judgement({ mileage }))[0];

const miles = (perYear: number, band: 'normal' | 'high' | 'heavy' = 'normal') =>
  mileageReason({ kind: 'judged', perYear, band, points: 0 });

const priceReason = (price: Judgement['price']) => reasonsFor(judgement({ price }))[1];

const compared = (diff: number, pounds: number, anyVersion = false) =>
  priceReason({ kind: 'compared', diff, pounds, similar: 8, anyVersion, points: 0 });

const mustHaveReasons = (...states: MustHaveState[]) =>
  reasonsFor(
    judgement({ mustHaves: states.map((state, i) => ({ name: `Extra ${i + 1}`, state })) }),
  ).slice(2);

describe('the reason for the mileage', () => {
  it.each([
    [8_000, 'normal', 'About 8,000 miles a year: normal'],
    [12_000, 'high', 'About 12,000 miles a year: high'],
    [19_000, 'heavy', 'About 19,000 miles a year: heavy'],
  ] as const)('for %i miles a year, %s, reads as in the spec', (perYear, band, words) => {
    expect(miles(perYear, band)).toBe(words);
  });

  it('is to the nearest 1,000 miles', () => {
    expect(miles(19_070.4, 'heavy')).toBe('About 19,000 miles a year: heavy');
    expect(miles(11_500, 'high')).toBe('About 12,000 miles a year: high');
    expect(miles(500)).toBe('About 1,000 miles a year: normal');
  });

  it('is to the nearest 100 miles when that would say none', () => {
    expect(miles(320)).toBe('About 300 miles a year: normal');
  });

  it('says when the mileage is not listed', () => {
    expect(mileageReason({ kind: 'no-mileage' })).toBe('Mileage not listed');
  });

  it('says when the age is not listed', () => {
    expect(mileageReason({ kind: 'no-age' })).toBe('Age not listed');
  });
});

describe('the reason for the price', () => {
  it('says how much more than the similar cars, when above 5%', () => {
    expect(compared(0.11, 2_300)).toBe('About £2,300 more than 8 similar cars');
  });

  it('says how much less than the similar cars, when below 5%', () => {
    expect(compared(-0.09, -1_900)).toBe('About £1,900 less than 8 similar cars');
  });

  it.each([
    [0.05, 1_000],
    [0, 0],
    [-0.05, -1_000],
  ])('says it is priced like them for a difference of %f', (diff, pounds) => {
    expect(compared(diff, pounds)).toBe('Priced like 8 similar cars');
  });

  it.each([
    [0.11, 2_300, 'About £2,300 more than 8 similar cars of any version'],
    [0, 0, 'Priced like 8 similar cars of any version'],
    [-0.09, -1_900, 'About £1,900 less than 8 similar cars of any version'],
  ])("adds 'of any version' when that was used (%f)", (diff, pounds, words) => {
    expect(compared(diff, pounds, true)).toBe(words);
  });

  it('says how many were seen when there are too few similar cars', () => {
    expect(priceReason({ kind: 'too-few', similar: 3 })).toBe(
      'Too few similar cars to compare (3 seen)',
    );
  });

  it('says that a price without VAT is not compared', () => {
    expect(priceReason({ kind: 'excludes-vat' })).toBe("Price excludes VAT, so it isn't compared");
  });

  it('says that a car without mileage or age cannot be compared', () => {
    expect(priceReason({ kind: 'no-facts' })).toBe("Can't be compared without its mileage and age");
  });
});

describe("the reasons for must-haves that can't be judged", () => {
  it('name each one that a read car does not list', () => {
    expect(mustHaveReasons('not-listed', 'listed', 'not-listed')).toEqual([
      'Not listed, worth checking: Extra 1',
      'Not listed, worth checking: Extra 3',
    ]);
  });

  it('say once that the options are not read yet', () => {
    expect(mustHaveReasons('unread', 'unread')).toEqual([
      'Options not read yet. Open the car to check.',
    ]);
  });

  it('are none for must-haves that are listed or missing', () => {
    expect(mustHaveReasons('listed', 'missing')).toEqual([]);
  });
});

describe('the reasons together', () => {
  it('are for mileage, then price, then must-haves', () => {
    const facts = { mustHaves: [{ name: 'Tow bar', state: 'not-listed' as const }] };
    expect(reasonsFor(judgement(facts))).toEqual([
      'About 8,000 miles a year: normal',
      'Too few similar cars to compare (3 seen)',
      'Not listed, worth checking: Tow bar',
    ]);
  });
});
