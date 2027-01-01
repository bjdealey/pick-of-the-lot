import { expect, test, type Extension } from './factory/extension.ts';

type Page = Awaited<ReturnType<Extension['open']>>;
type Locator = ReturnType<Page['getByRole']>;

// The settings page is the extension's own, so this flow needs no sample of the site.

/** Moves the focus with Tab, as the user does, until it's on this. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 150; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

function parts(settings: Page) {
  const region = settings.getByRole('region', { name: 'Must-haves of BMW X5' });
  const form = region.getByRole('form');
  return {
    region,
    form,
    heading: region.getByRole('heading', { name: 'Must-haves of BMW X5' }),
    name: form.getByRole('combobox', { name: 'Name' }),
    others: form.getByRole('textbox', { name: 'Other wordings, one on each line (up to 9)' }),
    list: region.getByRole('list', { name: 'Must-haves of BMW X5' }),
    wordings: (of: string) =>
      region.getByRole('list', { name: `Wordings of ${of}` }).getByRole('listitem'),
    status: region.getByRole('status'),
    button: (name: string) => settings.getByRole('button', { name, exact: true }),
  };
}

const panoramic = [
  'Panoramic roof',
  'panoramic sunroof',
  'panoramic glass roof',
  'panoramic glass sunroof',
];

test('sets the must-haves of a model by keyboard, and keeps them @smoke', async ({ extension }) => {
  const settings = await extension.open('settings.html');
  const { region, heading, name, others, list, wordings, status, button } = parts(settings);
  await expect(button('Add model')).toBeEnabled();
  await tabTo(settings, settings.getByRole('combobox', { name: 'Make' }));
  await settings.keyboard.type('BMW');
  await settings.keyboard.press('Tab');
  await settings.keyboard.type('X5');
  await settings.keyboard.press('Enter');
  await expect(region).toBeHidden();

  await tabTo(settings, button('Must-haves of BMW X5'));
  await settings.keyboard.press('Enter');
  await expect(heading).toBeFocused();

  // A starter name fills in its other wordings.
  await tabTo(settings, name);
  await settings.keyboard.type('Panoramic roof');
  await expect(others).toHaveValue(panoramic.slice(1).join('\n'));
  await settings.keyboard.press('Enter');
  await expect(status).toHaveText('Added Panoramic roof.');
  await expect(wordings('Panoramic roof')).toHaveText(panoramic);
  await expect(name).toBeFocused();

  // Any other name starts with itself.
  await settings.keyboard.type('Massage seats');
  await expect(others).toHaveValue('');
  await settings.keyboard.press('Enter');
  await expect(wordings('Massage seats')).toHaveText(['Massage seats']);

  // Change the wordings: one removed, one changed, one added.
  await tabTo(settings, button('Edit Panoramic roof'));
  await settings.keyboard.press('Enter');
  await expect(name).toBeFocused();
  await settings.keyboard.press('Tab');
  await expect(others).toBeFocused();
  await settings.keyboard.press('ControlOrMeta+a');
  await settings.keyboard.type('panorama roof');
  await settings.keyboard.press('Enter');
  await settings.keyboard.type('glass roof');
  await tabTo(settings, button('Save must-have'));
  await settings.keyboard.press('Enter');
  await expect(status).toHaveText('Saved.');
  await expect(button('Edit Panoramic roof')).toBeFocused();

  await settings.reload();
  await button('Must-haves of BMW X5').click();
  await expect(wordings('Panoramic roof')).toHaveText([
    'Panoramic roof',
    'panorama roof',
    'glass roof',
  ]);
  await expect(wordings('Massage seats')).toHaveText(['Massage seats']);

  // Rename, and the first wording follows.
  await tabTo(settings, button('Edit Massage seats'));
  await settings.keyboard.press('Enter');
  await settings.keyboard.press('ControlOrMeta+a');
  await settings.keyboard.type('Ventilated seats');
  await settings.keyboard.press('Enter');
  await expect(status).toHaveText('Saved.');
  await expect(wordings('Ventilated seats')).toHaveText(['Ventilated seats']);
  await expect(button('Edit Massage seats')).toHaveCount(0);

  await tabTo(settings, button('Remove Panoramic roof'));
  await settings.keyboard.press('Enter');
  await expect(status).toHaveText('Removed Panoramic roof.');
  await expect(button('Edit Ventilated seats')).toBeFocused();

  await settings.reload();
  await button('Must-haves of BMW X5').click();
  await expect(wordings('Ventilated seats')).toHaveText(['Ventilated seats']);
  await expect(list.getByRole('button', { name: /^Remove / })).toHaveCount(1);

  await tabTo(settings, button('Close must-haves'));
  await settings.keyboard.press('Enter');
  await expect(region).toBeHidden();
  await expect(button('Must-haves of BMW X5')).toBeFocused();
});

/** The popup's Setup with these must-haves stored for a BMW X5, and it open. */
async function openInPopup(extension: Extension, names: string[]): Promise<Page> {
  const popup = await extension.open('popup.html');
  await popup.evaluate(
    (mustHaves) =>
      chrome.storage.local.set({
        models: [{ id: 'seeded', make: 'BMW', model: 'X5', mustHaves }],
      }),
    names.map((name) => ({ name, wordings: [name] })),
  );
  await popup.getByRole('button', { name: 'Setup' }).click();
  await popup.getByRole('button', { name: 'BMW X5', exact: true }).click();
  return popup;
}

function popupParts(popup: Page) {
  const usual = popup.getByRole('group', { name: 'Usual must-haves' });
  const form = popup.getByRole('form', { name: 'Add a must-have' });
  return {
    usual: (name: string) => usual.getByRole('button', { name, exact: true }),
    field: form.getByRole('textbox', { name: 'Other must-have' }),
    add: form.getByRole('button', { name: 'Add must-have' }),
    listed: popup
      .getByRole('list', { name: 'Must-haves of BMW X5' })
      .getByRole('listitem')
      .locator('> span'),
    status: popup.getByRole('status').filter({ hasText: /^(Added|Not saved)/ }),
    full: popup.getByText('BMW X5 has 20 must-haves. Remove one to add another.'),
  };
}

const options = (count: number) => Array.from({ length: count }, (_, n) => `Option ${n}`);

test('takes no more than 20 must-haves, and says so', async ({ extension }) => {
  const popup = await openInPopup(extension, ['Tow bar', ...options(18)]);
  const { usual, field, add, listed, status, full } = popupParts(popup);
  await field.fill('Massage seats');
  await field.press('Enter');
  await expect(status).toHaveText('Added Massage seats.');
  await expect(listed).toHaveCount(20);
  await expect(field).toBeDisabled();
  await expect(add).toBeDisabled();
  await expect(usual('Keyless entry')).toBeDisabled();
  await expect(full).toBeVisible();
  await expect(full).toBeFocused();

  await usual('Tow bar').click();
  await expect(field).toBeEnabled();
  await expect(usual('Keyless entry')).toBeEnabled();
  await expect(full).toBeHidden();
});

test('adds any other must-have by its name, and brings back what was half typed', async ({
  extension,
}) => {
  const popup = await openInPopup(extension, []);
  const { field, listed, status } = popupParts(popup);
  await field.pressSequentially('Massage se');
  // Kept as it's typed, since the browser closes a popup without a warning.
  await popup.reload();
  await expect(field).toHaveValue('Massage se');
  await field.press('End');
  await field.pressSequentially('ats');
  await field.press('Enter');
  await expect(status).toHaveText('Added Massage seats.');
  await expect(listed).toHaveText(['Massage seats']);
  await expect(field).toHaveValue('');
  await expect(field).toBeFocused();

  await popup.reload();
  await expect(listed).toHaveText(['Massage seats']);
  await expect(field).toHaveValue('');
});

/** A must-have's Wordings button in the popup, and what it opens. */
function wordingsParts(popup: Page, name: string, count: number) {
  const form = popup.getByRole('form', { name: `Wordings of ${name}` });
  return {
    button: popup.getByRole('button', { name: `Wordings (${count}) of ${name}` }),
    form,
    name: form.getByRole('textbox', { name: 'Name' }),
    others: form.getByRole('textbox', { name: 'Other wordings, one on each line (up to 9)' }),
    save: form.getByRole('button', { name: 'Save must-have' }),
    status: form.getByRole('status'),
    saved: popup.getByRole('status').filter({ hasText: /^Saved\.$/ }),
  };
}

test('takes no more than 10 wordings, and says why', async ({ extension }) => {
  const popup = await openInPopup(extension, ['Sunroof']);
  const { button, others, save, status, saved } = wordingsParts(popup, 'Sunroof', 1);
  await button.click();
  const lines = Array.from({ length: 10 }, (_, n) => `wording ${n}`);
  await others.fill(lines.join('\n'));
  await save.click();
  await expect(status).toHaveText('Not saved.');
  await expect(others).toBeFocused();
  await expect(others).toHaveAccessibleDescription(
    /Enter at most 9 other wordings\. With the name, that makes 10\./,
  );
  await expect(button).toHaveText('Wordings (1)');

  await others.fill(lines.slice(1).join('\n'));
  await save.click();
  await expect(saved).toBeVisible();
  await expect(wordingsParts(popup, 'Sunroof', 10).button).toBeFocused();
});

test('changes a name and wordings by keyboard, and brings back what was half typed', async ({
  extension,
}) => {
  const popup = await openInPopup(extension, ['Tow bar', 'Massage seats']);
  const before = wordingsParts(popup, 'Massage seats', 1);
  await tabTo(popup, before.button);
  await popup.keyboard.press('Enter');
  await expect(before.name).toBeFocused();
  await popup.keyboard.press('ControlOrMeta+a');
  await popup.keyboard.type('Ventilated seats');
  await popup.keyboard.press('Tab');
  await popup.keyboard.type('cooled seats');

  // Kept as it's typed, and the part that holds it is open again.
  await popup.reload();
  await expect(before.name).toHaveValue('Ventilated seats');
  await expect(before.others).toHaveValue('cooled seats');
  await expect(before.button).toHaveAttribute('aria-expanded', 'true');
  await expect(wordingsParts(popup, 'Tow bar', 1).form).toBeHidden();

  await tabTo(popup, before.save);
  await popup.keyboard.press('Enter');
  await expect(before.saved).toBeVisible();
  const after = wordingsParts(popup, 'Ventilated seats', 2);
  await expect(after.button).toBeFocused();
  await expect(after.form).toBeHidden();

  await popup.reload();
  await expect(popupParts(popup).listed).toHaveText(['Tow bar', 'Ventilated seats']);
  await expect(after.form).toBeHidden();
  await after.button.click();
  await expect(after.others).toHaveValue('cooled seats');
});
