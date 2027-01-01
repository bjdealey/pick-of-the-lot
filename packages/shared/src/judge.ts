/** Judges a car as a whole: its score, its must-haves and whether it's hidden. */
import { fullSpecLines, scoreRules } from './constants.ts';
import { judgeMileage, mileagePoints } from './mileage.ts';
import { matchModel } from './models.ts';
import { mustHaveFinder } from './options.ts';
import { priceComparer } from './price.ts';
import type { Car, Judgement, MustHaveState, SavedModel, Settings } from './types.ts';

/** Judges the cars of one saved model. What they share is worked out once. */
function judgeFor(
  model: SavedModel,
  comparePrice: (car: Car) => Judgement['price'],
  settings: Settings,
  now: number,
): (car: Car) => Judgement {
  const findMustHaves = mustHaveFinder(model.mustHaves);
  const { start, min, max, pointsPerUnjudged, maxUnjudgedPoints } = scoreRules;

  return (car) => {
    const listed = car.options === null ? null : findMustHaves(car.options);
    // Stored lines are all different, so they aren't compared again here.
    const full = (car.options?.length ?? 0) >= fullSpecLines;
    const mustHaves = model.mustHaves.map(({ name }, i) => {
      let state: MustHaveState = 'unread';
      if (listed) state = listed[i] ? 'listed' : full ? 'missing' : 'not-listed';
      return { name, state };
    });
    const mileage = judgeMileage(car, settings, now);
    const price = comparePrice(car);

    const unjudged = mustHaves.filter(
      ({ state }) => state === 'not-listed' || state === 'unread',
    ).length;
    const score =
      start -
      mileagePoints(mileage) +
      (price.kind === 'compared' ? price.points : 0) -
      Math.min(maxUnjudgedPoints, pointsPerUnjudged * unjudged);

    return {
      score: Math.min(max, Math.max(min, score)),
      read: car.options !== null,
      hidden: mustHaves.some(({ state }) => state === 'missing'),
      mustHaves,
      mileage,
      price,
    };
  };
}

/** The car's judgement against its saved model, compared on price with all the stored cars. */
export function judge(
  car: Car,
  model: SavedModel,
  all: readonly Car[],
  settings: Settings,
  now: number,
): Judgement {
  return judgeFor(model, priceComparer(all, now), settings, now)(car);
}

export interface Ranked {
  car: Car;
  judgement: Judgement;
}

/** By score, the best first, then the lower price, then id. */
export const byRank = (a: Ranked, b: Ranked) =>
  b.judgement.score - a.judgement.score ||
  a.car.price - b.car.price ||
  (a.car.id < b.car.id ? -1 : a.car.id > b.car.id ? 1 : 0);

/** The cars that belong to a saved model, each with its judgement, best first. */
export function rankCars(
  cars: readonly Car[],
  models: SavedModel[],
  all: readonly Car[],
  settings: Settings,
  now: number,
): Ranked[] {
  const comparePrice = priceComparer(all, now);
  const judges = new Map(
    models.map((model) => [model, judgeFor(model, comparePrice, settings, now)]),
  );
  return cars
    .flatMap((car) => {
      const model = matchModel(car, models);
      const judgeCar = model && judges.get(model);
      return judgeCar ? [{ car, judgement: judgeCar(car) }] : [];
    })
    .sort(byRank);
}
