import { expect, test, type Extension } from './factory/extension.ts';

type Page = Awaited<ReturnType<Extension['open']>>;
type Locator = ReturnType<Page['getByRole']>;

// The settings page and the popup are the extension's own, so these flows need no sample of the site.

/** Moves the focus with Tab, as the user does, until it's on this. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let presses = 0; presses < 60; presses += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(target).toBeFocused();
}

function parts(settings: Page) {
  const form = settings.getByRole('form', { name: /^(Add a model|Edit )/ });
  return {
    form,
    make: form.getByRole('combobox', { name: 'Make' }),
    model: form.getByRole('combobox', { name: 'Model' }),
    list: settings.getByRole('list', { name: 'Models' }),
    status: settings.getByRole('region', { name: 'Models' }).getByRole('status'),
    button: (name: string) => settings.getByRole('button', { name, exact: true }),
  };
}

/** The popup's Setup, opened in a tab. With no saved model the popup opens on it. */
function popupParts(popup: Page) {
  const form = popup.getByRole('form', { name: 'Type a model' });
  const panel = popup.getByRole('region', { name: 'Models' });
  return {
    form,
    instead: popup.getByRole('button', { name: 'Type a model instead' }),
    make: form.getByRole('textbox', { name: 'Make' }),
    model: form.getByRole('textbox', { name: 'Model' }),
    search: popup.getByRole('searchbox', { name: 'Add a model seen on Sytner' }),
    hint: panel.getByText('Open a search on Sytner to see its models here.'),
    saved: popup.getByRole('list', { name: 'Models', exact: true }).getByRole('button'),
    // The panel's last: the one before it is the search field's.
    status: panel.getByRole('status').last(),
    button: (name: string) => popup.getByRole('button', { name, exact: true }),
  };
}

/** Types a make and a model into the form, from its Make field, and presses Enter. */
async function type(page: Page, make: string, model: string): Promise<void> {
  await page.keyboard.type(make);
  await page.keyboard.press('Tab');
  await page.keyboard.type(model);
  await page.keyboard.press('Enter');
}

/** Replaces what is in the focused field. */
async function retype(settings: Page, text: string): Promise<void> {
  await settings.keyboard.press('ControlOrMeta+a');
  await settings.keyboard.type(text);
}

test('adds, edits and removes a model by keyboard @smoke', async ({ extension }) => {
  const settings = await extension.open('settings.html');
  const { form, make, model, list, status, button } = parts(settings);
  await expect(button('Add model')).toBeEnabled();
  await expect(make).toHaveValue('');
  await expect(model).toHaveValue('');
  await expect(list.getByRole('listitem')).toHaveCount(0);

  await tabTo(settings, make);
  await type(settings, 'BMW', 'X5');
  await expect(status).toHaveText('Added BMW X5.');
  await expect(list.getByRole('listitem')).toHaveText([/BMW X5/]);
  await expect(make).toBeFocused();
  await expect(make).toHaveValue('');
  await type(settings, 'Audi', 'A4');
  await expect(list.getByRole('listitem')).toHaveText([/BMW X5/, /Audi A4/]);

  await settings.reload();
  await expect(list.getByRole('listitem')).toHaveText([/BMW X5/, /Audi A4/]);

  // Edit, and think better of it.
  await tabTo(settings, button('Edit BMW X5'));
  await settings.keyboard.press('Enter');
  await expect(form).toHaveAccessibleName('Edit BMW X5');
  await expect(make).toBeFocused();
  await expect(make).toHaveValue('BMW');
  await expect(model).toHaveValue('X5');
  await tabTo(settings, button('Cancel editing'));
  await settings.keyboard.press('Enter');
  await expect(button('Edit BMW X5')).toBeFocused();
  await expect(form).toHaveAccessibleName('Add a model');

  // Edit, ask to remove the same model, then cancel the edit: the question closes.
  await settings.keyboard.press('Enter');
  await tabTo(settings, button('Remove BMW X5'));
  await settings.keyboard.press('Enter');
  await tabTo(settings, button('Cancel editing'));
  await settings.keyboard.press('Enter');
  await expect(button('Edit BMW X5')).toBeFocused();

  await settings.keyboard.press('Enter');
  await settings.keyboard.press('Tab');
  await retype(settings, 'X3');
  await settings.keyboard.press('Enter');
  await expect(status).toHaveText('Saved.');
  await expect(list.getByRole('listitem')).toHaveText([/BMW X3/, /Audi A4/]);
  await expect(button('Edit BMW X3')).toBeFocused();

  // Remove, and think better of it.
  await tabTo(settings, button('Remove BMW X3'));
  await settings.keyboard.press('Enter');
  const question = settings.getByRole('group', {
    name: 'Remove BMW X3? Its cars are removed too.',
  });
  await expect(question).toBeVisible();
  await expect(button('Cancel')).toBeFocused();
  await settings.keyboard.press('Enter');
  await expect(question).toHaveCount(0);
  await expect(button('Remove BMW X3')).toBeFocused();

  await settings.keyboard.press('Enter');
  await settings.keyboard.press('Shift+Tab');
  await expect(button('Remove BMW X3')).toBeFocused();
  await settings.keyboard.press('Enter');
  await expect(status).toHaveText('Removed BMW X3.');
  await expect(list.getByRole('listitem')).toHaveText([/Audi A4/]);
  await expect(button('Edit Audi A4')).toBeFocused();

  await settings.reload();
  await expect(list.getByRole('listitem')).toHaveText([/Audi A4/]);
});

test('offers what was seen on cards in the popup, and saves the one that is pressed', async ({
  extension,
}) => {
  // With no saved model, the popup opens on Setup.
  let popup = await extension.open('popup.html');
  const search = () => popup.getByRole('searchbox', { name: 'Add a model seen on Sytner' });
  const offered = () =>
    popup.getByRole('list', { name: 'Models seen on Sytner' }).getByRole('button');
  const saved = (name: string) => popup.getByRole('button', { name, exact: true });
  const added = () => popup.getByRole('region', { name: 'Models' }).getByText(/^Added /);
  await expect(search()).toBeEnabled();
  // What browsing stores, while the popup is open.
  await popup.evaluate(() =>
    chrome.storage.local.set({
      seenModels: [
        { make: 'Land Rover', model: 'Defender' },
        { make: 'BMW', model: 'X5' },
      ],
    }),
  );
  await expect(offered()).toHaveText(['Land Rover Defender', 'BMW X5']);

  await tabTo(popup, search());
  await popup.keyboard.type('def ROV');
  await expect(offered()).toHaveText(['Land Rover Defender']);
  await popup.keyboard.press('Tab');
  await expect(saved('Add Land Rover Defender')).toBeFocused();
  await popup.keyboard.press('Enter');
  await expect(added()).toHaveText('Added Land Rover Defender.');
  await expect(saved('Land Rover Defender')).toBeFocused();
  await expect(saved('Land Rover Defender')).toHaveAttribute('aria-expanded', 'true');
  await expect(popup.getByText('No must-haves yet.')).toBeVisible();
  await expect(search()).toHaveValue('');
  await expect(offered()).toHaveText(['BMW X5']);

  // Pressed twice at once: saved once, and alone open.
  await saved('Add BMW X5').dblclick();
  await expect(added()).toHaveText('Added BMW X5.');
  await expect(saved('BMW X5')).toHaveAttribute('aria-expanded', 'true');
  await expect(saved('Land Rover Defender')).toHaveAttribute('aria-expanded', 'false');
  await expect(
    popup.getByRole('list', { name: 'Models', exact: true }).getByRole('button'),
  ).toHaveText(['Land Rover Defender', 'BMW X5']);

  // The open model and the text in the field come back.
  await search().fill('vel');
  await expect(popup.getByText('No model seen on Sytner matches.')).toBeVisible();
  await popup.close();
  popup = await extension.open('popup.html');
  await expect(saved('BMW X5')).toHaveAttribute('aria-expanded', 'true');
  await expect(search()).toHaveValue('vel');
});

test('types a model that was not seen, and keeps what is half typed @smoke', async ({
  extension,
}) => {
  let popup = await extension.open('popup.html');
  let parts = popupParts(popup);
  // Nothing has been seen, so the fields are open from the start, with the way to Sytner's search.
  await expect(parts.form).toBeVisible();
  await expect(parts.instead).toHaveAttribute('aria-expanded', 'true');
  await expect(parts.hint).toBeVisible();
  await expect(popup.getByRole('link', { name: 'Search on Sytner' })).toHaveAttribute(
    'href',
    'https://www.sytner.co.uk/search',
  );

  // Once models have been seen, the button opens them.
  await popup.evaluate(() =>
    chrome.storage.local.set({ seenModels: [{ make: 'BMW', model: 'X5' }] }),
  );
  await popup.reload();
  await expect(parts.search).toBeEnabled();
  await expect(parts.form).toBeHidden();
  await expect(parts.hint).toBeHidden();
  await tabTo(popup, parts.instead);
  await popup.keyboard.press('Enter');
  await expect(parts.form).toBeVisible();
  await popup.keyboard.press('Tab');
  await expect(parts.make).toBeFocused();
  await popup.keyboard.type('Tesla');

  // It comes back with the part open.
  await popup.close();
  popup = await extension.open('popup.html');
  parts = popupParts(popup);
  await expect(parts.form).toBeVisible();
  await expect(parts.make).toHaveValue('Tesla');

  // An empty one isn't saved, and says why.
  await tabTo(popup, parts.make);
  await popup.keyboard.press('Enter');
  await expect(parts.status).toHaveText('Not saved.');
  await expect(parts.model).toHaveAccessibleDescription('Enter a model.');
  await expect(parts.model).toBeFocused();
  await expect(parts.saved).toHaveCount(0);

  // Cancelling clears it.
  await tabTo(popup, parts.button('Cancel'));
  await popup.keyboard.press('Enter');
  await expect(parts.form).toBeHidden();
  await expect(parts.instead).toBeFocused();
  await popup.keyboard.press('Enter');
  await expect(parts.make).toHaveValue('');
  await expect(parts.model).toHaveValue('');

  // So does saving, and the saved model is opened.
  await popup.keyboard.press('Tab');
  await type(popup, 'Tesla', 'Model 3');
  await expect(parts.status).toHaveText('Added Tesla Model 3.');
  await expect(parts.button('Tesla Model 3')).toBeFocused();
  await expect(parts.button('Tesla Model 3')).toHaveAttribute('aria-expanded', 'true');
  await expect(parts.form).toBeHidden();
  await popup.close();
  popup = await extension.open('popup.html');
  parts = popupParts(popup);
  await popup.getByRole('banner').getByRole('button', { name: 'Setup' }).click();
  await expect(parts.button('Tesla Model 3')).toBeVisible();
  await expect(parts.form).toBeHidden();
});

test('takes no more than 10 models, and says so', async ({ extension }) => {
  const popup = await extension.open('popup.html');
  const { form, instead, make, search, saved, button } = popupParts(popup);
  await expect(form).toBeVisible();
  await popup.evaluate(() =>
    chrome.storage.local.set({
      models: Array.from({ length: 9 }, (_, n) => ({
        id: `seeded-${n}`,
        make: 'BMW',
        model: `M${n}`,
        mustHaves: [],
      })),
    }),
  );
  await expect(saved).toHaveCount(9);

  await tabTo(popup, make);
  await type(popup, 'Audi', 'A4');
  await expect(saved).toHaveCount(10);
  await expect(popup.getByText('No more can be added until you remove one.')).toBeVisible();
  await expect(form).toBeHidden();
  await expect(instead).toBeDisabled();
  await expect(search).toBeDisabled();
  await expect(button('Audi A4')).toBeFocused();

  // One goes, as when it's removed elsewhere, and there's room again.
  await popup.evaluate(() => chrome.runtime.sendMessage({ type: 'remove-model', id: 'seeded-8' }));
  await expect(saved).toHaveCount(9);
  await expect(form).toBeVisible();
  await expect(instead).toBeEnabled();
  await expect(button('Audi A4')).toBeFocused();
});

test('keeps what was typed when saving fails', async ({ extension }) => {
  let popup = await extension.open('popup.html');
  let parts = popupParts(popup);
  await expect(parts.form).toBeVisible();
  await tabTo(popup, parts.make);
  await type(popup, 'BMW', 'X5');
  await expect(parts.saved).toHaveText(['BMW X5']);

  // No room is left in storage, so the worker's write fails as it would for the user.
  await popup.evaluate(() =>
    chrome.storage.local.set({ filler: 'x'.repeat(chrome.storage.local.QUOTA_BYTES - 200) }),
  );
  const long = 'A very long name of a model '.repeat(10).trim();

  await tabTo(popup, parts.make);
  await type(popup, 'Audi', long);
  await expect(parts.status).toHaveText("Couldn't save. Nothing was changed.");
  await expect(parts.make).toHaveValue('Audi');
  await expect(parts.model).toHaveValue(long);
  await expect(parts.model).toBeFocused();
  await expect(parts.saved).toHaveText(['BMW X5']);

  // Closed and opened again, it's still there to try once more.
  await popup.close();
  popup = await extension.open('popup.html');
  parts = popupParts(popup);
  await expect(parts.form).toBeVisible();
  await expect(parts.make).toHaveValue('Audi');
  await expect(parts.model).toHaveValue(long);
  await tabTo(popup, parts.model);
  await popup.keyboard.press('Enter');
  await expect(parts.status).toHaveText("Couldn't save. Nothing was changed.");
  await expect(parts.model).toHaveValue(long);
  await expect(parts.model).toBeFocused();
  await expect(parts.saved).toHaveText(['BMW X5']);
});
