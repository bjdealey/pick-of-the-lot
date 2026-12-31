import { describe, expect, it } from 'vitest';
import { defaultSettings } from './constants.ts';
import { judge, rankCars } from './judge.ts';
import { judgeMileage } from './mileage.ts';
import { comparePrice } from './price.ts';
import type { Car, MustHave, SavedModel } from './types.ts';

const today = Date.UTC(2026, 11, 31);

/** Registered 1,461 days before today: 4 years to the day. */
const fourYearsAgo = '2022-12-31';

let cars = 0;
const car = (facts: Partial<Car> = {}): Car => ({
  id: `car-${String((cars += 1)).padStart(5, '0')}`,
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

const mustHave = (name: string, ...others: string[]): MustHave => ({
  name,
  wordings: [name, ...others],
});

const model = (mustHaves: MustHave[] = [], facts: Partial<SavedModel> = {}): SavedModel => ({
  id: 'saved-estate',
  make: 'Mapleford',
  model: 'Estate',
  mustHaves,
  ...facts,
});

const fillers = (count: number) => Array.from({ length: count }, (_, i) => `Option ${i}`);

/** A full spec list with these lines among its 15 or more. */
const fullList = (...lines: string[]) => [...fillers(15), ...lines];

const judged = (subject: Car, mustHaves: MustHave[] = [], others: Car[] = []) =>
  judge(subject, model(mustHaves), [subject, ...others], defaultSettings, today);

const stateOf = (options: string[] | null) =>
  judged(car({ options }), [mustHave('Tow bar', 'towbar')]).mustHaves;

describe("a must-have's state", () => {
  it("is 'listed' when a line has one of its wordings", () => {
    expect(stateOf(fullList('Electric towbar'))).toEqual([{ name: 'Tow bar', state: 'listed' }]);
  });

  it("is 'listed' also when the list is too thin to tell what's missing", () => {
    expect(stateOf(['Tow bar'])).toEqual([{ name: 'Tow bar', state: 'listed' }]);
  });

  it("is 'missing' when a full spec list, of 15 lines, doesn't name it", () => {
    expect(stateOf(fillers(15))).toEqual([{ name: 'Tow bar', state: 'missing' }]);
  });

  it("is 'not-listed' when a list of 14 lines doesn't name it", () => {
    expect(stateOf(fillers(14))).toEqual([{ name: 'Tow bar', state: 'not-listed' }]);
    expect(stateOf([])).toEqual([{ name: 'Tow bar', state: 'not-listed' }]);
  });

  it("is 'unread' for a car whose page hasn't been read", () => {
    expect(stateOf(null)).toEqual([{ name: 'Tow bar', state: 'unread' }]);
  });

  it('is given for each must-have, in their order', () => {
    const subject = car({ options: fullList('Heated front seats') });
    const wanted = [mustHave('Tow bar'), mustHave('Heated seats', 'heated front seats')];
    expect(judged(subject, wanted).mustHaves).toEqual([
      { name: 'Tow bar', state: 'missing' },
      { name: 'Heated seats', state: 'listed' },
    ]);
  });
});

describe('a judgement', () => {
  it('says whether the car page has been read', () => {
    expect(judged(car()).read).toBe(false);
    expect(judged(car({ options: [], readAt: today })).read).toBe(true);
  });

  it('hides a car with a missing must-have', () => {
    const subject = car({ options: fullList('Tow bar') });
    expect(judged(subject, [mustHave('Tow bar'), mustHave('Sunroof')]).hidden).toBe(true);
  });

  it.each<[string, string[] | null]>([
    ['every must-have listed', fullList('Tow bar')],
    ['a must-have not listed in a thin list', fillers(14)],
    ['a must-have not read', null],
  ])("doesn't hide a car with %s", (_, options) => {
    expect(judged(car({ options }), [mustHave('Tow bar')]).hidden).toBe(false);
  });

  it('gives the judgements of mileage and price', () => {
    const subject = car({ mileage: 56_000, price: 22_000 });
    const others = several(5);
    const result = judged(subject, [], others);
    expect(result.mileage).toEqual(judgeMileage(subject, defaultSettings, today));
    expect(result.price).toEqual(comparePrice(subject, others, today));
    expect(result.price.kind).toBe('compared');
  });
});

describe('the score', () => {
  it('starts at 90', () => {
    expect(judged(car()).score).toBe(90);
  });

  it('has the points for the mileage taken off, without rounding', () => {
    // 50,000 miles in 4 years is 12,500 a year: halfway from normal to heavy.
    expect(judged(car({ mileage: 50_000 })).score).toBe(80);
    expect(judged(car({ mileage: 50_001 })).score).toBeCloseTo(79.999, 6);
  });

  it("uses the user's mileage numbers", () => {
    const settings = { normalMiles: 5_000, heavyMiles: 15_000 };
    const subject = car();
    expect(judge(subject, model(), [subject], settings, today).score).toBe(80);
  });

  it.each([
    [22_000, 70],
    [19_000, 95],
    [18_000, 100],
  ])('has the points for the price added: £%i against £20,000 gives %i', (price, score) => {
    expect(judged(car({ price }), [], several(5)).score).toBe(score);
  });

  it.each([
    [1, 85],
    [2, 80],
    [3, 75],
    [4, 75],
  ])('has 5 points off for each of %i unread must-haves, 15 at most', (count, score) => {
    const wanted = Array.from({ length: count }, (_, i) => mustHave(`Extra ${i}`));
    expect(judged(car(), wanted).score).toBe(score);
  });

  it('has 5 points off for a must-have not listed, and none for one listed', () => {
    const subject = car({ options: ['Tow bar'] });
    expect(judged(subject, [mustHave('Tow bar'), mustHave('Sunroof')]).score).toBe(85);
  });

  it('has no points off for a missing must-have, which hides the car instead', () => {
    expect(judged(car({ options: fillers(15) }), [mustHave('Tow bar')]).score).toBe(90);
  });

  it('is never under 0', () => {
    // 90, with 40 off for the miles, 40 for the price and 15 for the must-haves.
    const subject = car({ mileage: 200_000, price: 90_000 });
    const wanted = [mustHave('Tow bar'), mustHave('Sunroof'), mustHave('Keyless')];
    expect(judged(subject, wanted, several(5)).score).toBe(0);
  });
});

describe('the order of a list of cars', () => {
  const ranked = (list: Car[], models: SavedModel[] = [model()]) =>
    rankCars(list, models, list, defaultSettings, today);
  const idsOf = (list: Car[]) => ranked(list).map(({ car: { id } }) => id);

  it('is by score, the best first', () => {
    const worst = car({ mileage: 80_000, price: 10_000 });
    const middle = car({ mileage: 50_000, price: 15_000 });
    const best = car({ price: 30_000 });
    expect(idsOf([worst, best, middle])).toEqual([best.id, middle.id, worst.id]);
  });

  it('is by the lower price for an equal score', () => {
    const dear = car({ price: 30_000 });
    const cheap = car({ price: 10_000 });
    expect(idsOf([dear, cheap])).toEqual([cheap.id, dear.id]);
  });

  it('is by id for an equal score and price', () => {
    const first = car({ id: 'a' });
    const second = car({ id: 'b' });
    expect(idsOf([second, first])).toEqual(['a', 'b']);
    expect(idsOf([first, second])).toEqual(['a', 'b']);
  });

  it('gives each car with its judgement', () => {
    const subject = car();
    expect(ranked([subject])).toEqual([{ car: subject, judgement: judged(subject) }]);
  });

  it('judges each car by the saved model that it belongs to', () => {
    const estate = model([mustHave('Tow bar')]);
    const sport = model([mustHave('Sunroof')], { id: 'saved-sport', model: 'Estate Sport' });
    const plain = car();
    const sporty = car({ model: 'Estate Sport' });
    const named = ranked([plain, sporty], [estate, sport]).map((entry) => [
      entry.car.id,
      entry.judgement.mustHaves.map(({ name }) => name),
    ]);
    expect(named).toEqual([
      [plain.id, ['Tow bar']],
      [sporty.id, ['Sunroof']],
    ]);
  });

  it('leaves out a car of no saved model, which still counts for prices', () => {
    const estate = car();
    const coupe = car({ model: 'Coupe' });
    const stored = [estate, coupe, ...several(5)];
    const result = rankCars([estate, coupe], [model()], stored, defaultSettings, today);
    expect(result.map((entry) => entry.car.id)).toEqual([estate.id]);
    expect(result[0]?.judgement.price).toMatchObject({ kind: 'compared', similar: 5 });
  });

  it('takes 1,000 read cars of 100 lines, with 5 must-haves, in under 200 ms', () => {
    const wanted = [
      mustHave('Panoramic roof', 'panoramic sunroof', 'panoramic glass roof'),
      mustHave('Heated seats', 'seat heating', 'heated front seats'),
      mustHave('360 camera', '360 degree camera', 'surround view'),
      mustHave('Head up display'),
      mustHave('Tow bar', 'towbar', 'trailer coupling'),
    ];
    // No line is the same as another car's, so nothing learnt from one car helps with the next.
    const list = Array.from({ length: 1_000 }, (_, n) =>
      car({
        mileage: 10_000 + n * 40,
        price: 20_000 + (n % 97) * 100,
        options: [
          ...Array.from({ length: 98 }, (_, i) => `Comfort pack item ${i} for car ${n} – 19" trim`),
          n % 2 ? 'Heated front seats' : 'Head-up display',
          n % 3 ? 'Panoramic glass sunroof' : 'Surround View Camera system',
        ],
        readAt: today,
      }),
    );

    // The best of three, so that other tests running at the same time don't decide the result.
    const times = [1, 2, 3].map(() => {
      const start = performance.now();
      const result = ranked(list, [model(wanted)]);
      const taken = performance.now() - start;
      expect(result).toHaveLength(1_000);
      expect(result[0]?.judgement.price.kind).toBe('compared');
      return taken;
    });

    console.log('TIMES', times.map(Math.round).join(' '));
    expect(Math.min(...times)).toBeLessThan(200);
  });
});
