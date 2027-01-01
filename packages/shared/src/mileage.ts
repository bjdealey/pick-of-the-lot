import { mileageRules } from './constants.ts';
import type { Car, Judgement, Settings } from './types.ts';

const msPerYear = 365.25 * 24 * 60 * 60 * 1000;

/** The date of first registration as a time, or null when the car has no good one. */
export function firstRegisteredAt({ registeredOn }: Pick<Car, 'registeredOn'>): number | null {
  const at = registeredOn === null ? NaN : Date.parse(registeredOn);
  return Number.isNaN(at) ? null : at;
}

/** When the car is taken to have been registered, or null when nothing says. */
function registeredAt(car: Pick<Car, 'year' | 'registeredOn'>, now: number): number | null {
  const onDate = firstRegisteredAt(car);
  if (onDate !== null) return onDate;
  if (car.year === null) return null;
  // Without a date: the middle of the part of its year that has passed.
  if (car.year < new Date(now).getUTCFullYear()) return Date.UTC(car.year, 6, 1);
  return (Date.UTC(car.year, 0, 1) + now) / 2;
}

/** The car's age in years, or null without a year or a registration date. */
export function ageInYears(car: Pick<Car, 'year' | 'registeredOn'>, now: number): number | null {
  const from = registeredAt(car, now);
  return from === null ? null : Math.max(mileageRules.minAgeYears, (now - from) / msPerYear);
}

/** A car's miles a year, the band they're in and the points taken off for them. */
export function judgeMileage(
  car: Pick<Car, 'mileage' | 'year' | 'registeredOn'>,
  { normalMiles, heavyMiles }: Settings,
  now: number,
): Judgement['mileage'] {
  if (car.mileage === null) return { kind: 'no-mileage' };
  const age = ageInYears(car, now);
  if (age === null) return { kind: 'no-age' };

  const perYear = car.mileage / age;
  if (perYear <= normalMiles) return { kind: 'judged', perYear, band: 'normal', points: 0 };

  const { pointsAtHeavy, pointsPer1000OverHeavy, maxPoints } = mileageRules;
  if (perYear <= heavyMiles) {
    const points = (pointsAtHeavy * (perYear - normalMiles)) / (heavyMiles - normalMiles);
    return { kind: 'judged', perYear, band: 'high', points };
  }
  const over = (pointsPer1000OverHeavy * (perYear - heavyMiles)) / 1000;
  const points = Math.min(maxPoints, pointsAtHeavy + over);
  return { kind: 'judged', perYear, band: 'heavy', points };
}

/** The points to take off a score: none when the mileage can't be judged. */
export function mileagePoints(mileage: Judgement['mileage']): number {
  return mileage.kind === 'judged' ? mileage.points : 0;
}
