import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

type Page = Awaited<ReturnType<Extension['open']>>;
type Cars = Record<string, { lastSeenAt: number; mileage?: number; options: string[] | null }>;

// The samples have no script of the site's, so the flow moves within the site as that does: a new address and other
// things on the page, without a page load. The data block stays the one of the page that was loaded.

const idOf = (digit: number) => '11111111-1111-4111-8111-111111111111'.replaceAll('1', `${digit}`);
const first = idOf(1);
const second = idOf(5);
const search = new URL('used-cars', address).href;
const carPage = (id: string) => new URL(`vehicle-details/${id}`, address).href;

const noteIn = (page: Page) => page.getByRole('region', { name: 'Pick of the Lot' });
const reloadIn = (page: Page) => noteIn(page).getByRole('button', { name: 'Reload' });
const askFor = "Reload this page to read this car's options";
/** The score and the three verdicts on the note, and what it says was read. */
const verdictsIn = (page: Page) => noteIn(page).getByRole('status').getByRole('listitem');
const readIn = (page: Page) => noteIn(page).getByRole('status').getByRole('paragraph');

/** The note adds nothing to wait for when there is none. */
const settle = (page: Page) => page.waitForTimeout(1_000);

/** Marks the page, so that a reload shows: it loses the mark. */
const mark = (page: Page) =>
  page.evaluate(() => document.body.setAttribute('data-loaded-once', ''));
const marked = (page: Page) => page.locator('body[data-loaded-once]');

async function move(page: Page, to: string): Promise<void> {
  await page.evaluate((address) => {
    history.pushState(null, '', address);
    document.querySelector('h1')!.textContent = `Moved to ${location.pathname}`;
  }, to);
}

async function follow(extension: Extension): Promise<void> {
  const settings = await extension.open('settings.html');
  const form = settings.getByRole('form', { name: 'Add a model' });
  await form.getByRole('combobox', { name: 'Make' }).fill('BMW');
  await form.getByRole('combobox', { name: 'Model' }).fill('X5');
  await form.getByRole('button', { name: 'Add model' }).click();
  await expect(settings.getByRole('button', { name: 'Must-haves of BMW X5' })).toBeVisible();
  await settings.close();
}

/** The stored cars, as a page of the extension sees them. */
async function storedCars(extension: Extension): Promise<Cars> {
  const settings = await extension.open('settings.html');
  const cars = await settings.evaluate(
    async () => (await chrome.storage.local.get('cars')).cars ?? {},
  );
  await settings.close();
  return cars as Cars;
}

test('asks for a reload after a move from a search to a car page @smoke', async ({
  extension,
  page,
  sample,
}) => {
  await sample(search, 'search');
  await sample(carPage(first), 'car');

  // With no saved models, nothing shows.
  await page.goto(search);
  await move(page, carPage(first));
  await settle(page);
  await expect(noteIn(page)).toHaveCount(0);

  await follow(extension);
  await page.goto(search);
  await mark(page);
  await move(page, carPage(first));
  await expect(noteIn(page).getByRole('status')).toHaveText(askFor);

  // It waits for the button.
  await settle(page);
  await expect(marked(page)).toHaveCount(1);
  // What is stored of the car is what its card said: no options.
  expect((await storedCars(extension))[first]!.options).toBeNull();

  // Moving on to a page that isn't a car page takes the note away.
  await move(page, search);
  await expect(noteIn(page)).toHaveCount(0);
  await move(page, carPage(first));
  await expect(noteIn(page).getByRole('status')).toHaveText(askFor);

  // By keyboard, at the size that 200% zoom leaves of a small laptop's window.
  await page.setViewportSize({ width: 640, height: 360 });
  await page.bringToFront();
  await page.keyboard.press('Tab');
  await expect(reloadIn(page)).toBeFocused();
  await expect(reloadIn(page)).toHaveCSS('outline-style', 'solid');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
  await page.keyboard.press('Enter');

  await expect(readIn(page)).toHaveText('16 options read.');
  await expect(verdictsIn(page)).toHaveText([
    'Score 90 out of 100',
    'Not compared',
    'Normal miles',
    'None set',
  ]);
  await expect(marked(page)).toHaveCount(0);
  await expect(reloadIn(page)).toHaveCount(0);
  expect((await storedCars(extension))[first]!.options).toHaveLength(16);
});

test("never stores one car's facts for the next one", async ({ extension, page, sample }) => {
  await follow(extension);
  await sample(carPage(first), 'car');
  await sample(carPage(second), 'car-second');
  await sample(search, 'plain');

  await page.goto(carPage(first));
  await expect(readIn(page)).toHaveText('16 options read.');
  const before = await storedCars(extension);
  expect(Object.keys(before)).toEqual([first]);

  await page.bringToFront();
  await mark(page);
  await move(page, carPage(second));
  await expect(noteIn(page).getByRole('status')).toHaveText(askFor);
  await settle(page);
  await expect(marked(page)).toHaveCount(1);
  // Nothing of the second car, and nothing new of the first.
  expect(await storedCars(extension)).toEqual(before);

  await page.bringToFront();
  await reloadIn(page).click();
  await expect(readIn(page)).toHaveText('2 options read.');
  // The second sample has no year, so its miles can't be judged.
  await expect(verdictsIn(page).nth(2)).toHaveText('Not judged');
  await expect(marked(page)).toHaveCount(0);
  const after = await storedCars(extension);
  expect(after[second]).toMatchObject({ mileage: 9000, options: ['Tow Bar', 'Head Up Display'] });
  expect(after[first]).toEqual(before[first]);

  await move(page, search);
  await expect(noteIn(page)).toHaveCount(0);
});
