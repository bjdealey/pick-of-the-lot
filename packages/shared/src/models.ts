import type { SavedModel } from './types.ts';

/** Lower-cased, with single spaces between the words and none around them. */
export const asWords = (text: string) => text.toLowerCase().trim().split(/\s+/).join(' ');

/**
 * The saved model that a car belongs to, or null. The make is equal, and the model is the saved
 * model's words or starts with them, ignoring case. When several match, the longest wins.
 */
export function matchModel(
  car: { make: string; model: string },
  models: SavedModel[],
): SavedModel | null {
  const make = asWords(car.make);
  // The space at each end makes a prefix match end at a whole word: "x5 " isn't in "x50 ".
  const model = `${asWords(car.model)} `;
  let longest: SavedModel | null = null;
  let length = 0;
  for (const saved of models) {
    const words = `${asWords(saved.model)} `;
    if (asWords(saved.make) === make && model.startsWith(words) && words.length > length) {
      longest = saved;
      length = words.length;
    }
  }
  return longest;
}
