import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

const id = '11111111-1111-4111-8111-111111111111';
const car = new URL(`vehicle-details/${id}`, address).href;

const noteIn = (page: Page) => page.getByRole('region', { name: 'Pick of the Lot' });
const closeIn = (page: Page) =>
  noteIn(page).getByRole('button', { name: 'Close the Pick of the Lot note' });
/** The score and the three verdicts on the note, and what it says was read. */
const verdictsIn = (page: Page) => noteIn(page).getByRole('status').getByRole('listitem');
const readIn = (page: Page) => noteIn(page).getByRole('status').getByRole('paragraph');

/** The verdicts on the sample car of a model with no must-haves: it is the only car stored. */
const noMustHaves = ['Score 90 out of 100', 'Not compared', 'Normal miles', 'None set'];

/** Follows a model in Settings, with these must-haves. */
async function follow(
  extension: Extension,
  make: string,
  model: string,
  mustHaves: string[] = [],
): Promise<void> {
  const settings = await extension.open('settings.html');
  const form = settings.getByRole('form', { name: 'Add a model' });
  await form.getByRole('combobox', { name: 'Make' }).fill(make);
  await form.getByRole('combobox', { name: 'Model' }).fill(model);
  await form.getByRole('button', { name: 'Add model' }).click();
  await settings.getByRole('button', { name: `Must-haves of ${make} ${model}` }).click();
  const region = settings.getByRole('region', { name: `Must-haves of ${make} ${model}` });
  const name = region.getByRole('combobox', { name: 'Name' });
  for (const mustHave of mustHaves) {
    await name.fill(mustHave);
    await name.press('Enter');
    await expect(region.getByRole('status')).toHaveText(`Added ${mustHave}.`);
  }
  await settings.close();
}

/** What is stored under a key, as a page of the extension sees it. */
async function stored(extension: Extension, key: string): Promise<unknown> {
  const settings = await extension.open('settings.html');
  const found = await settings.evaluate(
    async (name) => (await chrome.storage.local.get(name))[name],
    key,
  );
  await settings.close();
  return found;
}

/** Whether the note is over any of the page's own links and buttons. */
const coversControls = (page: Page) =>
  page.evaluate(() => {
    const note = document
      .querySelector('pick-of-the-lot-note')!
      .shadowRoot!.querySelector('section')!
      .getBoundingClientRect();
    return [...document.querySelectorAll('a, button')].some((control) => {
      const box = control.getBoundingClientRect();
      return (
        box.right > note.left &&
        box.left < note.right &&
        box.bottom > note.top &&
        box.top < note.bottom
      );
    });
  });

/** The note adds nothing to wait for when there is none, and the content script runs just after the load. */
const settle = (page: Page) => page.waitForTimeout(1_000);

test('notes what was read on the page of a car of a saved model, and stores it @smoke', async ({
  extension,
  page,
  sample,
}) => {
  await sample(car, 'car');
  await page.goto(car);
  await settle(page);
  await expect(noteIn(page)).toHaveCount(0);

  await follow(extension, 'Audi', 'A4');
  await page.reload();
  await settle(page);
  await expect(noteIn(page)).toHaveCount(0);

  await follow(extension, 'BMW', 'X5', ['Panoramic roof', 'Tow bar']);
  await page.reload();
  await expect(readIn(page)).toHaveText('16 options read. Missing: Panoramic roof.');
  await expect(verdictsIn(page)).toHaveText([
    'No score',
    'Not compared',
    'Normal miles',
    'Missing: Panoramic roof',
  ]);
  // Each has the fill of its tone: neutral for no score, good for normal miles, bad for one that is missing.
  await expect(verdictsIn(page).nth(0)).toHaveCSS('background-color', 'rgb(233, 238, 243)');
  await expect(verdictsIn(page).nth(2)).toHaveCSS('background-color', 'rgb(227, 245, 234)');
  await expect(verdictsIn(page).nth(3)).toHaveCSS('background-color', 'rgb(253, 231, 231)');
  expect(await coversControls(page)).toBe(false);

  const cars = (await stored(extension, 'cars')) as Record<string, { options: string[] }>;
  expect(cars[id]!.options).toHaveLength(16);
  expect(cars[id]!.options).toEqual(expect.arrayContaining(['Tow Bar', 'Bluetooth']));
  expect(JSON.stringify(cars)).not.toMatch(/MADEUPREG|MADEUPVIN/);

  // By keyboard: it's the first thing on the page to come to.
  await page.bringToFront();
  await page.keyboard.press('Tab');
  await expect(closeIn(page)).toBeFocused();
  await expect(closeIn(page)).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Enter');
  await expect(noteIn(page)).toHaveCount(0);

  // With the mouse, at the size that 200% zoom leaves of a small laptop's window.
  await page.setViewportSize({ width: 640, height: 360 });
  await page.reload();
  await expect(noteIn(page)).toContainText('16 options read.');
  expect(await coversControls(page)).toBe(false);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(640);
  await closeIn(page).click();
  await expect(noteIn(page)).toHaveCount(0);
});

test('says when a car has gone, and when its details could not be read', async ({
  extension,
  page,
  sample,
}) => {
  await follow(extension, 'BMW', 'X5');
  await sample(car, 'car');
  await page.goto(car);
  await expect(readIn(page)).toHaveText('16 options read.');
  await expect(verdictsIn(page)).toHaveText(noMustHaves);

  await sample(car, 'car-gone');
  await page.reload();
  await expect(noteIn(page).getByRole('status')).toHaveText('This car is no longer for sale.');

  // A page without a data block.
  await sample(car, 'plain');
  await page.reload();
  await expect(noteIn(page).getByRole('status')).toHaveText(
    "This car's details couldn't be read. Sytner may have changed the page.",
  );
});

test("says when what a car page says couldn't be saved, here and on the shortlist", async ({
  extension,
  page,
  sample,
}) => {
  await follow(extension, 'BMW', 'X5');
  await sample(car, 'car');
  await page.goto(car);
  await expect(readIn(page)).toHaveText('16 options read.');

  // From here the worker can't write the cars, until it is started again.
  await extension.context.serviceWorkers()[0]!.evaluate(() => {
    const local = chrome.storage.local;
    const set = local.set.bind(local);
    local.set = async (items: object) => {
      if ('cars' in items) throw new Error('No room left.');
      await set(items);
    };
  });
  await sample(car, 'car-gone');
  await page.reload();
  await expect(noteIn(page).getByRole('status')).toHaveText(
    "Couldn't save what this page says. Try again.",
  );
  const shortlist = await extension.open('shortlist.html');
  const trouble = shortlist.getByText(/^Couldn't save new cars since /);
  await expect(trouble).toBeVisible();

  await extension.restart();
  await page.reload();
  await expect(noteIn(page).getByRole('status')).toHaveText('This car is no longer for sale.');
  await expect(trouble).toBeHidden();
});

test('says in plain words when something else went wrong with a car page', async ({
  extension,
  page,
  sample,
}) => {
  await follow(extension, 'BMW', 'X5');
  // From here the worker can't read what is stored for a car page, until it is started again.
  await extension.context.serviceWorkers()[0]!.evaluate(() => {
    const local = chrome.storage.local;
    const get = local.get.bind(local) as (keys: unknown) => Promise<object>;
    local.get = (async (keys: unknown) => {
      if (Array.isArray(keys) && keys.includes('readTrouble')) throw new Error('Made up.');
      return get(keys);
    }) as typeof local.get;
  });
  await sample(car, 'car');
  await page.goto(car);
  await expect(noteIn(page).getByRole('status')).toHaveText(
    "Pick of the Lot couldn't check this car. Reload the page to try again.",
  );

  await extension.restart();
  await page.reload();
  await expect(readIn(page)).toHaveText('16 options read.');
  await expect(verdictsIn(page)).toHaveText(noMustHaves);
});
