import {
  isCarId,
  labelsFor,
  rankCars,
  type CarId,
  type Label,
  type SeenCar,
} from '@pick-of-the-lot/shared';
import type { Handlers } from './router.ts';
import {
  addCards,
  fieldsOf,
  isMileage,
  isPrice,
  isText,
  isYear,
  noteLabels,
  readSettings,
  saveCards,
  setRemoved,
  WriteError,
} from './stored.ts';

/** The most cars that one message may carry. */
const mostCards = 100;

/**
 * The car that was sent, with only what a card says, or null when a field is broken. A card can't say a car's options:
 * only its car page can, and only that brings a gone car back.
 */
export function checkCard(sent: unknown): SeenCar | null {
  const { id, make, model, price, variant, year, mileage, dealer } = fieldsOf(sent);
  if (!isCarId(id) || !isText(make) || !isText(model) || !isPrice(price)) return null;
  if (variant !== undefined && typeof variant !== 'string') return null;
  if (year !== undefined && !isYear(year)) return null;
  if (mileage !== undefined && !isMileage(mileage)) return null;
  if (dealer !== undefined && typeof dealer !== 'string') return null;
  return {
    id,
    make,
    model,
    price,
    ...(variant !== undefined && { variant }),
    ...(year !== undefined && { year }),
    ...(mileage !== undefined && { mileage }),
    ...(dealer !== undefined && { dealer }),
  };
}

/**
 * Saves what the cards said, and works out the labels of the cars of saved models. A gone car gets none. Cards that
 * are sent `again` were not seen anew.
 */
async function saveAndLabel(
  cards: SeenCar[],
  unreadable: number,
  again: boolean,
  now: number,
): Promise<Record<CarId, Label[]>> {
  const saving = again ? addCards(cards, now) : saveCards(cards, unreadable, now);
  const { ids, models, cars } = await saving;
  const seen = ids.flatMap((id) => cars[id] ?? []);
  const labels: Record<CarId, Label[]> = Object.fromEntries(seen.map(({ id }) => [id, []]));
  const here = seen.filter((car) => car.goneAt === null);
  const ranked = rankCars(here, models, Object.values(cars), await readSettings(), now);
  for (const { car, judgement } of ranked) labels[car.id] = labelsFor(judgement);
  // Only labels that were worked out show that they can be again.
  if (ranked.length > 0) await noteLabels(true, now);
  return labels;
}

/** As `saveAndLabel`, and notes since when it has failed: the cards show nothing of that, and the shortlist does. */
async function takeCards(
  cards: SeenCar[],
  unreadable: number,
  again: boolean,
): Promise<Record<CarId, Label[]>> {
  const now = Date.now();
  try {
    return await saveAndLabel(cards, unreadable, again, now);
  } catch (error) {
    // A refused write has its own message on the shortlist.
    if (!(error instanceof WriteError)) await noteLabels(false, now);
    throw error;
  }
}

export const carHandlers: Handlers = {
  'cards-seen': {
    from: 'content',
    async handle({ cars, unreadable, again = false }) {
      const count =
        typeof unreadable === 'number' && Number.isInteger(unreadable) && unreadable >= 0;
      if (!Array.isArray(cars) || cars.length > mostCards || !count || typeof again !== 'boolean')
        return { ok: false, error: 'invalid' };
      const cards = cars.map(checkCard);
      if (!cards.every((card) => card !== null)) return { ok: false, error: 'invalid' };
      return { ok: true, value: { labels: await takeCards(cards, unreadable, again) } };
    },
  },
  'set-removed': {
    from: 'page',
    async handle({ id, removed }) {
      const known =
        isCarId(id) && typeof removed === 'boolean' && (await setRemoved(id, removed, Date.now()));
      return known ? { ok: true, value: null } : { ok: false, error: 'invalid' };
    },
  },
};
