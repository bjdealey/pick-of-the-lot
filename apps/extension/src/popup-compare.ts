import { compare, inOrder, type Comparison, type Ranked } from '@pick-of-the-lot/shared';
import { giveTone } from './looks.ts';
import { carLink, find, maker } from './page.ts';
import { showScreen } from './popup-screens.ts';
import type { OpenedPopup } from './popup-view.ts';

// The popup's comparison: the button in the bar that opens it, and a table with a column for each ticked car,
// with the best of each row marked. Back returns to the shortlist, and so does the popup by itself when fewer
// than two cars are left to compare.

const fewestCompared = 2;

/** The order of "Best first", with the cars that have no score, which lack a must-have, last. */
const inColumns = (cars: readonly Ranked[]) =>
  inOrder(cars, 'best').sort((a, b) => Number(a.judgement.hidden) - Number(b.judgement.hidden));

export interface ComparisonScreen {
  /** Takes the cars that are ticked, as last read. */
  show(ticked: Ranked[]): void;
  /** For when the cars can't be read. */
  unreadable(): void;
}

export function setUp(page: Document, { view, keep }: OpenedPopup): ComparisonScreen {
  const main = find<HTMLElement>(page, 'main');
  const screen = find<HTMLElement>(page, '#compare');
  const heading = find<HTMLElement>(page, '#compare-heading');
  const table = find<HTMLTableElement>(page, '#comparison');
  const open = find<HTMLButtonElement>(page, '#compare-button');
  const back = find<HTMLButtonElement>(page, '#back');
  const { element } = maker(page);

  let cars: Ranked[] = [];
  /** How far the shortlist was scrolled when it was left for the comparison. */
  let { scroll } = view;

  /** A cell that says what it heads, so that a screen reader reads that out with each cell of it. */
  function headerOf(scope: 'col' | 'row', content: Node | string) {
    const made = element('th');
    made.setAttribute('scope', scope);
    made.append(content);
    return made;
  }

  function cellOf({ words, best }: Comparison['rows'][number]['cells'][number]) {
    const made = element('td', words);
    if (best) {
      const mark = element('span');
      giveTone(mark, 'good', 'Best');
      made.append(' ', mark);
    }
    return made;
  }

  function rowOf(...cells: HTMLTableCellElement[]) {
    const made = element('tr');
    made.append(...cells);
    return made;
  }

  function draw(): void {
    const columns = inColumns(cars);
    const head = element('thead');
    head.append(
      rowOf(element('td'), ...columns.map(({ car }) => headerOf('col', carLink(page, car)))),
    );
    const body = element('tbody');
    body.append(
      ...compare(columns).rows.map(({ name, cells }) =>
        rowOf(headerOf('row', name), ...cells.map(cellOf)),
      ),
    );

    // Left alone when it says the same, so that a screen reader doesn't lose its place.
    const drawn = table.cloneNode(false) as HTMLTableElement;
    drawn.append(head, body);
    if (table.isEqualNode(drawn)) return;
    const active = page.activeElement;
    const focused = active && table.contains(active) ? active.getAttribute('href') : null;
    table.replaceChildren(head, body);
    if (focused === null) return;
    (table.querySelector<HTMLElement>(`a[href="${focused}"]`) ?? heading).focus();
  }

  function showShortlist(): void {
    showScreen(page, 'shortlist');
    main.scrollTop = scroll;
  }

  /** To the shortlist as it was left. */
  function goBack(): void {
    // Read before the screen goes, and with it what has the focus.
    const inHeader = page.activeElement?.closest('header');
    showShortlist();
    keep({ screen: 'shortlist' });
    // As the popup opens the focus is on the header, and stays there. The heading may be scrolled out of
    // sight, and getting the focus mustn't move the list.
    if (!inHeader) {
      find<HTMLElement>(page, '#shortlist-heading').focus({ preventScroll: true });
    }
  }

  open.addEventListener('click', () => {
    scroll = main.scrollTop;
    keep({ screen: 'compare', scroll });
    draw();
    showScreen(page, 'compare');
    main.scrollTop = 0;
    heading.focus();
  });
  back.addEventListener('click', goBack);

  return {
    show(ticked) {
      cars = ticked;
      open.hidden = cars.length === 0;
      open.disabled = cars.length < fewestCompared;
      if (screen.hidden) return;
      if (cars.length < fewestCompared) goBack();
      else draw();
    },
    unreadable() {
      // With no table yet there's nothing to show here, and the shortlist says so, with a button to try again.
      // The screen isn't kept, so that the comparison comes back once the cars can be read.
      if (!screen.hidden && table.rows.length === 0) showShortlist();
    },
  };
}
