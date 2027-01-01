// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { rankCars, type Car, type SavedModel } from '@pick-of-the-lot/shared';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { openPopup } from './popup-screens.ts';
import { setUp as setUpRows } from './popup-shortlist.ts';

// The real one, which a test can make fail as a fault in it would.
vi.mock('@pick-of-the-lot/shared', async (original) => {
  const real = await original<typeof import('@pick-of-the-lot/shared')>();
  return { ...real, rankCars: vi.fn(real.rankCars) };
});

/** What is in storage. The popup only reads it. */
let stored: Record<string, unknown> = {};
const get = vi.fn();
/** What the popup keeps of where it was left, until the browser closes. */
let kept: Record<string, unknown> = {};
const keptWrite = vi.fn();
const openOptionsPage = vi.fn();
const sendMessage = vi.fn();
let changed: (changes: Record<string, unknown>, area: string) => void;

const bodyOf = (html: string) => new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
const popupHtml = readFileSync(join(import.meta.dirname, 'popup.html'), 'utf8');

const now = Date.parse('2026-12-31T12:00:00Z');
const day = 24 * 60 * 60 * 1000;

beforeEach(async () => {
  vi.resetAllMocks();
  // jsdom lays nothing out, so it has no way to scroll to anything.
  Element.prototype.scrollIntoView = () => {};
  // The reset takes the real one away too.
  const real =
    await vi.importActual<typeof import('@pick-of-the-lot/shared')>('@pick-of-the-lot/shared');
  vi.mocked(rankCars).mockImplementation(real.rankCars);
  vi.useFakeTimers({ toFake: ['Date'], now });
  stored = {};
  get.mockImplementation(async () => structuredClone(stored));
  kept = {};
  keptWrite.mockImplementation(async (items: Record<string, unknown>) => {
    Object.assign(kept, structuredClone(items));
  });
  openOptionsPage.mockResolvedValue(undefined);
  sendMessage.mockResolvedValue({ ok: true, value: null });
  vi.stubGlobal('chrome', {
    storage: {
      local: { get },
      session: { get: async () => structuredClone(kept), set: keptWrite },
      onChanged: { addListener: (listener: typeof changed) => (changed = listener) },
    },
    runtime: { openOptionsPage, sendMessage },
  });
  document.body.innerHTML = bodyOf(popupHtml);
});

afterEach(() => {
  vi.useRealTimers();
});

const x5: SavedModel = { id: 'one', make: 'BMW', model: 'X5', mustHaves: [] };
const a4: SavedModel = { id: 'two', make: 'Audi', model: 'A4', mustHaves: [] };

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function car(n: number, facts: Partial<Car> = {}): Car {
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: 2024,
    mileage: 10_000,
    price: 40_000,
    priceExcludesVat: false,
    registeredOn: null,
    dealer: 'Sytner Leicester',
    exDemo: false,
    reserved: false,
    options: null,
    firstSeenAt: now,
    lastSeenAt: now,
    readAt: null,
    goneAt: null,
    removedByUser: false,
    ...facts,
  };
}

function store(cars: Car[], models: SavedModel[] = [x5, a4]): void {
  stored = { models, cars: Object.fromEntries(cars.map((each) => [each.id, each])) };
}

const byId = <Found extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as Found;
const articles = () => [...byId('cars').querySelectorAll('article')];
const titles = () => articles().map((each) => each.querySelector('h2, h3')?.textContent);
const links = () => [...byId('cars').querySelectorAll('a')];
const status = () => byId('status').textContent;
const texts = (within: Element, selector: string) =>
  [...within.querySelectorAll(selector)].map((each) => each.textContent);
const reasons = (article: Element) => texts(article, 'ul[aria-label="Reasons"] li');
const score = (article: Element) => article.querySelector('.score')?.textContent;

/** Opens the popup as it was left, and fills in its Shortlist, in place of the old page. */
async function openShortlist(): Promise<void> {
  document.body.innerHTML = bodyOf(popupHtml);
  await setUpRows(document, await openPopup(document));
}

/** The button that opens a row of the popup for all that is known of its car. */
const detailsButton = (article: Element) =>
  article.querySelector<HTMLButtonElement>('button[data-action="details"]')!;

/** Opens the row of each of these articles. */
const openRows = (...rows: Element[]) => rows.forEach((row) => detailsButton(row).click());

/** What an open row says of each must-have, and of when the car was last seen. */
const mustHaveLines = (article: Element) => texts(article, 'ul[aria-label="Must-haves"] li');
const lastSeen = (article: Element) => article.querySelector('.last-seen')?.textContent;

/** What a row of the popup says, by what it's about. */
function says(article: Element) {
  const of = (name: string) => article.querySelector(`.${name}`)?.textContent;
  return {
    score: of('score'),
    year: of('year'),
    dealer: of('dealer'),
    price: of('price'),
    priceVerdict: of('price-verdict'),
    mileage: of('mileage'),
    mileageVerdict: of('mileage-verdict'),
    mustHaves: of('must-haves'),
  };
}

/** The tone that each verdict of a row has the look of, and whether it has a mark before its words. */
const looks = (article: Element) =>
  ['score', 'price-verdict', 'mileage-verdict', 'must-haves'].map((name) => {
    const verdict = article.querySelector<HTMLElement>(`.${name}`)!;
    const mark = verdict.firstElementChild?.matches('svg[aria-hidden="true"]') ?? false;
    return [verdict.dataset.tone, mark];
  });

function pick(select: HTMLSelectElement, value: string): void {
  select.value = value;
  select.dispatchEvent(new Event('change'));
}

/** The popup's two choices: the order of the rows, and the model that they're narrowed to. */
const popupFilter = () => byId<HTMLSelectElement>('shortlist-model');
const sortBy = () => byId<HTMLSelectElement>('order');
const chooseModel = (value: string) => pick(popupFilter(), value);
const chooseOrder = (value: string) => pick(sortBy(), value);

test("shows each car's facts, rounded score and verdicts", async () => {
  // Registered 2024-09-30 with 42,909 miles: the spec's worked example.
  store([
    car(1, {
      variant: 'xDrive30d M Sport 5dr Auto',
      mileage: 42_909,
      price: 39_950,
      registeredOn: '2024-09-30',
      lastSeenAt: now - 2 * day,
    }),
  ]);
  await openShortlist();

  const [shown] = articles();
  expect(titles()).toEqual(['BMW X5 ESTATE xDrive30d M Sport 5dr Auto']);
  expect(says(shown!)).toEqual({
    score: 'Score 54 out of 100',
    year: '2024',
    dealer: 'Sytner Leicester',
    price: '£39,950',
    priceVerdict: 'Not compared',
    mileage: '42,909 miles',
    mileageVerdict: 'Heavy miles',
    mustHaves: 'Must-haves: None set',
  });
  // The score has its number alone in sight, and the words around it are for a screen reader.
  expect(texts(shown!, '.score .visually-hidden')).toEqual(['Score ', ' out of 100']);
  expect(looks(shown!)).toEqual([
    ['bad', true],
    ['neutral', false],
    ['bad', true],
    ['neutral', false],
  ]);

  openRows(shown!);
  expect(reasons(shown!)).toEqual([
    'About 19,000 miles a year: heavy',
    'Too few similar cars to compare (0 seen)',
  ]);
  expect(mustHaveLines(shown!)).toEqual([]);
  expect(lastSeen(shown!)).toBe('Last seen: 29 December 2026');
});

test("says what isn't listed, and what can't be judged", async () => {
  const wanting = { ...x5, mustHaves: [{ name: 'Tow bar', wordings: ['Tow bar'] }] };
  store([car(1, { variant: '', year: null, mileage: null, dealer: '' })], [wanting]);
  await openShortlist();

  const [shown] = articles();
  expect(titles()).toEqual(['BMW X5 ESTATE']);
  expect(says(shown!)).toMatchObject({
    year: 'Year not listed',
    mileage: 'Mileage not listed',
    dealer: 'Dealer not listed',
  });
  expect(says(shown!).score).toBe('Score 85 out of 100');
  expect(says(shown!)).toMatchObject({
    priceVerdict: 'Not compared',
    mileageVerdict: 'Not judged',
    mustHaves: 'Must-haves: Options not read',
  });
  expect(looks(shown!)).toEqual([
    ['good', true],
    ['neutral', false],
    ['neutral', false],
    ['caution', true],
  ]);

  openRows(shown!);
  expect(reasons(shown!)).toEqual([
    'Mileage not listed',
    "Can't be compared without its mileage and age",
  ]);
  expect(shown!.querySelector('.unread')?.textContent).toBe(
    'Options not read yet. Open the car to check.',
  );
  expect(mustHaveLines(shown!)).toEqual(['Not read yet: Tow bar']);
});

test('lists the cars of all saved models, best first', async () => {
  store([
    car(1, { mileage: 60_000 }),
    car(2, { make: 'Audi', model: 'A4 SALOON', price: 30_000 }),
    car(3),
    car(4, { make: 'Ford', model: 'PUMA' }),
  ]);
  await openShortlist();

  // 2 and 3 score the same, so the cheaper one is first. No saved model matches 4.
  expect(titles()).toEqual(['Audi A4 SALOON Car 2', 'BMW X5 ESTATE Car 3', 'BMW X5 ESTATE Car 1']);
});

test("doesn't list gone cars, removed cars or those unseen for 30 days", async () => {
  store([
    car(1, { goneAt: now }),
    car(2, { removedByUser: true }),
    car(3, { lastSeenAt: now - 30 * day }),
    car(4, { lastSeenAt: now - 31 * day }),
    car(5, { lastSeenAt: now - 30 * day + 1 }),
  ]);
  await openShortlist();

  expect(titles()).toEqual(['BMW X5 ESTATE Car 5']);
});

test('compares the price with stored cars that are not listed, such as removed ones', async () => {
  const removed = [2, 3, 4, 5, 6].map((n) => car(n, { variant: 'Car 1', removedByUser: true }));
  store([car(1), ...removed]);
  await openShortlist();

  expect(says(articles()[0]!).priceVerdict).toBe('Fair price');
  openRows(articles()[0]!);
  expect(reasons(articles()[0]!)).toContain('Priced like 5 similar cars');
});

test('narrows the list to one model, and back to all', async () => {
  store([car(1), car(2, { make: 'Audi', model: 'A4' })]);
  await openShortlist();
  expect(texts(popupFilter(), 'option')).toEqual(['All models', 'BMW X5', 'Audi A4']);
  expect(titles()).toHaveLength(2);

  chooseModel('two');
  expect(titles()).toEqual(['Audi A4 Car 2']);
  chooseModel('one');
  expect(titles()).toEqual(['BMW X5 ESTATE Car 1']);
  chooseModel('');
  expect(titles()).toHaveLength(2);
});

test('gives a car to the longest model that it matches', async () => {
  const x5m = { ...x5, id: 'three', model: 'X5 M' };
  store([car(1), car(2, { model: 'X5 M ESTATE' })], [x5, x5m]);
  await openShortlist();

  chooseModel('one');
  expect(titles()).toEqual(['BMW X5 ESTATE Car 1']);
  chooseModel('three');
  expect(titles()).toEqual(['BMW X5 M ESTATE Car 2']);
});

/** Three cars that each of the five orders puts differently. */
const unlike = () => [
  car(1, { price: 40_000, mileage: 10_000, registeredOn: '2024-01-10' }),
  car(2, { price: 30_000, mileage: 60_000, registeredOn: '2024-06-01', lastSeenAt: now - day }),
  car(3, { price: 45_000, mileage: 5_000, registeredOn: '2025-03-01', lastSeenAt: now - 2 * day }),
];

const titlesOf = (numbers: number[]) => numbers.map((n) => `BMW X5 ESTATE Car ${n}`);

const listName = () => byId('cars').getAttribute('aria-label');

test('offers the five orders, and starts with the best first', async () => {
  store(unlike());
  await openShortlist();

  expect(texts(sortBy(), 'option')).toEqual([
    'Best first',
    'Lowest price',
    'Lowest mileage',
    'Newest',
    'Last seen',
  ]);
  expect(sortBy().value).toBe('best');
  expect(titles()).toEqual(titlesOf([1, 3, 2]));
});

test.each([
  ['price', [2, 1, 3], 'Cars, lowest price first'],
  ['mileage', [3, 1, 2], 'Cars, lowest mileage first'],
  ['newest', [3, 2, 1], 'Cars, newest first'],
  ['last-seen', [1, 2, 3], 'Cars, last seen first'],
  ['best', [1, 3, 2], 'Cars, best first'],
])('puts the rows in the order %s', async (order, numbers, name) => {
  store(unlike());
  await openShortlist();
  chooseOrder(order === 'best' ? 'price' : 'best');

  chooseOrder(order);
  expect(titles()).toEqual(titlesOf(numbers));
  expect(listName()).toBe(name);
});

test('keeps the cars that lack a must-have apart from the others, each in the chosen order', async () => {
  const wanting = { ...x5, mustHaves: [{ name: 'Tow bar', wordings: ['Tow bar'] }] };
  const lines = Array.from({ length: 15 }, (_, i) => `Option ${i}`);
  store(
    [
      car(1, { price: 40_000 }),
      car(2, { price: 35_000 }),
      car(3, { price: 30_000, options: lines }),
      car(4, { price: 25_000, options: lines }),
    ],
    [wanting],
  );
  await openShortlist();

  hiddenButton().click();
  chooseOrder('price');
  expect(titles()).toEqual(titlesOf([2, 1]));
  expect(hiddenTitles()).toEqual(titlesOf([4, 3]));
});

test('keeps the order and the model, and brings them back as the popup opens', async () => {
  store([car(1), car(2, { price: 30_000 }), car(3, { make: 'Audi', model: 'A4' })]);
  await openShortlist();
  chooseOrder('price');
  chooseModel('one');
  expect(kept.popupView).toMatchObject({ order: 'price', modelId: 'one' });

  await openShortlist();

  expect(sortBy().value).toBe('price');
  expect(popupFilter().value).toBe('one');
  expect(titles()).toEqual(titlesOf([2, 1]));

  chooseModel('');
  expect(kept.popupView).toMatchObject({ modelId: null });
});

test('falls back to all models when the chosen one has gone since, without a message', async () => {
  store([car(1), car(2, { make: 'Audi', model: 'A4' })]);
  await openShortlist();
  chooseModel('one');

  store([car(2, { make: 'Audi', model: 'A4' })], [a4]);
  await openShortlist();

  expect(popupFilter().value).toBe('');
  expect(titles()).toEqual(['Audi A4 Car 2']);
  expect(kept.popupView).toMatchObject({ modelId: null });
  expect(status()).toBe('');
});

test("doesn't forget the chosen model when the models can't be read", async () => {
  store([car(1)]);
  await openShortlist();
  chooseModel('one');

  get.mockRejectedValue(new Error('broken'));
  await openShortlist();

  expect(kept.popupView).toMatchObject({ modelId: 'one' });
});

test("keeps another model's rows open while the list is narrowed", async () => {
  store([car(1), car(2, { make: 'Audi', model: 'A4' })]);
  await openShortlist();
  openRows(...articles());

  chooseModel('two');
  chooseModel('');

  expect(expanded()).toEqual(['true', 'true']);
  expect(kept.popupView).toMatchObject({ openCars: [idOf(1), idOf(2)] });
});

test('forgets no open car when the order is chosen before the cars are read', async () => {
  kept = { popupView: { openCars: [idOf(1)] } };
  get.mockReturnValue(new Promise(() => {}));
  document.body.innerHTML = bodyOf(popupHtml);
  void setUpRows(document, await openPopup(document));

  chooseOrder('price');

  expect(kept.popupView).toMatchObject({ order: 'price', openCars: [idOf(1)] });
});

test('opens a car page in a new tab, at an address built from the id', async () => {
  store([car(1)]);
  await openShortlist();

  const [link] = links();
  expect(link?.getAttribute('href')).toBe(`https://www.sytner.co.uk/vehicle-details/${idOf(1)}`);
  expect(link?.target).toBe('_blank');
  expect(link?.rel).toBe('noopener noreferrer');
});

test("doesn't list an entry whose id isn't a checked one", async () => {
  store([]);
  stored.cars = { '../account': { ...car(1), id: '../account' } };
  await openShortlist();

  expect(titles()).toEqual([]);
});

test('puts text from the site in as text, never as markup', async () => {
  const markup = '<img src="https://example.com/x.png" alt="">';
  store([car(1, { variant: markup, dealer: markup })]);
  await openShortlist();

  expect(titles()).toEqual([`BMW X5 ESTATE ${markup}`]);
  expect(says(articles()[0]!).dealer).toBe(markup);
  expect(byId('cars').querySelector('img')).toBeNull();
});

test('notes an ex-demonstrator and a reserved car, without changing the score', async () => {
  store([car(1), car(2, { exDemo: true, reserved: true })]);
  await openShortlist();

  const [plain, noted] = articles();
  expect(texts(plain!, '.note')).toEqual([]);
  expect(texts(noted!, '.note')).toEqual(['Ex-demonstrator', 'Reserved']);
  expect(score(noted!)).toBe(score(plain!));
});

test('follows changes in storage, and keeps the chosen model', async () => {
  store([car(1)]);
  await openShortlist();
  chooseModel('one');

  store([car(1), car(2, { mileage: 60_000 }), car(3, { make: 'Audi', model: 'A4' })]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(titles()).toEqual(['BMW X5 ESTATE Car 1', 'BMW X5 ESTATE Car 2']));
  expect(popupFilter().value).toBe('one');

  // The chosen model is removed in Setup.
  store([car(3, { make: 'Audi', model: 'A4' })], [a4]);
  changed({ models: {} }, 'local');
  await vi.waitFor(() => expect(titles()).toEqual(['Audi A4 Car 3']));
  expect(popupFilter().value).toBe('');
  expect(texts(popupFilter(), 'option')).toEqual(['All models', 'Audi A4']);
  expect(kept.popupView).toMatchObject({ modelId: null });
});

test('judges by the mileage numbers as soon as they change', async () => {
  store([car(1, { mileage: 42_909, registeredOn: '2024-09-30' })]);
  await openShortlist();
  expect(says(articles()[0]!).mileageVerdict).toBe('Heavy miles');

  stored.settings = { normalMiles: 20_000, heavyMiles: 30_000 };
  changed({ settings: {} }, 'local');
  await vi.waitFor(() => expect(says(articles()[0]!).mileageVerdict).toBe('Normal miles'));
});

test("doesn't read again for a change that it doesn't show", async () => {
  await openShortlist();
  get.mockClear();

  changed({ seenModels: {} }, 'local');
  changed({ cars: {} }, 'sync');
  expect(get).not.toHaveBeenCalled();
});

test('keeps the focus on a car when the list is made again', async () => {
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  links()[1]?.focus();

  store([car(1), car(2, { mileage: 60_000, dealer: 'Sytner Nottingham' })]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(says(articles()[1]!).dealer).toBe('Sytner Nottingham'));
  expect(document.activeElement).toBe(links()[1]);
});

test('keeps the focus on the same car when it moves in the list', async () => {
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  links()[1]?.focus();

  store([car(1, { mileage: 60_000 }), car(2)]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(titles()).toEqual(['BMW X5 ESTATE Car 2', 'BMW X5 ESTATE Car 1']));
  expect(document.activeElement).toBe(links()[0]);
});

test("moves the focus to the screen's heading when the focused car goes", async () => {
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  links()[0]?.focus();

  store([car(1, { goneAt: now }), car(2, { mileage: 60_000 })]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(titles()).toEqual(['BMW X5 ESTATE Car 2']));
  expect(document.activeElement).toBe(byId('shortlist-heading'));
});

test('follows changes in the cars and the models without a reload', async () => {
  store([]);
  await openShortlist();
  expect(titles()).toEqual([]);

  store([car(1), car(2, { make: 'Audi', model: 'A4' })]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(titles()).toHaveLength(2));

  store([car(1), car(2, { make: 'Audi', model: 'A4' })], [a4]);
  changed({ models: {} }, 'local');
  await vi.waitFor(() => expect(titles()).toEqual(['Audi A4 Car 2']));
});

test('lists a car that lacks a must-have with no score and what it lacks', async () => {
  const wanting = { ...x5, mustHaves: [{ name: '<b>Tow bar</b>', wordings: ['Tow bar'] }] };
  const lines = Array.from({ length: 15 }, (_, i) => `Option ${i}`);
  // Alone, the cheaper of the two would be first.
  store([car(1, { options: lines, price: 30_000 }), car(2, { mileage: 60_000 })], [wanting]);
  await openShortlist();
  hiddenButton().click();

  expect(titles()).toEqual(['BMW X5 ESTATE Car 2']);
  expect(hiddenTitles()).toEqual(['BMW X5 ESTATE Car 1']);
  const [lacking] = hiddenArticles();
  expect(says(lacking!)).toMatchObject({
    score: 'No score',
    mustHaves: 'Must-haves: Missing: <b>Tow bar</b>',
  });
  expect(looks(lacking!).at(0)).toEqual(['neutral', false]);
  expect(looks(lacking!).at(-1)).toEqual(['bad', true]);
  expect(hiddenList().querySelector('b')).toBeNull();
});

const tryAgain = () => byId<HTMLButtonElement>('try-again');
const setupButton = () =>
  document.querySelector<HTMLButtonElement>('header button[data-screen="setup"]')!;
const cantRead = "Your cars couldn't be read.";

test("says in the popup when the cars can't be read, until they can be", async () => {
  get.mockRejectedValue(new Error('broken'));
  await openShortlist();
  expect(status()).toBe(cantRead);
  expect(tryAgain().hidden).toBe(false);
  expect(tryAgain().textContent).toBe('Try again');
  expect(tryAgain().type).toBe('button');

  get.mockImplementation(async () => structuredClone(stored));
  store([car(1)]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(titles()).toEqual(['BMW X5 ESTATE Car 1']));
  expect(status()).toBe('');
  expect(tryAgain().hidden).toBe(true);
});

test('has a Setup button in its header that opens Setup', async () => {
  await openShortlist();
  expect(tryAgain().hidden).toBe(true);
  setupButton().click();

  expect(shown('setup')).toBe(true);
  expect(shown('shortlist')).toBe(false);
  expect(openOptionsPage).not.toHaveBeenCalled();
});

test("says when the cars can't be read, and still opens Setup", async () => {
  get.mockRejectedValue(new Error('broken'));
  await openShortlist();

  expect(status()).toBe(cantRead);
  // Nothing is known of what is saved, so nothing is said of it.
  expect(shown('start')).toBe(false);
  expect(shown('no-cars')).toBe(false);
  setupButton().click();
  expect(shown('setup')).toBe(true);
});

test('tries again at a press of the button, and says so while it still fails', async () => {
  get.mockRejectedValue(new Error('broken'));
  await openShortlist();
  get.mockClear();

  tryAgain().focus();
  tryAgain().click();
  // Emptied first, so that a screen reader hears it said again.
  expect(status()).toBe('');
  await vi.waitFor(() => expect(status()).toBe(cantRead));
  expect(get).toHaveBeenCalledOnce();
  expect(tryAgain().hidden).toBe(false);
  expect(document.activeElement).toBe(tryAgain());

  get.mockImplementation(async () => structuredClone(stored));
  store([car(1)]);
  tryAgain().click();
  await vi.waitFor(() => expect(titles()).toEqual(['BMW X5 ESTATE Car 1']));
  expect(status()).toBe('');
  expect(tryAgain().hidden).toBe(true);
  expect(document.activeElement).toBe(byId('shortlist-heading'));
});

test('says nothing of what to do before what is stored has been read', async () => {
  kept = { popupView: { screen: 'shortlist' } };
  get.mockReturnValue(new Promise(() => {}));
  void setUpRows(document, await openPopup(document));

  chooseOrder('price');

  expect(shown('start')).toBe(false);
  expect(shown('no-cars')).toBe(false);
});

test('scrolls back to where the list was once its rows are there, and only then', async () => {
  store([car(1), car(2)]);
  kept = { popupView: { screen: 'shortlist', scroll: 300 } };
  let read = () => {};
  get.mockImplementationOnce(async () => {
    await new Promise<void>((done) => (read = done));
    return structuredClone(stored);
  });
  const opened = await openPopup(document);
  const filled = setUpRows(document, opened);
  const main = document.querySelector('main')!;
  expect(main.scrollTop).toBe(0);

  read();
  await filled;
  expect(titles()).toHaveLength(2);
  expect(main.scrollTop).toBe(300);

  // The rows are made again as a car is seen, and the list stays where the user has it by then.
  main.scrollTop = 50;
  main.dispatchEvent(new Event('scroll'));
  store([car(1), car(2), car(3)]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(titles()).toHaveLength(3));
  expect(main.scrollTop).toBe(50);
});

const wants = (...names: string[]) => names.map((name) => ({ name, wordings: [name] }));
const picky = { ...x5, mustHaves: wants('Panoramic roof', 'Tow bar') };

/** Enough different option lines for a full spec list, with these among them. */
const fullList = (...lines: string[]) => [
  ...lines,
  ...Array.from({ length: 15 - lines.length }, (_, i) => `Option ${i}`),
];

const hiddenButton = () => byId<HTMLButtonElement>('show-hidden');
const hiddenList = () => byId<HTMLOListElement>('hidden-cars');
const hiddenArticles = () => [...hiddenList().querySelectorAll('article')];
const hiddenTitles = () =>
  hiddenArticles().map((each) => each.querySelector('h2, h3')?.textContent);
const hiddenLink = () => hiddenList().querySelector('a')!;

test('hides read cars that lack a must-have, behind a button with their count', async () => {
  store(
    [
      car(1, { options: fullList('Panoramic roof', 'Tow bar') }),
      car(2, { options: fullList('Tow bar') }),
      car(3, { options: fullList() }),
      car(4, { options: fullList() }),
    ],
    [picky],
  );
  await openShortlist();

  expect(titles()).toEqual(['BMW X5 ESTATE Car 1']);
  expect(hiddenButton().hidden).toBe(false);
  expect(hiddenButton().type).toBe('button');
  expect(hiddenButton().textContent).toBe('3 cars hidden: missing a must-have');
  expect(hiddenButton().getAttribute('aria-expanded')).toBe('false');
  expect(hiddenButton().getAttribute('aria-controls')).toBe('hidden-cars');
  expect(hiddenList().getAttribute('aria-label')).toBe('Hidden cars');
  expect(hiddenList().hidden).toBe(true);
});

test('shows the hidden cars, each with what it lacks, and hides them again', async () => {
  store(
    [
      car(1, { options: fullList('Tow bar'), price: 39_000 }),
      car(2, { options: fullList(), price: 40_000 }),
    ],
    [picky],
  );
  await openShortlist();

  hiddenButton().click();
  expect(hiddenButton().getAttribute('aria-expanded')).toBe('true');
  expect(hiddenList().hidden).toBe(false);
  expect(hiddenTitles()).toEqual(['BMW X5 ESTATE Car 1', 'BMW X5 ESTATE Car 2']);
  expect(hiddenArticles().map((each) => says(each).mustHaves)).toEqual([
    'Must-haves: Missing: Panoramic roof',
    'Must-haves: Missing: Panoramic roof +1',
  ]);
  expect(hiddenArticles().map(score)).toEqual(['No score', 'No score']);
  expect(titles()).toEqual([]);

  hiddenButton().click();
  expect(hiddenButton().getAttribute('aria-expanded')).toBe('false');
  expect(hiddenList().hidden).toBe(true);
});

test('never hides a car with a thin list or one that is not read', async () => {
  store([car(1, { options: ['Heated seats'] }), car(2, { options: null, price: 41_000 })], [picky]);
  await openShortlist();

  const [thin, unread] = articles();
  expect(titles()).toEqual(['BMW X5 ESTATE Car 1', 'BMW X5 ESTATE Car 2']);
  expect(hiddenButton().hidden).toBe(true);
  expect(hiddenTitles()).toEqual([]);
  openRows(thin!, unread!);
  expect(mustHaveLines(thin!)).toEqual([
    'Not listed, worth checking: Panoramic roof',
    'Not listed, worth checking: Tow bar',
  ]);
  expect(thin!.querySelector('.unread')).toBeNull();
  expect(unread!.querySelector('.unread')?.textContent).toBe(
    'Options not read yet. Open the car to check.',
  );
  expect(mustHaveLines(unread!)).toEqual(['Not read yet: Panoramic roof', 'Not read yet: Tow bar']);
  expect(articles().map(score)).not.toContain('No score');
});

test('counts the hidden cars of the chosen model, with no button when there are none', async () => {
  const audi = { ...a4, mustHaves: wants('Tow bar') };
  store(
    [
      car(1, { options: fullList() }),
      car(2, { options: fullList() }),
      car(3, { make: 'Audi', model: 'A4', options: fullList() }),
      car(4, { make: 'Audi', model: 'A4', options: fullList('Tow bar') }),
    ],
    [picky, audi],
  );
  await openShortlist();
  expect(hiddenButton().textContent).toBe('3 cars hidden: missing a must-have');
  hiddenButton().click();

  chooseModel('two');
  expect(hiddenButton().textContent).toBe('1 car hidden: missing a must-have');
  expect(hiddenTitles()).toEqual(['Audi A4 Car 3']);
  expect(titles()).toEqual(['Audi A4 Car 4']);

  store([car(4, { make: 'Audi', model: 'A4', options: fullList('Tow bar') })], [picky, audi]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(hiddenButton().hidden).toBe(true));
  expect(hiddenList().hidden).toBe(true);
  expect(hiddenTitles()).toEqual([]);
});

test('keeps whether the hidden cars are shown, and brings that back as the popup opens', async () => {
  store([car(1, { options: fullList() })], [picky]);
  await openShortlist();

  hiddenButton().click();
  expect(kept.popupView).toMatchObject({ showHidden: true });
  await openShortlist();
  expect(hiddenButton().getAttribute('aria-expanded')).toBe('true');
  expect(hiddenList().hidden).toBe(false);
  expect(hiddenTitles()).toEqual(['BMW X5 ESTATE Car 1']);

  hiddenButton().click();
  expect(kept.popupView).toMatchObject({ showHidden: false });
  await openShortlist();
  expect(hiddenButton().getAttribute('aria-expanded')).toBe('false');
  expect(hiddenList().hidden).toBe(true);
});

test('opens a hidden car for its reasons, and keeps it open as the popup opens again', async () => {
  store([car(1, { options: fullList() })], [picky]);
  await openShortlist();
  hiddenButton().click();

  openRows(hiddenArticles()[0]!);
  expect(mustHaveLines(hiddenArticles()[0]!)).toEqual([
    'Missing: Panoramic roof',
    'Missing: Tow bar',
  ]);
  await openShortlist();

  expect(detailsButton(hiddenArticles()[0]!).getAttribute('aria-expanded')).toBe('true');
  expect(kept.popupView).toMatchObject({ openCars: [idOf(1)] });
});

test('keeps the hidden cars shown, and the focus on one, when the list is made again', async () => {
  store([car(1, { options: fullList() })], [picky]);
  await openShortlist();
  hiddenButton().click();
  hiddenLink().focus();

  store([car(1, { options: fullList(), dealer: 'Sytner Nottingham' })], [picky]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(says(hiddenArticles()[0]!).dealer).toBe('Sytner Nottingham'));
  expect(hiddenList().hidden).toBe(false);
  expect(document.activeElement).toBe(hiddenLink());
});

test('moves the focus to the button when the focused car becomes hidden', async () => {
  store([car(1)], [picky]);
  await openShortlist();
  links()[0]?.focus();

  // It is read in another tab.
  store([car(1, { options: fullList() })], [picky]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(hiddenButton().hidden).toBe(false));
  expect(document.activeElement).toBe(hiddenButton());
});

test("moves the focus to the screen's heading when the focused button has no car left to hide", async () => {
  store([car(1, { options: fullList() })], [picky]);
  await openShortlist();
  hiddenButton().focus();

  store([car(1, { options: fullList('Panoramic roof', 'Tow bar') })], [picky]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(hiddenButton().hidden).toBe(true));
  expect(document.activeElement).toBe(byId('shortlist-heading'));
});

const shown = (id: string) => !byId(id).hidden;

test('with no models, says to add one, with a button to Setup', async () => {
  await openShortlist();

  expect(shown('start')).toBe(true);
  expect(byId('start').textContent).toContain('Add a model to start');
  expect(shown('no-cars')).toBe(false);
  const button = byId<HTMLButtonElement>('add-first-model');
  expect(button.textContent).toBe('Add a model');
  expect(button.type).toBe('button');
  button.click();
  expect(shown('setup')).toBe(true);
  expect(document.activeElement).toBe(byId('setup-heading'));
  expect(kept.popupView).toMatchObject({ screen: 'setup' });
});

test("with models and no cars, says how to browse to them, with a link to Sytner's search", async () => {
  store([]);
  await openShortlist();

  expect(shown('no-cars')).toBe(true);
  expect(shown('start')).toBe(false);
  expect(byId('no-cars').textContent).toContain('look through the results');
  const link = byId('no-cars').querySelector('a');
  expect(link?.getAttribute('href')).toBe('https://www.sytner.co.uk/search');
  expect(link?.target).toBe('_blank');
  expect(link?.rel).toBe('noopener noreferrer');
});

test('takes the notice away when a model and then a car arrive', async () => {
  await openShortlist();

  store([]);
  changed({ models: {} }, 'local');
  await vi.waitFor(() => expect(shown('no-cars')).toBe(true));
  expect(shown('start')).toBe(false);

  store([car(1)]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(shown('no-cars')).toBe(false));
});

test('says that the chosen model has no cars, and not that when its cars are only hidden', async () => {
  store([car(1, { options: fullList() })], [picky, a4]);
  await openShortlist();
  expect(shown('no-cars')).toBe(false);

  chooseModel('two');
  expect(shown('no-cars')).toBe(true);
  chooseModel('one');
  expect(shown('no-cars')).toBe(false);
});

test("moves the focus to the screen's heading when the focused notice goes", async () => {
  store([]);
  await openShortlist();
  byId('no-cars').querySelector('a')!.focus();

  store([car(1)]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(shown('no-cars')).toBe(false));
  expect(document.activeElement).toBe(byId('shortlist-heading'));
});

const troubles = () =>
  ['unreadable', 'unsaved', 'unlabelled'].filter(shown).map((id) => byId(id).textContent);

const readMessage = (date: string) =>
  `Some cars on Sytner couldn't be read since ${date}. The site may have changed.`;

test.each([
  ['cards', { cardsSince: now - 2 * day, carPagesSince: null }, '29 December 2026'],
  ['car pages', { cardsSince: null, carPagesSince: now - day }, '30 December 2026'],
  ['both, from the first', { cardsSince: now, carPagesSince: now - 3 * day }, '28 December 2026'],
])("says since when %s couldn't be read", async (_, readTrouble, date) => {
  store([car(1)]);
  stored.readTrouble = readTrouble;
  await openShortlist();

  expect(troubles()).toEqual([readMessage(date)]);
});

test("says since when new cars couldn't be saved, until a save works", async () => {
  store([car(1)]);
  stored.readTrouble = { savingSince: now - 2 * day };
  await openShortlist();
  expect(troubles()).toEqual(["Couldn't save new cars since 29 December 2026"]);

  stored.readTrouble = { savingSince: null };
  changed({ readTrouble: {} }, 'local');
  await vi.waitFor(() => expect(troubles()).toEqual([]));
});

test("says since when labels couldn't be worked out, until they can be", async () => {
  store([car(1)]);
  stored.readTrouble = { labelsSince: now - 2 * day };
  await openShortlist();
  expect(troubles()).toEqual(["Couldn't work out labels for cars since 29 December 2026"]);

  stored.readTrouble = { labelsSince: null };
  changed({ readTrouble: {} }, 'local');
  await vi.waitFor(() => expect(troubles()).toEqual([]));
});

test('still tells of the troubles when the cars cannot be ranked', async () => {
  store([car(1)]);
  stored.readTrouble = { labelsSince: now };
  vi.mocked(rankCars).mockImplementation(() => {
    throw new TypeError('made up');
  });
  await openShortlist();

  expect(troubles()).toEqual(["Couldn't work out labels for cars since 31 December 2026"]);
  expect(status()).toBe(cantRead);
  expect(tryAgain().hidden).toBe(false);
});

test('says nothing of troubles when there are none, or what is stored is broken', async () => {
  store([car(1)]);
  stored.readTrouble = { cardsSince: 'yesterday', carPagesSince: null, savingSince: true };
  await openShortlist();

  expect(troubles()).toEqual([]);
});

test.each([
  [6 * day, []],
  [7 * day - 1, []],
  [7 * day, ['Not seen for 7 days, may be sold']],
  [29 * day + day / 2, ['Not seen for 29 days, may be sold']],
])('notes a car that may be sold, unseen for %i ms', async (unseen, notes) => {
  store([car(1, { lastSeenAt: now - unseen })]);
  await openShortlist();

  expect(texts(articles()[0]!, '.note')).toEqual(notes);
});

const removedButton = () => byId<HTMLButtonElement>('show-removed');
const removedList = () => byId<HTMLOListElement>('removed-cars');
const removedArticles = () => [...removedList().querySelectorAll('article')];
const removedTitles = () =>
  removedArticles().map((each) => each.querySelector('h2, h3')?.textContent);
const done = () => byId('removal').textContent;

/** The popup's Remove is in the open row: opens it when it's closed. */
function removeButton(article: Element | undefined): HTMLButtonElement {
  if (!article!.querySelector('.details')) openRows(article!);
  return article!.querySelector<HTMLButtonElement>('button[data-action="remove"]')!;
}

const putBackButton = (article: Element | undefined) =>
  article!.querySelector<HTMLButtonElement>('button[data-action="put-back"]')!;

/** Answers set-removed as the worker does: it writes, and the popup hears of the change. */
function asWorker(): void {
  sendMessage.mockImplementation(async ({ id, removed }: { id: string; removed: boolean }) => {
    (stored.cars as Record<string, Car>)[id]!.removedByUser = removed;
    changed({ cars: {} }, 'local');
    return { ok: true, value: null };
  });
}

test('has a button on each car that removes it, named after the car', async () => {
  asWorker();
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  // It is in the open row, and not on a closed one.
  expect(byId('cars').querySelector('button[data-action="remove"]')).toBeNull();

  const button = removeButton(articles()[0]);
  expect(button.textContent).toBe('Remove');
  expect(button.getAttribute('aria-label')).toBe('Remove BMW X5 ESTATE Car 1');
  expect(button.type).toBe('button');

  button.click();
  await vi.waitFor(() => expect(titles()).toEqual(titlesOf([2])));
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'set-removed',
    id: idOf(1),
    removed: true,
  });
  await vi.waitFor(() => expect(done()).toBe('Removed BMW X5 ESTATE Car 1 from the shortlist.'));
});

test('takes a removed car off the list at once, before storage is read again', async () => {
  store([car(1)]);
  await openShortlist();
  get.mockClear();

  removeButton(articles()[0]).click();
  await vi.waitFor(() => expect(titles()).toEqual([]));
  expect(get).not.toHaveBeenCalled();
  expect(shown('show-removed')).toBe(true);
  expect(removedTitles()).toEqual(titlesOf([1]));
});

test("lists the removed cars behind 'Show removed cars', with a button to put each back", async () => {
  store([car(1, { removedByUser: true }), car(2), car(3, { removedByUser: true, price: 41_000 })]);
  await openShortlist();

  expect(titles()).toEqual(titlesOf([2]));
  expect(removedButton().hidden).toBe(false);
  expect(removedButton().type).toBe('button');
  expect(removedButton().textContent?.trim()).toBe('Show removed cars');
  expect(removedButton().getAttribute('aria-controls')).toBe('removed-cars');
  expect(removedButton().getAttribute('aria-expanded')).toBe('false');
  expect(removedList().getAttribute('aria-label')).toBe('Removed cars');
  expect(removedList().hidden).toBe(true);

  removedButton().click();
  expect(removedButton().getAttribute('aria-expanded')).toBe('true');
  expect(removedList().hidden).toBe(false);
  expect(removedTitles()).toEqual(titlesOf([1, 3]));
  const button = putBackButton(removedArticles()[0]);
  expect(button.textContent).toBe('Put back');
  expect(button.getAttribute('aria-label')).toBe('Put back BMW X5 ESTATE Car 1');
  // A removed car opens for its reasons, with no Remove.
  openRows(removedArticles()[0]!);
  expect(reasons(removedArticles()[0]!)).toHaveLength(2);
  expect(removedList().querySelector('button[data-action="remove"]')).toBeNull();

  removedButton().click();
  expect(removedList().hidden).toBe(true);
});

test("has no 'Show removed cars' button with none to show, and none for gone or old cars", async () => {
  store([
    car(1),
    car(2, { removedByUser: true, goneAt: now }),
    car(3, { removedByUser: true, lastSeenAt: now - 30 * day }),
  ]);
  await openShortlist();

  expect(removedButton().hidden).toBe(true);
  expect(removedList().hidden).toBe(true);
  expect(removedTitles()).toEqual([]);
});

test('puts a car back where it was', async () => {
  asWorker();
  store([car(1, { removedByUser: true }), car(2, { mileage: 60_000 })]);
  await openShortlist();
  removedButton().click();

  putBackButton(removedArticles()[0]).click();
  await vi.waitFor(() => expect(titles()).toEqual(titlesOf([1, 2])));
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'set-removed',
    id: idOf(1),
    removed: false,
  });
  expect(removedButton().hidden).toBe(true);
  expect(removedList().hidden).toBe(true);
  await vi.waitFor(() => expect(done()).toBe('Put back BMW X5 ESTATE Car 1.'));
});

test('lists a removed car that lacks a must-have with the removed ones, not the hidden', async () => {
  asWorker();
  store([car(1, { options: fullList() })], [picky]);
  await openShortlist();
  hiddenButton().click();

  removeButton(hiddenArticles()[0]).click();
  await vi.waitFor(() => expect(removedTitles()).toEqual(titlesOf([1])));
  expect(hiddenButton().hidden).toBe(true);
  expect(hiddenTitles()).toEqual([]);
});

test('lists only the removed cars of the chosen model', async () => {
  store([
    car(1, { removedByUser: true }),
    car(2, { make: 'Audi', model: 'A4', removedByUser: true }),
    car(3),
  ]);
  await openShortlist();

  chooseModel('two');
  expect(removedTitles()).toEqual(['Audi A4 Car 2']);
  chooseModel('one');
  expect(removedTitles()).toEqual(titlesOf([1]));
});

test('lists the removed cars in the chosen order', async () => {
  store(unlike().map((each) => ({ ...each, removedByUser: true })));
  await openShortlist();
  expect(removedTitles()).toEqual(titlesOf([1, 3, 2]));

  chooseOrder('price');
  expect(removedTitles()).toEqual(titlesOf([2, 1, 3]));
  chooseOrder('mileage');
  expect(removedTitles()).toEqual(titlesOf([3, 1, 2]));
});

test('keeps whether the removed cars are shown, and brings that back as the popup opens', async () => {
  store([car(1, { removedByUser: true })]);
  await openShortlist();

  removedButton().click();
  expect(kept.popupView).toMatchObject({ showRemoved: true });
  await openShortlist();
  expect(removedButton().getAttribute('aria-expanded')).toBe('true');
  expect(removedList().hidden).toBe(false);
  expect(removedTitles()).toEqual(titlesOf([1]));

  removedButton().click();
  expect(kept.popupView).toMatchObject({ showRemoved: false });
  await openShortlist();
  expect(removedButton().getAttribute('aria-expanded')).toBe('false');
  expect(removedList().hidden).toBe(true);
});

test.each<[string, () => void]>([
  ['the worker says so', () => sendMessage.mockResolvedValue({ ok: false, error: 'storage' })],
  ['the worker cannot be reached', () => sendMessage.mockRejectedValue(new Error('updated'))],
])('says that nothing was changed when %s, and keeps the car', async (_, fail) => {
  fail();
  store([car(1)]);
  await openShortlist();
  const button = removeButton(articles()[0]);
  button.focus();
  button.click();

  await vi.waitFor(() => expect(done()).toBe("Couldn't save. Nothing was changed."));
  expect(titles()).toEqual(titlesOf([1]));
  expect(document.activeElement).toBe(button);
});

test('takes the message away at the next try', async () => {
  sendMessage.mockResolvedValueOnce({ ok: false, error: 'storage' });
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  removeButton(articles()[0]).click();
  await vi.waitFor(() => expect(done()).toBe("Couldn't save. Nothing was changed."));

  removeButton(articles()[0]).click();
  await vi.waitFor(() => expect(done()).toBe('Removed BMW X5 ESTATE Car 1 from the shortlist.'));
});

test('sends one change at a time', async () => {
  let answer = (_: object) => {};
  sendMessage.mockReturnValue(new Promise((resolve) => (answer = resolve)));
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();

  removeButton(articles()[0]).click();
  removeButton(articles()[1]).click();
  expect(sendMessage).toHaveBeenCalledOnce();
  answer({ ok: true, value: null });
  await vi.waitFor(() => expect(titles()).toEqual(titlesOf([2])));
});

const focused = () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement;

test('moves the focus to the next car after one is removed, or the one before', async () => {
  asWorker();
  store([car(1), car(2, { mileage: 50_000 }), car(3, { mileage: 60_000 })]);
  await openShortlist();

  const remove = async (at: number) => {
    const button = removeButton(articles()[at]);
    const left = articles().length - 1;
    button.focus();
    button.click();
    await vi.waitFor(() => expect(articles()).toHaveLength(left));
    await vi.waitFor(() => expect(done()).not.toBe(''));
  };
  await remove(1);
  expect(focused()).toBe('Details of BMW X5 ESTATE Car 3');
  await remove(1);
  expect(focused()).toBe('Details of BMW X5 ESTATE Car 1');
  await remove(0);
  expect(focused()).toBe(removedButton());
});

test('moves the focus to the next removed car after one is put back, or to the car', async () => {
  asWorker();
  store([car(1, { removedByUser: true }), car(2, { removedByUser: true, mileage: 60_000 })]);
  await openShortlist();
  removedButton().click();

  const putBack = async () => {
    const button = putBackButton(removedArticles()[0]);
    const left = removedArticles().length - 1;
    button.focus();
    button.click();
    await vi.waitFor(() => expect(removedArticles()).toHaveLength(left));
    await vi.waitFor(() => expect(done()).not.toBe(''));
  };
  await putBack();
  expect(focused()).toBe('Put back BMW X5 ESTATE Car 2');
  await putBack();
  expect(focused()).toBe('Details of BMW X5 ESTATE Car 2');
});

test('moves the focus to the hidden cars button when a car put back is hidden', async () => {
  asWorker();
  store([car(1, { options: fullList(), removedByUser: true })], [picky]);
  await openShortlist();
  removedButton().click();

  putBackButton(removedArticles()[0]).click();
  await vi.waitFor(() => expect(hiddenButton().hidden).toBe(false));
  await vi.waitFor(() => expect(focused()).toBe(hiddenButton()));
});

test('keeps the focus on a button when the list is made again', async () => {
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  removeButton(articles()[1]).focus();

  store([car(1), car(2, { mileage: 60_000, dealer: 'Sytner Nottingham' })]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(says(articles()[1]!).dealer).toBe('Sytner Nottingham'));
  expect(document.activeElement).toBe(removeButton(articles()[1]));
});

test('moves the focus to the removed cars button when the focused car is removed elsewhere', async () => {
  store([car(1)]);
  await openShortlist();
  links()[0]?.focus();

  store([car(1, { removedByUser: true })]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(removedButton().hidden).toBe(false));
  expect(document.activeElement).toBe(removedButton());
});

test("moves the focus to the screen's heading when the focused removed cars button goes", async () => {
  store([car(1, { removedByUser: true })]);
  await openShortlist();
  removedButton().focus();

  // It is put back in a tab with the same page.
  store([car(1)]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(removedButton().hidden).toBe(true));
  expect(document.activeElement).toBe(byId('shortlist-heading'));
});

const expanded = () => articles().map((each) => detailsButton(each).getAttribute('aria-expanded'));

test('has a Details button on each row, named after its car, with the row closed', async () => {
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();

  const button = detailsButton(articles()[0]!);
  expect(button.textContent).toBe('Details');
  expect(button.getAttribute('aria-label')).toBe('Details of BMW X5 ESTATE Car 1');
  expect(button.type).toBe('button');
  expect(expanded()).toEqual(['false', 'false']);
  expect(byId('cars').querySelector('.details')).toBeNull();
});

test('opens more than one row, says so to a screen reader, and closes each again', async () => {
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  const [first, second] = articles();

  openRows(first!, second!);
  expect(expanded()).toEqual(['true', 'true']);
  for (const article of articles()) {
    const panel = article.querySelector('.details')!;
    expect(detailsButton(article).getAttribute('aria-controls')).toBe(panel.id);
  }

  openRows(first!);
  expect(expanded()).toEqual(['false', 'true']);
  expect(first!.querySelector('.details')).toBeNull();
  expect(detailsButton(first!).hasAttribute('aria-controls')).toBe(false);
  expect(second!.querySelector('.details')).not.toBeNull();
});

test('says what is known of each must-have, also of a car that lacks one', async () => {
  const wanting = { ...x5, mustHaves: wants('<b>Tow bar</b>', 'Panoramic roof') };
  store([car(1, { options: fullList('Panoramic roof') })], [wanting]);
  await openShortlist();
  hiddenButton().click();

  openRows(hiddenArticles()[0]!);
  expect(mustHaveLines(hiddenArticles()[0]!)).toEqual([
    'Missing: <b>Tow bar</b>',
    'Listed: Panoramic roof',
  ]);
  expect(hiddenList().querySelector('b')).toBeNull();
});

test('keeps which cars are open, and opens them again as the popup opens', async () => {
  store([car(1), car(2, { mileage: 50_000 }), car(3, { mileage: 60_000 })]);
  await openShortlist();
  const [first, second, third] = articles();
  openRows(first!, third!, second!, second!);
  expect(kept.popupView).toMatchObject({ openCars: [idOf(1), idOf(3)] });

  await openShortlist();

  expect(expanded()).toEqual(['true', 'false', 'true']);
  expect(reasons(articles()[2]!)).toContain('About 24,000 miles a year: heavy');
});

test('leaves out an open car that has gone, without a message', async () => {
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  openRows(...articles());

  store([car(1, { goneAt: now }), car(2, { mileage: 60_000 })]);
  await openShortlist();

  expect(expanded()).toEqual(['true']);
  expect(kept.popupView).toMatchObject({ openCars: [idOf(2)] });
  expect(status()).toBe('');
});

test("doesn't forget the open cars when they can't be read", async () => {
  store([car(1)]);
  await openShortlist();
  openRows(articles()[0]!);

  get.mockRejectedValue(new Error('broken'));
  await openShortlist();

  expect(kept.popupView).toMatchObject({ openCars: [idOf(1)] });
});

test('keeps a row open, and the focus on its button, when the list is made again', async () => {
  store([car(1), car(2, { mileage: 60_000 })]);
  await openShortlist();
  openRows(articles()[1]!);
  detailsButton(articles()[1]!).focus();

  store([car(1), car(2, { mileage: 60_000, lastSeenAt: now - day })]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(lastSeen(articles()[1]!)).toBe('Last seen: 30 December 2026'));
  expect(expanded()).toEqual(['false', 'true']);
  expect(document.activeElement).toBe(detailsButton(articles()[1]!));
});

const tickBox = (n: number) =>
  document.querySelector<HTMLInputElement>(
    `li[data-id="${idOf(n)}"] input[data-action="compare"]`,
  )!;
const tick = (...numbers: number[]) => numbers.forEach((n) => tickBox(n).click());
const tickedOf = (numbers: number[]) => numbers.map((n) => tickBox(n).checked);
const disabledOf = (numbers: number[]) => numbers.map((n) => tickBox(n).disabled);
const said = () => byId('ticked').textContent;
const clearButton = () => byId<HTMLButtonElement>('clear-ticks');
/** Cars in the order 1, 2, 3, 4, best first. */
const four = () => [1, 2, 3, 4].map((n) => car(n, { mileage: 10_000 * n }));
const keptTicks = (numbers: number[]) =>
  expect(kept.popupView).toMatchObject({ ticked: numbers.map(idOf) });

test('has a Compare tick box on each row, hidden cars too, named after its car', async () => {
  store(
    [
      car(1, { options: fullList('Panoramic roof', 'Tow bar') }),
      car(2, { options: fullList() }),
      car(3, { removedByUser: true }),
    ],
    [picky],
  );
  await openShortlist();

  for (const n of [1, 2]) {
    expect(tickBox(n).type).toBe('checkbox');
    expect(tickBox(n).getAttribute('aria-label')).toBe(`Compare BMW X5 ESTATE Car ${n}`);
    // A press of the word ticks it too.
    expect(tickBox(n).closest('label')?.textContent).toBe('Compare');
    expect(tickBox(n).checked).toBe(false);
  }
  expect(removedList().querySelector('input')).toBeNull();
  expect(said()).toBe('');
  expect(clearButton().hidden).toBe(true);
});

test('says in the bar how many are ticked, and keeps them', async () => {
  store(four());
  await openShortlist();

  tick(2);
  expect(said()).toBe('1 car ticked');
  expect(clearButton().hidden).toBe(false);
  keptTicks([2]);

  tick(1);
  expect(said()).toBe('2 cars ticked');
  keptTicks([2, 1]);

  tick(2, 1);
  expect(said()).toBe('');
  expect(clearButton().hidden).toBe(true);
  keptTicks([]);
});

test('disables the other boxes with three ticked, and says three at most', async () => {
  store(four());
  await openShortlist();

  tick(1, 2);
  expect(disabledOf([1, 2, 3, 4])).toEqual([false, false, false, false]);
  tick(3);
  expect(said()).toBe('3 cars ticked. Three cars at most');
  expect(disabledOf([1, 2, 3, 4])).toEqual([false, false, false, true]);
  // A screen reader hears why that one can't be ticked.
  expect(tickBox(4).getAttribute('aria-describedby')).toBe('ticked');
  expect(tickBox(1).hasAttribute('aria-describedby')).toBe(false);

  tick(1);
  expect(said()).toBe('2 cars ticked');
  expect(disabledOf([4])).toEqual([false]);
  expect(tickBox(4).hasAttribute('aria-describedby')).toBe(false);
});

test('unticks all with Clear, and moves the focus to the first ticked car in the list', async () => {
  store(four());
  await openShortlist();
  tick(4, 2, 3);

  clearButton().focus();
  clearButton().click();

  expect(tickedOf([1, 2, 3, 4])).toEqual([false, false, false, false]);
  expect(disabledOf([1, 2, 3, 4])).toEqual([false, false, false, false]);
  expect(said()).toBe('');
  expect(clearButton().hidden).toBe(true);
  expect(document.activeElement).toBe(tickBox(2));
  keptTicks([]);
});

test("moves the focus to the screen's heading at Clear when no ticked car is in sight", async () => {
  store([car(1), car(2, { make: 'Audi', model: 'A4' })]);
  await openShortlist();
  tick(1);
  chooseModel('two');

  clearButton().focus();
  clearButton().click();

  expect(document.activeElement).toBe(byId('shortlist-heading'));
});

test('keeps the ticks when the model or the order changes, and as the popup opens again', async () => {
  store([car(1), car(2, { price: 30_000 }), car(3, { make: 'Audi', model: 'A4' })]);
  await openShortlist();
  tick(1, 3);

  chooseOrder('price');
  expect(tickedOf([1, 2, 3])).toEqual([true, false, true]);
  // A ticked car of another model is counted all the same.
  chooseModel('one');
  expect(said()).toBe('2 cars ticked');
  chooseModel('');
  expect(tickedOf([1, 2, 3])).toEqual([true, false, true]);

  await openShortlist();

  expect(tickedOf([1, 2, 3])).toEqual([true, false, true]);
  expect(said()).toBe('2 cars ticked');
  expect(clearButton().hidden).toBe(false);
});

test('takes the tick off a car that is removed in the popup, also when it is put back', async () => {
  asWorker();
  store(four());
  await openShortlist();
  tick(1, 2, 3);

  removeButton(articles()[0]).click();
  await vi.waitFor(() => expect(removedTitles()).toEqual(titlesOf([1])));

  expect(said()).toBe('2 cars ticked');
  expect(disabledOf([4])).toEqual([false]);
  keptTicks([2, 3]);

  removedButton().click();
  putBackButton(removedArticles()[0]).click();
  await vi.waitFor(() => expect(removedTitles()).toEqual([]));
  expect(tickedOf([1, 2, 3])).toEqual([false, true, true]);
});

test.each<[string, Car[]]>([
  ['removed elsewhere', [car(1, { removedByUser: true }), car(2)]],
  ['gone', [car(1, { goneAt: now }), car(2)]],
  ['deleted', [car(2)]],
  ['not seen for 30 days', [car(1, { lastSeenAt: now - 30 * day }), car(2)]],
])('takes the tick off a car that is %s', async (_, later) => {
  store([car(1), car(2)]);
  await openShortlist();
  tick(1, 2);

  store(later);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(said()).toBe('1 car ticked'));
  keptTicks([2]);

  // And when it went while the popup was closed.
  store([]);
  await openShortlist();
  expect(said()).toBe('');
  expect(clearButton().hidden).toBe(true);
  keptTicks([]);
});

test('keeps the tick of a car that becomes hidden', async () => {
  store([car(1, { options: fullList('Panoramic roof', 'Tow bar') })], [picky]);
  await openShortlist();
  tick(1);

  store([car(1, { options: fullList() })], [picky]);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(hiddenTitles()).toEqual(titlesOf([1])));

  expect(tickedOf([1])).toEqual([true]);
  expect(said()).toBe('1 car ticked');
});

test("doesn't forget the ticks when the cars can't be read", async () => {
  store([car(1)]);
  await openShortlist();
  tick(1);

  get.mockRejectedValue(new Error('broken'));
  await openShortlist();

  keptTicks([1]);
  expect(said()).toBe('');
});

test('keeps the focus on a tick box when the list is made again', async () => {
  store(four());
  await openShortlist();
  tick(2);
  tickBox(2).focus();

  chooseOrder('price');

  expect(document.activeElement).toBe(tickBox(2));
});

test("moves the focus to the screen's heading when the focused Clear goes", async () => {
  store([car(1), car(2)]);
  await openShortlist();
  tick(1);
  clearButton().focus();

  store([car(2)]);
  changed({ cars: {} }, 'local');

  await vi.waitFor(() => expect(document.activeElement).toBe(byId('shortlist-heading')));
});
