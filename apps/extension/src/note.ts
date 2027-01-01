import { productName } from '@pick-of-the-lot/shared';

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

// It has its own fill, so that its text is read on any page. The sizes are in em, since a page may set its own size
// for rem.
const styles = `
  :host { all: initial !important; }
  section {
    position: fixed; bottom: 1em; left: 1em; z-index: 1000; box-sizing: border-box;
    display: flex; align-items: start; gap: 0.75em;
    max-width: min(24em, calc(100% - 2em)); max-height: 40vh; overflow: auto; padding: 0.75em;
    border: 1px solid #595959; border-radius: 0.25em; background: #fff; color: #1a1a1a;
    font: 0.875em/1.4 system-ui, sans-serif;
  }
  p { margin: 0; min-width: 0; overflow-wrap: anywhere; }
  button {
    font: inherit; padding: 0.25em 0.5em; border: 1px solid #595959; border-radius: 0.25em;
    background: #fff; color: #1a1a1a; cursor: pointer;
  }
  button:focus-visible { outline: 2px solid #1a1a1a; outline-offset: 2px; }
`;

export const removeNote = (page: Document, tag: string) => page.querySelector(tag)?.remove();

function buttonOf(page: Document, words: string, press: () => void): HTMLButtonElement {
  const button = page.createElement('button');
  button.type = 'button';
  button.textContent = words;
  button.addEventListener('click', press);
  return button;
}

/** Puts a note with these words in the page, which has none of this tag, with a Reload button if it asks for one. */
export function showNote(page: Document, tag: string, words: string, asksForReload = false): void {
  const style = page.createElement('style');
  style.textContent = styles;
  const box = page.createElement('section');
  box.setAttribute('aria-label', productName);
  const line = page.createElement('p');
  line.setAttribute('role', 'status');
  // A name of its own, which the page's styles for its elements don't match.
  const host = page.createElement(tag);
  const close = buttonOf(page, 'Close', () => host.remove());
  close.setAttribute('aria-label', `Close the ${productName} note`);
  box.append(line);
  if (asksForReload) box.append(buttonOf(page, 'Reload', () => location.reload()));
  box.append(close);
  host.attachShadow({ mode: 'open' }).append(style, box);
  // First, so that the keyboard and a screen reader come to it without going through the whole page.
  page.body.prepend(host);
  setTimeout(() => {
    line.textContent = words;
  }, wordsAfterMs);
}
