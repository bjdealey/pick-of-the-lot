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
import { carLink, find, keepFocusInSight, maker, nameOf, sayFailed, send } from './page.ts';
import { setUp as setUpCompare } from './popup-compare.ts';
import type { OpenedScreens } from './popup-screens.ts';
import { mostTicked, orders } from './popup-view.ts';
import { readShortlist } from './stored.ts';

// The popup's Shortlist: a row for each car of the saved models, in the chosen order, of all models or of one.
// Each opens for the full reasons, and to remove its car. The cars that lack a must-have are apart, behind a
// button with their count, and so are those that the user removed, each with a button to put it back. Up to
// three of those not removed can be ticked to be compared, and a bar says how many are: popup-compare.ts has
// the comparison. It says what to do while there's nothing to show, and since when something went wrong.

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

/**
 * Whether a stored car belongs in the popup: in a list, or with those that the user removed. One that doesn't may
 * still be compared with on price.
 */
const isShown = (car: Car, now: number) => car.goneAt === null && seenLately(car.lastSeenAt, now);

/** Puts the text in the paragraph, which is hidden without one. */
function tell(paragraph: HTMLElement, text: string): void {
  // Left alone when it says the same, so that a screen reader doesn't read it out again.
  if (paragraph.textContent !== text) paragraph.textContent = text;
  paragraph.hidden = text === '';
}

/** The part of a row that is its button or its box for this. */
const controlFor = (action: string) => `[data-action="${action}"]`;

/**
 * Fills the popup's Shortlist in from what is stored, and keeps it so. The order, the model, which rows are open,
 * which cars are ticked and whether the hidden and the removed cars are shown are kept too. Once the first rows
 * are there, the list is scrolled back to where it was left.
 */
export async function setUp(page: Document, popup: OpenedScreens): Promise<void> {
  const { view, keep, place } = popup;
  const comparison = setUpCompare(page, popup);
  const heading = find<HTMLElement>(page, '#shortlist-heading');
  const status = find(page, '#status');
  const tryAgain = find<HTMLButtonElement>(page, '#try-again');
  const unreadable = find<HTMLElement>(page, '#unreadable');
  const unsaved = find<HTMLElement>(page, '#unsaved');
  const unlabelled = find<HTMLElement>(page, '#unlabelled');
  const start = find<HTMLElement>(page, '#start');
  const noCars = find<HTMLElement>(page, '#no-cars');
  const list = find<HTMLOListElement>(page, '#cars');
  const hiddenButton = find<HTMLButtonElement>(page, '#show-hidden');
  const hiddenList = find<HTMLOListElement>(page, '#hidden-cars');
  const removedButton = find<HTMLButtonElement>(page, '#show-removed');
  const removedList = find<HTMLOListElement>(page, '#removed-cars');
  const removal = find(page, '#removal');
  const orderChoice = find<HTMLSelectElement>(page, '#order');
  const modelChoice = find<HTMLSelectElement>(page, '#shortlist-model');
  const bar = find<HTMLElement>(page, '#compare-bar');
  const tickedCount = find(page, '#ticked');
  const clearTicks = find<HTMLButtonElement>(page, '#clear-ticks');

  /** The number of the newest read. An older one that ends after it is out of date. */
  let latest = 0;
  /** Whether a car is being removed or put back. */
  let busy = false;
  /** The cars whose rows are open. */
  const open = new Set(view.openCars);
  /** The cars that are ticked to be compared. */
  const ticked = new Set(view.ticked);
  let { order, modelId, showHidden, showRemoved } = view;
  /** What the rows were made from at the last read, best first. */
  let ranked: Ranked[] = [];
  let models: SavedModel[] = [];
  let now = Date.now();
  /** Whether the cars have been read and ranked. Before that, nothing is known of what there is to show. */
  let read = false;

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
    title.append(carLink(page, car));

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
      ...(car.removedByUser ? [] : [action('remove', 'Remove', `Remove ${nameOf(car)}`)]),
    );
    made.id = `details-${car.id}`;
    return made;
  }

  /**
   * Sets each tick box, and says in the bar how many cars are ticked. With as many as can be, the other boxes
   * can't be ticked, and each is described by the bar, which says why.
   */
  function showTicks(): void {
    const full = ticked.size >= mostTicked;
    const boxes = page.querySelectorAll<HTMLInputElement>('.rows input[data-action="compare"]');
    for (const box of boxes) {
      box.checked = ticked.has(box.value);
      box.disabled = full && !box.checked;
      if (box.disabled) box.setAttribute('aria-describedby', tickedCount.id);
      else box.removeAttribute('aria-describedby');
    }

    // Before the cars are read, a kept tick may be for one that has gone.
    const count = read ? ticked.size : 0;
    const counted = `${count} ${count === 1 ? 'car' : 'cars'} ticked`;
    const words = count === 0 ? '' : full ? `${counted}. Three cars at most` : counted;
    const height = bar.offsetHeight;
    // Left alone when it says the same, so that a screen reader doesn't read it out again.
    if (tickedCount.textContent !== words) tickedCount.textContent = words;
    clearTicks.hidden = count === 0;
    if (read) comparison.show(ranked.filter(({ car }) => ticked.has(car.id)));
    // The bar takes its room from the list, whose end may have had the focus.
    if (bar.offsetHeight > height) keepInSight();
  }

  /** Scrolls the row that has the focus into sight, and in it what has the focus. */
  function keepInSight(): void {
    const active = page.activeElement;
    const item = active?.closest('.rows > li');
    if (!active || !item) return;
    item.scrollIntoView({ block: 'nearest' });
    active.scrollIntoView({ block: 'nearest' });
  }

  /** The box that ticks a car to be compared, with its word. */
  function tickOf(car: Car): HTMLLabelElement {
    const input = element('input');
    input.type = 'checkbox';
    input.value = car.id;
    input.dataset.action = 'compare';
    input.setAttribute('aria-label', `Compare ${nameOf(car)}`);
    input.addEventListener('change', () => {
      if (input.checked) ticked.add(car.id);
      else ticked.delete(car.id);
      keep({ ticked: [...ticked] });
      showTicks();
    });
    const label = part('label', 'tick');
    label.append(input, 'Compare');
    return label;
  }

  /** A car that is removed, gone or deleted loses its tick. */
  function leaveOutTicks(): void {
    const here = new Set(ranked.flatMap(({ car }) => (car.removedByUser ? [] : [car.id])));
    const lost = [...ticked].filter((id) => !here.has(id));
    if (lost.length === 0) return;
    for (const id of lost) ticked.delete(id);
    keep({ ticked: [...ticked] });
  }

  /**
   * Puts the row's buttons in its article, with its tick box, and what one of them opens after them while the car
   * is open. A removed car can't be compared: it has its way back on its row, so that it doesn't have to be
   * opened for it.
   */
  function addDetails(article: HTMLElement, ranked: Ranked): void {
    const { id } = ranked.car;
    const button = action('details', 'Details', `Details of ${nameOf(ranked.car)}`);
    button.className = 'details-button';
    const buttons = box('row-buttons', button);
    article.append(buttons);
    if (ranked.car.removedByUser) {
      const putBack = action('put-back', 'Put back', `Put back ${nameOf(ranked.car)}`);
      putBack.className = 'put-back-button';
      buttons.append(putBack);
    } else buttons.append(tickOf(ranked.car));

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

  /** Shuts or opens a list that is behind a button, and says on the button which it is. */
  function showOrNot(button: HTMLButtonElement, itsList: HTMLOListElement, show: boolean): void {
    button.setAttribute('aria-expanded', String(show));
    itsList.hidden = !show || itsList.childElementCount === 0;
  }

  const rowOf = (id: string) => page.querySelector(`.rows > li[data-id="${id}"]`);

  /**
   * Focuses a part of a car's row, or its first button when it has no such part. In a list that is shut it can't:
   * the button that opens the list gets the focus.
   */
  function focusCar(id: string, part: string): void {
    const item = rowOf(id);
    const shut = item?.closest('ol[hidden]');
    const target = shut
      ? shut === hiddenList
        ? hiddenButton
        : removedButton
      : (item?.querySelector<HTMLElement>(part) ?? item?.querySelector('button'));
    (target ?? heading).focus();
  }

  function showCars(): void {
    // The rows are made again, so the focus goes back to the same car, and to its link, button or box.
    const active = page.activeElement;
    const focused = active?.closest<HTMLElement>('.rows > li')?.dataset.id;
    const pressed = active?.getAttribute('data-action');
    if (read) leaveOutTicks();
    const chosen =
      modelId === null
        ? ranked
        : ranked.filter(({ car }) => matchModel(car, models)?.id === modelId);
    const ordered = inOrder(chosen, order);
    const removed = ordered.filter(({ car }) => car.removedByUser);
    const kept = ordered.filter(({ car }) => !car.removedByUser);
    const lacking = kept.filter(({ judgement }) => judgement.hidden);
    const others = kept.filter(({ judgement }) => !judgement.hidden);
    list.replaceChildren(...others.map((each) => row(each, now)));
    list.setAttribute('aria-label', listNames[order]);
    hiddenList.replaceChildren(...lacking.map((each) => row(each, now)));
    removedList.replaceChildren(...removed.map((each) => row(each, now)));
    const counted = `${inFigures(lacking.length)} ${lacking.length === 1 ? 'car' : 'cars'}`;
    hiddenButton.textContent = `${counted} hidden: missing a must-have`;
    hiddenButton.hidden = lacking.length === 0;
    showOrNot(hiddenButton, hiddenList, showHidden);
    removedButton.hidden = removed.length === 0;
    showOrNot(removedButton, removedList, showRemoved);
    start.hidden = !read || models.length > 0;
    // Hidden cars are cars all the same: their button says where they are.
    noCars.hidden = !read || models.length === 0 || kept.length > 0;
    // Before the focus goes back: a box that can't be used can't have it.
    showTicks();
    if (focused) focusCar(focused, pressed ? controlFor(pressed) : 'a');
    else if (
      active?.matches(
        '#show-hidden, #show-removed, #add-first-model, #no-cars a, #clear-ticks, #compare-button',
      ) &&
      active.closest('[hidden], :disabled')
    ) {
      heading.focus();
    }
  }

  /** Removes the car whose button was pressed, or puts it back, says so, and moves the focus on. */
  async function move(event: Event): Promise<void> {
    const button = (event.target as Element).closest('button');
    const pressed = button?.dataset.action;
    if (pressed !== 'remove' && pressed !== 'put-back') return;
    const item = button?.closest<HTMLElement>('.rows > li');
    const car = ranked.find((each) => each.car.id === item?.dataset.id)?.car;
    if (busy || !item || !car) return;
    const removed = pressed === 'remove';
    const from = item.parentElement;
    // Looked up before the list changes: the next car in it, or else the one before.
    const near = (item.nextElementSibling ?? item.previousElementSibling)?.getAttribute('data-id');
    removal.textContent = '';
    busy = true;
    const saved = await send({ type: 'set-removed', id: car.id, removed });
    busy = false;
    if (!saved) {
      sayFailed(removal, "Couldn't save. Nothing was changed.");
      keepFocusInSight(page);
      return;
    }
    // Shown at once. Storage is read again when it says that it has changed.
    for (const each of ranked) if (each.car.id === car.id) each.car.removedByUser = removed;
    showCars();
    removal.textContent = removed
      ? `Removed ${nameOf(car)} from the shortlist.`
      : `Put back ${nameOf(car)}.`;
    if (near && rowOf(near)?.parentElement === from) {
      focusCar(near, controlFor(removed ? 'details' : 'put-back'));
    } else if (removed) removedButton.focus();
    else focusCar(car.id, controlFor('details'));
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

  /** Says since when something went wrong, for as long as it holds. */
  function showTroubles(trouble: Awaited<ReturnType<typeof readShortlist>>['trouble']): void {
    const { unreadableSince, savingSince, labelsSince } = trouble;
    tell(
      unreadable,
      unreadableSince === null
        ? ''
        : `Some cars on Sytner couldn't be read since ${dateOf(unreadableSince)}. The site may have changed.`,
    );
    tell(
      unsaved,
      savingSince === null ? '' : `Couldn't save new cars since ${dateOf(savingSince)}`,
    );
    tell(
      unlabelled,
      labelsSince === null ? '' : `Couldn't work out labels for cars since ${dateOf(labelsSince)}`,
    );
  }

  async function refresh(): Promise<void> {
    const mine = ++latest;
    try {
      const stored = await readShortlist();
      if (mine !== latest) return;
      // The troubles first: what is wrong with the labels may stop the ranking too.
      showTroubles(stored.trouble);
      now = Date.now();
      const all = Object.values(stored.cars);
      const shown = all.filter((car) => isShown(car, now));
      models = stored.models;
      ranked = rankCars(shown, models, all, stored.settings, now);
      // Of all models: a row stays open while the list is narrowed to another one.
      leaveOutGone(ranked);
      const first = !read;
      read = true;
      showModels();
      showCars();
      status.textContent = '';
      const pressed = page.activeElement === tryAgain;
      tryAgain.hidden = true;
      if (first) place.putBack();
      // After Try again the heading comes into sight, wherever the list was.
      if (pressed) heading.focus();
    } catch {
      if (mine === latest) {
        // First, so that the screen that says so is the one in sight.
        comparison.unreadable();
        status.textContent = "Your cars couldn't be read.";
        tryAgain.hidden = false;
      }
    }
  }

  tryAgain.addEventListener('click', () => {
    // Emptied, so that a screen reader hears it again if it still can't be read.
    status.textContent = '';
    void refresh();
  });
  // Setup is opened as its button in the header opens it.
  find(page, '#add-first-model').addEventListener('click', () => {
    find<HTMLButtonElement>(page, 'header button[data-screen="setup"]').click();
  });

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
    showOrNot(hiddenButton, hiddenList, showHidden);
  });
  removedButton.addEventListener('click', () => {
    showRemoved = !showRemoved;
    keep({ showRemoved });
    showOrNot(removedButton, removedList, showRemoved);
  });
  for (const each of [list, hiddenList, removedList]) {
    each.addEventListener('click', (event) => void move(event));
  }
  clearTicks.addEventListener('click', () => {
    // The button goes with the ticks, so the focus goes to the first car in sight that had one.
    const first = page.querySelector<HTMLInputElement>('.rows:not([hidden]) input:checked');
    ticked.clear();
    keep({ ticked: [] });
    showTicks();
    (first ?? heading).focus();
  });

  // Such as a car that is seen while browsing, or a number that is saved in Setup.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.cars || changes.models || changes.settings || changes.readTrouble) void refresh();
  });

  await refresh();
}
