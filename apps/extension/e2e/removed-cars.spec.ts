import { expect, test } from './factory/extension.ts';
import { address } from './site.ts';

const search = new URL('used-cars', address).href;
/** The car of the sample search that the flow removes: a BMW X5 at £31,000. */
const id = '11111111-1111-4111-8111-111111111111';
const day = 24 * 60 * 60 * 1000;

type Cars = { cars: Record<string, { lastSeenAt: number; removedByUser: boolean }> };

test('removes a car, keeps it away when its card is seen again, and puts it back @smoke', async ({
  extension,
  sample,
}) => {
  const worker = extension.context.serviceWorkers()[0]!;
  await worker.evaluate((items) => chrome.storage.local.set(items), {
    models: [{ id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] }],
  });
  const popup = await extension.open('popup.html');
  const stored = () =>
    popup.evaluate(async (key) => (await chrome.storage.local.get<Cars>('cars')).cars?.[key], id);

  await sample(search, 'search');
  const site = await extension.context.newPage();
  await site.goto(search);

  const list = popup.getByRole('list', { name: 'Cars, best first' });
  const removed = popup.getByRole('list', { name: 'Removed cars' });
  const theCar = { hasText: '£31,000' };
  const show = popup.getByRole('button', { name: 'Show removed cars' });
  await expect(list.getByRole('article')).toHaveCount(2);
  await expect(show).toBeHidden();

  const row = list.getByRole('article').filter(theCar);
  await row.getByRole('button', { name: /^Details of BMW X5 / }).click();
  await row.getByRole('button', { name: /^Remove BMW X5 / }).click();
  await expect(list.getByRole('article')).toHaveCount(1);
  await expect(list.getByRole('article').filter(theCar)).toHaveCount(0);
  const said = popup.getByText(/^Removed BMW X5 .* from the shortlist\.$/);
  await expect(said).toBeVisible();
  await expect(said).toBeInViewport();
  await expect(list.getByRole('button', { name: /^Details of BMW X5 / })).toBeFocused();

  // The card is seen again: it is made to look long unseen first, so that the new sighting shows.
  const seenBefore = Date.now() - 8 * day;
  await popup.evaluate(
    async ([key, at]) => {
      const { cars } = await chrome.storage.local.get<Cars>('cars');
      cars![key]!.lastSeenAt = at;
      await chrome.storage.local.set({ cars });
    },
    [id, seenBefore] as const,
  );
  await site.reload();
  await expect.poll(async () => (await stored())?.lastSeenAt).toBeGreaterThan(seenBefore);
  expect((await stored())?.removedByUser).toBe(true);

  await popup.reload();
  await expect(list.getByRole('article')).toHaveCount(1);
  await expect(list.getByRole('article').filter(theCar)).toHaveCount(0);
  await expect(removed).toBeHidden();

  // From the keyboard: open the removed cars, go past the car's title and Details, and put it back.
  await show.focus();
  await popup.keyboard.press('Enter');
  await expect(show).toHaveAttribute('aria-expanded', 'true');
  await expect(removed.getByRole('article').filter(theCar)).toHaveCount(1);

  // The popup opens again with the removed cars still shown.
  await popup.reload();
  await expect(show).toHaveAttribute('aria-expanded', 'true');
  await expect(removed.getByRole('article').filter(theCar)).toHaveCount(1);
  await show.focus();
  await popup.keyboard.press('Tab');
  await popup.keyboard.press('Tab');
  await popup.keyboard.press('Tab');
  const putBack = removed.getByRole('button', { name: /^Put back BMW X5 / });
  await expect(putBack).toBeFocused();
  // Its words are on one line, in the column under the score.
  expect((await putBack.boundingBox())!.height).toBe(32);
  await popup.keyboard.press('Enter');

  await expect(list.getByRole('article')).toHaveCount(2);
  await expect(
    list
      .getByRole('article')
      .filter(theCar)
      .getByRole('button', { name: /^Details of / }),
  ).toBeFocused();
  await expect(popup.getByText(/^Put back BMW X5 .*\.$/)).toBeVisible();
  await expect(show).toBeHidden();
  expect((await stored())?.removedByUser).toBe(false);
});

test('says that nothing was changed when a removal cannot be saved', async ({
  extension,
  sample,
}) => {
  const worker = extension.context.serviceWorkers()[0]!;
  await worker.evaluate((items) => chrome.storage.local.set(items), {
    models: [{ id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] }],
  });
  const popup = await extension.open('popup.html');
  await sample(search, 'search');
  await (await extension.context.newPage()).goto(search);
  const list = popup.getByRole('list', { name: 'Cars, best first' });
  await expect(list.getByRole('article')).toHaveCount(2);

  // As when the storage is full.
  await worker.evaluate(() => {
    chrome.storage.local.set = () => Promise.reject(new Error('QUOTA_BYTES quota exceeded'));
  });
  const row = list.getByRole('article').filter({ hasText: '£31,000' });
  await row.getByRole('button', { name: /^Details of / }).click();
  const remove = row.getByRole('button', { name: /^Remove / });
  await remove.click();

  await expect(popup.getByText("Couldn't save. Nothing was changed.")).toBeVisible();
  await expect(list.getByRole('article')).toHaveCount(2);
  await expect(remove).toBeFocused();
});
