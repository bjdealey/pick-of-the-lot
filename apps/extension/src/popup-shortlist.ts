import {
  inOrder,
  matchModel,
  mileageReason,
  notListedReason,
  priceReason,
  rankCars,
  seenLately,
  unreadReason,
  verdictsFor,
  type Car,
  type MustHaveState,
  type Order,
  type Ranked,
  type SavedModel,
  type Tone,
  type Verdicts,
} from '@pick-of-the-lot/shared';
import { giveTone } from './looks.ts';
import { find, maker } from './page.ts';
import { orders, type OpenedPopup } from './popup-view.ts';
import { readShortlist } from './stored.ts';

// The popup's Shortlist: a row for each car of the saved models, in the chosen order, of all models or of one.
// Each opens for the full reasons. The cars that lack a must-have are apart, behind a button with their count.

/** A car page's address is this and its id, which the reading of storage has checked. */
const carPages = 'https://www.sytner.co.uk/vehicle-details/';

const inFigures = (n: number) => n.toLocaleString('en-GB');

const dateOf = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const dayMs = 24 * 60 * 60 * 1000;

/** What a screen reader hears the list called, by its order. */
const listNames: Record<Order, string> = {
  best: 'Cars, best first',
  price: 'Cars, lowest price first',
  mileage: 'Cars, lowest mileage first',
  newest: 'Cars, newest first',
  'last-seen': 'Cars, last seen first',
};

/** After this many days without being seen, a car may well have been sold. */
const maySoldAfterDays = 7;

const nameOf = ({ make, model, variant }: Car) => [make, model, variant].filter(Boolean).join(' ');

/** What an open row says of a must-have, by what is known of it. */
const knownOf: Record<MustHaveState, (name: string) => string> = {
  listed: (name) => `Listed: ${name}`,
  missing: (name) => `Missing: ${name}`,
  'not-listed': notListedReason,
  unread: (name) => `Not read yet: ${name}`,
};

/** What else holds of a car, in words. */
function notesOf(car: Car, now: number): string[] {
  const days = Math.floor((now - car.lastSeenAt) / dayMs);
  return [
    car.exDemo && 'Ex-demonstrator',
    car.reserved && 'Reserved',
    days >= maySoldAfterDays && `Not seen for ${days} days, may be sold`,
  ].filter((note) => note !== false);
}

/** Whether a stored car is listed. One that isn't may still be compared with on price. */
const isListed = (car: Car, now: number) =>
  car.goneAt === null && !car.removedByUser && seenLately(car.lastSeenAt, now);

/**
 * Fills the popup's Shortlist in from what is stored, and keeps it so. The order, the model, which rows are open
 * and whether the hidden cars are shown are kept too.
 */
export async function setUp(page: Document, { view, keep }: OpenedPopup): Promise<void> {
  const heading = find<HTMLElement>(page, '#shortlist-heading');
  const status = find(page, '#status');
  const list = find<HTMLOListElement>(page, '#cars');
  const hiddenButton = find<HTMLButtonElement>(page, '#show-hidden');
  const hiddenList = find<HTMLOListElement>(page, '#hidden-cars');
  const orderChoice = find<HTMLSelectElement>(page, '#order');
  const modelChoice = find<HTMLSelectElement>(page, '#shortlist-model');

  /** The number of the newest read. An older one that ends after it is out of date. */
  let latest = 0;
  /** The cars whose rows are open. */
  const open = new Set(view.openCars);
  let { order, modelId, showHidden } = view;
  /** What the rows were made from at the last read, best first. */
  let ranked: Ranked[] = [];
  let models: SavedModel[] = [];
  let now = Date.now();

  const { element, action } = maker(page);

  /** An element with a class, which says what it's about. Text is put in as text: much of it comes from Sytner. */
  function part<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, name: string, text = '') {
    const made = element(tag, text);
    made.className = name;
    return made;
  }

  function box(name: string, ...content: (Node | string)[]) {
    const made = part('div', name);
    made.append(...content);
    return made;
  }

  /** Words in the look of a tone. */
  function toned(name: string, tone: Tone, ...content: (Node | string)[]) {
    const made = part('p', name);
    giveTone(made, tone, ...content);
    return made;
  }

  const unseen = (words: string) => part('span', 'visually-hidden', words);

  /** The number alone is in sight. A screen reader hears what it's a score out of. */
  const scoreOf = ({ score }: Verdicts) =>
    score
      ? toned('score', score.tone, unseen('Score '), String(score.shown), unseen(' out of 100'))
      : toned('score', 'neutral', 'No score');

  function nameAndDealer(car: Car, id: string) {
    const title = element('h3');
    title.id = id;
    const link = element('a', nameOf(car));
    link.href = `${carPages}${car.id}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    title.append(link);

    const under = part('p', 'under');
    under.append(
      part('span', 'year', car.year === null ? 'Year not listed' : String(car.year)),
      ' · ',
      part('span', 'dealer', car.dealer || 'Dealer not listed'),
    );
    return box('name', title, under);
  }

  /** A list of these words, which a screen reader hears the name of. */
  function named(name: string, lines: string[]) {
    const made = element('ul');
    made.setAttribute('aria-label', name);
    made.append(...lines.map((line) => element('li', line)));
    return made;
  }

  /** All that is known of a car and why it has its score, for its row when that is open. */
  function detailsOf({ car, judgement }: Ranked): HTMLDivElement {
    const { mileage, price, mustHaves } = judgement;
    const made = box(
      'details',
      named('Reasons', [mileageReason(mileage), priceReason(price)]),
      ...(mustHaves.some(({ state }) => state === 'unread')
        ? [part('p', 'unread', unreadReason)]
        : []),
      ...(mustHaves.length > 0
        ? [
            named(
              'Must-haves',
              mustHaves.map(({ name, state }) => knownOf[state](name)),
            ),
          ]
        : []),
      part('p', 'last-seen', `Last seen: ${dateOf(car.lastSeenAt)}`),
    );
    made.id = `details-${car.id}`;
    return made;
  }

  /** Puts the row's button at the end of its article, and what it opens after it while the car is open. */
  function addDetails(article: HTMLElement, ranked: Ranked): void {
    const { id } = ranked.car;
    const button = action('details', 'Details', `Details of ${nameOf(ranked.car)}`);
    button.className = 'details-button';
    article.append(button);

    let details: HTMLDivElement | undefined;
    function showOrNot(): void {
      details?.remove();
      details = open.has(id) ? detailsOf(ranked) : undefined;
      button.setAttribute('aria-expanded', String(details !== undefined));
      if (details) {
        button.setAttribute('aria-controls', details.id);
        article.append(details);
      } else button.removeAttribute('aria-controls');
    }

    button.addEventListener('click', () => {
      if (!open.delete(id)) open.add(id);
      keep({ openCars: [...open] });
      showOrNot();
    });
    showOrNot();
  }

  function row(ranked: Ranked, now: number): HTMLLIElement {
    const { car, judgement } = ranked;
    const verdicts = verdictsFor(judgement);
    const { price, mileage, mustHaves } = verdicts;
    const miles = car.mileage === null ? 'Mileage not listed' : `${inFigures(car.mileage)} miles`;

    const article = element('article');
    const id = `car-${car.id}`;
    article.setAttribute('aria-labelledby', id);
    article.append(
      scoreOf(verdicts),
      nameAndDealer(car, id),
      box(
        'price-column',
        part('p', 'price', `£${inFigures(car.price)}`),
        toned('price-verdict', price.tone, price.words),
      ),
      box(
        'mileage-column',
        part('p', 'mileage', miles),
        toned('mileage-verdict', mileage.tone, mileage.words),
      ),
      // No column has a heading, and "None set" alone doesn't say what of.
      box(
        'must-haves-column',
        toned('must-haves', mustHaves.tone, unseen('Must-haves: '), mustHaves.words),
      ),
    );
    const notes = notesOf(car, now).map((note) => part('p', 'note', note));
    if (notes.length > 0) article.append(box('notes', ...notes));
    addDetails(article, ranked);

    const item = element('li');
    item.dataset.id = car.id;
    item.append(article);
    return item;
  }

  /** A car that has gone is no longer kept as open. */
  function leaveOutGone(ranked: Ranked[]): void {
    const here = new Set(ranked.map(({ car }) => car.id));
    const gone = [...open].filter((id) => !here.has(id));
    if (gone.length === 0) return;
    for (const id of gone) open.delete(id);
    keep({ openCars: [...open] });
  }

  /** Shuts or opens the hidden cars' list, and says on its button which it is. */
  function showOrNotHidden(): void {
    hiddenButton.setAttribute('aria-expanded', String(showHidden));
    hiddenList.hidden = !showHidden || hiddenList.childElementCount === 0;
  }

  /** Focuses a car's link or button. In a list that is shut it can't: the button that opens the list gets it. */
  function focusCar(id: string, within: 'a' | 'button'): void {
    const item = page.querySelector(`.rows > li[data-id="${id}"]`);
    const target = item?.closest('ol[hidden]')
      ? hiddenButton
      : item?.querySelector<HTMLElement>(within);
    (target ?? heading).focus();
  }

  function showCars(): void {
    // The rows are made again, so the focus goes back to the same car, and to its link or its button.
    const active = page.activeElement;
    const focused = active?.closest<HTMLElement>('.rows > li')?.dataset.id;
    const onButton = active?.matches('button') ?? false;
    const chosen =
      modelId === null
        ? ranked
        : ranked.filter(({ car }) => matchModel(car, models)?.id === modelId);
    const ordered = inOrder(chosen, order);
    const lacking = ordered.filter(({ judgement }) => judgement.hidden);
    const others = ordered.filter(({ judgement }) => !judgement.hidden);
    list.replaceChildren(...others.map((each) => row(each, now)));
    list.setAttribute('aria-label', listNames[order]);
    hiddenList.replaceChildren(...lacking.map((each) => row(each, now)));
    const counted = `${inFigures(lacking.length)} ${lacking.length === 1 ? 'car' : 'cars'}`;
    hiddenButton.textContent = `${counted} hidden: missing a must-have`;
    hiddenButton.hidden = lacking.length === 0;
    showOrNotHidden();
    if (focused) focusCar(focused, onButton ? 'button' : 'a');
    else if (active === hiddenButton && hiddenButton.hidden) heading.focus();
  }

  /** The saved models to choose from, with the chosen one. One that has gone is no longer chosen. */
  function showModels(): void {
    if (modelId !== null && !models.some(({ id }) => id === modelId)) {
      modelId = null;
      keep({ modelId });
    }
    const options = [
      { id: '', name: 'All models' },
      ...models.map(({ id, make, model }) => ({ id, name: `${make} ${model}` })),
    ].map(({ id, name }) => {
      const option = element('option', name);
      option.value = id;
      return option;
    });
    // Left alone when nothing has changed, so that an open list of them doesn't shut.
    const same =
      options.length === modelChoice.options.length &&
      options.every((option, i) => option.isEqualNode(modelChoice.options[i] ?? null));
    if (!same) modelChoice.replaceChildren(...options);
    modelChoice.value = modelId ?? '';
  }

  async function refresh(): Promise<void> {
    const mine = ++latest;
    try {
      const stored = await readShortlist();
      if (mine !== latest) return;
      now = Date.now();
      const all = Object.values(stored.cars);
      const listed = all.filter((car) => isListed(car, now));
      models = stored.models;
      ranked = rankCars(listed, models, all, stored.settings, now);
      // Of all models: a row stays open while the list is narrowed to another one.
      leaveOutGone(ranked);
      showModels();
      showCars();
      status.textContent = '';
    } catch {
      if (mine === latest) {
        // A popup can't be reloaded, only closed and opened.
        status.textContent = "Your cars couldn't be read. Close this and open it again.";
      }
    }
  }

  orderChoice.value = order;
  orderChoice.addEventListener('change', () => {
    order = orders.find((each) => each === orderChoice.value) ?? 'best';
    keep({ order });
    showCars();
  });
  modelChoice.addEventListener('change', () => {
    modelId = modelChoice.value || null;
    keep({ modelId });
    showCars();
  });

  hiddenButton.addEventListener('click', () => {
    showHidden = !showHidden;
    keep({ showHidden });
    showOrNotHidden();
  });

  // Such as a car that is seen while browsing, or a number that is saved in Setup.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.cars || changes.models || changes.settings) void refresh();
  });

  await refresh();
}
