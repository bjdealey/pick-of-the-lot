/** Puts two or three ranked cars side by side: each fact in words, with the best of each row marked. */
import type { Ranked } from './judge.ts';
import { verdictsFor } from './labels.ts';
import { normalise } from './options.ts';
import { mileageReason, priceReason, shownPerYear } from './reasons.ts';
import type { Comparison, Judgement, MustHaveState } from './types.ts';

/** What a cell says, and what it's ranked by: the highest is best. null: not known, or never ranked. */
interface Entry {
  words: string;
  value: number | null;
}

const inFigures = (n: number) => n.toLocaleString('en-GB');

const dateOf = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const unranked = (words: string): Entry => ({ words, value: null });

function score({ judgement }: Ranked): Entry {
  const { score } = verdictsFor(judgement);
  return score ? { words: String(score.shown), value: score.shown } : unranked('No score');
}

function price({ car }: Ranked): Entry {
  const pounds = Math.round(car.price);
  const words = `£${inFigures(pounds)}${car.priceExcludesVat ? ' excludes VAT' : ''}`;
  return { words, value: -pounds };
}

function priceForSpec({ judgement: { price } }: Ranked): Entry {
  if (price.kind !== 'compared') return unranked(priceReason(price));
  const percent = Math.sign(price.diff) * Math.round(Math.abs(price.diff) * 100);
  const cars = `${price.similar} similar cars${price.anyVersion ? ' of any version' : ''}`;
  const than = percent > 0 ? 'more' : 'less';
  const words = percent ? `${Math.abs(percent)}% ${than} than ${cars}` : `Same as ${cars}`;
  return { words, value: -percent };
}

function mileage({ car }: Ranked): Entry {
  if (car.mileage === null) return unranked('Not listed');
  return { words: `${inFigures(car.mileage)} miles`, value: -car.mileage };
}

function milesAYear({ judgement: { mileage } }: Ranked): Entry {
  const value = mileage.kind === 'judged' ? -shownPerYear(mileage.perYear) : null;
  return { words: mileageReason(mileage), value };
}

function year({ car }: Ranked): Entry {
  return car.year === null ? unranked('Not listed') : { words: String(car.year), value: car.year };
}

const stateEntries: Record<MustHaveState, Entry> = {
  listed: { words: 'Listed', value: 1 },
  missing: { words: 'Missing', value: 0 },
  'not-listed': unranked('Not listed'),
  unread: unranked('Not read yet'),
};

/**
 * A row for each must-have of any of the cars, in the order first met. Names that are the same as
 * wordings are one row, under the name that's met first.
 */
function mustHaveRows(cars: readonly Ranked[]): [string, (car: Ranked) => Entry][] {
  const names = new Map<string, string>();
  for (const { name } of cars.flatMap(({ judgement }) => judgement.mustHaves)) {
    const key = normalise(name);
    if (!names.has(key)) names.set(key, name);
  }
  const stateOf = ({ mustHaves }: Judgement, key: string) =>
    mustHaves.find(({ name }) => normalise(name) === key)?.state;

  return [...names].map(([key, name]) => [
    name,
    ({ judgement }) => {
      const state = stateOf(judgement, key);
      return state ? stateEntries[state] : unranked('Not a must-have');
    },
  ]);
}

const optionsRead = ({ car }: Ranked) =>
  unranked(car.options === null ? 'Not read yet' : inFigures(car.options.length));

const dealer = ({ car }: Ranked) => unranked(car.dealer || 'Not listed');

const lastSeen = ({ car }: Ranked) => unranked(dateOf(car.lastSeenAt));

function notes({ car }: Ranked): Entry {
  const held = [car.reserved && 'Reserved', car.exDemo && 'Ex-demonstrator'].filter(Boolean);
  return unranked(held.join(', ') || 'None');
}

/** Best takes two known values that aren't all the same, and every car with the best one has it. */
function cellsOf(entries: Entry[]) {
  const known = entries.flatMap(({ value }) => (value === null ? [] : [value]));
  const highest = Math.max(...known);
  const differ = known.some((value) => value !== highest);
  return entries.map(({ words, value }) => ({ words, best: differ && value === highest }));
}

/** The rows that compare the cars, with a cell for each in the order given. */
export function compare(cars: Ranked[]): Comparison {
  // A price without VAT can't be set against one with it, so then none is the best.
  const withoutVat = cars.some(({ car }) => car.priceExcludesVat);
  const rows: [string, (car: Ranked) => Entry][] = [
    ['Score', score],
    ['Price', withoutVat ? (car) => unranked(price(car).words) : price],
    ['Price for spec', priceForSpec],
    ['Mileage', mileage],
    ['Miles a year', milesAYear],
    ['Year', year],
    ...mustHaveRows(cars),
    ['Options read', optionsRead],
    ['Dealer', dealer],
    ['Last seen', lastSeen],
    ['Notes', notes],
  ];
  return { rows: rows.map(([name, entryOf]) => ({ name, cells: cellsOf(cars.map(entryOf)) })) };
}
