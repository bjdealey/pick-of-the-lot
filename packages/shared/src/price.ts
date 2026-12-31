/** Compares a car's price with the stored cars like it. These are Sytner's prices, not the market's. */
import { fullSpecLines, priceRules } from './constants.ts';
import { ageInYears } from './mileage.ts';
import { asWords } from './models.ts';
import type { Car, Judgement } from './types.ts';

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

/** The middle number, or halfway between the two middle ones. */
function median(numbers: readonly number[]): number {
  const sorted = [...numbers].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  const upper = sorted[half] as number;
  return sorted.length % 2 ? upper : ((sorted[half - 1] as number) + upper) / 2;
}

const sameWords = (a: string, b: string) => a === b || asWords(a) === asWords(b);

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
  const theirs = similar.flatMap(({ lines }) => (lines === null ? [] : [lines]));
  if (car.lines === null || theirs.length < minSimilarForAllowance) return 0;
  return clamp(allowancePerOptionLine * (car.lines - median(theirs)), 0, maxAllowance);
}

/** The points to add for a difference: under 0 for a price above the expected one. */
function pointsFor(diff: number): number {
  const { pointsPerDiffAbove, pointsPerDiffBelow, maxDeduction, maxBonus } = priceRules;
  return diff > 0
    ? -Math.min(maxDeduction, pointsPerDiffAbove * diff)
    : Math.min(maxBonus, pointsPerDiffBelow * Math.abs(diff));
}

/** How the car's price compares with the similar ones among all the stored cars. */
export function comparePrice(car: Car, all: readonly Car[], now: number): Judgement['price'] {
  if (car.priceExcludesVat) return { kind: 'excludes-vat' };
  const facts = factsOf(car, now);
  if (!facts) return { kind: 'no-facts' };

  const { seenWithinDays, minSimilar, poundsRoundedTo } = priceRules;
  const seenSince = now - seenWithinDays * msPerDay;
  const ofModel = all.flatMap((other) => {
    const usable =
      other.id !== car.id &&
      other.goneAt === null &&
      !other.priceExcludesVat &&
      other.lastSeenAt >= seenSince &&
      sameWords(other.make, car.make) &&
      sameWords(other.model, car.model);
    const theirs = usable ? factsOf(other, now) : null;
    return theirs ? [{ variant: other.variant, facts: theirs }] : [];
  });
  // A variant that isn't known can't be said to be the same as another.
  const ofVariant = car.variant
    ? ofModel.filter(({ variant }) => sameWords(variant, car.variant))
    : [];
  const anyVersion = ofVariant.length < minSimilar;
  const similar = (anyVersion ? ofModel : ofVariant).map((other) => other.facts);
  if (similar.length < minSimilar) return { kind: 'too-few', similar: similar.length };

  const expected = median(similar.map((other) => adjustedPrice(facts, other)));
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
}
