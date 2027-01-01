import { expect, test, type Extension } from './factory/extension.ts';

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
    await popup.setViewportSize(size);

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
