/** Compares a car's price with the stored cars like it. These are Sytner's prices, not the market's. */
import { fullSpecLines, priceRules } from './constants.ts';
import { ageInYears } from './mileage.ts';
import { asWords } from './models.ts';
import type { Car, CarId, Judgement } from './types.ts';

const msPerDay = 24 * 60 * 60 * 1000;

/** What a car must have to be compared, or to be compared with. */
interface Facts {
  price: number;
  mileage: number;
  age: number;
  /** How many option lines it has, or null without a full spec list. */
  lines: number | null;
}

/** The car's facts for a comparison, or null without a mileage and an age. */
function factsOf(car: Car, now: number): Facts | null {
  const age = ageInYears(car, now);
  if (car.mileage === null || age === null) return null;
  // Stored lines are all different, so they aren't compared again here.
  const lines = car.options?.length ?? 0;
  return {
    price: car.price,
    mileage: car.mileage,
    age,
    lines: lines >= fullSpecLines ? lines : null,
  };
}

const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x));

/**
 * The number that belongs at place `k` in order. It moves them so that none before it is bigger,
 * which takes much less time than sorting them all (Hoare's selection).
 */
function select(numbers: Float64Array, k: number): number {
  let low = 0;
  let high = numbers.length - 1;
  while (low < high) {
    const pivot = numbers[(low + high) >> 1] as number;
    let left = low;
    let right = high;
    while (left <= right) {
      while ((numbers[left] as number) < pivot) left += 1;
      while ((numbers[right] as number) > pivot) right -= 1;
      if (left <= right) {
        const swapped = numbers[left] as number;
        numbers[left++] = numbers[right] as number;
        numbers[right--] = swapped;
      }
    }
    if (k <= right) high = right;
    else if (k >= left) low = left;
    else break;
  }
  return numbers[k] as number;
}

/** The middle number, or halfway between the two middle ones. It reorders them. */
function median(numbers: Float64Array): number {
  const half = numbers.length >> 1;
  const upper = select(numbers, half);
  if (numbers.length % 2) return upper;
  let lower = -Infinity;
  for (let i = 0; i < half; i += 1) lower = Math.max(lower, numbers[i] as number);
  return (lower + upper) / 2;
}

/** The similar car's price, moved to this car's mileage and age. */
function adjustedPrice(car: Facts, similar: Facts): number {
  const { dropPer1000Miles, keptPerYear, minFactor, maxFactor } = priceRules;
  const milesMore = car.mileage - similar.mileage;
  const yearsOlder = car.age - similar.age;
  const factor = (1 - (dropPer1000Miles * milesMore) / 1000) * keptPerYear ** yearsOlder;
  return similar.price * clamp(factor, minFactor, maxFactor);
}

/** How much more than expected is fair for having more option lines than the similar cars. */
function specAllowance(car: Facts, similar: readonly Facts[]): number {
  const { allowancePerOptionLine, maxAllowance, minSimilarForAllowance } = priceRules;
  if (car.lines === null) return 0;
  const theirs = new Float64Array(similar.length);
  let full = 0;
  for (const { lines } of similar) if (lines !== null) theirs[full++] = lines;
  if (full < minSimilarForAllowance) return 0;
  const more = car.lines - median(theirs.subarray(0, full));
  return clamp(allowancePerOptionLine * more, 0, maxAllowance);
}

/** The points to add for a difference: under 0 for a price above the expected one. */
function pointsFor(diff: number): number {
  const { pointsPerDiffAbove, pointsPerDiffBelow, maxDeduction, maxBonus } = priceRules;
  return diff > 0
    ? -Math.min(maxDeduction, pointsPerDiffAbove * diff)
    : Math.min(maxBonus, pointsPerDiffBelow * Math.abs(diff));
}

/** A stored car that others can be compared with. */
interface Comparable extends Facts {
  id: CarId;
}

/** The same for two cars of one make and full model, or of one variant of it too. */
const kindOf = (...words: string[]) => JSON.stringify(words.map(asWords));

/** The stored cars that may be compared with, listed by full model and again by variant. */
function comparablesByKind(all: readonly Car[], now: number): Map<string, Comparable[]> {
  const seenSince = now - priceRules.seenWithinDays * msPerDay;
  const byKind = new Map<string, Comparable[]>();
  for (const car of all) {
    if (car.goneAt !== null || car.priceExcludesVat || car.lastSeenAt < seenSince) continue;
    const facts = factsOf(car, now);
    if (!facts) continue;
    const comparable = { id: car.id, ...facts };
    for (const kind of [kindOf(car.make, car.model), kindOf(car.make, car.model, car.variant)]) {
      const cars = byKind.get(kind);
      if (cars) cars.push(comparable);
      else byKind.set(kind, [comparable]);
    }
  }
  return byKind;
}

/** comparePrice, ready for many cars: the stored cars are gone through once, not once for each. */
export function priceComparer(all: readonly Car[], now: number): (car: Car) => Judgement['price'] {
  const byKind = comparablesByKind(all, now);
  return (car) => {
    if (car.priceExcludesVat) return { kind: 'excludes-vat' };
    const facts = factsOf(car, now);
    if (!facts) return { kind: 'no-facts' };

    const { minSimilar, poundsRoundedTo } = priceRules;
    const others = (kind: string) => (byKind.get(kind) ?? []).filter(({ id }) => id !== car.id);
    // A variant that isn't known can't be said to be the same as another.
    const ofVariant = asWords(car.variant) ? others(kindOf(car.make, car.model, car.variant)) : [];
    const anyVersion = ofVariant.length < minSimilar;
    const similar = anyVersion ? others(kindOf(car.make, car.model)) : ofVariant;
    if (similar.length < minSimilar) return { kind: 'too-few', similar: similar.length };

    const adjusted = new Float64Array(similar.length);
    similar.forEach((other, i) => (adjusted[i] = adjustedPrice(facts, other)));
    const expected = median(adjusted);
    const allowed = expected * (1 + specAllowance(facts, similar));
    // Rounded so that a price exactly 5% out doesn't come to a hair more.
    const diff = Math.round((car.price / allowed - 1) * 1e9) / 1e9;
    return {
      kind: 'compared',
      diff,
      // Adding 0 turns -0 into 0.
      pounds: Math.round((car.price - allowed) / poundsRoundedTo) * poundsRoundedTo + 0,
      similar: similar.length,
      anyVersion,
      points: pointsFor(diff),
    };
  };
}

/** How the car's price compares with the similar ones among all the stored cars. */
export function comparePrice(car: Car, all: readonly Car[], now: number): Judgement['price'] {
  return priceComparer(all, now)(car);
}
