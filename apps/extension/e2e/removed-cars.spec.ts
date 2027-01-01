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
  const shortlist = await extension.open('shortlist.html');
  await shortlist.evaluate((items) => chrome.storage.local.set(items), {
    models: [{ id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] }],
  });
  const stored = () =>
    shortlist.evaluate(
      async (key) => (await chrome.storage.local.get<Cars>('cars')).cars?.[key],
      id,
    );

  await sample(search, 'search');
  const site = await extension.context.newPage();
  await site.goto(search);

  const list = shortlist.getByRole('list', { name: 'Cars, best first' });
  const removed = shortlist.getByRole('list', { name: 'Removed cars' });
  const theCar = { hasText: '£31,000' };
  const show = shortlist.getByRole('button', { name: 'Show removed cars' });
  await expect(list.getByRole('article')).toHaveCount(2);
  await expect(show).toBeHidden();

  await list
    .getByRole('article')
    .filter(theCar)
    .getByRole('button', { name: /^Remove BMW X5 / })
    .click();
  await expect(list.getByRole('article')).toHaveCount(1);
  await expect(list.getByRole('article').filter(theCar)).toHaveCount(0);
  await expect(shortlist.getByText(/^Removed BMW X5 .* from the shortlist\.$/)).toBeVisible();
  await expect(list.getByRole('button', { name: /^Remove BMW X5 / })).toBeFocused();

  // The card is seen again: it is made to look long unseen first, so that the new sighting shows.
  const seenBefore = Date.now() - 8 * day;
  await shortlist.evaluate(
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

  await shortlist.reload();
  await expect(list.getByRole('article')).toHaveCount(1);
  await expect(list.getByRole('article').filter(theCar)).toHaveCount(0);
  await expect(removed).toBeHidden();

  // From the keyboard: open the removed cars, go past the car's title and put it back.
  await show.focus();
  await shortlist.keyboard.press('Enter');
  await expect(show).toHaveAttribute('aria-expanded', 'true');
  await expect(removed.getByRole('article').filter(theCar)).toHaveCount(1);
  await shortlist.keyboard.press('Tab');
  await shortlist.keyboard.press('Tab');
  const putBack = removed.getByRole('button', { name: /^Put back BMW X5 / });
  await expect(putBack).toBeFocused();
  await shortlist.keyboard.press('Enter');

  await expect(list.getByRole('article')).toHaveCount(2);
  await expect(
    list
      .getByRole('article')
      .filter(theCar)
      .getByRole('button', { name: /^Remove / }),
  ).toBeFocused();
  await expect(shortlist.getByText(/^Put back BMW X5 .*\.$/)).toBeVisible();
  await expect(show).toBeHidden();
  expect((await stored())?.removedByUser).toBe(false);
});
