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

/** Opens the popup in a tab, on its Shortlist. With no saved model it opens on Setup. */
async function openShortlist(extension: Extension): Promise<Page> {
  const popup = await extension.open('popup.html');
  await popup.getByRole('button', { name: 'Shortlist' }).click();
  return popup;
}

/** Puts these in storage, as browsing and Setup do. */
const store = (page: Page, items: Record<string, unknown>) =>
  page.evaluate((stored) => chrome.storage.local.set(stored), items);

const carsOf = (...cars: ReturnType<typeof car>[]) =>
  Object.fromEntries(cars.map((each) => [each.id, each]));

test("says what to do while there's nothing to show", async ({ extension, sample }) => {
  const shortlist = await openShortlist(extension);
  const start = shortlist.getByText('Add a model to start');
  const browse = shortlist.getByText(/No cars to show/);
  await expect(start).toBeVisible();
  await expect(browse).toBeHidden();

  await shortlist.getByRole('button', { name: 'Add a model', exact: true }).press('Enter');
  await expect(shortlist.getByRole('heading', { level: 2, name: 'Setup' })).toBeFocused();
  await shortlist.getByRole('button', { name: 'Shortlist' }).press('Enter');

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
  const shortlist = await openShortlist(extension);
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
  const shortlist = await openShortlist(extension);
  await store(shortlist, {
    models,
    cars: carsOf(car(1, 7 * day), car(2, 6 * day)),
  });

  const article = (n: number) => shortlist.getByRole('article', { name: `BMW X5 ESTATE Car ${n}` });
  await expect(article(1)).toContainText('Not seen for 7 days, may be sold');
  await expect(article(2)).toBeVisible();
  await expect(article(2)).not.toContainText('may be sold');
});

test("says when the cars can't be read, and reads them at a press of Try again", async ({
  extension,
}) => {
  const shortlist = await openShortlist(extension);
  await expect(shortlist.getByText('Add a model to start')).toBeVisible();
  const said = shortlist.getByText("Your cars couldn't be read.");
  const again = shortlist.getByRole('button', { name: 'Try again' });
  await expect(again).toBeHidden();

  // The browser's storage fails for this page, until it is mended.
  await shortlist.evaluate(() => {
    const local = chrome.storage.local;
    const real = local.get;
    local.get = () => {
      local.get = real;
      return Promise.reject(new Error('made up'));
    };
  });
  // Only the shortlist reads again for a change of cars, so it is the one that meets the failure.
  await store(shortlist, { cars: carsOf(car(1, 0)) });
  await expect(said).toBeVisible();

  await again.press('Enter');
  await expect(shortlist.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeFocused();
  await expect(said).toBeHidden();
  await expect(again).toBeHidden();
});
