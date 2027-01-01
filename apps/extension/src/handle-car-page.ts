import {
  differentLines,
  isCarId,
  judge,
  matchModel,
  optionLimits,
  verdictsFor,
  type CarId,
  type CarPageNote,
  type CarPageResult,
  type MustHaveState,
  type SeenCar,
} from '@pick-of-the-lot/shared';
import { checkCard } from './handle-cars.ts';
import type { Handlers } from './router.ts';
import { addCarPage, fieldsOf, isDay, readSettings, saveCarPage } from './stored.ts';

const isOptionLine = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= optionLimits.length;

const isFlag = (value: unknown): value is boolean | undefined =>
  value === undefined || typeof value === 'boolean';

/**
 * The car that was sent, with only what a car page says, or null when a field is broken. A read car always has its
 * options: that is what marks it as read.
 */
function checkRead(sent: unknown): SeenCar | null {
  const card = checkCard(sent);
  const { priceExcludesVat, registeredOn, exDemo, reserved, options } = fieldsOf(sent);
  if (!card || !isFlag(priceExcludesVat) || !isFlag(exDemo) || !isFlag(reserved)) return null;
  if (registeredOn !== undefined && !isDay(registeredOn)) return null;
  if (!Array.isArray(options) || options.length > optionLimits.lines) return null;
  if (!options.every(isOptionLine)) return null;
  return {
    ...card,
    // Judging takes the stored lines to be all different.
    options: differentLines(options),
    ...(priceExcludesVat !== undefined && { priceExcludesVat }),
    ...(registeredOn !== undefined && { registeredOn }),
    ...(exDemo !== undefined && { exDemo }),
    ...(reserved !== undefined && { reserved }),
  };
}

/** What was sent about the page of the car with this id, or null when it is broken. */
function checkResult(sent: unknown, id: CarId): CarPageResult | null {
  const { kind, car } = fieldsOf(sent);
  if (kind === 'gone' || kind === 'not-used' || kind === 'other-page' || kind === 'unreadable') {
    return { kind };
  }
  const read = kind === 'car' ? checkRead(car) : null;
  return read?.id === id ? { kind: 'car', car: read } : null;
}

/**
 * Saves what the page said, and works out what the note on it should say. A page that is sent `again` was not seen
 * anew.
 */
async function takeCarPage(id: CarId, result: CarPageResult, again: boolean): Promise<CarPageNote> {
  const now = Date.now();
  const saving = again ? addCarPage(id, result, now) : saveCarPage(id, result, now);
  const { models, car, cars } = await saving;
  if (models.length === 0) return { kind: 'none' };
  if (result.kind === 'other-page') return { kind: 'reload' };
  if (result.kind === 'unreadable') return { kind: 'unreadable' };
  const model = car && matchModel(car, models);
  if (!car || !model) return { kind: 'none' };
  // Also when the page that is sent again was read before the car went.
  if (car.goneAt !== null) return { kind: 'gone' };

  // As the shortlist judges it: against all the stored cars, by the saved mileage numbers.
  const judgement = judge(car, model, Object.values(cars), await readSettings(), now);
  const { mustHaves } = judgement;
  const named = (state: MustHaveState) =>
    mustHaves.filter((mustHave) => mustHave.state === state).map(({ name }) => name);
  return {
    kind: 'read',
    options: car.options?.length ?? 0,
    missing: named('missing'),
    notListed: named('not-listed'),
    verdicts: verdictsFor(judgement),
  };
}

export const carPageHandlers: Handlers = {
  'car-page-seen': {
    from: 'content',
    async handle({ id, result, again = false }) {
      if (isCarId(id) && typeof again === 'boolean') {
        const checked = checkResult(result, id);
        if (checked) return { ok: true, value: await takeCarPage(id, checked, again) };
      }
      return { ok: false, error: 'invalid' };
    },
  },
};
