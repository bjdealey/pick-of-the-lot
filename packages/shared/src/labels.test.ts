import { describe, expect, it } from 'vitest';
import { labelsFor, labelText, toneOf, verdictsFor } from './labels.ts';
import type { Judgement, Label, MustHaveState, Tone, Verdict } from './types.ts';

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
    expect(labels).toEqual([
      { kind: 'score', score: 90 },
      { kind: 'not-listed', name: 'Extra 2', more: 1 },
    ]);
  });

  it("is 'missing' rather than 'not-listed', and counts only the missing", () => {
    const labels = labelsFor(judgement({ mustHaves: mustHaves('not-listed', 'missing') }));
    expect(labels).toEqual([{ kind: 'missing', name: 'Extra 2', more: 0 }]);
  });
});

describe('the label for miles', () => {
  it.each([
    ['heavy', ['score', 'heavy-miles']],
    ['high', ['score', 'high-miles']],
    ['normal', ['score', 'looks-good']],
  ] as const)('for %s miles is %j', (band, kinds) => {
    expect(kindsOf({ mileage: miles(band) })).toEqual(kinds);
  });

  it.each(['no-mileage', 'no-age'] as const)('is none for %s', (kind) => {
    expect(kindsOf({ mileage: { kind } })).toEqual(['score', 'looks-good']);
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
    expect(kindsOf({ price: price(diff) })).toEqual(['score', kind]);
  });

  it.each<Judgement['price']>([
    { kind: 'too-few', similar: 3 },
    { kind: 'excludes-vat' },
    { kind: 'no-facts' },
  ])('is none without a comparison: $kind', (noComparison) => {
    expect(kindsOf({ price: noComparison })).toEqual(['score', 'looks-good']);
  });
});

describe('the label for the score', () => {
  it.each([
    [92, 92],
    [79.5, 80],
    [79.4, 79],
    [0, 0],
  ])('for %f is first, and says %i', (score, shown) => {
    const [first] = labelsFor(judgement({ score, mileage: miles('heavy') }));
    expect(first).toEqual({ kind: 'score', score: shown });
  });

  it('is none for a car that lacks a must-have', () => {
    const facts = { mustHaves: mustHaves('listed', 'missing'), mileage: miles('heavy') };
    expect(kindsOf(facts)).toEqual(['missing', 'heavy-miles']);
  });

  it.each(['not-listed', 'unread'] as const)('is there with a must-have %s', (state) => {
    expect(kindsOf({ read: state !== 'unread', mustHaves: mustHaves(state) })[0]).toBe('score');
  });
});

describe('the labels together', () => {
  it('are for the score, then must-haves, miles and price', () => {
    const facts = {
      mustHaves: mustHaves('not-listed'),
      mileage: miles('heavy'),
      price: price(0.2),
    };
    expect(kindsOf(facts)).toEqual(['score', 'not-listed', 'heavy-miles', 'pricey']);
  });

  it('are for a missing must-have, then miles, then price, without a score', () => {
    const facts = { mustHaves: mustHaves('missing'), mileage: miles('heavy'), price: price(0.2) };
    expect(kindsOf(facts)).toEqual(['missing', 'heavy-miles', 'pricey']);
  });

  it("have 'looks-good' for a read car with every must-have listed and nothing else", () => {
    expect(labelsFor(judgement({ mustHaves: mustHaves('listed', 'listed') }))).toEqual([
      { kind: 'score', score: 90 },
      { kind: 'looks-good' },
    ]);
  });

  it("don't have 'looks-good' beside another label", () => {
    const facts = { mustHaves: mustHaves('listed'), price: price(-0.2) };
    expect(kindsOf(facts)).toEqual(['score', 'good-price']);
  });

  it("have 'unread' for a car that isn't read, whose model has must-haves", () => {
    const facts = { read: false, mustHaves: mustHaves('unread', 'unread') };
    expect(kindsOf(facts)).toEqual(['score', 'unread']);
  });

  it("have 'unread' after the labels for miles and price", () => {
    const facts = {
      read: false,
      mustHaves: mustHaves('unread'),
      mileage: miles('high'),
      price: price(-0.2),
    };
    expect(kindsOf(facts)).toEqual(['score', 'high-miles', 'good-price', 'unread']);
  });

  it("are only the score for a car that isn't read, with no must-haves and nothing to say", () => {
    expect(kindsOf({ read: false })).toEqual(['score']);
  });
});

describe("a label's words", () => {
  it.each<[Label, string]>([
    [{ kind: 'score', score: 92 }, 'Score 92'],
    [{ kind: 'score', score: 0 }, 'Score 0'],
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

describe("a label's tone", () => {
  it.each<[Label, Tone]>([
    [{ kind: 'good-price' }, 'good'],
    [{ kind: 'looks-good' }, 'good'],
    [{ kind: 'not-listed', name: 'Tow bar', more: 0 }, 'caution'],
    [{ kind: 'high-miles' }, 'caution'],
    [{ kind: 'unread' }, 'caution'],
    [{ kind: 'missing', name: 'Tow bar', more: 0 }, 'bad'],
    [{ kind: 'heavy-miles' }, 'bad'],
    [{ kind: 'pricey' }, 'bad'],
    [{ kind: 'score', score: 80 }, 'good'],
    [{ kind: 'score', score: 79 }, 'caution'],
    [{ kind: 'score', score: 60 }, 'caution'],
    [{ kind: 'score', score: 59 }, 'bad'],
  ])('for %j is %s', (label, tone) => {
    expect(toneOf(label)).toBe(tone);
  });
});

const verdictsOf = (facts: Partial<Judgement>) => verdictsFor(judgement(facts));

describe('the verdict on the score', () => {
  it.each<[number, number, Tone]>([
    [100, 100, 'good'],
    [80, 80, 'good'],
    [79.5, 80, 'good'],
    [79.4, 79, 'caution'],
    [60, 60, 'caution'],
    [59.5, 60, 'caution'],
    [59.4, 59, 'bad'],
    [0, 0, 'bad'],
  ])('for %f shows %i, which is %s', (score, shown, tone) => {
    expect(verdictsOf({ score }).score).toEqual({ shown, tone });
  });

  it('is null for a car that lacks a must-have', () => {
    expect(verdictsOf({ mustHaves: mustHaves('listed', 'missing') }).score).toBeNull();
  });

  it.each(['not-listed', 'unread'] as const)('is there with a must-have %s', (state) => {
    const verdicts = verdictsOf({ score: 85, mustHaves: mustHaves(state) });
    expect(verdicts.score).toEqual({ shown: 85, tone: 'good' });
  });
});

describe('the verdict on the price', () => {
  it.each<[number, Verdict]>([
    [-0.0501, { words: 'Good price', tone: 'good' }],
    [-0.05, { words: 'Fair price', tone: 'neutral' }],
    [0, { words: 'Fair price', tone: 'neutral' }],
    [0.05, { words: 'Fair price', tone: 'neutral' }],
    [0.0501, { words: 'Pricey for spec', tone: 'bad' }],
  ])('for a difference of %f is %j', (diff, verdict) => {
    expect(verdictsOf({ price: price(diff) }).price).toEqual(verdict);
  });

  it.each<Judgement['price']>([
    { kind: 'too-few', similar: 3 },
    { kind: 'excludes-vat' },
    { kind: 'no-facts' },
  ])("is 'Not compared' without a comparison: $kind", (noComparison) => {
    expect(verdictsOf({ price: noComparison }).price).toEqual({
      words: 'Not compared',
      tone: 'neutral',
    });
  });
});

describe('the verdict on the mileage', () => {
  it.each<['normal' | 'high' | 'heavy', Verdict]>([
    ['normal', { words: 'Normal miles', tone: 'good' }],
    ['high', { words: 'High miles', tone: 'caution' }],
    ['heavy', { words: 'Heavy miles', tone: 'bad' }],
  ])('for %s miles is %j', (band, verdict) => {
    expect(verdictsOf({ mileage: miles(band) }).mileage).toEqual(verdict);
  });

  it.each(['no-mileage', 'no-age'] as const)("is 'Not judged' for %s", (kind) => {
    expect(verdictsOf({ mileage: { kind } }).mileage).toEqual({
      words: 'Not judged',
      tone: 'neutral',
    });
  });
});

describe('the verdict on the must-haves', () => {
  it.each<[MustHaveState[], string, Tone]>([
    [[], 'None set', 'neutral'],
    [['listed', 'missing'], 'Missing: Extra 2', 'bad'],
    [['missing', 'not-listed', 'missing'], 'Missing: Extra 1 +1', 'bad'],
    [['listed', 'not-listed'], 'Not listed: Extra 2', 'caution'],
    [['not-listed', 'not-listed', 'not-listed'], 'Not listed: Extra 1 +2', 'caution'],
    [['listed'], 'Listed', 'good'],
    [['listed', 'listed', 'listed'], 'All 3 listed', 'good'],
  ])('for %j is "%s", which is %s', (states, words, tone) => {
    expect(verdictsOf({ mustHaves: mustHaves(...states) }).mustHaves).toEqual({ words, tone });
  });

  it("is 'Options not read' for a car that isn't read", () => {
    const facts = { read: false, mustHaves: mustHaves('unread', 'unread') };
    expect(verdictsOf(facts).mustHaves).toEqual({ words: 'Options not read', tone: 'caution' });
  });

  it("is 'None set' for a car that isn't read, whose model has none", () => {
    expect(verdictsOf({ read: false }).mustHaves).toEqual({ words: 'None set', tone: 'neutral' });
  });
});
