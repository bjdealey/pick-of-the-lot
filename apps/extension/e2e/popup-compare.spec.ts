import { expect, test, type Extension } from './factory/extension.ts';
import { resize } from './setup.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const models = [
  { id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] },
  { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [] },
];

/** A stored car that was seen just now. The more miles it has, the lower it is in "Best first". */
function car(n: number, facts: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: new Date(now).getUTCFullYear() - 2,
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

/** Puts these in storage, as browsing and Setup do. */
const store = (page: Page, items: Record<string, unknown>) =>
  page.evaluate((stored) => chrome.storage.local.set(stored), items);

const carsOf = (...cars: ReturnType<typeof car>[]) =>
  Object.fromEntries(cars.map((each) => [each.id, each]));

/** Opens the popup in a tab, on its Shortlist, with these cars stored. */
async function openWith(extension: Extension, ...cars: ReturnType<typeof car>[]): Promise<Page> {
  const popup = await extension.open('popup.html');
  await popup.getByRole('button', { name: 'Shortlist', exact: true }).click();
  await store(popup, { models, cars: carsOf(...cars) });
  await expect(popup.getByRole('article')).toHaveCount(cars.length);
  return popup;
}

const box = (popup: Page, n: number) =>
  popup.getByRole('checkbox', { name: new RegExp(`^Compare .* Car ${n}$`) });

const clear = (popup: Page) => popup.getByRole('button', { name: 'Clear', exact: true });

/** What the bar says. */
const bar = (popup: Page) => popup.getByRole('status').filter({ hasText: 'ticked' });

test('ticks up to three cars, and keeps them as the popup opens again @smoke', async ({
  extension,
}) => {
  let popup = await openWith(extension, car(1), car(2), car(3), car(4));
  await expect(bar(popup)).toHaveCount(0);
  await expect(clear(popup)).toBeHidden();

  // By the keyboard, and by the word beside a box.
  await box(popup, 1).press('Space');
  await expect(bar(popup)).toHaveText('1 car ticked');
  await expect(clear(popup)).toBeVisible();
  await popup.getByRole('article').nth(1).getByText('Compare', { exact: true }).click();
  await box(popup, 3).check();
  await expect(bar(popup)).toHaveText('3 cars ticked. Three cars at most');
  await expect(box(popup, 2)).toBeChecked();
  await expect(box(popup, 4)).toBeDisabled();
  await expect(box(popup, 4)).toHaveAccessibleDescription(/Three cars at most/);
  await expect(box(popup, 1)).toBeEnabled();

  await popup.getByRole('combobox', { name: 'Sort by' }).selectOption('mileage');
  await popup.getByRole('combobox', { name: 'Model' }).selectOption('a4');
  await expect(popup.getByRole('article')).toHaveCount(0);
  await expect(bar(popup)).toHaveText('3 cars ticked. Three cars at most');

  await popup.close();
  popup = await extension.open('popup.html');
  await popup.getByRole('combobox', { name: 'Model' }).selectOption('');
  for (const n of [1, 2, 3]) await expect(box(popup, n)).toBeChecked();
  await expect(box(popup, 4)).toBeDisabled();

  // The bar is the shortlist's alone.
  await popup.getByRole('button', { name: 'Setup', exact: true }).click();
  await expect(clear(popup)).toBeHidden();
  await popup.getByRole('button', { name: 'Shortlist', exact: true }).click();

  await clear(popup).press('Enter');
  await expect(bar(popup)).toHaveCount(0);
  await expect(clear(popup)).toBeHidden();
  await expect(box(popup, 1)).toBeFocused();
  for (const n of [1, 2, 3, 4]) await expect(box(popup, n)).not.toBeChecked();
  await expect(box(popup, 4)).toBeEnabled();
});

test('takes the tick off a car that is removed or gone', async ({ extension }) => {
  const popup = await openWith(extension, car(1), car(2), car(3));
  for (const n of [1, 2, 3]) await box(popup, n).check();

  await popup.getByRole('button', { name: /^Details of .* Car 1$/ }).click();
  await popup.getByRole('button', { name: /^Remove .* Car 1$/ }).click();
  await expect(bar(popup)).toHaveText('2 cars ticked');

  await store(popup, { cars: carsOf(car(2, { goneAt: Date.now() }), car(3)) });
  await expect(bar(popup)).toHaveText('1 car ticked');
  await expect(box(popup, 3)).toBeChecked();
});

/** Where the row of a car is, and where the bar and the header leave room for it. */
const roomFor = (popup: Page, n: number) =>
  popup.evaluate((id) => {
    const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect();
    const row = rect(`li[data-id="${id}"]`);
    const bar = rect('#compare-bar');
    return {
      underHeader: row.top >= rect('header').bottom,
      overBar: row.bottom <= bar.top,
      bar: bar.height,
    };
  }, idOf(n));

/** Scrolls so that the row of this car ends where what scrolls does, as far down as it can be seen. */
const putAtTheEnd = (popup: Page, n: number) =>
  popup.evaluate((id) => {
    const main = document.querySelector('main')!;
    const row = document.querySelector(`li[data-id="${id}"]`)!;
    main.scrollTop += row.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom;
    row.querySelector('input')!.focus({ preventScroll: true });
  }, idOf(n));

// The popup's own size, and what 200% zoom leaves of it.
for (const size of [
  { width: 760, height: 560 },
  { width: 380, height: 300 },
]) {
  test(`has a bar that covers no row with the focus, ${size.width} wide`, async ({ extension }) => {
    const cars = Array.from({ length: 12 }, (_, i) => car(i + 1));
    const popup = await openWith(extension, ...cars);
    await resize(popup, size);

    await putAtTheEnd(popup, 8);
    await popup.keyboard.press('Space');

    await expect(bar(popup)).toHaveText('1 car ticked');
    await expect(box(popup, 8)).toBeFocused();
    await expect(box(popup, 8)).toBeInViewport({ ratio: 1 });
    const room = await roomFor(popup, 8);
    expect(room.bar).toBeGreaterThan(0);
    // Zoomed, a row can be taller than the room, and then only what has the focus fits.
    expect(room.overBar).toBe(true);
    if (size.height === 560) expect(room.underHeader).toBe(true);

    // On from there by the keyboard: what gets the focus is over the bar.
    for (let presses = 0; presses < 6; presses += 1) {
      await popup.keyboard.press('Tab');
      await expect(popup.locator(':focus')).toBeInViewport({ ratio: 1 });
    }
    const sideways = await popup.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(sideways).toBe(0);
  });
}

test('has tick boxes of 24 by 24 pixels, on hidden cars too', async ({ extension }) => {
  const popup = await extension.open('popup.html');
  await popup.getByRole('button', { name: 'Shortlist', exact: true }).click();
  const wanting = { ...models[0]!, mustHaves: [{ name: 'Tow bar', wordings: ['Tow bar'] }] };
  const lines = Array.from({ length: 20 }, (_, n) => `Option ${n}`);
  await store(popup, {
    models: [wanting],
    cars: carsOf(car(1), car(2, { options: lines, readAt: Date.now() })),
  });
  await popup.getByRole('button', { name: '1 car hidden: missing a must-have' }).click();

  for (const n of [1, 2]) {
    const { width, height } = (await box(popup, n).boundingBox())!;
    expect(width).toBeGreaterThanOrEqual(24);
    expect(height).toBeGreaterThanOrEqual(24);
  }
  // The word is beside its box, in the row's first column.
  const word = popup.getByRole('article').first().locator('.tick');
  expect((await word.boundingBox())!.height).toBeLessThan(32);
  await box(popup, 2).check();
  await expect(bar(popup)).toHaveText('1 car ticked');
});

const compareButton = (popup: Page) => popup.getByRole('button', { name: 'Compare', exact: true });
const table = (popup: Page) => popup.getByRole('table', { name: 'Compare' });
const heading = (popup: Page, name: string) => popup.getByRole('heading', { name, exact: true });

/** The cells of the row that this heads. */
const cellsOf = (popup: Page, name: string) =>
  table(popup)
    .getByRole('row')
    .filter({ has: popup.getByRole('rowheader', { name, exact: true }) })
    .getByRole('cell');

const carPage = (n: number) => `https://www.sytner.co.uk/vehicle-details/${idOf(n)}`;

/** Where the shortlist is scrolled to, and where the row of a car is then. */
const placeOf = (popup: Page, n: number) =>
  popup.evaluate((id) => {
    const row = document.querySelector(`li[data-id="${id}"]`)!;
    return {
      scrolled: Math.round(document.querySelector('main')!.scrollTop),
      row: Math.round(row.getBoundingClientRect().top),
    };
  }, idOf(n));

test('compares the ticked cars side by side, and goes back @smoke', async ({
  extension,
  sample,
}) => {
  await sample(carPage(3), 'plain');
  const cars = Array.from({ length: 12 }, (_, i) => car(i + 1));
  let popup = await openWith(extension, ...cars);
  await resize(popup, { width: 760, height: 560 });

  await box(popup, 3).check();
  await expect(compareButton(popup)).toBeDisabled();
  await popup.getByRole('button', { name: /^Details of .* Car 7$/ }).click();
  await box(popup, 7).check();
  const before = await placeOf(popup, 7);
  expect(before.scrolled).toBeGreaterThan(0);

  await compareButton(popup).press('Enter');
  await expect(heading(popup, 'Compare')).toBeFocused();
  await expect(popup.getByRole('article')).toHaveCount(0);
  await expect(compareButton(popup)).toBeHidden();
  await expect(table(popup).getByRole('columnheader')).toHaveText([
    'BMW X5 ESTATE Car 3',
    'BMW X5 ESTATE Car 7',
  ]);
  await expect(table(popup).getByRole('rowheader').first()).toHaveText('Score');
  await expect(cellsOf(popup, 'Mileage')).toHaveText(['30,000 miles Best', '70,000 miles']);
  await expect(cellsOf(popup, 'Price')).toHaveText(['£40,000', '£40,000']);

  await popup.getByRole('button', { name: 'Back', exact: true }).press('Enter');
  await expect(heading(popup, 'Shortlist')).toBeFocused();
  expect(await placeOf(popup, 7)).toEqual(before);
  await expect(bar(popup)).toHaveText('2 cars ticked');
  await expect(popup.getByRole('button', { name: /^Details of .* Car 7$/ })).toHaveAttribute(
    'aria-expanded',
    'true',
  );

  // It comes back as the popup opens again, and Back returns to the same place even so.
  await compareButton(popup).click();
  await popup.close();
  popup = await extension.open('popup.html');
  await resize(popup, { width: 760, height: 560 });
  await expect(table(popup).getByRole('columnheader')).toHaveCount(2);
  await popup.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(popup.getByRole('article')).toHaveCount(12);
  // The rows are new, and those not yet drawn have only a likely height, so the place is near and not exact.
  await expect
    .poll(async () => Math.abs((await placeOf(popup, 7)).row - before.row))
    .toBeLessThan(30);

  // With one car left it goes back by itself.
  await compareButton(popup).click();
  // A name opens its car's page. The sample has no car on it, so this comes after the places are checked.
  const [tab] = await Promise.all([
    extension.context.waitForEvent('page'),
    table(popup).getByRole('link', { name: 'BMW X5 ESTATE Car 3' }).click(),
  ]);
  await expect(tab).toHaveURL(carPage(3));
  await tab.close();

  await store(popup, { cars: carsOf(car(3), car(7, { goneAt: Date.now() })) });
  await expect(heading(popup, 'Shortlist')).toBeFocused();
  await expect(table(popup)).toBeHidden();
  await expect(bar(popup)).toHaveText('1 car ticked');
});

test('fits three cars with long names at 380 pixels wide', async ({ extension }) => {
  const long = (word: string) => word.repeat(20).slice(0, 80);
  const names = {
    make: long('Madeupmake'),
    model: long('Madeupmodel'),
    dealer: long('Madeupdealer'),
  };
  const mustHave = long('Madeupextra');
  const popup = await extension.open('popup.html');
  await popup.getByRole('button', { name: 'Shortlist', exact: true }).click();
  const cars = [1, 2, 3].map((n) =>
    car(n, { ...names, variant: long(`Madeupvariant${n}`), reserved: true, exDemo: true }),
  );
  await store(popup, {
    models: [{ id: 'long', ...names, mustHaves: [{ name: mustHave, wordings: [mustHave] }] }],
    cars: carsOf(...cars),
  });
  await resize(popup, { width: 380, height: 300 });
  for (const n of [1, 2, 3]) {
    await popup
      .getByRole('checkbox')
      .nth(n - 1)
      .check();
  }
  await compareButton(popup).click();

  await expect(table(popup).getByRole('columnheader')).toHaveCount(3);
  await expect(cellsOf(popup, mustHave)).toHaveCount(3);
  // Nothing is wider than what holds it: the page, what scrolls, or any cell.
  const beyond = await popup.evaluate(() => {
    const over = (element: Element) => element.scrollWidth - element.clientWidth;
    const held = [document.documentElement, ...document.querySelectorAll('main, th, td')];
    return {
      most: Math.max(...held.map(over)),
      right: document.querySelector('table')!.getBoundingClientRect().right,
    };
  });
  expect(beyond.most).toBeLessThanOrEqual(0);
  expect(beyond.right).toBeLessThanOrEqual(380);
});
