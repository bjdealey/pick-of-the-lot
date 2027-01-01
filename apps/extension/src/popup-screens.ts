import { find } from './page.ts';
import {
  draftsOf,
  keeperOf,
  readPopupView,
  scrollOf,
  type MayKeep,
  type OpenedPopup,
  type Screen,
  type Scroll,
} from './popup-view.ts';

// Which screen of the popup is shown, and where the shortlist is scrolled to. Comparing is a third screen,
// reached from the shortlist, so the header has no button of its own for it.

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

/** Where the shortlist is scrolled to. The screens take turns in what scrolls, so only it says where. */
export interface ShortlistPlace {
  /** Takes where it's scrolled to now. Nothing while another screen is shown. */
  note(): void;
  /** Scrolls it back there, for once its rows are there. Nothing while another screen is shown. */
  putBack(): void;
}

function placeOfShortlist(page: Document, scroll: Scroll): ShortlistPlace {
  const main = find<HTMLElement>(page, 'main');
  const shortlist = find<HTMLElement>(page, '#shortlist');
  /**
   * From when the list is first scrolled, every row is laid out. One that is out of sight has only a likely height
   * until then, and an open one is far from it, so a position over such rows would be another place as the popup
   * opens again. A list that is left at its start stays as it is, so that a long one is there at once.
   */
  function layOut(top: number): void {
    if (top > 0) shortlist.classList.add('laid-out');
  }
  const place = {
    note() {
      if (shortlist.hidden) return;
      layOut(main.scrollTop);
      scroll.set(main.scrollTop);
    },
    putBack() {
      if (shortlist.hidden) return;
      const top = scroll.get();
      // Before it's scrolled: the browser goes no further than the rows are high.
      layOut(top);
      main.scrollTop = top;
    },
  };
  main.addEventListener('scroll', place.note);
  return place;
}

/** The popup as it opened, with the shortlist's place in it. */
export interface OpenedScreens extends OpenedPopup {
  place: ShortlistPlace;
}

/**
 * Opens the popup where it was left, or at its usual place. Nothing is shown until that is known. Returns what
 * the screens need to restore and keep their parts of the view.
 */
export async function openPopup(page: Document, mayKeep?: MayKeep): Promise<OpenedScreens> {
  const view = await readPopupView();
  const keep = keeperOf(view, mayKeep);
  const place = placeOfShortlist(page, scrollOf(view, keep));
  setUp(page, (screen) => {
    keep({ screen });
    // A shorter screen may have left it elsewhere, with no scrolling to tell of it.
    place.note();
  });
  showScreen(page, view.screen);
  page.body.hidden = false;
  find<HTMLElement>(page, 'header h1').focus();
  return { view, keep, drafts: draftsOf(view, keep), place };
}
