import {
  asWords,
  defaultSettings,
  isCarId,
  keptCars,
  matchModel,
  mergeCar,
  modelLimits,
  normalise,
  seenLately,
  type Car,
  type CarId,
  type CarPageResult,
  type MustHave,
  type SavedModel,
  type SeenCar,
  type Settings,
} from '@pick-of-the-lot/shared';

// What the extension keeps in the browser. A later version must still read what this one saved, and this one what a
// later one saved: a parser takes anything, field by field, and a write keeps the fields that it doesn't know.

/** The fields of a stored or sent object, or none when something else is there. */
export function fieldsOf(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? { ...value } : {};
}

/** Whether this can be a number of miles a year in Settings: a whole one from 1,000 to 50,000. */
export function isMiles(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1_000 && value <= 50_000;
}

/** The settings in what was stored, whatever that is. */
export function parseSettings(stored: unknown): Settings {
  const found = fieldsOf(stored);
  const normalMiles = isMiles(found.normalMiles) ? found.normalMiles : defaultSettings.normalMiles;
  const heavyMiles = isMiles(found.heavyMiles) ? found.heavyMiles : defaultSettings.heavyMiles;
  // Judging needs normal below heavy.
  return normalMiles < heavyMiles ? { normalMiles, heavyMiles } : { ...defaultSettings };
}

/** A write that the browser refused, such as when the storage is full. */
export class WriteError extends Error {}

/** The one way that anything is written, so that a refused write is told apart from a fault of the extension's. */
async function write(
  items: Record<string, unknown>,
  area: chrome.storage.StorageArea = chrome.storage.local,
): Promise<void> {
  try {
    await area.set(items);
  } catch (cause) {
    throw new WriteError(`Storage refused a write: ${String(cause)}`, { cause });
  }
}

export async function readSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get('settings');
  return parseSettings(settings);
}

/** For the worker, which does one write after another. */
export async function saveSettings(settings: Settings): Promise<void> {
  const { settings: stored } = await chrome.storage.local.get('settings');
  await write({ settings: { ...fieldsOf(stored), ...settings } });
}

const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Whether this can be a make or a model: text with something in it. */
export function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/** Whether this can be a wording: text with a letter or a digit, without which it matches nothing. */
export function isWording(value: unknown): value is string {
  return typeof value === 'string' && normalise(value) !== '';
}

function parseMustHave(stored: unknown): MustHave | null {
  const { name, wordings } = fieldsOf(stored);
  if (!isWording(name)) return null;
  // The name is the first wording.
  const others = listOf(wordings)
    .filter(isWording)
    .filter((wording) => wording !== name);
  return { name, wordings: [name, ...others] };
}

function parseModel(stored: unknown): SavedModel | null {
  const { id, make, model, mustHaves } = fieldsOf(stored);
  if (!isText(id) || !isText(make) || !isText(model)) return null;
  const good = listOf(mustHaves)
    .map(parseMustHave)
    .filter((mustHave) => mustHave !== null);
  return { id, make, model, mustHaves: good };
}

/** The saved models in what was stored, whatever that is. */
export function parseModels(stored: unknown): SavedModel[] {
  return listOf(stored)
    .map(parseModel)
    .filter((model) => model !== null);
}

/** A make and a model that were seen on a card. */
export type SeenModel = Pick<SavedModel, 'make' | 'model'>;

/** The seen makes and models in what was stored, whatever that is. */
export function parseSeenModels(stored: unknown): SeenModel[] {
  return listOf(stored).flatMap((entry) => {
    const { make, model } = fieldsOf(entry);
    return isText(make) && isText(model) ? [{ make, model }] : [];
  });
}

/** The saved models, and the makes and models to suggest. */
export async function readModels(): Promise<{ models: SavedModel[]; seen: SeenModel[] }> {
  const { models, seenModels } = await chrome.storage.local.get(['models', 'seenModels']);
  return { models: parseModels(models), seen: parseSeenModels(seenModels) };
}

/** Since when there has been trouble that the shortlist tells of: each null when there is none. */
function parseTrouble(stored: unknown) {
  const { cardsSince, carPagesSince, savingSince, labelsSince } = fieldsOf(stored);
  const reading = [cardsSince, carPagesSince].filter(isFiniteNumber);
  return {
    unreadableSince: reading.length > 0 ? Math.min(...reading) : null,
    savingSince: timeOrNull(savingSince),
    labelsSince: timeOrNull(labelsSince),
  };
}

/** What the shortlist is made from, and the troubles that it tells of. */
export async function readShortlist() {
  const keys = ['models', 'cars', 'settings', 'readTrouble'];
  const { models, cars, settings, readTrouble } = await chrome.storage.local.get(keys);
  return {
    models: parseModels(models),
    cars: parseCars(cars),
    settings: parseSettings(settings),
    trouble: parseTrouble(readTrouble),
  };
}

/** The model to store: over what was stored for it and for each of its must-haves. */
function overStored(model: SavedModel, stored: unknown) {
  const before = fieldsOf(stored);
  const old = listOf(before.mustHaves).map(fieldsOf);
  const sent = (name: unknown) => model.mustHaves.some((mustHave) => mustHave.name === name);
  const mustHaves = model.mustHaves.map((mustHave, at) => {
    const same = old.find((one) => one.name === mustHave.name);
    // Renamed: there are as many as before, and no other keeps the name of the one in this place.
    const renamed = old.length === model.mustHaves.length && !sent(old[at]?.name);
    return { ...(same ?? (renamed ? old[at] : {})), ...mustHave };
  });
  return { ...before, ...model, mustHaves };
}

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export const isPrice = (value: unknown): value is number => isFiniteNumber(value) && value > 0;

export const isMileage = (value: unknown): value is number => isFiniteNumber(value) && value >= 0;

export const isYear = (value: unknown): value is number =>
  isFiniteNumber(value) && Number.isInteger(value);

/** Whether this is written as a day: YYYY-MM-DD. */
export const isDay = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

const timeOrNull = (value: unknown) => (isFiniteNumber(value) ? value : null);

const textOr = (value: unknown) => (typeof value === 'string' ? value : '');

/** The car in what was stored under this id, or null without what every car has. */
function parseCar(id: CarId, stored: unknown): Car | null {
  const found = fieldsOf(stored);
  const { make, model, price, year, mileage, registeredOn, options, lastSeenAt } = found;
  if (!isCarId(id) || !isText(make) || !isText(model) || !isPrice(price)) return null;
  if (!isFiniteNumber(lastSeenAt)) return null;
  return {
    id,
    make,
    model,
    variant: textOr(found.variant),
    year: isYear(year) ? year : null,
    mileage: isMileage(mileage) ? mileage : null,
    price,
    priceExcludesVat: found.priceExcludesVat === true,
    registeredOn: isDay(registeredOn) ? registeredOn : null,
    dealer: textOr(found.dealer),
    exDemo: found.exDemo === true,
    reserved: found.reserved === true,
    options: Array.isArray(options) ? options.filter((line) => typeof line === 'string') : null,
    firstSeenAt: timeOrNull(found.firstSeenAt) ?? lastSeenAt,
    lastSeenAt,
    readAt: timeOrNull(found.readAt),
    goneAt: timeOrNull(found.goneAt),
    removedByUser: found.removedByUser === true,
  };
}

/** The cars in what was stored, whatever that is. */
export function parseCars(stored: unknown): Record<CarId, Car> {
  return Object.fromEntries(
    Object.entries(fieldsOf(stored)).flatMap(([id, entry]) => {
      const car = parseCar(id, entry);
      return car ? [[id, car]] : [];
    }),
  );
}

/**
 * The one way that `cars` is written, so that the limits of 30 days, 1,000 cars and 8 MB always hold. What else
 * changes goes in the same write. An entry that doesn't say when it was seen is broken, and is dropped. The others
 * are stored as they are, with what another version added. Returns what was stored.
 */
async function writeCars(
  cars: Record<string, unknown>,
  others: Record<string, unknown>,
  now: number,
): Promise<Record<string, unknown>> {
  const dated = Object.entries(cars).filter(([, car]) => isFiniteNumber(fieldsOf(car).lastSeenAt));
  // keptCars looks only at when each car was seen and how long it is as JSON.
  const kept = keptCars(Object.fromEntries(dated) as Record<CarId, Car>, now);
  // Rejects when the storage is full: https://developer.chrome.com/docs/extensions/reference/api/storage
  await write({ ...others, cars: kept });
  return kept;
}

interface Name {
  make: string;
  model: string;
}

const mostSeenModels = 500;

/** The same for two names that differ only in case and spacing, and '' for what isn't a name. */
function nameKey(entry: unknown): string {
  const { make, model } = fieldsOf(entry);
  return isText(make) && isText(model) ? JSON.stringify([asWords(make), asWords(model)]) : '';
}

/** `seenModels` with these names first, each once, or null when that's what is stored. */
function withNames(stored: unknown, names: Name[]): unknown[] | null {
  const entries = listOf(stored);
  const before = new Map(entries.map((entry) => [nameKey(entry), entry]));
  const first = new Map<string, unknown>();
  for (const name of names) {
    const key = nameKey(name);
    if (!first.has(key)) first.set(key, { ...fieldsOf(before.get(key)), ...name });
  }
  const others = entries.filter((entry) => !first.has(nameKey(entry)));
  const next = [...first.values(), ...others].slice(0, mostSeenModels);
  return JSON.stringify(next) === JSON.stringify(entries) ? null : next;
}

/** What is stored for a car that is seen now: nothing for one unseen for 30 days, which is a new car. */
function storedEntry(stored: unknown, now: number): Record<string, unknown> {
  const entry = fieldsOf(stored);
  return isFiniteNumber(entry.lastSeenAt) && seenLately(entry.lastSeenAt, now) ? entry : {};
}

/**
 * Writes the cars after what a page showed has changed them, and with them what changed in `readTrouble`. A save
 * that works ends a saving trouble, and one that fails is noted with when the trouble began. Returns the stored cars.
 */
async function writeSeenCars(
  cars: Record<string, unknown>,
  others: Record<string, unknown>,
  trouble: Record<string, unknown>,
  changes: Record<string, unknown>,
  now: number,
): Promise<Record<CarId, Car>> {
  const savingSince = timeOrNull(trouble.savingSince);
  const saved = {
    ...others,
    ...(savingSince !== null && { readTrouble: { ...trouble, ...changes, savingSince: null } }),
  };
  try {
    return parseCars(await writeCars(cars, saved, now));
  } catch (error) {
    // This much smaller write may still work, so that the shortlist can say since when.
    await write({ readTrouble: { ...trouble, ...changes, savingSince: savingSince ?? now } });
    throw error;
  }
}

/**
 * For the worker, with what the cards on a page said. Merges the cars of saved models into `cars`, keeps only the
 * names of the others, and notes the troubles that the shortlist tells of, each with when it began. Returns the ids
 * of the cars of saved models, those models, and all the cars then stored.
 */
export async function saveCards(cards: SeenCar[], unreadable: number, now: number) {
  const found = await chrome.storage.local.get(['models', 'cars', 'seenModels', 'readTrouble']);
  const models = parseModels(found.models);
  const cars = { ...fieldsOf(found.cars) };
  const ids = new Set<CarId>();
  const names: Name[] = [];
  for (const card of cards) {
    const { id, make, model } = card;
    if (!matchModel(card, models)) {
      names.push({ make, model });
      continue;
    }
    const entry = storedEntry(cars[id], now);
    cars[id] = { ...entry, ...mergeCar(parseCar(id, entry) ?? undefined, card, now) };
    ids.add(id);
  }

  const items: Record<string, unknown> = {};
  const seenModels = withNames(found.seenModels, names);
  if (seenModels) items.seenModels = seenModels;

  const trouble = fieldsOf(found.readTrouble);
  const cardsSince = timeOrNull(trouble.cardsSince);
  const changes = {
    ...(cards.length > 0 && cardsSince !== null && { cardsSince: null }),
    ...(cards.length === 0 && unreadable > 0 && cardsSince === null && { cardsSince: now }),
  };
  if (Object.keys(changes).length > 0) items.readTrouble = { ...trouble, ...changes };

  if (ids.size === 0) {
    if (Object.keys(items).length > 0) await write(items);
    return { ids: [], models, cars: {} };
  }
  const kept = await writeSeenCars(cars, items, trouble, changes, now);
  return { ids: [...ids], models, cars: kept };
}

/**
 * For the worker. Notes since when labels couldn't be worked out, which the shortlist tells of, or that they could be
 * again.
 */
export async function noteLabels(worked: boolean, now: number): Promise<void> {
  const { readTrouble } = await chrome.storage.local.get('readTrouble');
  const trouble = fieldsOf(readTrouble);
  const since = timeOrNull(trouble.labelsSince);
  // Nothing new: none to end, or one whose beginning is noted already.
  if (worked === (since === null)) return;
  await write({ readTrouble: { ...trouble, labelsSince: worked ? null : now } });
}

/**
 * The ids of the cars whose pages said that they aren't used ones. A card can't say so, and an open tab may send one
 * again, so they are kept for as long as the browser runs, through the worker's stops.
 * https://developer.chrome.com/docs/extensions/reference/api/storage#property-session
 */
async function readNotUsed(): Promise<Set<unknown>> {
  const { notUsed } = await chrome.storage.session.get('notUsed');
  return new Set(listOf(notUsed));
}

async function noteNotUsed(id: CarId): Promise<void> {
  const notUsed = await readNotUsed();
  await write({ notUsed: [...notUsed.add(id)] }, chrome.storage.session);
}

/**
 * For the worker, with cards that a tab has sent before, and sends again for their labels. Nobody has seen them anew,
 * so nothing of a stored car changes, and no name or trouble is noted. Adds the cars of saved models that aren't
 * stored, such as those of a model just saved, but none that isn't a used one. Returns as `saveCards` does.
 */
export async function addCards(cards: SeenCar[], now: number) {
  const found = await chrome.storage.local.get(['models', 'cars', 'readTrouble']);
  const models = parseModels(found.models);
  const cars = { ...fieldsOf(found.cars) };
  const notUsed = await readNotUsed();
  const ids = new Set<CarId>();
  let added = false;
  for (const card of cards) {
    const { id } = card;
    if (!matchModel(card, models)) continue;
    // One unseen for 30 days stays as it is, and the next write deletes it.
    if (!parseCar(id, cars[id])) {
      if (notUsed.has(id)) continue;
      cars[id] = { ...storedEntry(cars[id], now), ...mergeCar(undefined, card, now) };
      added = true;
    }
    ids.add(id);
  }
  const stored = added
    ? await writeSeenCars(cars, {}, fieldsOf(found.readTrouble), {}, now)
    : keptCars(parseCars(cars), now);
  return { ids: [...ids], models, cars: stored };
}

/**
 * For the worker, with what the car page of this id said. A good read is stored when a saved model matches it. A gone
 * car that is stored is marked so, and one that isn't a used car is deleted. Notes since when car pages couldn't be
 * read. Returns the saved models, the car as it is then stored, and with it all the cars then stored: when what the
 * page said was stored for no car, null and none.
 */
export async function saveCarPage(id: CarId, result: CarPageResult, now: number) {
  const found = await chrome.storage.local.get(['models', 'cars', 'readTrouble']);
  const models = parseModels(found.models);
  const cars = { ...fieldsOf(found.cars) };
  const trouble = fieldsOf(found.readTrouble);
  const since = timeOrNull(trouble.carPagesSince);
  const entry = storedEntry(cars[id], now);
  const stored = parseCar(id, entry);
  const nothing = { models, car: null, cars: {} };

  if (result.kind === 'car') {
    const changes = since === null ? {} : { carPagesSince: null };
    const items: Record<string, unknown> =
      since === null ? {} : { readTrouble: { ...trouble, ...changes } };
    if (!matchModel(result.car, models)) {
      if (since !== null) await write(items);
      return nothing;
    }
    cars[id] = { ...entry, ...mergeCar(stored ?? undefined, result.car, now) };
    const kept = await writeSeenCars(cars, items, trouble, changes, now);
    return { models, car: kept[id] ?? null, cars: kept };
  }

  if (result.kind === 'gone' && stored) {
    const changes = { lastSeenAt: now, goneAt: stored.goneAt ?? now };
    cars[id] = { ...entry, ...changes };
    const kept = await writeSeenCars(cars, {}, trouble, {}, now);
    return { models, car: { ...stored, ...changes }, cars: kept };
  }
  if (result.kind === 'not-used') {
    await noteNotUsed(id);
    if (Object.hasOwn(cars, id)) {
      delete cars[id];
      await writeSeenCars(cars, {}, trouble, {}, now);
    }
  }
  if (result.kind === 'unreadable' && since === null) {
    await write({ readTrouble: { ...trouble, carPagesSince: now } });
  }
  return nothing;
}

/**
 * For the worker, with a car page that a tab has sent before, and sends again for its note. Nobody has seen it anew,
 * so nothing is written for a stored car. A read or gone car that isn't stored is taken as a first message, and what
 * the other pages say was noted the first time. Returns as `saveCarPage` does.
 */
export async function addCarPage(id: CarId, result: CarPageResult, now: number) {
  const found = await chrome.storage.local.get(['models', 'cars']);
  const models = parseModels(found.models);
  if (result.kind !== 'car' && result.kind !== 'gone') return { models, car: null, cars: {} };
  const car = parseCar(id, storedEntry(fieldsOf(found.cars)[id], now));
  if (!car) return saveCarPage(id, result, now);
  return { models, car, cars: parseCars(found.cars) };
}

/**
 * For the worker. Takes the car off the shortlist, or puts it back. False: no such car is stored, and nothing was
 * written.
 */
export async function setRemoved(id: CarId, removedByUser: boolean, now: number): Promise<boolean> {
  const found = await chrome.storage.local.get('cars');
  const cars = { ...fieldsOf(found.cars) };
  const entry = storedEntry(cars[id], now);
  if (!parseCar(id, entry)) return false;
  cars[id] = { ...entry, removedByUser };
  await writeCars(cars, {}, now);
  return true;
}

/** The stored cars that match a saved model, each as it is in storage. */
function carsOfModels(stored: unknown, models: SavedModel[]): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fieldsOf(stored)).filter(([, car]) => {
      const { make, model } = fieldsOf(car);
      return isText(make) && isText(model) && matchModel({ make, model }, models) !== null;
    }),
  );
}

/**
 * For the worker. Adds the model, or changes the one with its id. A changed make or model deletes, in the same write,
 * the cars that then match no saved model. False: there's no room for another model, and nothing was written.
 */
export async function saveModel(model: SavedModel): Promise<boolean> {
  const { models, cars } = await chrome.storage.local.get(['models', 'cars']);
  // The entries as they are, so that one that this version can't read is still there after the write.
  const entries = listOf(models);
  const saved = parseModels(entries);
  const old = saved.find(({ id }) => id === model.id);
  if (!old && saved.length >= modelLimits.models) return false;

  const at = entries.findIndex((entry) => fieldsOf(entry).id === model.id);
  const entry = overStored(model, entries[at]);
  const next =
    at === -1 ? [...entries, entry] : entries.map((other, index) => (index === at ? entry : other));
  const moved =
    old !== undefined &&
    (asWords(old.make) !== asWords(model.make) || asWords(old.model) !== asWords(model.model));
  if (moved) await writeCars(carsOfModels(cars, parseModels(next)), { models: next }, Date.now());
  else await write({ models: next });
  return true;
}

/** For the worker. Removes the model, and in the same write the cars that then match no saved model. */
export async function removeModel(id: string): Promise<void> {
  const { models, cars } = await chrome.storage.local.get(['models', 'cars']);
  const entries = listOf(models);
  const left = entries.filter((entry) => fieldsOf(entry).id !== id);
  // Not there, such as when the message comes a second time.
  if (left.length === entries.length) return;
  await writeCars(carsOfModels(cars, parseModels(left)), { models: left }, Date.now());
}
