/** The plain reasons that a judgement gives, for the shortlist and the comparison. */
import { priceRules } from './constants.ts';
import type { Judgement } from './types.ts';

const inFigures = (n: number) => n.toLocaleString('en-GB');

const roundedTo = (n: number, step: number) => Math.round(n / step) * step;

/** Miles a year as a reason says them: to the nearest 1,000, or 100 for so few that this would say none. */
export const shownPerYear = (perYear: number) =>
  roundedTo(perYear, 1000) || roundedTo(perYear, 100);

export function mileageReason(mileage: Judgement['mileage']): string {
  if (mileage.kind !== 'judged') {
    return mileage.kind === 'no-mileage' ? 'Mileage not listed' : 'Age not listed';
  }
  return `About ${inFigures(shownPerYear(mileage.perYear))} miles a year: ${mileage.band}`;
}

export function priceReason(price: Judgement['price']): string {
  if (price.kind === 'excludes-vat') return "Price excludes VAT, so it isn't compared";
  if (price.kind === 'no-facts') return "Can't be compared without its mileage and age";
  if (price.kind === 'too-few') return `Too few similar cars to compare (${price.similar} seen)`;

  const cars = `${price.similar} similar cars${price.anyVersion ? ' of any version' : ''}`;
  if (Math.abs(price.diff) <= priceRules.likeBand) return `Priced like ${cars}`;
  const than = price.diff > 0 ? 'more' : 'less';
  return `About £${inFigures(Math.abs(price.pounds))} ${than} than ${cars}`;
}

export const notListedReason = (name: string) => `Not listed, worth checking: ${name}`;

/** For a car whose page hasn't been read, so that none of its must-haves can be judged. */
export const unreadReason = 'Options not read yet. Open the car to check.';

/** One line for each must-have not listed, and one line for all that aren't read yet. */
function unjudgedReasons(mustHaves: Judgement['mustHaves']): string[] {
  const reasons = mustHaves
    .filter(({ state }) => state === 'not-listed')
    .map(({ name }) => notListedReason(name));
  if (mustHaves.some(({ state }) => state === 'unread')) reasons.push(unreadReason);
  return reasons;
}

/** The reasons for the mileage, then the price, then the must-haves that can't be judged. */
export function reasonsFor({ mileage, price, mustHaves }: Judgement): string[] {
  return [mileageReason(mileage), priceReason(price), ...unjudgedReasons(mustHaves)];
}
