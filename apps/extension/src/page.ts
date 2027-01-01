import type { Answer, Car } from '@pick-of-the-lot/shared';

// What the extension's own pages share.

export function find<Found extends Element>(page: Document, selector: string): Found {
  const found = page.querySelector<Found>(selector);
  if (!found) throw new Error(`${page.title || 'The page'} has no ${selector}`);
  return found;
}

/** A car page's address is this and its id, which the reading of storage has checked. */
const carPages = 'https://www.sytner.co.uk/vehicle-details/';

export const nameOf = ({ make, model, variant }: Car) =>
  [make, model, variant].filter(Boolean).join(' ');

/** The car's name, which opens its page in a new tab. Put in as text: it comes from Sytner. */
export function carLink(page: Document, car: Car): HTMLAnchorElement {
  const link = page.createElement('a');
  link.textContent = nameOf(car);
  link.href = `${carPages}${car.id}`;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

/** Puts the reason under its field, whose id it is with `-why`, or takes it away. */
export function say(field: HTMLInputElement | HTMLTextAreaElement, why: string): void {
  field.setAttribute('aria-invalid', String(why !== ''));
  find(field.ownerDocument, `#${field.id}-why`).textContent = why;
}

/**
 * Says in this status that a save failed, in an element of its own, which whatever is said next replaces. Zoomed,
 * those words alone stay at the bottom: popup.css knows them by their class.
 */
export function sayFailed(status: Element, words: string): void {
  const said = status.ownerDocument.createElement('span');
  said.className = 'failed';
  said.textContent = words;
  status.replaceChildren(said);
}

/** Scrolls what has the focus into sight, from under what stays at the bottom: main keeps that much room. */
export function keepFocusInSight(page: Document): void {
  page.activeElement?.scrollIntoView({ block: 'nearest' });
}

/** Makes what a list on this page is built of. Text is put in as text, never as HTML. */
export function maker(page: Document) {
  function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, text = '') {
    const made = page.createElement(tag);
    made.textContent = text;
    return made;
  }

  /** A button whose `data-action` says what it does. */
  function action(name: string, text: string, label?: string): HTMLButtonElement {
    const button = element('button', text);
    button.type = 'button';
    button.dataset.action = name;
    if (label) button.setAttribute('aria-label', label);
    return button;
  }

  return { element, action };
}

/** Asks the worker to do it, and says whether it did. */
export async function send(message: { type: string } & Record<string, unknown>): Promise<boolean> {
  try {
    const answer: Answer<null> | undefined = await chrome.runtime.sendMessage(message);
    return answer?.ok === true;
  } catch {
    return false;
  }
}
