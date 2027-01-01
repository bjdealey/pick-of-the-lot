import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

const day = 24 * 60 * 60 * 1000;

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A stored car that was registered two years ago, so that its miles a year are half its mileage. */
function car(n: number, facts: Record<string, unknown>) {
  const now = Date.now();
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: new Date(now).getUTCFullYear() - 2,
    mileage: 16_000,
    price: 40_000,
    priceExcludesVat: false,
    registeredOn: new Date(now - 730 * day).toISOString().slice(0, 10),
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

const x5 = { id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] };
const a4 = { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [] };

const save = (extension: Extension, items: Record<string, unknown>) =>
  extension.context
    .serviceWorkers()[0]!
    .evaluate((stored) => chrome.storage.local.set(stored), items);

/** Puts the cars in storage, as browsing does. */
const store = (extension: Extension, cars: ReturnType<typeof car>[]) =>
  save(extension, { cars: Object.fromEntries(cars.map((each) => [each.id, each])) });

const listedIn = (page: Page) => page.getByRole('list', { name: /^Cars, / });

/** The names of the listed cars, in the order of their rows. */
const titlesIn = (page: Page) => listedIn(page).getByRole('heading', { level: 3 });

const orderIn = (page: Page) => page.getByRole('combobox', { name: 'Sort by' });

const modelIn = (page: Page) => page.getByRole('combobox', { name: 'Model' });

const heavy = () => car(1, { mileage: 38_000, dealer: 'Sytner Nottingham', reserved: true });
const normal = () => car(2, {});
const audi = () =>
  car(3, { make: 'Audi', model: 'A4 SALOON', price: 30_000, mileage: 24_000, exDemo: true });

test('lists the stored cars best first, with their reasons @smoke', async ({
  extension,
  sample,
}) => {
  // With a saved model, the popup opens on the shortlist.
  await save(extension, { models: [x5, a4] });
  const popup = await extension.open('popup.html');
  const list = popup.getByRole('list', { name: 'Cars, best first' });
  const cars = list.getByRole('article');
  const titles = titlesIn(popup);
  const article = (title: string) => popup.getByRole('article', { name: title });
  const reasons = (title: string) =>
    article(title).getByRole('list', { name: 'Reasons' }).getByRole('listitem');
  const open = (title: string) =>
    popup.getByRole('button', { name: `Details of ${title}` }).click();
  await expect(popup.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeVisible();
  await expect(cars).toHaveCount(0);

  // What browsing stores appears without a reload.
  await store(extension, [
    heavy(),
    normal(),
    audi(),
    car(4, { goneAt: Date.now() }),
    car(5, { removedByUser: true }),
    car(6, { lastSeenAt: Date.now() - 31 * day }),
  ]);
  await expect(titles).toHaveText([
    'BMW X5 ESTATE Car 2',
    'Audi A4 SALOON Car 3',
    'BMW X5 ESTATE Car 1',
  ]);

  const best = article('BMW X5 ESTATE Car 2');
  await expect(best.getByText('Score 90 out of 100', { exact: true })).toBeVisible();
  await expect(best).toContainText('16,000 miles');
  await expect(best).toContainText('£40,000');
  await expect(best).toContainText('Sytner Leicester');
  await open('BMW X5 ESTATE Car 2');
  await expect(best).toContainText(/Last seen: \d{1,2} [A-Z][a-z]+ \d{4}/);
  // The removed car isn't listed, and is still compared with.
  await expect(reasons('BMW X5 ESTATE Car 2')).toHaveText([
    'About 8,000 miles a year: normal',
    'Too few similar cars to compare (2 seen)',
  ]);
  await open('BMW X5 ESTATE Car 1');
  await expect(reasons('BMW X5 ESTATE Car 1')).toHaveText([
    'About 19,000 miles a year: heavy',
    'Too few similar cars to compare (2 seen)',
  ]);
  await expect(article('BMW X5 ESTATE Car 1')).toContainText('Reserved');
  await expect(article('Audi A4 SALOON Car 3')).toContainText('Ex-demonstrator');

  const model = modelIn(popup);
  await model.selectOption({ label: 'Audi A4' });
  await expect(titles).toHaveText(['Audi A4 SALOON Car 3']);
  await model.selectOption({ label: 'All models' });
  await expect(cars).toHaveCount(3);

  // A title opens its car page in a new tab, from the keyboard too.
  const page = `${address}vehicle-details/${idOf(2)}`;
  await sample(page, 'plain');
  const title = list.getByRole('link', { name: 'BMW X5 ESTATE Car 2' });
  await title.focus();
  const [tab] = await Promise.all([
    extension.context.waitForEvent('page'),
    popup.keyboard.press('Enter'),
  ]);
  await expect(tab).toHaveURL(page);
  await expect(popup).toHaveURL(/popup\.html$/);
});

/** Three cars that each of the five orders puts differently. */
const unlike = () => {
  const now = Date.now();
  const onDay = (ago: number) => new Date(now - ago * day).toISOString().slice(0, 10);
  return [
    car(1, { price: 40_000, mileage: 10_000, registeredOn: onDay(1_000) }),
    car(2, { price: 30_000, mileage: 60_000, registeredOn: onDay(900), lastSeenAt: now - day }),
    car(3, { price: 45_000, mileage: 5_000, registeredOn: onDay(600), lastSeenAt: now - 2 * day }),
  ];
};

const titlesOf = (numbers: number[]) => numbers.map((n) => `BMW X5 ESTATE Car ${n}`);

test('orders and narrows the rows, and brings both back when the popup opens again', async ({
  extension,
}) => {
  await save(extension, { models: [x5, a4] });
  await store(extension, [...unlike(), car(4, { make: 'Audi', model: 'A4 SALOON' })]);
  const popup = await extension.open('popup.html');
  await expect(titlesIn(popup)).toHaveCount(4);
  await modelIn(popup).selectOption({ label: 'BMW X5' });
  await expect(orderIn(popup).getByRole('option')).toHaveText([
    'Best first',
    'Lowest price',
    'Lowest mileage',
    'Newest',
    'Last seen',
  ]);

  const orders = [
    ['Lowest price', [2, 1, 3], 'Cars, lowest price first'],
    ['Lowest mileage', [3, 1, 2], 'Cars, lowest mileage first'],
    ['Newest', [3, 2, 1], 'Cars, newest first'],
    ['Last seen', [1, 2, 3], 'Cars, last seen first'],
    ['Best first', [1, 3, 2], 'Cars, best first'],
  ] as const;
  for (const [label, numbers, name] of orders) {
    await orderIn(popup).selectOption({ label });
    await expect(titlesIn(popup), label).toHaveText(titlesOf([...numbers]));
    await expect(popup.getByRole('list', { name })).toBeVisible();
  }

  // By keyboard too.
  await orderIn(popup).focus();
  await popup.keyboard.type('Lowest p');
  await expect(orderIn(popup)).toHaveValue('price');
  await expect(orderIn(popup)).toBeFocused();

  await popup.close();
  const again = await extension.open('popup.html');
  await expect(orderIn(again)).toHaveValue('price');
  await expect(modelIn(again)).toHaveValue('x5');
  await expect(titlesIn(again)).toHaveText(titlesOf([2, 1, 3]));

  // The chosen model is removed, and the list goes back to all.
  await save(extension, { models: [a4] });
  await expect(modelIn(again)).toHaveValue('');
  await expect(titlesIn(again)).toHaveText(['Audi A4 SALOON Car 4']);
});

test('has a Settings button that opens Settings', async ({ extension }) => {
  const shortlist = await extension.open('shortlist.html');
  const [settings] = await Promise.all([
    extension.context.waitForEvent('page'),
    shortlist.getByRole('button', { name: 'Settings' }).click(),
  ]);

  await expect(settings.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
});
