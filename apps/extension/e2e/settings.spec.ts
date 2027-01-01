import { expect, test, type Extension } from './factory/extension.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

const mileageStatus = (settings: Page) =>
  settings.getByRole('form', { name: 'Mileage' }).getByRole('status');

test('keeps new mileage numbers after a reload @smoke', async ({ extension }) => {
  const settings = await extension.open('settings.html');
  const normal = settings.getByLabel('Normal miles a year');
  const heavy = settings.getByLabel('Heavy miles a year');
  await expect(normal).toHaveValue('10000');
  await expect(heavy).toHaveValue('15000');
  await expect(settings.getByRole('checkbox')).toHaveCount(0);

  await settings.keyboard.press('Tab');
  await expect(normal).toBeFocused();
  await settings.keyboard.press('ControlOrMeta+a');
  await settings.keyboard.type('8000');
  await settings.keyboard.press('Tab');
  await expect(heavy).toBeFocused();
  await settings.keyboard.press('ControlOrMeta+a');
  await settings.keyboard.type('20000');
  await settings.keyboard.press('Tab');
  await expect(settings.getByRole('button', { name: 'Save' })).toBeFocused();
  await settings.keyboard.press('Enter');
  await expect(mileageStatus(settings)).toHaveText('Saved.');

  await settings.reload();
  await expect(normal).toHaveValue('8000');
  await expect(heavy).toHaveValue('20000');
});

test('does not save numbers that can not be right, and says why', async ({ extension }) => {
  const settings = await extension.open('settings.html');
  const normal = settings.getByLabel('Normal miles a year');
  const heavy = settings.getByLabel('Heavy miles a year');
  await expect(normal).toHaveValue('10000');

  await normal.fill('999');
  await normal.press('Enter');
  await expect(mileageStatus(settings)).toHaveText('Not saved.');
  await expect(normal).toHaveAccessibleDescription('Enter a number from 1,000 to 50,000.');
  await expect(normal).toHaveAttribute('aria-invalid', 'true');

  await normal.fill('20000');
  await normal.press('Enter');
  await expect(normal).toHaveAccessibleDescription('Normal miles must be below heavy miles.');
  await expect(heavy).toHaveAccessibleDescription('Heavy miles must be above normal miles.');

  await settings.reload();
  await expect(normal).toHaveValue('10000');
  await expect(heavy).toHaveValue('15000');
});
