import { find } from './page.ts';

// Which screen of the popup is shown. Comparing is a third one, reached from the shortlist, so the header has
// no button of its own for it.

export type Screen = 'shortlist' | 'compare' | 'setup';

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

export function setUp(page: Document): void {
  for (const button of buttons(page)) {
    button.addEventListener('click', () => {
      const screen = button.dataset.screen === 'setup' ? 'setup' : 'shortlist';
      showScreen(page, screen);
      find<HTMLElement>(page, `#${screen}-heading`).focus();
    });
  }
}
