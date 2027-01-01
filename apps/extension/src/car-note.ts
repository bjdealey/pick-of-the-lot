import {
  isCarId,
  parseCarPage,
  productName,
  type Answer,
  type CarId,
  type CarPageNote,
  type Verdicts,
} from '@pick-of-the-lot/shared';
import { scoreLabel, toneLabel } from './looks.ts';
import { contextGone, removeNote, showNote, type Say } from './note.ts';

// A car page: its data block is read and sent to the worker, and a note says what came of it: for a car that was
// read, its score and three verdicts too. After a change to what cars are judged from, the page is sent again and the
// note follows.

/** The element that holds the note. */
const noteTag = 'pick-of-the-lot-note';

/** The id of the car whose page is at this path, or null when it isn't a car page's. */
export function carIdOf(path: string): CarId | null {
  const id = /^\/vehicle-details\/([^/]+)\/?$/.exec(path)?.[1]?.toLowerCase();
  return isCarId(id) ? id : null;
}

/** What the note says when the worker couldn't save what the page said. */
const couldNotSave = "Couldn't save what this page says. Try again.";

/** What the note says when something else went wrong in the worker. */
const couldNotCheck = `${productName} couldn't check this car. Reload the page to try again.`;

/** The score and the three verdicts of a car. One that lacks a must-have has no score, which is said. */
function verdictLabels(page: Document, verdicts: Verdicts): HTMLLIElement[] {
  const { score, price, mileage, mustHaves } = verdicts;
  return [
    score ? scoreLabel(page, score.shown, score.tone) : toneLabel(page, 'No score', 'neutral'),
    ...[price, mileage, mustHaves].map(({ words, tone }) => toneLabel(page, words, tone)),
  ];
}

/** The words of the note, or null when there is to be none. */
export function noteText(note: CarPageNote): string | null {
  switch (note.kind) {
    case 'read': {
      const { options, missing, notListed } = note;
      const sentences = [`${options} ${options === 1 ? 'option' : 'options'} read.`];
      if (missing.length > 0) sentences.push(`Missing: ${missing.join(', ')}.`);
      if (notListed.length > 0) {
        sentences.push(`Not listed, worth checking: ${notListed.join(', ')}.`);
      }
      return sentences.join(' ');
    }
    case 'gone':
      return 'This car is no longer for sale.';
    case 'unreadable':
      return "This car's details couldn't be read. Sytner may have changed the page.";
    case 'reload':
      // The data block is another page's: the one that was loaded, before a move within the site.
      return "Reload this page to read this car's options";
    default:
      return null;
  }
}

/** The JSON in the page's data block, or nothing when there is none to be had. */
function dataBlockOf(page: Document): unknown {
  try {
    return JSON.parse(page.querySelector('script#__NEXT_DATA__')?.textContent ?? '');
  } catch {
    return undefined;
  }
}

/** A car page that is noted, from when it's reached until it's left. */
interface Visit {
  page: Document;
  id: CarId;
  /** The worker gave no note for it as a new sighting, so what is sent next is one too. */
  unsighted: boolean;
  /** How many times it has been sent, so that only the answer to the last is shown. */
  asked: number;
  /** The user closed its note, which stays closed until the next page. */
  closed: boolean;
  /** Its note asks for a reload. */
  asksForReload: boolean;
  /** Changes its note, once it has one. */
  say?: Say;
}

/** The car page that is noted now, if the page is one. */
let visit: Visit | undefined;

/** Puts what the worker answered in the note, which changes in place when there is one already. */
function showAnswer(at: Visit, answer: Answer<CarPageNote> | undefined): void {
  const answered = answer?.ok ? answer.value : null;
  // It keeps asking, also when the worker then fails.
  if (!answered && at.asksForReload) return;
  let words: string | null;
  if (answered) words = noteText(answered);
  else words = answer?.ok === false && answer.error === 'storage' ? couldNotSave : couldNotCheck;
  at.asksForReload = answered?.kind === 'reload';
  if (at.closed) return;
  if (!words) return removeNote(at.page, noteTag);
  const extras = {
    reloadButton: at.asksForReload,
    labels: answered?.kind === 'read' ? verdictLabels(at.page, answered.verdicts) : [],
  };
  // The site may have taken the note off the page.
  if (at.say && at.page.querySelector(noteTag)) return at.say(words, extras);
  at.say = showNote(at.page, noteTag, words, extras, () => {
    at.closed = true;
  });
}

/** Tells the worker what the data block says, and shows the note that it answers with. */
async function sendPage(at: Visit): Promise<void> {
  // Not a new sighting, when the worker has taken this page already.
  const again = at.asked > 0 && !at.unsighted;
  const turn = ++at.asked;
  const result = parseCarPage(dataBlockOf(at.page), at.id);
  let answer: Answer<CarPageNote> | undefined;
  try {
    const message = { type: 'car-page-seen', id: at.id, result, ...(again && { again }) };
    answer = await chrome.runtime.sendMessage(message);
  } catch {
    // The worker didn't start or didn't answer, or the context is gone: told apart below.
    answer = undefined;
  }
  // The extension was updated while this page was open, so it stops without a message.
  if (!answer && contextGone()) return;
  if (!again) at.unsighted = !answer?.ok;
  // The page may have been left, or sent once more, since.
  if (at !== visit || turn !== at.asked) return;
  // Another tab's card of this car can reach the worker first, after its model is added. The car is then stored
  // without its options, and a page sent `again` writes nothing. Nobody has stored this page, so it goes as new.
  const pageSaysMore =
    result.kind === 'gone' || (result.kind === 'car' && (result.car.options?.length ?? 0) > 0);
  const neverStored =
    again &&
    pageSaysMore &&
    answer?.ok === true &&
    answer.value.kind === 'read' &&
    answer.value.options === 0;
  if (!neverStored) return showAnswer(at, answer);
  at.unsighted = true;
  await sendPage(at);
}

/** On a car page, tells the worker what the data block says and shows the note that it answers with. */
export async function noteCarPage(page: Document, path: string): Promise<void> {
  removeNote(page, noteTag);
  const id = carIdOf(path);
  const fresh = { unsighted: false, asked: 0, closed: false, asksForReload: false };
  visit = id ? { page, id, ...fresh } : undefined;
  if (visit) await sendPage(visit);
}

/**
 * Notes the page that was loaded, and each car page that a move within the site then reaches. Returns what sends the
 * car page that is noted once more, for when what cars are judged from has changed.
 */
export function followCarPages(page: Document): () => void {
  let car = carIdOf(location.pathname);
  void noteCarPage(page, location.pathname);
  // The site moves without a page load, and says nothing of it here. It does change what's on the page.
  new MutationObserver(() => {
    const now = carIdOf(location.pathname);
    if (now === car) return;
    car = now;
    void noteCarPage(page, location.pathname);
  }).observe(page.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  return () => {
    if (visit) void sendPage(visit);
  };
}
