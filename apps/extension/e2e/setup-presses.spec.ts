import { expect, test, type Extension } from './factory/extension.ts';
import { resize } from './setup.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

// Setting a model up by pressing. The popup is the extension's own page, so these flows need no sample of the site.

const starters = [
  'Panoramic roof',
  'Heated seats',
  '360 camera',
  'Head-up display',
  'Adaptive cruise',
  'Apple CarPlay',
  'Electric tailgate',
  'Keyless entry',
  'Tow bar',
];

function parts(popup: Page) {
  const usual = popup.getByRole('group', { name: 'Usual must-haves' });
  return {
    usual,
    button: (name: string) => usual.getByRole('button', { name, exact: true }),
    pressed: usual.getByRole('button', { pressed: true }),
    add: popup.getByRole('button', { name: 'Add BMW X5' }),
    model: popup.getByRole('button', { name: 'BMW X5', exact: true }),
    listed: popup
      .getByRole('list', { name: 'Must-haves of BMW X5' })
      .getByRole('listitem')
      .locator('> span'),
    status: popup.getByRole('status').filter({ hasText: "Couldn't save" }),
  };
}

/** The empty popup, after browsing has seen one model. */
async function openSeen(extension: Extension): Promise<Page> {
  const popup = await extension.open('popup.html');
  await popup.evaluate(() =>
    chrome.storage.local.set({ seenModels: [{ make: 'BMW', model: 'X5' }] }),
  );
  await expect(parts(popup).add).toBeVisible();
  return popup;
}

/** The names and wordings of the first saved model's must-haves. */
const stored = (popup: Page) =>
  popup.evaluate(async () => {
    const { models } = await chrome.storage.local.get('models');
    const [first] = models as { mustHaves: { name: string; wordings: string[] }[] }[];
    return first?.mustHaves ?? [];
  });

const storedNames = async (popup: Page) => (await stored(popup)).map(({ name }) => name);

/** How much wider what scrolls is than its room. */
const overflow = (popup: Page) =>
  popup.evaluate(() => {
    const main = document.querySelector('main')!;
    return main.scrollWidth - main.clientWidth;
  });

test('saves a seen model and three must-haves in six presses at most, with no typing @smoke', async ({
  extension,
}) => {
  const popup = await openSeen(extension);
  const { add, button, pressed, listed, model } = parts(popup);
  // Counted in the page, so that nothing gets past the count.
  const counted = await popup.evaluateHandle(() => {
    const counts = { presses: 0, typed: 0 };
    document.addEventListener('click', () => (counts.presses += 1), true);
    for (const kind of ['keydown', 'input'])
      document.addEventListener(kind, () => (counts.typed += 1), true);
    return counts;
  });

  await add.click();
  await button('Panoramic roof').click();
  await button('Heated seats').click();
  await button('Tow bar').click();

  await expect(listed).toHaveText(['Panoramic roof', 'Heated seats', 'Tow bar']);
  const { presses, typed } = await counted.jsonValue();
  expect(presses).toBeLessThanOrEqual(6);
  expect(typed).toBe(0);
  await expect(model).toHaveAttribute('aria-expanded', 'true');
  await expect(pressed).toHaveText(['Panoramic roof', 'Heated seats', 'Tow bar']);
  expect(await stored(popup)).toEqual([
    {
      name: 'Panoramic roof',
      wordings: [
        'Panoramic roof',
        'panoramic sunroof',
        'panoramic glass roof',
        'panoramic glass sunroof',
      ],
    },
    { name: 'Heated seats', wordings: ['Heated seats', 'seat heating', 'heated front seats'] },
    { name: 'Tow bar', wordings: ['Tow bar', 'towbar', 'trailer coupling'] },
  ]);

  await popup.reload();
  await expect(pressed).toHaveText(['Panoramic roof', 'Heated seats', 'Tow bar']);
});

test('presses and releases them by keyboard, one straight after another', async ({ extension }) => {
  const popup = await openSeen(extension);
  const { add, usual, button, pressed, listed } = parts(popup);
  await add.click();
  await expect(usual.getByRole('button')).toHaveText(starters);
  await expect(pressed).toHaveCount(0);

  await button('Panoramic roof').focus();
  for (const name of starters) {
    await expect(button(name)).toBeFocused();
    await popup.keyboard.press('Space');
    await popup.keyboard.press('Tab');
  }
  await expect(listed).toHaveText(starters);
  await expect(pressed).toHaveCount(9);
  expect(await storedNames(popup)).toEqual(starters);

  // Pressed again, it goes.
  await button('Tow bar').focus();
  await popup.keyboard.press('Enter');
  await expect(button('Tow bar')).toHaveAttribute('aria-pressed', 'false');
  await expect(listed).toHaveText(starters.slice(0, -1));
  await expect(button('Tow bar')).toBeFocused();

  // Zoomed, they wrap, and none moves as it is pressed.
  await resize(popup, { width: 380, height: 560 });
  expect(await overflow(popup)).toBe(0);
  const places = () =>
    usual.getByRole('button').evaluateAll((buttons) =>
      buttons.map((each) => {
        const { x, y, width, height } = each.getBoundingClientRect();
        return { x, y, width, tall: height >= 32 };
      }),
    );
  const before = await places();
  expect(before.every(({ tall }) => tall)).toBe(true);
  await button('Panoramic roof').click();
  await expect(button('Panoramic roof')).toHaveAttribute('aria-pressed', 'false');
  await expect(listed).toHaveCount(7);
  expect(await places()).toEqual(before);
});

test("puts a button back when its press can't be saved, and saves the others", async ({
  extension,
}) => {
  const popup = await openSeen(extension);
  const { add, button, pressed, listed, status } = parts(popup);
  await add.click();
  await button('Tow bar').click();
  await expect(listed).toHaveText(['Tow bar']);

  // Hardly any room is left in storage, so a write that adds fails and one that takes away works.
  await popup.evaluate(async () => {
    const used = await chrome.storage.local.getBytesInUse(null);
    await chrome.storage.local.set({
      filler: 'x'.repeat(chrome.storage.local.QUOTA_BYTES - used - 30),
    });
  });
  await button('Heated seats').click();
  await expect(status).toHaveText("Couldn't save. Nothing was changed.");
  await expect(button('Heated seats')).toHaveAttribute('aria-pressed', 'false');
  await expect(pressed).toHaveText(['Tow bar']);
  expect(await storedNames(popup)).toEqual(['Tow bar']);

  await button('Tow bar').click();
  await expect(pressed).toHaveCount(0);
  await expect(status).toHaveCount(0);
  expect(await storedNames(popup)).toEqual([]);
});
