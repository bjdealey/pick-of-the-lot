import { expect, test, type Extension } from './factory/extension.ts';
import { resize } from './setup.ts';

// Closing the popup in the middle of anything and opening it again shows the same place.

type Page = Awaited<ReturnType<Extension['open']>>;

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const towBar = [{ name: 'Tow bar', wordings: ['Tow bar'] }];
const models = [
  { id: 'x5', make: 'BMW', model: 'X5', mustHaves: towBar },
  { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [] },
];

/** A stored car that was seen just now. The more miles it has, the lower it is in "Best first". */
function car(n: number) {
  const now = Date.now();
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: new Date(now).getUTCFullYear() - 2,
    mileage: 2_000 * n,
    price: 50_000 - 500 * n,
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
  };
}

const carsOf = (numbers: number[]) =>
  Object.fromEntries(numbers.map((n) => [idOf(n), car(n)] as const));

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

const worker = (extension: Extension) => extension.context.serviceWorkers()[0]!;

const save = (extension: Extension, items: Record<string, unknown>) =>
  worker(extension).evaluate((stored) => chrome.storage.local.set(stored), items);

/** What the popup keeps of where it is, as the worker finds it in session storage. */
const kept = (extension: Extension) =>
  worker(extension).evaluate(async () => {
    const { popupView } = await chrome.storage.session.get('popupView');
    return popupView as {
      screen?: string;
      scroll: number;
      setup: { drafts: Record<string, string> };
    };
  });

/** Opens the popup's page in a tab, at the popup's size. */
async function open(extension: Extension): Promise<Page> {
  const popup = await extension.open('popup.html');
  await resize(popup, { width: 760, height: 560 });
  return popup;
}

const go = (popup: Page, screen: 'Shortlist' | 'Setup') =>
  popup.getByRole('banner').getByRole('button', { name: screen, exact: true }).click();

const sortBy = (popup: Page) => popup.getByRole('combobox', { name: 'Sort by' });

const details = (popup: Page, n: number) =>
  popup.getByRole('button', { name: new RegExp(`^Details of .* Car ${n}$`) });

const box = (popup: Page, n: number) =>
  popup.getByRole('checkbox', { name: new RegExp(`^Compare .* Car ${n}$`) });

const bar = (popup: Page) => popup.getByRole('status').filter({ hasText: 'ticked' });

const typed = (popup: Page) => popup.getByRole('form', { name: 'Type a model' });
const makeField = (popup: Page) => typed(popup).getByRole('textbox', { name: 'Make' });
const modelField = (popup: Page) => typed(popup).getByRole('textbox', { name: 'Model' });

/** How far down the window the row of a car starts, and how far what is under the header is scrolled. */
const placeOf = (popup: Page, n: number) =>
  popup.evaluate((id) => {
    const row = document.querySelector(`li[data-id="${id}"]`)!;
    return {
      scrolled: Math.round(document.querySelector('main')!.scrollTop),
      row: Math.round(row.getBoundingClientRect().top),
    };
  }, idOf(n));

/** Opens the popup on its shortlist, with these cars stored. */
async function openWith(extension: Extension, numbers: number[]): Promise<Page> {
  // With a model seen, "Type a model instead" starts closed.
  const seenModels = [{ make: 'Kia', model: 'Ceed' }];
  await save(extension, { models, cars: carsOf(numbers), seenModels });
  const popup = await open(extension);
  await expect(popup.getByRole('article')).toHaveCount(numbers.length);
  return popup;
}

test('finds the form, the open car, the order and the ticks as they were left @smoke', async ({
  extension,
}) => {
  let popup = await openWith(extension, upTo(6));
  await sortBy(popup).selectOption('price');
  await details(popup, 5).click();
  await box(popup, 2).check();
  await box(popup, 5).check();

  await go(popup, 'Setup');
  await popup.getByRole('button', { name: 'Type a model instead' }).click();
  await makeField(popup).fill('Tesla');
  await popup.close();

  popup = await open(extension);
  await expect(popup.getByRole('heading', { level: 2, name: 'Setup' })).toBeVisible();
  await expect(makeField(popup)).toHaveValue('Tesla');
  await expect(modelField(popup)).toHaveValue('');

  await go(popup, 'Shortlist');
  await expect(sortBy(popup)).toHaveValue('price');
  await expect(popup.getByRole('list', { name: 'Cars, lowest price first' })).toBeVisible();
  await expect(details(popup, 5)).toHaveAttribute('aria-expanded', 'true');
  await expect(details(popup, 2)).toHaveAttribute('aria-expanded', 'false');
  await expect(bar(popup)).toHaveText('2 cars ticked');
  for (const n of [2, 5]) await expect(box(popup, n)).toBeChecked();
  await expect(box(popup, 1)).not.toBeChecked();
});

test('scrolls the shortlist back to where it was, under rows that are open @smoke', async ({
  extension,
}) => {
  let popup = await openWith(extension, upTo(40));
  // In this order car 1 is first and car 40 last.
  await sortBy(popup).selectOption('mileage');
  // Open rows are much taller than the others, and these are above what will be in sight.
  for (const n of [1, 2, 3, 4, 5]) await details(popup, n).click();
  await box(popup, 20).check();
  await popup.locator('main').hover();
  await popup.mouse.wheel(0, 100_000);
  await popup.mouse.wheel(0, -2_000);
  await box(popup, 20).scrollIntoViewIfNeeded();
  await expectTheSamePlaceAgain(40);

  // A removal makes every row again, with the list scrolled.
  await details(popup, 19).click();
  await popup.getByRole('button', { name: /^Remove .* Car 19$/ }).click();
  await expect(popup.getByRole('button', { name: 'Show removed cars' })).toBeVisible();
  await expectTheSamePlaceAgain(39);

  /** Closes the popup as it is, with this many cars listed, and finds car 20 where it was. */
  async function expectTheSamePlaceAgain(listed: number): Promise<void> {
    // Kept without anything else being pressed, as the scroll position changes.
    await expect
      .poll(async () => {
        const { scrolled } = await placeOf(popup, 20);
        return scrolled > 500 && Math.round((await kept(extension)).scroll) === scrolled;
      })
      .toBe(true);
    const before = await placeOf(popup, 20);
    await popup.close();

    popup = await open(extension);
    await expect(popup.getByRole('article')).toHaveCount(listed);
    await expect(box(popup, 20)).toBeChecked();
    await expect.poll(() => placeOf(popup, 20)).toEqual(before);
    // Still there when the browser has drawn what is in sight.
    await popup.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    expect(await placeOf(popup, 20)).toEqual(before);
  }
});

test('leaves out what has gone meanwhile, without a message', async ({ extension }) => {
  let popup = await openWith(extension, upTo(3));
  await popup.getByRole('combobox', { name: 'Model' }).selectOption('x5');
  await details(popup, 3).click();
  await box(popup, 1).check();
  await box(popup, 2).check();

  // The Audi is open in Setup, with another name half typed in it, and a must-have too.
  await go(popup, 'Setup');
  await popup.getByRole('button', { name: 'Audi A4', exact: true }).click();
  await popup.getByRole('textbox', { name: 'Other must-have' }).fill('Heated');
  await popup.getByRole('button', { name: 'Edit Audi A4' }).click();
  await popup
    .getByRole('form', { name: 'Edit Audi A4' })
    .getByRole('textbox', { name: 'Model' })
    .fill('A6');
  await expect.poll(async () => Object.keys((await kept(extension)).setup.drafts)).toHaveLength(2);
  await popup.close();

  // While it's closed, a ticked car, the open car and the open model all go.
  await save(extension, {
    models: [models[0]],
    cars: { ...carsOf([1]), [idOf(2)]: { ...car(2), goneAt: Date.now() } },
  });

  popup = await open(extension);
  await expect(popup.getByRole('button', { name: 'BMW X5', exact: true })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await expect(popup.getByRole('button', { name: 'Audi A4', exact: true })).toHaveCount(0);
  await expect(popup.getByRole('textbox', { name: 'Other must-have' })).toBeHidden();
  await expect.poll(async () => (await kept(extension)).setup.drafts).toEqual({});
  await expect(popup.getByRole('status').filter({ hasText: /\S/ })).toHaveCount(0);

  await go(popup, 'Shortlist');
  await expect(popup.getByRole('article')).toHaveCount(1);
  await expect(box(popup, 1)).toBeChecked();
  // The count is all that is said.
  await expect(popup.getByRole('status').filter({ hasText: /\S/ })).toHaveText(['1 car ticked']);
});

test('lists cars and saves a model while session storage refuses every write', async ({
  extension,
}) => {
  const refuseWrites = () => {
    if (location.protocol !== 'chrome-extension:') return;
    chrome.storage.session.set = () => Promise.reject(new Error('Session storage is full'));
  };
  // From now on in the worker, and in every page of the extension.
  await worker(extension).evaluate(refuseWrites);
  await extension.context.addInitScript(refuseWrites);

  let popup = await openWith(extension, upTo(3));
  await sortBy(popup).selectOption('price');
  await details(popup, 1).click();
  await popup.mouse.wheel(0, 500);
  await go(popup, 'Setup');
  await popup.getByRole('button', { name: 'Type a model instead' }).click();
  await makeField(popup).fill('Tesla');
  await modelField(popup).fill('Model 3');
  await typed(popup).getByRole('button', { name: 'Add model' }).click();
  await expect(popup.getByRole('button', { name: 'Tesla Model 3', exact: true })).toBeVisible();
  expect(await kept(extension)).toBeUndefined();

  // Nothing was kept, so it opens at its usual place, with what was saved.
  await popup.close();
  popup = await open(extension);
  await expect(popup.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeVisible();
  await expect(popup.getByRole('article')).toHaveCount(3);
  await expect(sortBy(popup)).toHaveValue('best');
  await go(popup, 'Setup');
  await expect(popup.getByRole('button', { name: 'Tesla Model 3', exact: true })).toBeVisible();
});
