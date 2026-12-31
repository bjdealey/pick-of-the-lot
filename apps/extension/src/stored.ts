import { defaultSettings, type Settings } from '@pick-of-the-lot/shared';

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
