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

/** Puts the cars in storage, as browsing does, with the models that they belong to. */
async function store(page: Page, cars: ReturnType<typeof car>[]): Promise<void> {
  await page.evaluate((items) => chrome.storage.local.set(items), {
    models: [
      { id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] },
      { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [] },
    ],
    cars: Object.fromEntries(cars.map((each) => [each.id, each])),
  });
}

const heavy = () => car(1, { mileage: 38_000, dealer: 'Sytner Nottingham', reserved: true });
const normal = () => car(2, {});
const audi = () =>
  car(3, { make: 'Audi', model: 'A4 SALOON', price: 30_000, mileage: 24_000, exDemo: true });

test('lists the stored cars best first, with their reasons @smoke', async ({
  extension,
  sample,
}) => {
  const shortlist = await extension.open('shortlist.html');
  const list = shortlist.getByRole('list', { name: 'Cars, best first' });
  const cars = list.getByRole('article');
  const titles = list.getByRole('heading', { level: 2 });
  const article = (title: string) => list.getByRole('article', { name: title });
  const reasons = (title: string) =>
    article(title).getByRole('list', { name: 'Reasons' }).getByRole('listitem');
  await expect(shortlist.getByRole('heading', { level: 1, name: 'Shortlist' })).toBeVisible();
  await expect(cars).toHaveCount(0);

  // What browsing stores appears without a reload.
  await store(shortlist, [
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
  await expect(best).toContainText('Score: 90 out of 100');
  await expect(best).toContainText('Mileage: 16,000 miles');
  await expect(best).toContainText('Price: £40,000');
  await expect(best).toContainText('Dealer: Sytner Leicester');
  await expect(best).toContainText(/Last seen: \d{1,2} [A-Z][a-z]+ \d{4}/);
  // The removed car isn't listed, and is still compared with.
  await expect(reasons('BMW X5 ESTATE Car 2')).toHaveText([
    'About 8,000 miles a year: normal',
    'Too few similar cars to compare (2 seen)',
  ]);
  await expect(reasons('BMW X5 ESTATE Car 1')).toHaveText([
    'About 19,000 miles a year: heavy',
    'Too few similar cars to compare (2 seen)',
  ]);
  await expect(article('BMW X5 ESTATE Car 1')).toContainText('Reserved');
  await expect(article('Audi A4 SALOON Car 3')).toContainText('Ex-demonstrator');

  const model = shortlist.getByRole('combobox', { name: 'Model' });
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
    shortlist.keyboard.press('Enter'),
  ]);
  await expect(tab).toHaveURL(page);
  await expect(shortlist).toHaveURL(/shortlist\.html$/);
});

test('has a Settings button that opens Settings', async ({ extension }) => {
  const shortlist = await extension.open('shortlist.html');
  const [settings] = await Promise.all([
    extension.context.waitForEvent('page'),
    shortlist.getByRole('button', { name: 'Settings' }).click(),
  ]);

  await expect(settings.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
});
