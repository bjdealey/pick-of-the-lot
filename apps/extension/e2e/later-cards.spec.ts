import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

type Page = Awaited<ReturnType<Extension['open']>>;
type Locator = ReturnType<Page['locator']>;

// The sample has no script of the site's, so the flow changes the page as "Show more" and a changed filter do.

const search = new URL('used-cars', address).href;
const idOf = (digit: number) => '11111111-1111-4111-8111-111111111111'.replaceAll('1', `${digit}`);

const labelsIn = (card: Locator) => card.getByRole('list', { name: 'Pick of the Lot' });
const wordsIn = (card: Locator) => labelsIn(card).getByRole('listitem');

/** Follows the BMW X5 in Settings, with a tow bar as its must-have. */
async function follow(extension: Extension): Promise<void> {
  const settings = await extension.open('settings.html');
  const form = settings.getByRole('form', { name: 'Add a model' });
  await form.getByRole('combobox', { name: 'Make' }).fill('BMW');
  await form.getByRole('combobox', { name: 'Model' }).fill('X5');
  await form.getByRole('button', { name: 'Add model' }).click();
  await settings.getByRole('button', { name: 'Must-haves of BMW X5' }).click();
  const mustHaves = settings.getByRole('region', { name: 'Must-haves of BMW X5' });
  const name = mustHaves.getByRole('combobox', { name: 'Name' });
  await name.fill('Tow bar');
  await name.press('Enter');
  await expect(mustHaves.getByRole('status')).toHaveText('Added Tow bar.');
  await settings.close();
}

test('labels cards that appear or change later, without a reload', async ({
  extension,
  page,
  sample,
}) => {
  await follow(extension);
  await sample(search, 'search');
  await page.goto(search);
  // A reload would lose this.
  await page.evaluate(() => document.body.setAttribute('data-loaded-once', ''));

  const card = (digit: number) => page.locator(`article[data-vehicle-id="${idOf(digit)}"]`);
  await expect(wordsIn(card(1))).toHaveText([
    'Score 45 out of 100',
    'Heavy miles',
    'Open to check options',
  ]);
  await expect(wordsIn(card(4))).toHaveText(['Score 85 out of 100', 'Open to check options']);

  // The browser stops the worker while the user reads the page.
  await extension.restart();

  // "Show more": another X5, and a car of a model that isn't followed.
  await page.locator('main').evaluate(
    (main, cards) => {
      for (const { id, make, model } of cards)
        main.insertAdjacentHTML(
          'beforeend',
          `<article data-vehicle-id="${id}" data-vehicle-make="${make}" data-vehicle-model="${model}"
             data-vehicle-price="27000">
             <h3><a href="/vehicle-details/${id}">${make} ${model}, later</a></h3>
             <p class="vehicle-card__variant__a1">3.0 xDrive 5dr Auto, 2024</p>
             <ul><li>180,000 miles</li></ul>
             <button type="button">Reserve</button>
           </article>`,
        );
    },
    [
      { id: idOf(5), make: 'BMW', model: 'X5' },
      { id: idOf(6), make: 'Audi', model: 'A4' },
    ],
  );
  await expect(wordsIn(card(5))).toHaveText([
    'Score 45 out of 100',
    'Heavy miles',
    'Open to check options',
  ]);
  await expect(labelsIn(card(6))).toHaveCount(0);

  // A changed filter: the site keeps the first card's elements, and shows another car in them.
  await card(1).evaluate((element, id) => {
    element.setAttribute('data-vehicle-id', id);
    element.querySelector('li:last-of-type')!.firstChild!.textContent = '2,000 miles';
  }, idOf(7));
  await expect(wordsIn(card(7))).toHaveText(['Score 85 out of 100', 'Open to check options']);
  await expect(labelsIn(card(7))).toHaveCount(1);

  // And the last card shows a model that isn't followed.
  await card(4).evaluate((element, id) => {
    element.setAttribute('data-vehicle-id', id);
    element.setAttribute('data-vehicle-make', 'Audi');
    element.setAttribute('data-vehicle-model', 'A4');
  }, idOf(8));
  await expect(labelsIn(card(8))).toHaveCount(0);

  await expect(page.locator('body[data-loaded-once]')).toHaveCount(1);
});
