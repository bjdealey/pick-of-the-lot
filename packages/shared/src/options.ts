import type { MustHave } from './types.ts';

/** How many different option lines make a list full enough to tell what's missing. */
const fullSpecLines = 15;

/** Lower-cased and without accents, with all but letters and digits turned into single spaces. */
export function normalise(text: string): string {
  // NFD, not NFKD, which would turn "CarPlay™" into the word "carplaytm".
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const wordsOf = (text: string) => normalise(text).split(' ').filter(Boolean);

/** Whether one line has, as whole words and in any order, all the words of one wording. */
export function listsMustHave(lines: readonly string[], mustHave: MustHave): boolean {
  const wordings = mustHave.wordings.map(wordsOf).filter((words) => words.length > 0);
  return lines.some((line) => {
    const inLine = new Set(wordsOf(line));
    return wordings.some((words) => words.every((word) => inLine.has(word)));
  });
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
