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

/** Says this in a note in place of what it said. */
export type Say = (words: string, extras?: NoteExtras) => void;

/**
 * Puts a note with these words in the page, which has none of this tag. `onClose` is called when the user closes it.
 * Returns what changes it in place.
 */
export function showNote(
  page: Document,
  tag: string,
  words: string,
  extras: NoteExtras = {},
  onClose: () => void = () => {},
): Say {
  const style = page.createElement('style');
  style.textContent = styles;
  const box = page.createElement('section');
  box.setAttribute('aria-label', productName);
  // All that it says is in one status, which a screen reader says as one message.
  const status = page.createElement('div');
  status.setAttribute('role', 'status');
  const list = page.createElement('ul');
  const line = page.createElement('p');
  status.append(line);
  // A name of its own, which the page's styles for its elements don't match.
  const host = page.createElement(tag);
  const close = buttonOf(page, 'Close', () => {
    host.remove();
    onClose();
  });
  close.setAttribute('aria-label', `Close the ${productName} note`);
  const reload = buttonOf(page, 'Reload', () => location.reload());
  // The main one of the note.
  reload.className = 'primary';
  box.append(status, close);

  // Whether the words may be put in yet, what was last said, and what puts it in.
  let ready = false;
  let said = '';
  let fill = () => {};
  const say: Say = (words, { reloadButton = false, labels = [] } = {}) => {
    if (!reloadButton) reload.remove();
    else if (!reload.parentNode) close.before(reload);
    const content = JSON.stringify([words, labels.map((label) => label.outerHTML)]);
    // What says the same is left as it is, so that a screen reader doesn't say it again.
    if (content === said) return;
    said = content;
    fill = () => {
      list.replaceChildren(...labels);
      if (labels.length === 0) list.remove();
      else if (!list.parentNode) line.before(list);
      line.textContent = words;
    };
    if (ready) fill();
  };
  say(words, extras);

  host.attachShadow({ mode: 'open' }).append(style, box);
  // First, so that the keyboard and a screen reader come to it without going through the whole page.
  page.body.prepend(host);
  setTimeout(() => {
    ready = true;
    fill();
  }, wordsAfterMs);
  return say;
}
