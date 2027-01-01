import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

const id = '11111111-1111-4111-8111-111111111111';
const car = new URL(`vehicle-details/${id}`, address).href;
const search = new URL('used-cars', address).href;

const noteIn = (page: Page) => page.getByRole('region', { name: 'Pick of the Lot' });
const verdictsIn = (page: Page) => noteIn(page).getByRole('status').getByRole('listitem');
/** The second of the three verdicts, after the score and the price. */
const mileageIn = (page: Page) => verdictsIn(page).nth(2);
const askFor = "Reload this page to read this car's options";

/** Follows a model in the popup's Setup, which it opens on with no saved model, and closes it. */
async function follow(extension: Extension): Promise<void> {
  const popup = await extension.open('popup.html');
  // Until the models are read, it isn't known whether the fields for a typed one are open.
  await expect(popup.getByRole('searchbox')).toBeEnabled();
  const form = popup.getByRole('form', { name: 'Type a model' });
  // They are when no model has been seen.
  if (await form.isHidden()) {
    await popup.getByRole('button', { name: 'Type a model instead' }).click();
  }
  await form.getByRole('textbox', { name: 'Make' }).fill('BMW');
  await form.getByRole('textbox', { name: 'Model' }).fill('X5');
  await form.getByRole('button', { name: 'Add model' }).click();
  await expect(popup.getByRole('list', { name: 'Models', exact: true })).toContainText('BMW X5');
  await popup.close();
}

/** Opens the popup on its Setup screen, and returns what saves mileage numbers there. */
async function mileageNumbers(extension: Extension) {
  const popup = await extension.open('popup.html');
  await popup.getByRole('button', { name: 'Setup' }).click();
  return {
    popup,
    async save(normal: number, heavy: number): Promise<void> {
      await popup.getByLabel('Normal miles a year').fill(`${normal}`);
      await popup.getByLabel('Heavy miles a year').fill(`${heavy}`);
      await popup.getByRole('button', { name: 'Save' }).click();
      await expect(popup.getByRole('form', { name: 'Mileage' }).getByRole('status')).toHaveText(
        'Saved.',
      );
    },
  };
}

/** When the sample car was last seen, as it is stored. */
const lastSeenAt = (popup: Page) =>
  popup.evaluate(async (carId) => {
    const { cars } = await chrome.storage.local.get('cars');
    return (cars as Record<string, { lastSeenAt: number }>)[carId]!.lastSeenAt;
  }, id);

/** Time for a note to come or to change, when the flow expects that it doesn't. */
const settle = (page: Page) => page.waitForTimeout(1_000);

test('changes the note on an open car page after a change in the popup @smoke', async ({
  extension,
  context,
  page,
  sample,
}) => {
  // A search with the car's card is open too, as when the car was opened from it.
  await sample(search, 'search');
  await (await context.newPage()).goto(search);
  await sample(car, 'car');
  await page.bringToFront();
  await page.goto(car);
  await settle(page);
  await expect(noteIn(page)).toHaveCount(0);
  // A reload would lose this.
  await page.evaluate(() => document.body.setAttribute('data-loaded-once', ''));

  // The car of a model that was just added gets its note.
  await follow(extension);
  await expect(mileageIn(page)).toHaveText('Normal miles');
  await expect(noteIn(page).getByRole('status')).toContainText('16 options read.');
  await page.evaluate(() =>
    document.querySelector('pick-of-the-lot-note')!.setAttribute('data-first', ''),
  );

  const { popup, save } = await mileageNumbers(extension);
  const seen = await lastSeenAt(popup);
  await save(1_000, 2_000);
  await expect(mileageIn(page)).toHaveText('Heavy miles');
  // The same note, changed, and no new sighting of the car.
  await expect(page.locator('pick-of-the-lot-note[data-first]')).toHaveCount(1);
  await expect(page.locator('pick-of-the-lot-note')).toHaveCount(1);
  expect(await lastSeenAt(popup)).toBe(seen);

  // A note that the user closed stays closed.
  await page.bringToFront();
  await noteIn(page).getByRole('button', { name: 'Close the Pick of the Lot note' }).click();
  await save(10_000, 15_000);
  await settle(page);
  await expect(noteIn(page)).toHaveCount(0);
  await expect(page.locator('body[data-loaded-once]')).toHaveCount(1);

  // Until the next page.
  await page.reload();
  await expect(mileageIn(page)).toHaveText('Normal miles');
});

test('keeps asking for a reload after a change, and stops when the extension is updated', async ({
  extension,
  page,
  sample,
}) => {
  await follow(extension);
  await sample(search, 'search');
  await sample(car, 'car');
  await page.goto(search);
  await page.evaluate((to) => {
    history.pushState(null, '', to);
    document.querySelector('h1')!.textContent = 'Moved to a car';
  }, car);
  await expect(noteIn(page).getByRole('status')).toHaveText(askFor);

  const { save } = await mileageNumbers(extension);
  await save(1_000, 2_000);
  await settle(page);
  await expect(noteIn(page).getByRole('status')).toHaveText(askFor);
  await expect(noteIn(page).getByRole('button', { name: 'Reload' })).toBeVisible();

  // As an update does: the content script in the open page is cut off from the extension.
  await extension.context
    .serviceWorkers()[0]!
    .evaluate(() => void setTimeout(() => chrome.runtime.reload(), 100));
  await page.waitForTimeout(2_000);
  await page.evaluate(
    (to) => {
      history.pushState(null, '', to);
      document.querySelector('h1')!.textContent = 'Moved to another car';
    },
    car.replaceAll('1', '2'),
  );

  // It can send nothing for the next car page, and says nothing of it.
  await settle(page);
  await expect(noteIn(page)).toHaveCount(0);
});
