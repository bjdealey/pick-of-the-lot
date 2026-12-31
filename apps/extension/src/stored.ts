import {
  asWords,
  defaultSettings,
  matchModel,
  modelLimits,
  normalise,
  type MustHave,
  type SavedModel,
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

export async function readSettings(): Promise<Settings> {
  const { settings } = await chrome.storage.local.get('settings');
  return parseSettings(settings);
}

/** For the worker, which does one write after another. */
export async function saveSettings(settings: Settings): Promise<void> {
  const { settings: stored } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...fieldsOf(stored), ...settings } });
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

/** The model to store: over what was stored for it and for each of its must-haves. */
function overStored(model: SavedModel, stored: unknown) {
  const before = fieldsOf(stored);
  const mustHaves = model.mustHaves.map((mustHave) => ({
    ...fieldsOf(listOf(before.mustHaves).find((one) => fieldsOf(one).name === mustHave.name)),
    ...mustHave,
  }));
  return { ...before, ...model, mustHaves };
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
  await chrome.storage.local.set({
    models: next,
    ...(moved && { cars: carsOfModels(cars, parseModels(next)) }),
  });
  return true;
}

/** For the worker. Removes the model, and in the same write the cars that then match no saved model. */
export async function removeModel(id: string): Promise<void> {
  const { models, cars } = await chrome.storage.local.get(['models', 'cars']);
  const entries = listOf(models);
  const left = entries.filter((entry) => fieldsOf(entry).id !== id);
  // Not there, such as when the message comes a second time.
  if (left.length === entries.length) return;
  await chrome.storage.local.set({ models: left, cars: carsOfModels(cars, parseModels(left)) });
}
