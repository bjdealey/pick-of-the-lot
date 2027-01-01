import {
  labelText,
  productName,
  type Answer,
  type CarId,
  type Label,
  type SeenCar,
} from '@pick-of-the-lot/shared';
import { readCard } from './cards.ts';

// The labels on Sytner's cards. The page is another party's, so all that's added to a card is one element, after
// what the card has. It isn't positioned, so it covers nothing, and its shadow root keeps the styles of each apart.

/** The most cards that one message may carry. */
const mostCards = 100;

// The words carry the meaning, and every label looks alike. Each has its own fill, so that its text is read on any
// page. The sizes are in em, since a page may set its own size for rem.
const styles = `
  :host { all: initial !important; display: block !important; }
  ul {
    display: flex; flex-wrap: wrap; gap: 0.25em; margin: 0; padding: 0.5em; list-style: none;
    font: 600 0.875em/1.4 system-ui, sans-serif;
  }
  li {
    padding: 0.125em 0.5em; border: 1px solid #595959; border-radius: 0.25em;
    background: #fff; color: #1a1a1a; overflow-wrap: anywhere;
  }
`;

/** The element that holds a card's labels. */
export const labelsTag = 'pick-of-the-lot-labels';

/** What is remembered of the cards of one page load. */
export interface PageLoad {
  /** What each card said when it was last read, and the labels that the worker gave for it. */
  cards: WeakMap<Element, { facts: string; labels: Label[] }>;
  /** Some card could be read. */
  readable: boolean;
  /** Messages can't be sent any more. */
  lost: boolean;
}

export const newPageLoad = (): PageLoad => ({ cards: new WeakMap(), readable: false, lost: false });

/** Takes the labels off a card, or off all the cards in a page. */
export function removeLabels(from: ParentNode): void {
  for (const host of from.querySelectorAll(labelsTag)) host.remove();
}

/** Puts these labels on a card that has none. */
function showLabels(card: Element, labels: Label[]): void {
  if (labels.length === 0 || card.querySelector(labelsTag)) return;
  const page = card.ownerDocument;
  const style = page.createElement('style');
  style.textContent = styles;
  const list = page.createElement('ul');
  list.setAttribute('aria-label', productName);
  for (const label of labels) {
    const item = page.createElement('li');
    item.textContent = labelText(label);
    list.append(item);
  }
  // A name of its own, which the page's styles for its elements don't match.
  const host = page.createElement(labelsTag);
  host.attachShadow({ mode: 'open' }).append(style, list);
  card.append(host);
}

/** The worker's labels for these cards, or null when there are none to be had. */
async function labelsFor(
  message: { cars: SeenCar[]; unreadable: number; again?: true },
  load: PageLoad,
): Promise<Record<CarId, Label[]> | null> {
  try {
    const answer: Answer<{ labels: Record<CarId, Label[]> }> | undefined =
      await chrome.runtime.sendMessage({ type: 'cards-seen', ...message });
    // When the worker can't save them or work them out, the shortlist says so.
    return answer?.ok ? answer.value.labels : null;
  } catch {
    // The extension was updated while this page was open, so it stops without an error.
    load.lost = true;
    return null;
  }
}

/** A card that was read, what it said, and what is to be remembered of it. */
interface ReadCard {
  card: Element;
  car: SeenCar;
  known: { facts: string; labels: Label[] };
}

/** Sends these, 100 at most in a message, and labels their cards. False: there are no labels to be had. */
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
    if (!labels) return false;
    for (const { card, car, known } of batch) {
      known.labels = labels[car.id] ?? [];
      // The card may show another car by now.
      const same =
        load.cards.get(card) === known && card.getAttribute('data-vehicle-id') === car.id;
      if (same) showLabels(card, known.labels);
    }
    start += mostCards;
  } while (start < read.length);
  return true;
}

/**
 * Reads these cards, sends the worker what those that are new or changed say, and puts the labels that it answers
 * with on them. With `again`, as after a change to what labels are worked out from, those that say what they did are
 * sent too, marked so that the worker doesn't take them for a new sighting.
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
    // Any labels it has are for what it said before, as the site reuses cards, or may no longer hold.
    removeLabels(card);
    const known = { facts, labels: [] };
    load.cards.set(card, known);
    if (car === 'unreadable') {
      // Counted when it was first read.
      if (!unchanged) unreadable += 1;
    } else {
      load.readable = true;
      if (car !== 'new') (unchanged ? repeated : seen).push({ card, car, known });
    }
  }
  // A page of cards of which none can be read is still told of, for the shortlist's message. A new car's card was read.
  if (seen.length > 0 || (unreadable > 0 && !load.readable)) {
    if (!(await labelRead(seen, { unreadable }, load))) return;
  }
  if (repeated.length > 0) await labelRead(repeated, { unreadable: 0, again: true }, load);
}
