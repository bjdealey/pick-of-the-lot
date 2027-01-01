import {
  isCarId,
  parseCarPage,
  productName,
  type Answer,
  type CarId,
  type CarPageNote,
} from '@pick-of-the-lot/shared';

// A car page: its data block is read and sent to the worker, and a note says what came of it. The page is another
// party's, so all that's added to it is one element. Its shadow root keeps the styles of each apart, and the note is
// in the bottom left corner, under whatever of the site's is above the rest of the page.

/** The element that holds the note. */
const noteTag = 'pick-of-the-lot-note';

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

/** The id of the car whose page is at this path, or null when it isn't a car page's. */
export function carIdOf(path: string): CarId | null {
  const id = /^\/vehicle-details\/([^/]+)\/?$/.exec(path)?.[1]?.toLowerCase();
  return isCarId(id) ? id : null;
}

/** What the note says, or null when there is to be none. */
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
    default:
      // No note. 'reload' is for another page's data block, which a move within the site leaves: issue 22 adds it.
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

/** Puts a note with these words in the page, in place of any it has. */
function showNote(page: Document, words: string): void {
  page.querySelector(noteTag)?.remove();

  const style = page.createElement('style');
  style.textContent = styles;
  const box = page.createElement('section');
  box.setAttribute('aria-label', productName);
  const line = page.createElement('p');
  line.setAttribute('role', 'status');
  const close = page.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  close.setAttribute('aria-label', `Close the ${productName} note`);
  box.append(line, close);

  // A name of its own, which the page's styles for its elements don't match.
  const host = page.createElement(noteTag);
  close.addEventListener('click', () => host.remove());
  host.attachShadow({ mode: 'open' }).append(style, box);
  // First, so that the keyboard and a screen reader come to it without going through the whole page.
  page.body.prepend(host);
  setTimeout(() => {
    line.textContent = words;
  }, wordsAfterMs);
}

/** On a car page, tells the worker what the data block says and shows the note that it answers with. */
export async function noteCarPage(page: Document, path: string): Promise<void> {
  const id = carIdOf(path);
  if (!id) return;
  const result = parseCarPage(dataBlockOf(page), id);
  let answer: Answer<CarPageNote> | undefined;
  try {
    answer = await chrome.runtime.sendMessage({ type: 'car-page-seen', id, result });
  } catch {
    // The extension was updated while this page was open, so it stops without an error.
    return;
  }
  // When the worker can't save, the shortlist says so.
  const words = answer?.ok ? noteText(answer.value) : null;
  if (words) showNote(page, words);
}
