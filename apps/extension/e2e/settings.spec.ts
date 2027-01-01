import { expect, test, type Extension } from './factory/extension.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

const mileageStatus = (popup: Page) =>
  popup.getByRole('form', { name: 'Mileage' }).getByRole('status');

// With no saved model, the popup opens on Setup.
test('keeps new mileage numbers after a reload @smoke', async ({ extension }) => {
  const popup = await extension.open('popup.html');
  const normal = popup.getByLabel('Normal miles a year');
  const heavy = popup.getByLabel('Heavy miles a year');
  await expect(normal).toHaveValue('10000');
  await expect(heavy).toHaveValue('15000');
  await expect(popup.getByRole('checkbox')).toHaveCount(0);

  // The focus starts on the header's name, before its two buttons and the field that finds models.
  await expect(popup.getByRole('searchbox')).toBeEnabled();
  await popup.keyboard.press('Tab');
  await popup.keyboard.press('Tab');
  await popup.keyboard.press('Tab');
  await expect(popup.getByRole('searchbox')).toBeFocused();
  // Nothing has been seen, so on the way are the link to Sytner's search and the open fields for a typed model.
  for (const next of [
    popup.getByRole('link', { name: 'Search on Sytner' }),
    popup.getByRole('button', { name: 'Type a model instead' }),
    popup.getByRole('textbox', { name: 'Make' }),
    popup.getByRole('textbox', { name: 'Model' }),
    popup.getByRole('button', { name: 'Add model' }),
    popup.getByRole('button', { name: 'Cancel' }),
    normal,
  ]) {
    await popup.keyboard.press('Tab');
    await expect(next).toBeFocused();
  }
  await popup.keyboard.press('ControlOrMeta+a');
  await popup.keyboard.type('8000');
  await popup.keyboard.press('Tab');
  await expect(heavy).toBeFocused();
  await popup.keyboard.press('ControlOrMeta+a');
  await popup.keyboard.type('20000');
  await popup.keyboard.press('Tab');
  await expect(popup.getByRole('button', { name: 'Save' })).toBeFocused();
  await popup.keyboard.press('Enter');
  await expect(mileageStatus(popup)).toHaveText('Saved.');

  await popup.reload();
  await expect(normal).toHaveValue('8000');
  await expect(heavy).toHaveValue('20000');
});

test('does not save numbers that can not be right, and says why', async ({ extension }) => {
  const popup = await extension.open('popup.html');
  const normal = popup.getByLabel('Normal miles a year');
  const heavy = popup.getByLabel('Heavy miles a year');
  await expect(normal).toHaveValue('10000');

  await normal.fill('999');
  await normal.press('Enter');
  await expect(mileageStatus(popup)).toHaveText('Not saved.');
  await expect(normal).toHaveAccessibleDescription('Enter a number from 1,000 to 50,000.');
  await expect(normal).toHaveAttribute('aria-invalid', 'true');

  await normal.fill('20000');
  await normal.press('Enter');
  await expect(normal).toHaveAccessibleDescription('Normal miles must be below heavy miles.');
  await expect(heavy).toHaveAccessibleDescription('Heavy miles must be above normal miles.');

  // What was typed isn't saved, and is still there. Another popup, with nothing kept, shows what is saved.
  await popup.reload();
  await expect(normal).toHaveValue('20000');
  await expect(heavy).toHaveValue('15000');
  await extension.context.serviceWorkers()[0]!.evaluate(() => chrome.storage.session.clear());
  await popup.reload();
  await expect(normal).toHaveValue('10000');
  await expect(heavy).toHaveValue('15000');
});

/** The drafts that the popup has kept, as the worker finds them in session storage. */
const drafts = (extension: Extension) =>
  extension.context.serviceWorkers()[0]!.evaluate(async () => {
    const { popupView } = await chrome.storage.session.get('popupView');
    return (popupView as { setup?: { drafts?: object } } | undefined)?.setup?.drafts;
  });

test('brings back a half typed number when opened again, until it is saved @smoke', async ({
  extension,
}) => {
  let popup = await extension.open('popup.html');
  const normal = () => popup.getByLabel('Normal miles a year');
  const heavy = () => popup.getByLabel('Heavy miles a year');
  await expect(normal()).toHaveValue('10000');

  await normal().press('ControlOrMeta+a');
  await normal().pressSequentially('80');
  await expect.poll(() => drafts(extension)).toEqual({ 'normal-miles': '80' });
  await popup.close();

  popup = await extension.open('popup.html');
  await expect(normal()).toHaveValue('80');
  await expect(heavy()).toHaveValue('15000');
  await expect(popup.getByRole('heading', { level: 1 })).toBeFocused();

  await normal().press('End');
  await normal().pressSequentially('00');
  await normal().press('Enter');
  await expect(mileageStatus(popup)).toHaveText('Saved.');
  await expect.poll(() => drafts(extension)).toEqual({});
  await popup.close();

  popup = await extension.open('popup.html');
  await expect(normal()).toHaveValue('8000');
});

test('says when saving fails, and keeps what was typed', async ({ extension }) => {
  const popup = await extension.open('popup.html');
  const normal = popup.getByLabel('Normal miles a year');
  await expect(normal).toHaveValue('10000');
  await extension.context.serviceWorkers()[0]!.evaluate(() => {
    chrome.storage.local.set = () => Promise.reject(new Error('The storage is full'));
  });

  await normal.fill('8000');
  await normal.press('Enter');
  await expect(mileageStatus(popup)).toHaveText("Couldn't save. Nothing was changed.");
  await expect(normal).toHaveValue('8000');

  await popup.reload();
  await expect(normal).toHaveValue('8000');
});
