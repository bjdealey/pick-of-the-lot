import { expect, test } from './factory/extension.ts';

test('remembers a setting after a reload @smoke', async ({ extension }) => {
  const settings = await extension.open('settings.html');
  const box = settings.getByLabel('Show the title on the page');
  await expect(box).toBeChecked();
  await box.uncheck();
  await expect(settings.getByRole('status')).toHaveText('Saved.');

  await settings.reload();
  await expect(box).not.toBeChecked();
});
