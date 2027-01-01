import { describe, expect, it } from 'vitest';
import { compare } from './compare.ts';
import type { Ranked } from './judge.ts';
import type { Car, Judgement, MustHaveState } from './types.ts';

/** Midday, so that the date is the same in every time zone that a test may run in. */
const seenAt = Date.UTC(2027, 0, 1, 12);

const ranked = (facts: Partial<Car> = {}, judged: Partial<Judgement> = {}): Ranked => ({
  car: {
    id: 'a',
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
    lastSeenAt: seenAt,
    readAt: null,
    goneAt: null,
    removedByUser: false,
    ...facts,
  },
  judgement: {
    score: 70,
    read: false,
    hidden: false,
    mustHaves: [],
    mileage: { kind: 'no-age' },
    price: { kind: 'no-facts' },
    ...judged,
  },
});

const has = (...mustHaves: [string, MustHaveState][]) => ({
  mustHaves: mustHaves.map(([name, state]) => ({ name, state })),
});

const priced = (diff: number, similar = 8, anyVersion = false): Partial<Judgement> => ({
  price: { kind: 'compared', diff, pounds: 0, similar, anyVersion, points: 0 },
});

const perYear = (miles: number, band: 'normal' | 'high' | 'heavy' = 'normal') => ({
  mileage: { kind: 'judged' as const, perYear: miles, band, points: 0 },
});

const cellsOf = (name: string, cars: Ranked[]) => {
  const found = compare(cars).rows.find((row) => row.name === name);
  if (!found) throw new Error(`There is no row "${name}"`);
  return found.cells;
};

const words = (name: string, ...cars: Ranked[]) => cellsOf(name, cars).map((cell) => cell.words);

const best = (name: string, ...cars: Ranked[]) => cellsOf(name, cars).map((cell) => cell.best);

describe('the rows of a comparison', () => {
  it('are those of the spec, in its order, with one for each must-have', () => {
    const cars = [
      ranked({}, has(['Tow bar', 'listed'], ['Heated seats', 'listed'])),
      ranked({}, has(['Keyless entry', 'unread'])),
    ];
    expect(compare(cars).rows.map(({ name }) => name)).toEqual([
      'Score',
      'Price',
      'Price for spec',
      'Mileage',
      'Miles a year',
      'Year',
      'Tow bar',
      'Heated seats',
      'Keyless entry',
      'Options read',
      'Dealer',
      'Last seen',
      'Notes',
    ]);
  });

  it.each([2, 3])('have a cell for each of %i cars, in the order given', (count) => {
    const cars = ['Alpha', 'Bravo', 'Charlie'].slice(0, count).map((dealer) => ranked({ dealer }));
    const { rows } = compare(cars);

    expect(rows.every(({ cells }) => cells.length === count)).toBe(true);
    expect(words('Dealer', ...cars)).toEqual(['Alpha', 'Bravo', 'Charlie'].slice(0, count));
    expect(words('Dealer', ...[...cars].reverse())).toEqual(
      ['Alpha', 'Bravo', 'Charlie'].slice(0, count).reverse(),
    );
  });
});

describe('the score', () => {
  const scored = (score: number) => ranked({}, { score });
  const lacking = ranked({}, { score: 95, ...has(['Tow bar', 'missing']) });

  it('is shown rounded, and the highest is best', () => {
    const cars = [scored(71.4), scored(84.5), scored(60)];
    expect(words('Score', ...cars)).toEqual(['71', '85', '60']);
    expect(best('Score', ...cars)).toEqual([false, true, false]);
  });

  it('is "No score" for a car that lacks a must-have, which is never best', () => {
    const cars = [lacking, scored(60), scored(50)];
    expect(words('Score', ...cars)).toEqual(['No score', '60', '50']);
    expect(best('Score', ...cars)).toEqual([false, true, false]);
  });

  it('is marked best on all the cars that show the same highest number', () => {
    expect(best('Score', scored(79.6), scored(80.4), scored(50))).toEqual([true, true, false]);
  });

  it('has no best when all show the same number', () => {
    expect(best('Score', scored(79.6), scored(80.4))).toEqual([false, false]);
  });

  it('has no best with only one known score', () => {
    expect(best('Score', lacking, scored(60))).toEqual([false, false]);
  });
});

describe('the price', () => {
  const at = (price: number, priceExcludesVat = false) => ranked({ price, priceExcludesVat });

  it('is shown in pounds, and the lowest is best', () => {
    const cars = [at(21_500), at(19_995), at(23_000)];
    expect(words('Price', ...cars)).toEqual(['£21,500', '£19,995', '£23,000']);
    expect(best('Price', ...cars)).toEqual([false, true, false]);
  });

  it('is marked best on all the cars that share it', () => {
    expect(best('Price', at(20_000), at(21_000), at(20_000))).toEqual([true, false, true]);
  });

  it('is compared in whole pounds, as it is shown', () => {
    const cars = [at(19_999.8), at(20_000.2), at(21_000)];
    expect(words('Price', ...cars)).toEqual(['£20,000', '£20,000', '£21,000']);
    expect(best('Price', ...cars)).toEqual([true, true, false]);
  });

  it('says when it excludes VAT, and then no price is best', () => {
    const cars = [at(15_000, true), at(19_000), at(21_000)];
    expect(words('Price', ...cars)).toEqual(['£15,000 excludes VAT', '£19,000', '£21,000']);
    expect(best('Price', ...cars)).toEqual([false, false, false]);
  });
});

describe('the price for spec', () => {
  const spec = (diff: number, similar?: number, anyVersion?: boolean) =>
    ranked({}, priced(diff, similar, anyVersion));

  it('says the difference in whole percent', () => {
    const cars = [spec(-0.06), spec(0.123), spec(0)];
    expect(words('Price for spec', ...cars)).toEqual([
      '6% less than 8 similar cars',
      '12% more than 8 similar cars',
      'Same as 8 similar cars',
    ]);
  });

  it('says "Same as" for a difference that rounds to nothing', () => {
    expect(words('Price for spec', spec(0.004), spec(-0.004))).toEqual([
      'Same as 8 similar cars',
      'Same as 8 similar cars',
    ]);
  });

  it('adds "of any version" when that was used', () => {
    const cars = [spec(-0.06, 7, true), spec(0, 5, true)];
    expect(words('Price for spec', ...cars)).toEqual([
      '6% less than 7 similar cars of any version',
      'Same as 5 similar cars of any version',
    ]);
  });

  it("says why a price isn't compared", () => {
    const cars = [
      ranked({}, { price: { kind: 'too-few', similar: 3 } }),
      ranked({}, { price: { kind: 'excludes-vat' } }),
      ranked({}, { price: { kind: 'no-facts' } }),
    ];
    expect(words('Price for spec', ...cars)).toEqual([
      'Too few similar cars to compare (3 seen)',
      "Price excludes VAT, so it isn't compared",
      "Can't be compared without its mileage and age",
    ]);
  });

  it('marks the lowest percentage as best, whatever the number of similar cars', () => {
    expect(best('Price for spec', spec(0.03), spec(-0.06), spec(-0.02))).toEqual([
      false,
      true,
      false,
    ]);
  });

  it('marks both of two cars whose percentages round to one number', () => {
    const cars = [spec(-0.056, 8), spec(-0.064, 12), spec(0.02)];
    expect(words('Price for spec', ...cars).slice(0, 2)).toEqual([
      '6% less than 8 similar cars',
      '6% less than 12 similar cars',
    ]);
    expect(best('Price for spec', ...cars)).toEqual([true, true, false]);
  });

  it('has no best when all round to one number', () => {
    expect(best('Price for spec', spec(-0.056), spec(-0.064))).toEqual([false, false]);
    expect(best('Price for spec', spec(-0.004), spec(0.004))).toEqual([false, false]);
  });

  it("never marks a price that isn't compared, and needs two that are", () => {
    const uncompared = ranked({}, { price: { kind: 'too-few', similar: 0 } });
    expect(best('Price for spec', uncompared, spec(-0.06), spec(0.02))).toEqual([
      false,
      true,
      false,
    ]);
    expect(best('Price for spec', uncompared, spec(-0.06))).toEqual([false, false]);
  });
});

describe('the mileage', () => {
  const miles = (mileage: number | null) => ranked({ mileage });

  it('is shown in miles, and the lowest is best', () => {
    const cars = [miles(42_909), miles(8_500), miles(30_000)];
    expect(words('Mileage', ...cars)).toEqual(['42,909 miles', '8,500 miles', '30,000 miles']);
    expect(best('Mileage', ...cars)).toEqual([false, true, false]);
  });

  it('is "Not listed" when it isn\'t known, which is never best', () => {
    const cars = [miles(null), miles(30_000), miles(40_000)];
    expect(words('Mileage', ...cars)[0]).toBe('Not listed');
    expect(best('Mileage', ...cars)).toEqual([false, true, false]);
    expect(best('Mileage', miles(null), miles(30_000))).toEqual([false, false]);
  });
});

describe('the miles a year', () => {
  const doing = (miles: number, band?: 'normal' | 'high' | 'heavy') =>
    ranked({}, perYear(miles, band));
  const noMileage = ranked({}, { mileage: { kind: 'no-mileage' } });
  const noAge = ranked({}, { mileage: { kind: 'no-age' } });

  it('is the mileage reason, and the lowest number in it is best', () => {
    const cars = [doing(12_200, 'high'), doing(8_100), doing(19_000, 'heavy')];
    expect(words('Miles a year', ...cars)).toEqual([
      'About 12,000 miles a year: high',
      'About 8,000 miles a year: normal',
      'About 19,000 miles a year: heavy',
    ]);
    expect(best('Miles a year', ...cars)).toEqual([false, true, false]);
  });

  it('is compared as the number shown, whatever the band', () => {
    const cars = [doing(9_800), doing(10_200, 'high'), doing(14_000, 'high')];
    expect(best('Miles a year', ...cars)).toEqual([true, true, false]);
    expect(best('Miles a year', doing(9_800), doing(10_200, 'high'))).toEqual([false, false]);
  });

  it('says what is not listed, which is never best', () => {
    const cars = [noMileage, noAge, doing(8_000)];
    expect(words('Miles a year', ...cars)).toEqual([
      'Mileage not listed',
      'Age not listed',
      'About 8,000 miles a year: normal',
    ]);
    expect(best('Miles a year', ...cars)).toEqual([false, false, false]);
  });
});

describe('the year', () => {
  const of = (year: number | null) => ranked({ year });

  it('is best when newest', () => {
    const cars = [of(2021), of(2024), of(2024)];
    expect(words('Year', ...cars)).toEqual(['2021', '2024', '2024']);
    expect(best('Year', ...cars)).toEqual([false, true, true]);
  });

  it('is "Not listed" when it isn\'t known, which is never best', () => {
    const cars = [of(null), of(2021), of(2020)];
    expect(words('Year', ...cars)[0]).toBe('Not listed');
    expect(best('Year', ...cars)).toEqual([false, true, false]);
    expect(best('Year', of(null), of(2021))).toEqual([false, false]);
  });
});

describe('the must-haves', () => {
  const towBar = (state: MustHaveState) => ranked({}, has(['Tow bar', state]));

  it('say what is known of each', () => {
    const cars = [towBar('listed'), towBar('missing'), towBar('not-listed')];
    expect(words('Tow bar', ...cars)).toEqual(['Listed', 'Missing', 'Not listed']);
    expect(words('Tow bar', towBar('unread'), towBar('listed'))[0]).toBe('Not read yet');
  });

  it('mark those that list it as best, when another is known to lack it', () => {
    const cars = [towBar('listed'), towBar('missing'), towBar('listed')];
    expect(best('Tow bar', ...cars)).toEqual([true, false, true]);
  });

  it.each<MustHaveState>(['listed', 'not-listed', 'unread'])(
    'have no best for a listed one beside one that is %s',
    (other) => {
      expect(best('Tow bar', towBar('listed'), towBar(other))).toEqual([false, false]);
    },
  );

  it('are one row for different models when the names are the same as wordings', () => {
    const cars = [
      ranked({ model: 'Estate' }, has(['Head-up display', 'listed'])),
      ranked({ model: 'Coupe' }, has(['head up DISPLAY', 'missing'])),
    ];
    const names = compare(cars).rows.map(({ name }) => name);

    expect(names.filter((name) => /display/i.test(name))).toEqual(['Head-up display']);
    expect(words('Head-up display', ...cars)).toEqual(['Listed', 'Missing']);
    expect(best('Head-up display', ...cars)).toEqual([true, false]);
  });

  it('say "Not a must-have" for a car whose model doesn\'t have it', () => {
    const cars = [towBar('listed'), ranked(), towBar('missing')];
    expect(words('Tow bar', ...cars)).toEqual(['Listed', 'Not a must-have', 'Missing']);
    expect(best('Tow bar', ...cars)).toEqual([true, false, false]);
  });

  it('don\'t count "Not a must-have" as a known value', () => {
    expect(best('Tow bar', towBar('listed'), ranked())).toEqual([false, false]);
  });

  it('have no rows when no model has any', () => {
    const { rows } = compare([ranked(), ranked()]);
    expect(rows.map(({ name }) => name)).toHaveLength(10);
  });
});

describe('the options read, the dealer, when last seen and the notes', () => {
  const cars = [
    ranked({ options: ['Tow bar', 'Heated seats'], reserved: true }),
    ranked({ options: [], exDemo: true, dealer: '', lastSeenAt: Date.UTC(2026, 11, 24, 12) }),
    ranked({ reserved: true, exDemo: true }),
    ranked(),
  ];

  it.each([
    ['Options read', ['2', '0', 'Not read yet', 'Not read yet']],
    ['Dealer', ['Mapleford Leicester', 'Not listed', 'Mapleford Leicester', 'Mapleford Leicester']],
    ['Last seen', ['1 January 2027', '24 December 2026', '1 January 2027', '1 January 2027']],
    ['Notes', ['Reserved', 'Ex-demonstrator', 'Reserved, Ex-demonstrator', 'None']],
  ])('are in words in the row "%s", and none is best', (name, expected) => {
    expect(words(name, ...cars)).toEqual(expected);
    expect(best(name, ...cars)).toEqual([false, false, false, false]);
  });
});
