import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

const day = 24 * 60 * 60 * 1000;

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const models = [{ id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] }];

/** A stored car that was seen this long ago. */
function car(n: number, unseenFor: number) {
  const seen = Date.now() - unseenFor;
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: new Date(seen).getUTCFullYear() - 2,
    mileage: 16_000,
    price: 40_000,
    priceExcludesVat: false,
    registeredOn: null,
    dealer: 'Sytner Leicester',
    exDemo: false,
    reserved: false,
    options: null,
    firstSeenAt: seen,
    lastSeenAt: seen,
    readAt: null,
    goneAt: null,
    removedByUser: false,
  };
}

/** Puts these in storage, as browsing and Settings do. */
const store = (page: Page, items: Record<string, unknown>) =>
  page.evaluate((stored) => chrome.storage.local.set(stored), items);

const carsOf = (...cars: ReturnType<typeof car>[]) =>
  Object.fromEntries(cars.map((each) => [each.id, each]));

test("says what to do while there's nothing to show", async ({ extension, sample }) => {
  const shortlist = await extension.open('shortlist.html');
  const start = shortlist.getByText('Add a model to start');
  const browse = shortlist.getByText(/No cars to show/);
  await expect(start).toBeVisible();
  await expect(browse).toBeHidden();

  const [settings] = await Promise.all([
    extension.context.waitForEvent('page'),
    shortlist.getByRole('button', { name: 'Add a model' }).press('Enter'),
  ]);
  await expect(settings.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
  await settings.close();

  await store(shortlist, { models });
  await expect(browse).toBeVisible();
  await expect(browse).toContainText('look through the results for your models');
  await expect(start).toBeHidden();

  const search = new URL('search', address).href;
  await sample(search, 'plain');
  const [tab] = await Promise.all([
    extension.context.waitForEvent('page'),
    shortlist.getByRole('link', { name: "open Sytner's search" }).press('Enter'),
  ]);
  await expect(tab).toHaveURL(search);
  await tab.close();

  await store(shortlist, { cars: carsOf(car(1, 0)) });
  await expect(shortlist.getByRole('article')).toHaveCount(1);
  await expect(browse).toBeHidden();
});

test("says since when cars couldn't be read or saved, until a save works", async ({
  extension,
  page,
  sample,
}) => {
  const shortlist = await extension.open('shortlist.html');
  const read = shortlist.getByText(/^Some cars on Sytner couldn't be read/);
  const saved = shortlist.getByText(/^Couldn't save new cars/);
  const since = (date: string) =>
    `Some cars on Sytner couldn't be read since ${date}. The site may have changed.`;
  await expect(read).toBeHidden();
  await expect(saved).toBeHidden();

  await store(shortlist, {
    models,
    readTrouble: {
      cardsSince: Date.parse('2026-12-05T12:00:00Z'),
      carPagesSince: Date.parse('2026-12-09T12:00:00Z'),
      savingSince: Date.parse('2026-12-07T12:00:00Z'),
    },
  });
  await expect(read).toHaveText(since('5 December 2026'));
  await expect(saved).toHaveText("Couldn't save new cars since 7 December 2026");

  // Browsing reads the cards and saves their cars. The trouble with car pages stays.
  const search = new URL('used-cars', address).href;
  await sample(search, 'search');
  await page.goto(search);
  await expect(saved).toBeHidden();
  await expect(read).toHaveText(since('9 December 2026'));
  await expect(shortlist.getByRole('article')).not.toHaveCount(0);
});

test('says that a car unseen for 7 days may be sold', async ({ extension }) => {
  const shortlist = await extension.open('shortlist.html');
  await store(shortlist, {
    models,
    cars: carsOf(car(1, 7 * day), car(2, 6 * day)),
  });

  const article = (n: number) => shortlist.getByRole('article', { name: `BMW X5 ESTATE Car ${n}` });
  await expect(article(1)).toContainText('Not seen for 7 days, may be sold');
  await expect(article(2)).toBeVisible();
  await expect(article(2)).not.toContainText('may be sold');
});
