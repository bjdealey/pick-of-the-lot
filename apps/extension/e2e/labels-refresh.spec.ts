import { expect, test } from './factory/extension.ts';
import { address } from './site.ts';

const search = new URL('used-cars', address).href;
const idOf = (digit: number) => '11111111-1111-4111-8111-111111111111'.replaceAll('1', `${digit}`);
/** The car of the sample car page, and of the search's first card. */
const car = new URL(`vehicle-details/${idOf(1)}`, address).href;

test('changes the labels in an open tab after a change in Settings or in another tab', async ({
  extension,
  context,
  page,
  sample,
}) => {
  const settings = await extension.open('settings.html');
  const form = settings.getByRole('form', { name: 'Add a model' });
  await form.getByRole('combobox', { name: 'Make' }).fill('BMW');
  await form.getByRole('combobox', { name: 'Model' }).fill('X5');
  await form.getByRole('button', { name: 'Add model' }).click();
  await expect(settings.getByRole('list', { name: 'Models' })).toContainText('BMW X5');

  await sample(search, 'search');
  await sample(car, 'car');
  await page.goto(search);
  // A reload would lose this.
  await page.evaluate(() => document.body.setAttribute('data-loaded-once', ''));

  const card = (digit: number) => page.locator(`article[data-vehicle-id="${idOf(digit)}"]`);
  const wordsIn = (digit: number) =>
    card(digit).getByRole('list', { name: 'Pick of the Lot' }).getByRole('listitem');

  // The last card shows a car of about 20,000 miles a year, whatever the day: heavy until the numbers change.
  await card(4).evaluate((element, year) => {
    element.querySelector('p')!.textContent = `3.0 xDrive 5dr Auto, ${year}`;
    element.querySelector('li')!.textContent = '60,000 miles';
  }, new Date().getUTCFullYear() - 3);
  await expect(wordsIn(1)).toHaveText(['Heavy miles']);
  await expect(wordsIn(4)).toHaveText(['Heavy miles']);

  // A mileage number.
  await settings.getByLabel('Heavy miles a year').fill('40000');
  await settings.getByRole('button', { name: 'Save' }).click();
  await expect(wordsIn(4)).toHaveText(['High miles']);

  // A must-have.
  await settings.getByRole('button', { name: 'Must-haves of BMW X5' }).click();
  const mustHaves = settings.getByRole('region', { name: 'Must-haves of BMW X5' });
  const name = mustHaves.getByRole('combobox', { name: 'Name' });
  await name.fill('Panoramic roof');
  await name.press('Enter');
  await expect(mustHaves.getByRole('status')).toHaveText('Added Panoramic roof.');
  await expect(wordsIn(1)).toHaveText(['Heavy miles', 'Open to check options']);
  await expect(wordsIn(4)).toHaveText(['High miles', 'Open to check options']);

  // A car that is read in a second tab. "Open to check options" no longer holds for it.
  const second = await context.newPage();
  await second.goto(car);
  await expect(second.getByRole('region', { name: 'Pick of the Lot' })).toContainText(
    'Missing: Panoramic roof.',
  );
  // Its page says far fewer miles than its card in the first tab, which doesn't put its own figure back.
  await expect(wordsIn(1)).toHaveText(['Missing: Panoramic roof']);
  await expect(wordsIn(4)).toHaveText(['High miles', 'Open to check options']);

  // Without the model, no label holds.
  await settings.getByRole('button', { name: 'Remove BMW X5' }).click();
  await settings
    .getByRole('group', { name: 'Remove BMW X5? Its cars are removed too.' })
    .getByRole('button', { name: 'Remove BMW X5' })
    .click();
  await expect(card(1).getByRole('list', { name: 'Pick of the Lot' })).toHaveCount(0);
  await expect(card(4).getByRole('list', { name: 'Pick of the Lot' })).toHaveCount(0);

  await expect(page.locator('body[data-loaded-once]')).toHaveCount(1);
});

test('says on the shortlist when labels could not be worked out, until they can be', async ({
  extension,
  page,
  sample,
}) => {
  const settings = await extension.open('settings.html');
  const form = settings.getByRole('form', { name: 'Add a model' });
  await form.getByRole('combobox', { name: 'Make' }).fill('BMW');
  await form.getByRole('combobox', { name: 'Model' }).fill('X5');
  await form.getByRole('button', { name: 'Add model' }).click();
  await expect(settings.getByRole('list', { name: 'Models' })).toContainText('BMW X5');
  await settings.close();

  // From here the worker can't work labels out, until it is started again. It still saves the cars.
  await extension.context.serviceWorkers()[0]!.evaluate(() => {
    const local = chrome.storage.local;
    const get = local.get.bind(local) as (keys: unknown) => Promise<object>;
    local.get = (async (keys: unknown) => {
      if (keys === 'settings') throw new Error('Made up.');
      return get(keys);
    }) as typeof local.get;
  });
  await sample(search, 'search');
  await page.goto(search);
  const shortlist = await extension.open('shortlist.html');
  const trouble = shortlist.getByText(/^Couldn't work out labels for cars since /);
  await expect(trouble).toBeVisible();
  await expect(shortlist.getByRole('article')).not.toHaveCount(0);
  await expect(shortlist.getByText(/^Couldn't save new cars since /)).toBeHidden();
  await expect(page.getByRole('list', { name: 'Pick of the Lot' })).toHaveCount(0);

  await extension.restart();
  await page.reload();
  await expect(page.getByRole('list', { name: 'Pick of the Lot' })).not.toHaveCount(0);
  await expect(trouble).toBeHidden();
});
