import {
  matchModel,
  rankCars,
  reasonsFor,
  seenLately,
  type Car,
  type Ranked,
  type SavedModel,
} from '@pick-of-the-lot/shared';
import { find } from './page.ts';
import { readShortlist } from './stored.ts';

/** A car page's address is this and its id, which the reading of storage has checked. */
const carPages = 'https://www.sytner.co.uk/vehicle-details/';

const inFigures = (n: number) => n.toLocaleString('en-GB');

const dateOf = (at: number) =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

const dayMs = 24 * 60 * 60 * 1000;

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

/** Whether a stored car belongs on the list. One that doesn't may still be compared with on price. */
const isListed = (car: Car, now: number) =>
  car.goneAt === null && !car.removedByUser && seenLately(car.lastSeenAt, now);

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
  const filter = find<HTMLSelectElement>(page, '#model');
  const status = find(page, '#status');
  const settingsButton = find<HTMLButtonElement>(page, '#open-settings');
  const addModelButton = find<HTMLButtonElement>(page, '#add-model');
  const noModels = find<HTMLElement>(page, '#no-models');
  const noCars = find<HTMLElement>(page, '#no-cars');
  const unreadable = find<HTMLElement>(page, '#unreadable');
  const unsaved = find<HTMLElement>(page, '#unsaved');

  let models: SavedModel[] = [];
  let ranked: Ranked[] = [];
  /** The number of the newest read. An older one that ends after it is out of date. */
  let latest = 0;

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
    const link = element('a', [car.make, car.model, car.variant].filter(Boolean).join(' '));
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

    const article = element('article');
    article.setAttribute('aria-labelledby', heading.id);
    article.append(
      heading,
      element('p', `Score: ${Math.round(judgement.score)} out of 100`, 'score'),
      ...notes.flatMap((note) => (note ? [element('p', note, 'note')] : [])),
      facts,
      reasons,
    );

    const row = element('li');
    row.dataset.id = car.id;
    row.append(article);
    return row;
  }

  /** Whether the user has asked to see the hidden cars. The button keeps it, and tells a screen reader. */
  const wantsHidden = () => hiddenButton.getAttribute('aria-expanded') === 'true';

  function showCars(): void {
    // The lists are made again, so the focus goes back to the same car.
    const focused = page.activeElement?.closest('li[data-id]')?.getAttribute('data-id');
    const chosen = filter.value;
    const shown = chosen
      ? ranked.filter(({ car }) => matchModel(car, models)?.id === chosen)
      : ranked;
    const hidden = shown.filter(({ judgement }) => judgement.hidden);
    list.replaceChildren(...shown.filter(({ judgement }) => !judgement.hidden).map(item));
    hiddenList.replaceChildren(...hidden.map(item));
    noModels.hidden = models.length > 0;
    noCars.hidden = models.length === 0 || shown.length > 0;

    const counted = `${inFigures(hidden.length)} ${hidden.length === 1 ? 'car' : 'cars'}`;
    hiddenButton.textContent = `${counted} hidden: missing a must-have`;
    hiddenButton.hidden = hidden.length === 0;
    hiddenList.hidden = hidden.length === 0 || !wantsHidden();

    if (!focused) return;
    const link = page.querySelector<HTMLAnchorElement>(`li[data-id="${focused}"] a`);
    // A car that is now hidden, and not shown, can't have the focus: the button that shows it can.
    if (link?.closest('[hidden]')) hiddenButton.focus();
    else link?.focus();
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
      const now = Date.now();
      const all = Object.values(stored.cars);
      const listed = all.filter((car) => isListed(car, now));
      models = stored.models;
      ranked = rankCars(listed, models, all, stored.settings, now);
      const { unreadableSince, savingSince } = stored.trouble;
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
  hiddenButton.addEventListener('click', () => {
    const show = !wantsHidden();
    hiddenButton.setAttribute('aria-expanded', String(show));
    hiddenList.hidden = !show;
  });
  // Such as a car that is seen while browsing, or a model that is changed in Settings.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.cars || changes.models || changes.settings || changes.readTrouble) void refresh();
  });

  await refresh();
}
