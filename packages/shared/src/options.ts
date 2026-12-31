import { fullSpecLines } from './constants.ts';
import type { MustHave } from './types.ts';

/** Where the marks can be: from U+0300 up, but not among the dashes, quotes and bullets at U+2000. */
const mayHaveMarks = /[\u0300-\u1fff\u2070-\uffff]/;

/** Lower-cased and without accents. */
function unaccented(text: string): string {
  // NFD, not NFKD, which would turn "CarPlay™" into the word "carplaytm".
  const apart = text.toLowerCase().normalize('NFD');
  // Looking through a car's whole text for marks is slow, and most have nothing that could be one.
  return mayHaveMarks.test(apart) ? apart.replace(/\p{M}/gu, '') : apart;
}

/** Lower-cased and without accents, with all but letters and digits turned into single spaces. */
export function normalise(text: string): string {
  return unaccented(text)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const wordsOf = (text: string) => normalise(text).split(' ').filter(Boolean);

/** Whether the text has the letters of each word, which is quick to tell. */
const hasLetters = (text: string, words: readonly string[]) =>
  words.every((word) => text.includes(word));

/** Whether the line has all the words, each as a whole word. */
function hasWords(line: string, words: readonly string[]): boolean {
  // Splitting a line into its words is slow, and few lines have even the letters of them all.
  if (!hasLetters(line, words)) return false;
  const inLine = new Set(wordsOf(line));
  return words.every((word) => inLine.has(word));
}

/** Whether any line of the text has all the words. Only the lines with the first one are read. */
function inSomeLine(text: string, words: readonly string[]): boolean {
  const first = words[0] ?? '';
  for (let at = text.indexOf(first); at !== -1;) {
    const newline = text.indexOf('\n', at);
    const end = newline === -1 ? text.length : newline;
    if (hasWords(text.slice(text.lastIndexOf('\n', at) + 1, end), words)) return true;
    at = text.indexOf(first, end);
  }
  return false;
}

/**
 * Says for each must-have whether one line has, as whole words and in any order, all the words of
 * one of its wordings. A car's lines are read once, however many must-haves there are.
 */
export function mustHaveFinder(
  mustHaves: readonly MustHave[],
): (lines: readonly string[]) => boolean[] {
  const sought = mustHaves.map(({ wordings }) =>
    wordings.map(wordsOf).filter((words) => words.length > 0),
  );
  return (lines) => {
    // All in one go, which is much faster. A line break in a line mustn't make two lines of it.
    const text = unaccented(lines.map((line) => line.replaceAll('\n', ' ')).join('\n'));
    return sought.map((wordings) =>
      wordings.some(
        // Most wordings aren't in a car's text at all, so its lines needn't be gone through.
        (words) => hasLetters(text, words) && inSomeLine(text, words),
      ),
    );
  };
}

/** Whether one line has, as whole words and in any order, all the words of one wording. */
export function listsMustHave(lines: readonly string[], mustHave: MustHave): boolean {
  return mustHaveFinder([mustHave])(lines).includes(true);
}

/** The lines, trimmed, with those that are equal after normalising kept once. Empty ones go. */
export function differentLines(lines: readonly string[]): string[] {
  const kept = new Map<string, string>();
  for (const line of lines) {
    const key = normalise(line);
    if (key && !kept.has(key)) kept.set(key, line.trim());
  }
  return [...kept.values()];
}

/** Whether a must-have that no line names can be taken as missing. */
export function isFullSpecList(lines: readonly string[]): boolean {
  return differentLines(lines).length >= fullSpecLines;
}
