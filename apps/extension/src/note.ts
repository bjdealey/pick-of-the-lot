import { productName } from '@pick-of-the-lot/shared';
import { colours, font, labelStyles, shapes } from './looks.ts';

// A note of the extension's own in the page, for a car page and for the cards that couldn't be checked. The page is
// another party's, so all that's added to it is one element. Its shadow root keeps the styles of each apart, and the
// note is in the bottom left corner, under whatever of the site's is above the rest of the page.

/**
 * Whether this content script has been cut off from its extension, which was updated or removed while the page was
 * open: `chrome.runtime.id` is undefined then. A worker that didn't start, or didn't answer, leaves it as it was.
 */
export const contextGone = (): boolean => chrome.runtime.id === undefined;

/** How long the note is in the page before its words, so that a screen reader says them as a change. */
const wordsAfterMs = 100;

const { corner, step } = shapes;

// It has its own fill, so that its text is read on any page, and Sytner's pages are always light, so it has no look
// for dark. The sizes are in pixels, since a page may set its own size for rem. Text that is higher than the panel
// is scrolled to from its start, which `safe` sees to.
const styles = `
  :host { all: initial !important; }
  section {
    position: fixed; bottom: ${4 * step}px; left: ${4 * step}px; z-index: 1000; box-sizing: border-box;
    display: flex; align-items: safe center; gap: ${2 * step}px;
    max-width: min(360px, calc(100% - ${8 * step}px)); max-height: 40vh; overflow: auto; padding: ${3 * step}px;
    border: ${shapes.line} solid ${colours.line}; border-radius: ${corner};
    background: ${colours.page}; color: ${colours.ink}; font: 400 14px/1.4 ${font};
  }
  [role='status'] { display: flex; flex-direction: column; gap: ${2 * step}px; min-width: 0; }
  ul { display: flex; flex-wrap: wrap; gap: ${step}px; margin: 0; padding: 0; list-style: none; }
  p { margin: 0; overflow-wrap: anywhere; }
  button {
    min-height: 32px; padding: ${step}px ${3 * step}px;
    border: ${shapes.line} solid ${colours.control}; border-radius: ${corner};
    background: ${colours.page}; color: ${colours.ink}; font: inherit; font-weight: 700; cursor: pointer;
  }
  button.primary { border-color: ${colours.action}; background: ${colours.action}; color: ${colours.page}; }
  button:focus-visible { outline: 2px solid ${colours.link}; outline-offset: 2px; }
  ${labelStyles}
`;

export const removeNote = (page: Document, tag: string) => page.querySelector(tag)?.remove();

function buttonOf(page: Document, words: string, press: () => void): HTMLButtonElement {
  const button = page.createElement('button');
  button.type = 'button';
  button.textContent = words;
  button.addEventListener('click', press);
  return button;
}

/** What a note has besides its words. */
export interface NoteExtras {
  /** For a note that asks for one. */
  reloadButton?: boolean;
  /** Labels that are listed before the words, as `toneLabel` makes them. */
  labels?: HTMLLIElement[];
}

/** Puts a note with these words in the page, which has none of this tag. */
export function showNote(
  page: Document,
  tag: string,
  words: string,
  { reloadButton = false, labels = [] }: NoteExtras = {},
): void {
  const style = page.createElement('style');
  style.textContent = styles;
  const box = page.createElement('section');
  box.setAttribute('aria-label', productName);
  // All that it says is in one status, which a screen reader says as one message.
  const status = page.createElement('div');
  status.setAttribute('role', 'status');
  const line = page.createElement('p');
  status.append(line);
  // A name of its own, which the page's styles for its elements don't match.
  const host = page.createElement(tag);
  const close = buttonOf(page, 'Close', () => host.remove());
  close.setAttribute('aria-label', `Close the ${productName} note`);
  box.append(status);
  if (reloadButton) {
    const reload = buttonOf(page, 'Reload', () => location.reload());
    // The main one of the note.
    reload.className = 'primary';
    box.append(reload);
  }
  box.append(close);
  host.attachShadow({ mode: 'open' }).append(style, box);
  // First, so that the keyboard and a screen reader come to it without going through the whole page.
  page.body.prepend(host);
  setTimeout(() => {
    if (labels.length > 0) {
      const list = page.createElement('ul');
      list.append(...labels);
      line.before(list);
    }
    line.textContent = words;
  }, wordsAfterMs);
}
