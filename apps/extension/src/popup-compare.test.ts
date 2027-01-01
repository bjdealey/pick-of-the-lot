// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Car, SavedModel } from '@pick-of-the-lot/shared';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { openPopup } from './popup-screens.ts';
import { setUp as setUpShortlist } from './popup-shortlist.ts';

/** What is in storage. The popup only reads it. */
let stored: Record<string, unknown> = {};
const get = vi.fn();
/** What the popup keeps of where it was left, until the browser closes. */
let kept: Record<string, unknown> = {};
let changed: (changes: Record<string, unknown>, area: string) => void;

const html = readFileSync(join(import.meta.dirname, 'popup.html'), 'utf8');
const body = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;

const now = Date.parse('2026-12-31T12:00:00Z');

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  stored = {};
  get.mockReset().mockImplementation(async () => structuredClone(stored));
  kept = {};
  vi.stubGlobal('chrome', {
    storage: {
      local: { get },
      session: {
        get: async () => structuredClone(kept),
        set: async (items: Record<string, unknown>) =>
          void Object.assign(kept, structuredClone(items)),
      },
      onChanged: { addListener: (listener: typeof changed) => (changed = listener) },
    },
    runtime: { sendMessage: vi.fn() },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

const x5: SavedModel = {
  id: 'one',
  make: 'BMW',
  model: 'X5',
  mustHaves: [{ name: 'Tow bar', wordings: ['Tow bar'] }],
};

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A full spec list, with or without the tow bar. */
const lines = (towBar: boolean) => [
  ...Array.from({ length: 20 }, (_, i) => `Option ${i}`),
  ...(towBar ? ['Tow bar'] : []),
];

/** The more miles it has, the lower it is in "Best first". */
function car(n: number, facts: Partial<Car> = {}): Car {
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: 2024,
    mileage: 10_000 * n,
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

function store(...cars: Car[]): void {
  stored = { models: [x5], cars: Object.fromEntries(cars.map((each) => [each.id, each])) };
}

/** Says that the cars changed, and waits until they are read again. */
async function storeAndTell(...cars: Car[]): Promise<void> {
  store(...cars);
  changed({ cars: {} }, 'local');
  await vi.waitFor(() => expect(get).toHaveBeenCalled());
  await new Promise((done) => setTimeout(done));
}

async function open(): Promise<void> {
  document.body.innerHTML = body;
  await setUpShortlist(document, await openPopup(document));
}

const find = <Found extends HTMLElement = HTMLElement>(selector: string) =>
  document.querySelector<Found>(selector)!;
const button = () => find<HTMLButtonElement>('#compare-button');
const table = () => find<HTMLTableElement>('#comparison');
const tick = (n: number) => find<HTMLInputElement>(`li[data-id="${idOf(n)}"] input`).click();
const heading = (screen: string) => find(`#${screen}-heading`);
const shown = () =>
  [...document.querySelectorAll('main > section:not([hidden])')].map((section) => section.id);

const columns = () =>
  [...table().querySelectorAll('thead th[scope="col"]')].map((cell) => cell.textContent);

/** What a row's cells say, by its header. */
const cellsOf = (name: string) =>
  [...table().querySelectorAll('tbody tr')]
    .filter((row) => row.querySelector('th[scope="row"]')!.textContent === name)
    .flatMap((row) => [...row.querySelectorAll('td')].map((cell) => cell.textContent));

/** Opens the popup with these cars, ticks them in this order and presses Compare. */
async function compareAll(...cars: Car[]): Promise<void> {
  store(...cars);
  await open();
  // Hidden cars have their boxes too, shut away or not.
  for (const each of cars) tick(Number(each.variant.slice(4)));
  button().click();
}

test('has Compare in the bar with a car ticked, which needs two', async () => {
  store(car(1), car(2));
  await open();
  expect(button().hidden).toBe(true);

  tick(1);
  expect(button().hidden).toBe(false);
  expect(button().disabled).toBe(true);
  expect(button().textContent).toBe('Compare');

  tick(2);
  expect(button().disabled).toBe(false);

  tick(2);
  expect(button().disabled).toBe(true);
  tick(1);
  expect(button().hidden).toBe(true);
});

test('shows a table with a column for each ticked car and the rows that compare them', async () => {
  await compareAll(car(1), car(2));

  expect(shown()).toEqual(['compare']);
  expect(document.activeElement).toBe(heading('compare'));
  expect(table().getAttribute('aria-labelledby')).toBe('compare-heading');
  expect(columns()).toEqual(['BMW X5 ESTATE Car 1', 'BMW X5 ESTATE Car 2']);
  expect(
    [...table().querySelectorAll('tbody th[scope="row"]')].map((cell) => cell.textContent),
  ).toEqual([
    'Score',
    'Price',
    'Price for spec',
    'Mileage',
    'Miles a year',
    'Year',
    'Tow bar',
    'Options read',
    'Dealer',
    'Last seen',
    'Notes',
  ]);
  expect(cellsOf('Tow bar')).toEqual(['Not read yet', 'Not read yet']);
  expect(cellsOf('Dealer')).toEqual(['Sytner Leicester', 'Sytner Leicester']);
});

test('has the word Best in a best cell, and in no other', async () => {
  await compareAll(car(1), car(2));

  expect(cellsOf('Mileage')).toEqual(['10,000 miles Best', '20,000 miles']);
  expect(cellsOf('Price')).toEqual(['£40,000', '£40,000']);
});

test("links each car's name to its page, in a new tab", async () => {
  await compareAll(car(1), car(2));

  const links = [...table().querySelectorAll<HTMLAnchorElement>('thead th a')];
  expect(links.map((link) => [link.href, link.target, link.rel])).toEqual(
    [1, 2].map((n) => [
      `https://www.sytner.co.uk/vehicle-details/${idOf(n)}`,
      '_blank',
      'noopener noreferrer',
    ]),
  );
});

test('puts the columns in the order of Best first, with cars without a score last', async () => {
  // Car 1 would be first by its score, but lacks the must-have, so it has none.
  await compareAll(
    car(1, { options: lines(false), readAt: now, mileage: 1_000 }),
    car(2, { options: lines(true), readAt: now, mileage: 60_000 }),
    car(3, { options: lines(true), readAt: now, mileage: 10_000 }),
  );

  expect(columns()).toEqual(['BMW X5 ESTATE Car 3', 'BMW X5 ESTATE Car 2', 'BMW X5 ESTATE Car 1']);
  expect(cellsOf('Score')[2]).toBe('No score');
});

test('goes back to the shortlist as it was', async () => {
  store(car(1), car(2));
  await open();
  find<HTMLButtonElement>(`li[data-id="${idOf(2)}"] .details-button`).click();
  tick(1);
  tick(2);
  find('main').scrollTop = 40;

  button().click();
  expect(find('main').scrollTop).toBe(0);
  find<HTMLButtonElement>('#back').click();

  expect(shown()).toEqual(['shortlist']);
  expect(find('main').scrollTop).toBe(40);
  expect(document.activeElement).toBe(heading('shortlist'));
  expect(find(`li[data-id="${idOf(2)}"] .details-button`).getAttribute('aria-expanded')).toBe(
    'true',
  );
  expect(find('#ticked').textContent).toBe('2 cars ticked');
  expect(kept.popupView).toMatchObject({ screen: 'shortlist', scroll: 40 });
});

test('brings the comparison back as the popup opens again, and Back still works', async () => {
  store(car(1), car(2));
  await open();
  tick(1);
  tick(2);
  find('main').scrollTop = 40;
  button().click();
  expect(kept.popupView).toMatchObject({ screen: 'compare' });

  await open();

  expect(shown()).toEqual(['compare']);
  expect(columns()).toHaveLength(2);
  // Opening again moves the focus to the header.
  expect(document.activeElement).toBe(find('header h1'));
  find<HTMLButtonElement>('#back').click();
  expect(shown()).toEqual(['shortlist']);
  expect(find('main').scrollTop).toBe(40);
});

test('goes back by itself when fewer than two cars are left', async () => {
  await compareAll(car(1), car(2), car(3));

  await storeAndTell(car(1), car(2));
  expect(shown()).toEqual(['compare']);
  expect(columns()).toHaveLength(2);

  await storeAndTell(car(1), car(2, { goneAt: now }));
  expect(shown()).toEqual(['shortlist']);
  expect(document.activeElement).toBe(heading('shortlist'));
  expect(kept.popupView).toMatchObject({ screen: 'shortlist', ticked: [idOf(1)] });
});

test('goes back as it opens when a ticked car has gone, and leaves the focus', async () => {
  await compareAll(car(1), car(2));
  store(car(1), car(2, { removedByUser: true }));

  await open();

  expect(shown()).toEqual(['shortlist']);
  expect(document.activeElement).toBe(find('header h1'));
  expect(kept.popupView).toMatchObject({ screen: 'shortlist' });
});

test('says on the shortlist that the cars could not be read, and keeps the comparison', async () => {
  await compareAll(car(1), car(2));
  get.mockRejectedValue(new Error('no storage'));

  await open();

  expect(shown()).toEqual(['shortlist']);
  expect(find('#status').textContent).toBe("Your cars couldn't be read.");
  expect(find('#try-again').hidden).toBe(false);
  expect(kept.popupView).toMatchObject({ screen: 'compare' });
});

test('shows what has changed, and keeps the focus on the link that had it', async () => {
  // Heavy miles, so it stays second however cheap.
  const second = car(2, { mileage: 60_000 });
  await compareAll(car(1), second);
  const link = () => table().querySelectorAll<HTMLAnchorElement>('thead a')[1]!;
  link().focus();

  await storeAndTell(car(1), { ...second, price: 39_000 });

  expect(cellsOf('Price')).toEqual(['£40,000', '£39,000 Best']);
  expect(document.activeElement).toBe(link());
});

test('moves the focus to the heading when the focused Compare can no longer be used', async () => {
  store(car(1), car(2));
  await open();
  tick(1);
  tick(2);
  button().focus();

  await storeAndTell(car(1), car(2, { goneAt: now }));

  expect(button().disabled).toBe(true);
  expect(document.activeElement).toBe(heading('shortlist'));
});
