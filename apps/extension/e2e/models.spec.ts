import { expect, test, type Extension } from './factory/extension.ts';

type Page = Awaited<ReturnType<Extension['open']>>;
type Locator = ReturnType<Page['getByRole']>;

// The settings page is the extension's own, so this flow needs no sample of the site.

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

/** Types a make and a model into the form, from its Make field, and presses Enter. */
async function type(settings: Page, make: string, model: string): Promise<void> {
  await settings.keyboard.type(make);
  await settings.keyboard.press('Tab');
  await settings.keyboard.type(model);
  await settings.keyboard.press('Enter');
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

test('suggests what was seen on cards, and takes any other text', async ({ extension }) => {
  const settings = await extension.open('settings.html');
  const { make, model, list, button } = parts(settings);
  await expect(button('Add model')).toBeEnabled();
  // What browsing stores, while the page is open.
  await settings.evaluate(() =>
    chrome.storage.local.set({
      seenModels: [
        { make: 'Land Rover', model: 'Defender' },
        { make: 'BMW', model: 'X5' },
      ],
    }),
  );
  const offered = (field: Locator) =>
    field.evaluate((input: HTMLInputElement) =>
      [...(input.list?.options ?? [])].map((option) => option.value),
    );
  await expect.poll(() => offered(make)).toEqual(['Land Rover', 'BMW']);
  await expect.poll(() => offered(model)).toEqual(['Defender', 'X5']);

  // The list of suggestions is the browser's own, outside the page, so a flow can't pick from it.
  await tabTo(settings, make);
  await settings.keyboard.type('Land Rover');
  await expect.poll(() => offered(model)).toEqual(['Defender']);
  await settings.keyboard.press('Tab');
  await settings.keyboard.type('Range Rover Velar');
  await settings.keyboard.press('Enter');
  await expect(list.getByRole('listitem')).toHaveText([/Land Rover Range Rover Velar/]);
});

test('takes no more than 10 models, and says so', async ({ extension }) => {
  const settings = await extension.open('settings.html');
  const { form, make, list, button } = parts(settings);
  await expect(button('Add model')).toBeEnabled();
  await settings.evaluate(() =>
    chrome.storage.local.set({
      models: Array.from({ length: 9 }, (_, n) => ({
        id: `seeded-${n}`,
        make: 'BMW',
        model: `M${n}`,
        mustHaves: [],
      })),
    }),
  );
  await expect(list.getByRole('listitem')).toHaveCount(9);

  await tabTo(settings, make);
  await type(settings, 'Audi', 'A4');
  await expect(list.getByRole('listitem')).toHaveCount(10);
  await expect(settings.getByText('No more can be added until you remove one.')).toBeVisible();
  await expect(form).toBeHidden();
  await expect(button('Edit Audi A4')).toBeFocused();

  await settings.keyboard.press('Tab');
  await expect(button('Remove Audi A4')).toBeFocused();
  await settings.keyboard.press('Enter');
  await settings.keyboard.press('Shift+Tab');
  await settings.keyboard.press('Enter');
  await expect(list.getByRole('listitem')).toHaveCount(9);
  await expect(form).toBeVisible();
  await expect(button('Edit BMW M8')).toBeFocused();
});

test('keeps what was typed when saving fails', async ({ extension }) => {
  const settings = await extension.open('settings.html');
  const { form, make, model, list, status, button } = parts(settings);
  await expect(button('Add model')).toBeEnabled();
  await tabTo(settings, make);
  await type(settings, 'BMW', 'X5');
  await expect(list.getByRole('listitem')).toHaveCount(1);

  // No room is left in storage, so the worker's write fails as it would for the user.
  await settings.evaluate(() =>
    chrome.storage.local.set({ filler: 'x'.repeat(chrome.storage.local.QUOTA_BYTES - 200) }),
  );
  const long = 'A very long name of a model '.repeat(10).trim();

  await type(settings, 'Audi', long);
  await expect(status).toHaveText("Couldn't save. Nothing was changed.");
  await expect(make).toHaveValue('Audi');
  await expect(model).toHaveValue(long);
  await expect(model).toBeFocused();
  await expect(list.getByRole('listitem')).toHaveText([/BMW X5/]);

  await tabTo(settings, button('Edit BMW X5'));
  await settings.keyboard.press('Enter');
  await settings.keyboard.press('Tab');
  await retype(settings, long);
  await settings.keyboard.press('Enter');
  await expect(status).toHaveText("Couldn't save. Nothing was changed.");
  await expect(form).toHaveAccessibleName('Edit BMW X5');
  await expect(model).toHaveValue(long);
  await expect(model).toBeFocused();
  await expect(list.getByRole('listitem')).toHaveText([/BMW X5/]);
});
