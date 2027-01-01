import {
  labelText,
  productName,
  toneOf,
  type Answer,
  type CarId,
  type Label,
  type SeenCar,
} from '@pick-of-the-lot/shared';
import { readCard } from './cards.ts';
import { colours, font, labelStyles, shapes, toneLabel } from './looks.ts';
import { contextGone, removeNote, showNote } from './note.ts';

// The labels on Sytner's cards. The page is another party's, so all that's added to a card is one element, after
// what the card has. It isn't positioned, so it covers nothing, and its shadow root keeps the styles of each apart.

/** The most cards that one message may carry. */
const mostCards = 100;

// The strip has its own fill, so that its text is read on any card. The sizes are in pixels, since a page may set its
// own size for rem.
const styles = `
  :host { all: initial !important; display: block !important; }
  .strip {
    display: flex; flex-direction: column; align-items: start; gap: ${shapes.step}px; padding: ${2 * shapes.step}px;
    border-top: ${shapes.line} solid ${colours.line}; border-radius: ${shapes.corner};
    background: ${colours.page}; color: ${colours.ink}; font: 400 14px/1.4 ${font};
  }
  .name { margin: 0; color: ${colours.muted}; font-size: 12px; }
  ul { display: flex; flex-wrap: wrap; gap: ${shapes.step}px; margin: 0; padding: 0; list-style: none; }
  .heard { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  ${labelStyles}
`;

/** The element that holds a card's labels. */
export const labelsTag = 'pick-of-the-lot-labels';

/** The element that holds the line that says that cards couldn't be checked. */
export const troubleTag = 'pick-of-the-lot-trouble';

const couldNotCheck = `${productName} couldn't check these cars. Reload the page to try again.`;

/** What is remembered of the cards of one page load. */
export interface PageLoad {
  page: Document;
  /** What each card said when it was last read, and the labels that the worker gave for it. */
  cards: WeakMap<Element, { facts: string; labels: Label[] }>;
  /** Those that the worker didn't answer for, and whether they were sent `again`. They go with the next message. */
  unanswered: Map<Element, { car: SeenCar; again: boolean }>;
  /** Some card could be read. */
  readable: boolean;
  /** The context is gone, so messages can't be sent any more. */
  lost: boolean;
}

export const newPageLoad = (page: Document = document): PageLoad => ({
  page,
  cards: new WeakMap(),
  unanswered: new Map(),
  readable: false,
  lost: false,
});

/** Takes the labels off a card, or off all the cards in a page. */
export function removeLabels(from: ParentNode): void {
  for (const host of from.querySelectorAll(labelsTag)) host.remove();
}

/** A label in the strip. A score also says what it's out of, to a screen reader only. */
function stripLabel(page: Document, label: Label): HTMLLIElement {
  const item = toneLabel(page, labelText(label), toneOf(label));
  if (label.kind === 'score') {
    const heard = page.createElement('span');
    heard.className = 'heard';
    heard.textContent = ' out of 100';
    item.append(heard);
  }
  return item;
}

/** Puts these labels on a card that has none. */
function showLabels(card: Element, labels: Label[]): void {
  if (labels.length === 0 || card.querySelector(labelsTag)) return;
  const page = card.ownerDocument;
  const style = page.createElement('style');
  style.textContent = styles;
  const strip = page.createElement('div');
  strip.className = 'strip';
  const name = page.createElement('p');
  name.className = 'name';
  name.textContent = productName;
  // The list is named with it, so a screen reader hears it once.
  name.setAttribute('aria-hidden', 'true');
  const list = page.createElement('ul');
  list.setAttribute('aria-label', productName);
  list.append(...labels.map((label) => stripLabel(page, label)));
  strip.append(name, list);
  // A name of its own, which the page's styles for its elements don't match.
  const host = page.createElement(labelsTag);
  host.attachShadow({ mode: 'open' }).append(style, strip);
  card.append(host);
}

/** The worker's labels for these cards, or null when it gave none. */
async function labelsFor(
  message: { cars: SeenCar[]; unreadable: number; again?: true },
  load: PageLoad,
): Promise<Record<CarId, Label[]> | null> {
  let answer: Answer<{ labels: Record<CarId, Label[]> }> | undefined;
  try {
    answer = await chrome.runtime.sendMessage({ type: 'cards-seen', ...message });
  } catch {
    // The worker didn't start or didn't answer, or the context is gone: told apart below.
    answer = undefined;
  }
  if (answer?.ok) return answer.value.labels;
  // The extension was updated while this page was open, so it stops without a message.
  if (!answer && contextGone()) load.lost = true;
  return null;
}

/** A card that was read, what it said, and what is to be remembered of it. */
interface ReadCard {
  card: Element;
  car: SeenCar;
  known: { facts: string; labels: Label[] };
}

/** Keeps the cards that got no answer, and says so on the page. */
function noAnswer(read: ReadCard[], again: boolean, load: PageLoad): void {
  if (load.lost) return;
  for (const { card, car, known } of read) {
    if (load.cards.get(card) === known) load.unanswered.set(card, { car, again });
  }
  const page = load.page;
  if (!page.querySelector(troubleTag)) showNote(page, troubleTag, couldNotCheck);
}

/** Sends these, 100 at most in a message, and labels their cards. False: the worker gave no labels. */
async function labelRead(
  read: ReadCard[],
  { unreadable, again }: { unreadable: number; again?: true },
  load: PageLoad,
): Promise<boolean> {
  let start = 0;
  do {
    const batch = read.slice(start, start + mostCards);
    const message = {
      cars: batch.map(({ car }) => car),
      unreadable: start === 0 ? unreadable : 0,
      ...(again && { again }),
    };
    const labels = await labelsFor(message, load);
    if (!labels) {
      noAnswer(read.slice(start), again === true, load);
      return false;
    }
    removeNote(load.page, troubleTag);
    for (const { card, car, known } of batch) {
      known.labels = labels[car.id] ?? [];
      // The card may show another car by now.
      const same =
        load.cards.get(card) === known && card.getAttribute('data-vehicle-id') === car.id;
      if (same) {
        removeLabels(card);
        showLabels(card, known.labels);
      }
    }
    start += mostCards;
  } while (start < read.length);
  return true;
}

/**
 * Reads these cards, sends the worker what those that are new or changed say, and puts the labels that it answers
 * with on them. With `again`, as after a change to what labels are worked out from, those that say what they did are
 * sent too, marked so that the worker doesn't take them for a new sighting. When the worker doesn't answer, the cards
 * keep the labels that they have, and a line says so until it next does.
 */
export async function labelCards(
  cards: Iterable<Element>,
  load: PageLoad = newPageLoad(),
  again = false,
): Promise<void> {
  const seen: ReadCard[] = [];
  const repeated: ReadCard[] = [];
  let unreadable = 0;
  for (const card of cards) {
    const car = readCard(card);
    const facts = JSON.stringify(car);
    const before = load.cards.get(card);
    const unchanged = before?.facts === facts;
    if (unchanged && !again) {
      // It says what it did, though the site may have taken its labels away.
      showLabels(card, before.labels);
      continue;
    }
    // Any labels it has are for what it said before, as the site reuses cards. One that says what it did keeps them
    // until the worker gives others.
    if (!unchanged) removeLabels(card);
    const waiting = load.unanswered.get(card);
    load.unanswered.delete(card);
    const known = { facts, labels: unchanged ? before.labels : [] };
    load.cards.set(card, known);
    if (car === 'unreadable') {
      // Counted when it was first read.
      if (!unchanged) unreadable += 1;
    } else {
      load.readable = true;
      // One that the worker never answered for is still a new sighting.
      const repeat = unchanged && waiting?.again !== false;
      if (car !== 'new') (repeat ? repeated : seen).push({ card, car, known });
    }
  }
  // Those that got no answer go too, with the next that are new or changed.
  if (seen.length > 0) {
    for (const [card, { car, again }] of load.unanswered) {
      const known = load.cards.get(card)!;
      if (card.isConnected) (again ? repeated : seen).push({ card, car, known });
    }
    load.unanswered.clear();
  }
  // A page of cards of which none can be read is still told of, for the shortlist's message. A new car's card was read.
  if (seen.length > 0 || (unreadable > 0 && !load.readable)) {
    if (!(await labelRead(seen, { unreadable }, load))) return noAnswer(repeated, true, load);
  }
  if (repeated.length > 0) await labelRead(repeated, { unreadable: 0, again: true }, load);
}
