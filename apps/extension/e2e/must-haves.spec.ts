import { expect, test, type Extension } from './factory/extension.ts';

type Page = Awaited<ReturnType<Extension['open']>>;
type Locator = ReturnType<Page['getByRole']>;

// The popup is the extension's own page, so these flows need no sample of the site.

/** Moves the focus with Tab, as the user does, until it's on this. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 150; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

const panoramic = [
  'Panoramic roof',
  'panoramic sunroof',
  'panoramic glass roof',
  'panoramic glass sunroof',
];

test('sets the must-haves of a model by keyboard, and keeps them @smoke', async ({ extension }) => {
  // With no saved model it opens on Setup, and with none seen the fields for one are open.
  const popup = await extension.open('popup.html');
  const { usual, field, listed, status, removed, undo, button } = popupParts(popup);
  const model = popup.getByRole('button', { name: 'BMW X5', exact: true });
  await expect(popup.getByRole('button', { name: 'Add model' })).toBeEnabled();
  await tabTo(popup, popup.getByRole('textbox', { name: 'Make' }));
  await popup.keyboard.type('BMW');
  await popup.keyboard.press('Tab');
  await popup.keyboard.type('X5');
  await popup.keyboard.press('Enter');
  await expect(model).toBeFocused();
  await expect(model).toHaveAttribute('aria-expanded', 'true');

  // A usual one brings its other wordings.
  await tabTo(popup, usual('Panoramic roof'));
  await popup.keyboard.press('Enter');
  await expect(listed).toHaveText(['Panoramic roof']);
  await expect(usual('Panoramic roof')).toHaveAttribute('aria-pressed', 'true');
  await expect(usual('Panoramic roof')).toBeFocused();

  // Any other is added by its name.
  await tabTo(popup, field);
  await popup.keyboard.type('Massage seats');
  await popup.keyboard.press('Enter');
  await expect(status).toHaveText('Added Massage seats.');
  await expect(listed).toHaveText(['Panoramic roof', 'Massage seats']);
  await expect(field).toBeFocused();

  // Change the wordings: one removed, one changed, one added.
  const filled = wordingsParts(popup, 'Panoramic roof', panoramic.length);
  await tabTo(popup, filled.button);
  await popup.keyboard.press('Enter');
  await expect(filled.name).toBeFocused();
  await popup.keyboard.press('Tab');
  await expect(filled.others).toBeFocused();
  await expect(filled.others).toHaveValue(panoramic.slice(1).join('\n'));
  await popup.keyboard.press('ControlOrMeta+a');
  await popup.keyboard.type('panorama roof');
  await popup.keyboard.press('Enter');
  await popup.keyboard.type('glass roof');
  await tabTo(popup, filled.save);
  await popup.keyboard.press('Enter');
  await expect(filled.saved).toBeVisible();
  const roof = wordingsParts(popup, 'Panoramic roof', 3);
  await expect(roof.button).toBeFocused();

  await popup.reload();
  await roof.button.click();
  await expect(roof.others).toHaveValue('panorama roof\nglass roof');
  await expect(wordingsParts(popup, 'Massage seats', 1).button).toBeVisible();

  // Rename, and the first wording follows.
  const massage = wordingsParts(popup, 'Massage seats', 1);
  await tabTo(popup, massage.button);
  await popup.keyboard.press('Enter');
  await popup.keyboard.press('ControlOrMeta+a');
  await popup.keyboard.type('Ventilated seats');
  await popup.keyboard.press('Enter');
  await expect(massage.saved).toBeVisible();
  const seats = wordingsParts(popup, 'Ventilated seats', 1);
  await expect(seats.button).toBeFocused();
  await expect(listed).toHaveText(['Panoramic roof', 'Ventilated seats']);
  await expect(massage.button).toHaveCount(0);

  await tabTo(popup, button('Remove Panoramic roof'));
  await popup.keyboard.press('Enter');
  await expect(removed).toHaveText('Removed Panoramic roof.');
  await expect(listed).toHaveText(['Ventilated seats']);
  await expect(seats.button).toBeFocused();

  // Back where it was, with its wordings.
  await tabTo(popup, undo);
  await popup.keyboard.press('Enter');
  await expect(listed).toHaveText(['Panoramic roof', 'Ventilated seats']);
  await expect(roof.button).toBeFocused();
  await expect(undo).toBeHidden();
  await popup.keyboard.press('Enter');
  await expect(roof.others).toHaveValue('panorama roof\nglass roof');

  await tabTo(popup, button('Remove Panoramic roof'));
  await popup.keyboard.press('Enter');
  await expect(removed).toHaveText('Removed Panoramic roof.');

  // Closing the popup ends the offer.
  await popup.reload();
  await expect(listed).toHaveText(['Ventilated seats']);
  await expect(undo).toBeHidden();
  await expect(popup.getByRole('button', { name: /^Remove (Panoramic|Ventilated)/ })).toHaveCount(
    1,
  );

  await tabTo(popup, model);
  await popup.keyboard.press('Enter');
  await expect(listed).toHaveCount(0);
  await expect(model).toBeFocused();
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
    removed: popup.getByRole('status').filter({ hasText: /^Removed / }),
    undo: popup.getByRole('button', { name: 'Undo' }),
    button: (name: string) => popup.getByRole('button', { name, exact: true }),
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

test('offers Undo after a removal, until the next change', async ({ extension }) => {
  const popup = await openInPopup(extension, ['Tow bar', ...options(19)]);
  const { usual, field, add, listed, removed, undo, button, full } = popupParts(popup);
  const names = ['Tow bar', ...options(19)];
  await expect(undo).toBeHidden();

  // In sight, however far down the list the button was.
  await button('Remove Option 17').click();
  await expect(removed).toHaveText('Removed Option 17.');
  await expect(undo).toBeInViewport();
  await expect(undo).toHaveAccessibleDescription('Removed Option 17.');
  await expect(field).toBeEnabled();
  await undo.click();
  await expect(listed).toHaveText(names);
  await expect(wordingsParts(popup, 'Option 17', 1).button).toBeFocused();
  await expect(full).toBeVisible();

  // Pressing a usual one again removes it too.
  await usual('Tow bar').click();
  await expect(removed).toHaveText('Removed Tow bar.');
  await expect(undo).toBeInViewport();
  await undo.click();
  await expect(listed).toHaveText(names);
  await expect(usual('Tow bar')).toHaveAttribute('aria-pressed', 'true');
  await expect(wordingsParts(popup, 'Tow bar', 1).button).toBeFocused();

  await button('Remove Option 0').click();
  await expect(undo).toBeVisible();
  await field.fill('Massage seats');
  await add.click();
  await expect(undo).toBeHidden();
  await expect(removed).toHaveCount(0);

  // The focus isn't lost when the offer goes while Undo has it, as by a change in another tab.
  await button('Remove Option 1').click();
  await undo.focus();
  await popup.evaluate(() =>
    chrome.storage.local.set({
      models: [{ id: 'seeded', make: 'BMW', model: 'X5', mustHaves: [] }],
    }),
  );
  await expect(undo).toBeHidden();
  await expect(field).toBeFocused();
});
