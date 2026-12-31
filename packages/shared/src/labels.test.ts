import { describe, expect, it } from 'vitest';
import { labelsFor, labelText } from './labels.ts';
import type { Judgement, Label, MustHaveState } from './types.ts';

/** A read car with no must-haves, normal miles and too few cars to compare it with. */
const judgement = (facts: Partial<Judgement> = {}): Judgement => ({
  score: 90,
  read: true,
  hidden: false,
  mustHaves: [],
  mileage: { kind: 'judged', perYear: 8_000, band: 'normal', points: 0 },
  price: { kind: 'too-few', similar: 0 },
  ...facts,
});

const mustHaves = (...states: MustHaveState[]) =>
  states.map((state, i) => ({ name: `Extra ${i + 1}`, state }));

const miles = (band: 'normal' | 'high' | 'heavy'): Judgement['mileage'] => ({
  kind: 'judged',
  perYear: 12_000,
  band,
  points: 0,
});

const price = (diff: number): Judgement['price'] => ({
  kind: 'compared',
  diff,
  pounds: 0,
  similar: 8,
  anyVersion: false,
  points: 0,
});

const kindsOf = (facts: Partial<Judgement>) => labelsFor(judgement(facts)).map(({ kind }) => kind);

describe('the label for must-haves', () => {
  it("is 'missing' with the first one that's missing", () => {
    const labels = labelsFor(judgement({ mustHaves: mustHaves('listed', 'missing', 'listed') }));
    expect(labels).toEqual([{ kind: 'missing', name: 'Extra 2', more: 0 }]);
  });

  it('counts the others that are missing', () => {
    const labels = labelsFor(judgement({ mustHaves: mustHaves('missing', 'missing', 'missing') }));
    expect(labels).toEqual([{ kind: 'missing', name: 'Extra 1', more: 2 }]);
  });

  it("is 'not-listed' with the first one and how many more", () => {
    const labels = labelsFor(
      judgement({ mustHaves: mustHaves('listed', 'not-listed', 'not-listed') }),
    );
    expect(labels).toEqual([{ kind: 'not-listed', name: 'Extra 2', more: 1 }]);
  });

  it("is 'missing' rather than 'not-listed', and counts only the missing", () => {
    const labels = labelsFor(judgement({ mustHaves: mustHaves('not-listed', 'missing') }));
    expect(labels).toEqual([{ kind: 'missing', name: 'Extra 2', more: 0 }]);
  });
});

describe('the label for miles', () => {
  it.each([
    ['heavy', ['heavy-miles']],
    ['high', ['high-miles']],
    ['normal', ['looks-good']],
  ] as const)('for %s miles is %j', (band, kinds) => {
    expect(kindsOf({ mileage: miles(band) })).toEqual(kinds);
  });

  it.each(['no-mileage', 'no-age'] as const)('is none for %s', (kind) => {
    expect(kindsOf({ mileage: { kind } })).toEqual(['looks-good']);
  });
});

describe('the label for price', () => {
  it.each([
    [0.0501, 'pricey'],
    [0.05, 'looks-good'],
    [0, 'looks-good'],
    [-0.05, 'looks-good'],
    [-0.0501, 'good-price'],
  ])('for a difference of %f is %s', (diff, kind) => {
    expect(kindsOf({ price: price(diff) })).toEqual([kind]);
  });

  it.each<Judgement['price']>([
    { kind: 'too-few', similar: 3 },
    { kind: 'excludes-vat' },
    { kind: 'no-facts' },
  ])('is none without a comparison: $kind', (noComparison) => {
    expect(kindsOf({ price: noComparison })).toEqual(['looks-good']);
  });
});

describe('the labels together', () => {
  it('are for must-haves, then miles, then price', () => {
    const facts = { mustHaves: mustHaves('missing'), mileage: miles('heavy'), price: price(0.2) };
    expect(kindsOf(facts)).toEqual(['missing', 'heavy-miles', 'pricey']);
  });

  it("have 'looks-good' for a read car with every must-have listed and nothing else", () => {
    expect(labelsFor(judgement({ mustHaves: mustHaves('listed', 'listed') }))).toEqual([
      { kind: 'looks-good' },
    ]);
  });

  it("don't have 'looks-good' beside another label", () => {
    const facts = { mustHaves: mustHaves('listed'), price: price(-0.2) };
    expect(kindsOf(facts)).toEqual(['good-price']);
  });

  it("have 'unread' for a car that isn't read, whose model has must-haves", () => {
    expect(kindsOf({ read: false, mustHaves: mustHaves('unread', 'unread') })).toEqual(['unread']);
  });

  it("have 'unread' after the labels for miles and price", () => {
    const facts = {
      read: false,
      mustHaves: mustHaves('unread'),
      mileage: miles('high'),
      price: price(-0.2),
    };
    expect(kindsOf(facts)).toEqual(['high-miles', 'good-price', 'unread']);
  });

  it("are none for a car that isn't read, with no must-haves and nothing to say", () => {
    expect(kindsOf({ read: false })).toEqual([]);
  });
});

describe("a label's words", () => {
  it.each<[Label, string]>([
    [{ kind: 'missing', name: 'Panoramic roof', more: 0 }, 'Missing: Panoramic roof'],
    [{ kind: 'missing', name: 'Panoramic roof', more: 2 }, 'Missing: Panoramic roof +2'],
    [{ kind: 'not-listed', name: 'Tow bar', more: 0 }, 'Not listed: Tow bar'],
    [{ kind: 'not-listed', name: 'Tow bar', more: 1 }, 'Not listed: Tow bar +1'],
    [{ kind: 'heavy-miles' }, 'Heavy miles'],
    [{ kind: 'high-miles' }, 'High miles'],
    [{ kind: 'pricey' }, 'Pricey for spec'],
    [{ kind: 'good-price' }, 'Good price'],
    [{ kind: 'unread' }, 'Open to check options'],
    [{ kind: 'looks-good' }, 'Looks good'],
  ])('for %j are "%s"', (label, words) => {
    expect(labelText(label)).toBe(words);
  });
});
