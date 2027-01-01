// Sytner adds and rewrites cards without loading the page again: "Show more", a changed filter, a move within the
// site. This reads the cards that such a change touched, and no other, so that the page stays smooth.
import { labelCards, labelsTag, newPageLoad, removeLabels } from './card-labels.ts';
import { cardAttributes, cardSelector } from './cards.ts';

/** How long changes to the page are gathered, from the first of them, before the cards are read. */
export const gatherMs = 300;

const isLabels = (node: Node) => node instanceof Element && node.localName === labelsTag;

/** The cards that a change touched: the one that it's in, and those that it brought. */
function cardsOf({ type, target, addedNodes, removedNodes }: MutationRecord): Element[] {
  // The extension's own labels, put on a card or taken off it.
  if (type === 'childList' && [...addedNodes, ...removedNodes].every(isLabels)) return [];
  const element = target instanceof Element ? target : target.parentElement;
  const around = element?.closest(cardSelector);
  const brought = [...addedNodes].flatMap((node) => {
    if (!(node instanceof Element)) return [];
    const inside = [...node.querySelectorAll(cardSelector)];
    return node.matches(cardSelector) ? [node, ...inside] : inside;
  });
  return around ? [around, ...brought] : brought;
}

/**
 * Labels the cards that the page has, and then those that appear or change, until messages can't be sent. Returns what
 * sends all of them again, for when what the labels are worked out from has changed.
 */
export function watchCards(page: Document): () => void {
  const load = newPageLoad();
  const touched = new Set<Element>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const read = async (cards: Iterable<Element>) => {
    await labelCards(cards, load);
    if (!load.lost) return;
    observer.disconnect();
    clearTimeout(timer);
    // A label that stayed could end up beside another car, when the site reuses its card.
    removeLabels(page);
  };

  const readTouched = () => {
    timer = undefined;
    const cards = [...touched].filter((card) => card.isConnected);
    touched.clear();
    void read(cards);
  };

  const observer = new MutationObserver((records) => {
    for (const record of records) for (const card of cardsOf(record)) touched.add(card);
    if (touched.size > 0) timer ??= setTimeout(readTouched, gatherMs);
  });
  observer.observe(page.documentElement, {
    subtree: true,
    childList: true,
    characterData: true,
    attributeFilter: cardAttributes,
  });
  void read(page.querySelectorAll(cardSelector));

  return () => {
    // A page of which no card could be read has no labels, and it was told of when it was read.
    if (!load.readable) return;
    // Nothing that was read is still known, so each card loses its labels and gets the ones that hold now.
    load.cards = new WeakMap();
    void read(page.querySelectorAll(cardSelector));
  };
}
