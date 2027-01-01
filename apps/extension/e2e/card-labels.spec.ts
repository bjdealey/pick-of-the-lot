import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

type Page = Awaited<ReturnType<Extension['open']>>;
type Locator = ReturnType<Page['locator']>;

const search = new URL('used-cars', address).href;
const idOf = (digit: number) => '11111111-1111-4111-8111-111111111111'.replaceAll('1', `${digit}`);
const first = new URL(`vehicle-details/${idOf(1)}`, address).href;

const labelsIn = (card: Locator) => card.getByRole('list', { name: 'Pick of the Lot' });

/** Adds the model in Settings, and gives it a must-have. */
async function follow(extension: Extension, make: string, model: string): Promise<void> {
  const settings = await extension.open('settings.html');
  const form = settings.getByRole('form', { name: 'Add a model' });
  await form.getByRole('combobox', { name: 'Make' }).fill(make);
  await form.getByRole('combobox', { name: 'Model' }).fill(model);
  await form.getByRole('button', { name: 'Add model' }).click();
  await expect(settings.getByRole('list', { name: 'Models' })).toContainText(`${make} ${model}`);
  // Settings can't set must-haves yet, so this sends what it will send.
  const answer = await settings.evaluate(async () => {
    const { models } = await chrome.storage.local.get<{ models: object[] }>('models');
    const mustHaves = [{ name: 'Tow bar', wordings: ['Tow bar', 'towbar'] }];
    return chrome.runtime.sendMessage({
      type: 'save-model',
      model: { ...models![0], mustHaves },
    });
  });
  expect(answer).toEqual({ ok: true, value: null });
  await settings.close();
}

/** How far each label's text stands out from its fill, as WCAG 2.2 counts it: 1 to 21. */
const contrasts = (labels: Locator) =>
  labels.getByRole('listitem').evaluateAll((items) =>
    items.map((item) => {
      const lightness = (colour: string) => {
        const [red, green, blue] = (colour.match(/[\d.]+/g) ?? []).map((part) => {
          const share = Number(part) / 255;
          return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
      };
      const { color, backgroundColor } = getComputedStyle(item);
      const [dark, light] = [lightness(color), lightness(backgroundColor)].sort((a, b) => a - b);
      return (light! + 0.05) / (dark! + 0.05);
    }),
  );

/** Whether the card's labels are over any of the card's own links and buttons. */
const covered = (card: Locator) =>
  card.evaluate((element) => {
    const labels = element.querySelector('pick-of-the-lot-labels')!.getBoundingClientRect();
    return [...element.querySelectorAll('a, button')].some((control) => {
      const box = control.getBoundingClientRect();
      return box.bottom > labels.top && box.top < labels.bottom;
    });
  });

test('labels the cards of a saved model in a search @smoke', async ({
  extension,
  page,
  sample,
}) => {
  await follow(extension, 'BMW', 'X5');
  await sample(search, 'search');
  await sample(first, 'plain');
  await page.goto(search);

  const card = (digit: number) => page.locator(`article[data-vehicle-id="${idOf(digit)}"]`);
  await expect(labelsIn(card(1)).getByRole('listitem')).toHaveText([
    'Score 45 out of 100',
    'Heavy miles',
    'Open to check options',
  ]);
  await expect(labelsIn(card(4)).getByRole('listitem')).toHaveText([
    'Score 85 out of 100',
    'Open to check options',
  ]);
  // A screen reader hears what the score is out of, and it takes no room on the card.
  await expect(labelsIn(card(1))).toMatchAriaSnapshot(`
    - list "Pick of the Lot":
      - listitem: Score 45 out of 100
      - listitem: Heavy miles
      - listitem: Open to check options
  `);
  const heard = await labelsIn(card(1)).getByText('out of 100').boundingBox();
  expect([heard?.width, heard?.height]).toEqual([1, 1]);
  // Each score has the tone of its number.
  await expect(labelsIn(card(1)).getByRole('listitem').first()).toHaveAttribute('data-tone', 'bad');
  await expect(labelsIn(card(4)).getByRole('listitem').first()).toHaveAttribute(
    'data-tone',
    'good',
  );
  // Another model, and a card that can't be read.
  await expect(labelsIn(card(2))).toHaveCount(0);
  await expect(labelsIn(card(3))).toHaveCount(0);

  const order = await page
    .locator('article')
    .evaluateAll((cards) => cards.map((one) => one.getAttribute('data-vehicle-id')));
  expect(order).toEqual([1, 2, 3, 4].map(idOf));
  for (const ratio of await contrasts(labelsIn(card(1)))) expect(ratio).toBeGreaterThanOrEqual(4.5);
  expect(await covered(card(1))).toBe(false);
  expect(await covered(card(4))).toBe(false);

  await card(1).getByRole('button', { name: 'Reserve' }).click({ trial: true });
  await card(1).getByRole('link', { name: 'BMW X5, first' }).click();
  await expect(page).toHaveURL(first);
});
