import { find } from './page.ts';
import { draftsOf, keeperOf, readPopupView, type OpenedPopup, type Screen } from './popup-view.ts';

// Which screen of the popup is shown. Comparing is a third one, reached from the shortlist, so the header has
// no button of its own for it.

const buttons = (page: Document) =>
  page.querySelectorAll<HTMLButtonElement>('header button[data-screen]');

/** Shows this screen alone, and says in the header which is open. */
export function showScreen(page: Document, screen: Screen): void {
  for (const section of page.querySelectorAll<HTMLElement>('main > section')) {
    section.hidden = section.id !== screen;
  }
  for (const button of buttons(page)) {
    const of = button.dataset.screen;
    if (of === screen) button.setAttribute('aria-current', 'page');
    else if (screen === 'compare' && of === 'shortlist') {
      button.setAttribute('aria-current', 'true');
    } else button.removeAttribute('aria-current');
  }
}

/** Makes the header's buttons work, and tells `changed` of the screen that a press opens. */
export function setUp(page: Document, changed: (screen: Screen) => void = () => {}): void {
  for (const button of buttons(page)) {
    button.addEventListener('click', () => {
      const screen = button.dataset.screen === 'setup' ? 'setup' : 'shortlist';
      showScreen(page, screen);
      find<HTMLElement>(page, `#${screen}-heading`).focus();
      changed(screen);
    });
  }
}

/**
 * Opens the popup where it was left, or at its usual place. Nothing is shown until that is known. Returns what
 * the screens need to restore and keep their parts of the view.
 */
export async function openPopup(page: Document): Promise<OpenedPopup> {
  const view = await readPopupView();
  const keep = keeperOf(view);
  setUp(page, (screen) => keep({ screen }));
  showScreen(page, view.screen);
  page.body.hidden = false;
  find<HTMLElement>(page, 'header h1').focus();
  return { view, keep, drafts: draftsOf(view, keep) };
}
