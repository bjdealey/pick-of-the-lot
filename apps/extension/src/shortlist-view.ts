import {
  matchModel,
  rankCars,
  reasonsFor,
  seenLately,
  type Car,
  type Ranked,
  type SavedModel,
} from '@pick-of-the-lot/shared';
import { find, maker, send } from './page.ts';
import { readShortlist } from './stored.ts';

/** A car page's address is this and its id, which the reading of storage has checked. */
const carPages = 'https://www.sytner.co.uk/vehicle-details/';

const inFigures = (n: number) => n.toLocaleString('en-GB');

const dateOf = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const dayMs = 24 * 60 * 60 * 1000;

const nameOf = ({ make, model, variant }: Car) => [make, model, variant].filter(Boolean).join(' ');

/** After this many days without being seen, a car may well have been sold. */
const maySoldAfterDays = 7;

/** The note for a car that may be sold, or false for one that was seen not long ago. */
function unseenNote(car: Car, now: number): string | false {
  const days = Math.floor((now - car.lastSeenAt) / dayMs);
  return days >= maySoldAfterDays && `Not seen for ${days} days, may be sold`;
}

/** Puts the text in the paragraph, which is hidden without one. */
function tell(paragraph: HTMLElement, text: string): void {
  // Left alone when it says the same, so that a screen reader doesn't read it out again.
  if (paragraph.textContent !== text) paragraph.textContent = text;
  paragraph.hidden = text === '';
}

/**
 * Whether a stored car belongs on the page: in the list, or with those that the user removed. One that doesn't may
 * still be compared with on price.
 */
const isShown = (car: Car, now: number) => car.goneAt === null && seenLately(car.lastSeenAt, now);

const factsOf = (car: Car): [string, string][] => [
  ['Year', car.year === null ? 'Not listed' : String(car.year)],
  ['Mileage', car.mileage === null ? 'Not listed' : `${inFigures(car.mileage)} miles`],
  ['Price', `£${inFigures(car.price)}`],
  ['Dealer', car.dealer || 'Not listed'],
  ['Last seen', dateOf(car.lastSeenAt)],
];

/** Fills the shortlist page in from what is stored, and keeps it so. */
export async function setUp(page: Document): Promise<void> {
  const list = find<HTMLOListElement>(page, '#cars');
  const hiddenButton = find<HTMLButtonElement>(page, '#show-hidden');
  const hiddenList = find<HTMLOListElement>(page, '#hidden-cars');
  const removedButton = find<HTMLButtonElement>(page, '#show-removed');
  const removedList = find<HTMLOListElement>(page, '#removed-cars');
  const removal = find(page, '#removal');
  const filter = find<HTMLSelectElement>(page, '#model');
  const status = find(page, '#status');
  const settingsButton = find<HTMLButtonElement>(page, '#open-settings');
  const addModelButton = find<HTMLButtonElement>(page, '#add-model');
  const noModels = find<HTMLElement>(page, '#no-models');
  const noCars = find<HTMLElement>(page, '#no-cars');
  const unreadable = find<HTMLElement>(page, '#unreadable');
  const unsaved = find<HTMLElement>(page, '#unsaved');
  const unlabelled = find<HTMLElement>(page, '#unlabelled');

  let models: SavedModel[] = [];
  let ranked: Ranked[] = [];
  /** The number of the newest read. An older one that ends after it is out of date. */
  let latest = 0;
  /** Whether a car is being removed or put back. */
  let busy = false;

  const { action } = maker(page);

  /** Everything is put in as text: much of it comes from Sytner's pages. */
  function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, text = '', name = '') {
    const made = page.createElement(tag);
    made.textContent = text;
    if (name) made.className = name;
    return made;
  }

  function item({ car, judgement }: Ranked): HTMLLIElement {
    const heading = element('h2');
    heading.id = `car-${car.id}`;
    const name = nameOf(car);
    const link = element('a', name);
    link.href = `${carPages}${car.id}`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    heading.append(link);

    const facts = element('dl');
    for (const [term, fact] of factsOf(car)) {
      const pair = element('div');
      pair.append(element('dt', `${term}:`), ' ', element('dd', fact));
      facts.append(pair);
    }

    const missing = judgement.mustHaves
      .filter(({ state }) => state === 'missing')
      .map(({ name }) => name);
    const notes = [
      missing.length > 0 && `Missing: ${missing.join(', ')}`,
      car.exDemo && 'Ex-demonstrator',
      car.reserved && 'Reserved',
      unseenNote(car, Date.now()),
    ];
    const reasons = element('ul');
    reasons.setAttribute('aria-label', 'Reasons');
    reasons.append(...reasonsFor(judgement).map((reason) => element('li', reason)));

    const button = car.removedByUser
      ? action('put-back', 'Put back', `Put back ${name}`)
      : action('remove', 'Remove', `Remove ${name}`);

    const article = element('article');
    article.setAttribute('aria-labelledby', heading.id);
    article.append(
      heading,
      element('p', `Score: ${Math.round(judgement.score)} out of 100`, 'score'),
      ...notes.flatMap((note) => (note ? [element('p', note, 'note')] : [])),
      facts,
      reasons,
      button,
    );

    const row = element('li');
    row.dataset.id = car.id;
    row.append(article);
    return row;
  }

  /** Whether the user has asked to see a button's list. The button keeps it, and tells a screen reader. */
  const isOpen = (button: HTMLButtonElement) => button.getAttribute('aria-expanded') === 'true';

  const rowOf = (id: string) => page.querySelector(`li[data-id="${id}"]`);

  /** Focuses a car's link or button. In a list that is shut it can't: the button that opens the list gets it. */
  function focusCar(id: string, selector: 'a' | 'button'): void {
    const row = rowOf(id);
    const shut = row?.closest('ol[hidden]');
    if (shut) (shut === hiddenList ? hiddenButton : removedButton).focus();
    else row?.querySelector<HTMLElement>(selector)?.focus();
  }

  function showCars(): void {
    // The lists are made again, so the focus goes back to the same car, and to its link or its button.
    const focused = page.activeElement?.closest('li[data-id]')?.getAttribute('data-id');
    const onButton = page.activeElement?.matches('button') ?? false;
    const chosen = filter.value;
    const shown = chosen
      ? ranked.filter(({ car }) => matchModel(car, models)?.id === chosen)
      : ranked;
    const removed = shown.filter(({ car }) => car.removedByUser);
    const kept = shown.filter(({ car }) => !car.removedByUser);
    const hidden = kept.filter(({ judgement }) => judgement.hidden);
    list.replaceChildren(...kept.filter(({ judgement }) => !judgement.hidden).map(item));
    hiddenList.replaceChildren(...hidden.map(item));
    removedList.replaceChildren(...removed.map(item));
    noModels.hidden = models.length > 0;
    noCars.hidden = models.length === 0 || kept.length > 0;

    const counted = `${inFigures(hidden.length)} ${hidden.length === 1 ? 'car' : 'cars'}`;
    hiddenButton.textContent = `${counted} hidden: missing a must-have`;
    hiddenButton.hidden = hidden.length === 0;
    hiddenList.hidden = hidden.length === 0 || !isOpen(hiddenButton);
    removedButton.hidden = removed.length === 0;
    removedList.hidden = removed.length === 0 || !isOpen(removedButton);

    if (focused) focusCar(focused, onButton ? 'button' : 'a');
  }

  /** Removes the car whose button was pressed, or puts it back, and moves the focus on. */
  async function move(event: Event): Promise<void> {
    const button = (event.target as Element).closest('button');
    const row = button?.closest('li');
    const car = ranked.find((each) => each.car.id === row?.dataset.id)?.car;
    if (busy || !button || !row || !car) return;
    const removed = button.dataset.action === 'remove';
    const from = row.parentElement;
    // Looked up before the list changes: the next car in it, or else the one before.
    const near = (row.nextElementSibling ?? row.previousElementSibling)?.getAttribute('data-id');
    removal.textContent = '';
    busy = true;
    const saved = await send({ type: 'set-removed', id: car.id, removed });
    busy = false;
    if (!saved) {
      removal.textContent = "Couldn't save. Nothing was changed.";
      return;
    }
    // Shown at once. Storage is read again when it says that it has changed.
    for (const each of ranked) if (each.car.id === car.id) each.car.removedByUser = removed;
    showCars();
    removal.textContent = removed
      ? `Removed ${nameOf(car)} from the shortlist.`
      : `Put back ${nameOf(car)}.`;
    if (near && rowOf(near)?.parentElement === from) focusCar(near, 'button');
    else if (removed) removedButton.focus();
    else focusCar(car.id, 'button');
  }

  /** The saved models to choose from. The choice stays, unless its model has gone. */
  function showModels(): void {
    const chosen = filter.value;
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
      options.length === filter.options.length &&
      options.every((option, i) => option.isEqualNode(filter.options[i] ?? null));
    if (same) return;
    filter.replaceChildren(...options);
    filter.value = models.some((model) => model.id === chosen) ? chosen : '';
  }

  async function refresh(): Promise<void> {
    const mine = ++latest;
    try {
      const stored = await readShortlist();
      if (mine !== latest) return;
      // The troubles first: what is wrong with the labels may stop the ranking too.
      const { unreadableSince, savingSince, labelsSince } = stored.trouble;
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
        labelsSince === null
          ? ''
          : `Couldn't work out labels for cars since ${dateOf(labelsSince)}`,
      );
      const now = Date.now();
      const all = Object.values(stored.cars);
      const onPage = all.filter((car) => isShown(car, now));
      models = stored.models;
      ranked = rankCars(onPage, models, all, stored.settings, now);
    } catch {
      if (mine === latest) {
        status.textContent = "Your cars couldn't be read. Reload this page to try again.";
      }
      return;
    }
    status.textContent = '';
    showModels();
    showCars();
  }

  const openSettings = () => {
    chrome.runtime.openOptionsPage().catch(() => {
      status.textContent = "Settings couldn't be opened.";
    });
  };
  settingsButton.addEventListener('click', openSettings);
  addModelButton.addEventListener('click', openSettings);
  filter.addEventListener('change', showCars);
  for (const [button, its] of [
    [hiddenButton, hiddenList],
    [removedButton, removedList],
  ] as const) {
    button.addEventListener('click', () => {
      const show = !isOpen(button);
      button.setAttribute('aria-expanded', String(show));
      its.hidden = !show;
    });
  }
  for (const each of [list, hiddenList, removedList]) {
    each.addEventListener('click', (event) => void move(event));
  }
  // Such as a car that is seen while browsing, or a model that is changed in Settings.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.cars || changes.models || changes.settings || changes.readTrouble) void refresh();
  });

  await refresh();
}
