import {
  labelText,
  productName,
  type Answer,
  type CarId,
  type Label,
  type SeenCar,
} from '@pick-of-the-lot/shared';
import { cardSelector, readCard } from './cards.ts';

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

function showLabels(card: Element, labels: Label[]): void {
  if (labels.length === 0) return;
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
  const host = page.createElement('pick-of-the-lot-labels');
  host.attachShadow({ mode: 'open' }).append(style, list);
  card.append(host);
}

/** The worker's labels for these cards, or null when there are none to be had. */
async function labelsFor(
  cars: SeenCar[],
  unreadable: number,
): Promise<Record<CarId, Label[]> | null> {
  try {
    const answer: Answer<{ labels: Record<CarId, Label[]> }> | undefined =
      await chrome.runtime.sendMessage({ type: 'cards-seen', cars, unreadable });
    // When the worker can't save, the shortlist says so.
    return answer?.ok ? answer.value.labels : null;
  } catch {
    // The extension was updated while this page was open, so it stops without an error.
    return null;
  }
}

/** Sends what the page's cards say to the worker, and puts the labels that it answers with on those cards. */
export async function labelCards(page: ParentNode): Promise<void> {
  const read: { card: Element; car: SeenCar }[] = [];
  let unreadable = 0;
  let hasNew = false;
  for (const card of page.querySelectorAll(cardSelector)) {
    const car = readCard(card);
    if (car === 'unreadable') unreadable += 1;
    else if (car === 'new') hasNew = true;
    else read.push({ card, car });
  }
  // A page of cards of which none can be read is still told of, for the shortlist's message. A new car's card was read.
  if (read.length === 0 && (unreadable === 0 || hasNew)) return;

  let start = 0;
  do {
    const batch = read.slice(start, start + mostCards);
    const labels = await labelsFor(
      batch.map(({ car }) => car),
      start === 0 ? unreadable : 0,
    );
    if (!labels) return;
    for (const { card, car } of batch) showLabels(card, labels[car.id] ?? []);
    start += mostCards;
  } while (start < read.length);
}
