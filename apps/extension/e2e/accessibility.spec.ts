import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';
import { resize } from './setup.ts';

// The spec's line on accessibility, for the popup's Shortlist, comparison and Setup, and for the labels and the
// note: the keyboard, names, a focus that shows, 200% zoom, 4.5:1 contrast for text and 3:1 for the edges of
// controls and the focus ring, in light and dark, targets that are big enough, and no meaning that a colour
// carries alone.

type Page = Awaited<ReturnType<Extension['open']>>;
type Locator = ReturnType<Page['locator']>;

// A flow here goes through every state of a screen, and presses Tab through each, which takes a while.
test.describe.configure({ timeout: 60_000 });

const day = 24 * 60 * 60 * 1000;
const idOf = (digit: number) => '11111111-1111-4111-8111-111111111111'.replaceAll('1', `${digit}`);
const search = new URL('used-cars', address).href;
const carPage = new URL(`vehicle-details/${idOf(1)}`, address).href;

/** The popup's own size, and what 200% zoom leaves of it. */
const full = { width: 760, height: 560 };
const zoomed = { width: 380, height: 300 };

/** What the names are made of. A long one has no space to break at, and none has a limit on its length. */
interface Names {
  make: string;
  model: string;
  variant: string;
  mustHave: string;
  dealer: string;
}

const short: Names = {
  make: 'BMW',
  model: 'X5',
  variant: 'Car',
  mustHave: 'Tow bar',
  dealer: 'Sytner Leicester',
};

const letters = (word: string, count = 80) => word.repeat(count).slice(0, count);
const long: Names = {
  make: letters('Madeupmake'),
  model: letters('Madeupmodel'),
  // With a space and a car's number after it, 80.
  variant: letters('Madeupvariant', 77),
  mustHave: letters('Madeupextra'),
  dealer: letters('Madeupdealer'),
};

const modelNamed = ({ make, model }: Names) => `${make} ${model}`;
/** What a car's buttons and tick box call it. */
const carNamed = (names: Names, digit: number) => `${modelNamed(names)} ${names.variant} ${digit}`;

/** A stored car that was registered two years ago. */
function car(digit: number, names: Names, facts: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: idOf(digit),
    make: names.make,
    model: names.model,
    variant: `${names.variant} ${digit}`,
    year: new Date(now).getUTCFullYear() - 2,
    mileage: 16_000,
    price: 40_000,
    priceExcludesVat: false,
    registeredOn: null,
    dealer: names.dealer,
    exDemo: false,
    reserved: false,
    options: null,
    firstSeenAt: now,
    lastSeenAt: now,
    readAt: null,
    goneAt: null,
    removedByUser: false,
    ...facts,
  };
}

/** Puts these in storage, as browsing and Setup do. */
const store = (page: Page, items: Record<string, unknown>) =>
  page.evaluate((stored) => chrome.storage.local.set(stored), items);

const mustHaveNamed = (name: string) => ({ name, wordings: [name] });

const modelOf = ({ make, model, mustHave }: Names) => ({
  id: 'saved',
  make,
  model,
  mustHaves: [mustHaveNamed(mustHave)],
});

/** A car in each state that the shortlist has words for, and each of its messages about trouble. */
async function storeEveryState(page: Page, names: Names): Promise<void> {
  const cars = [
    car(5, names, { reserved: true, exDemo: true, lastSeenAt: Date.now() - 8 * day }),
    // Read, with a full list that lacks the must-have, so it is hidden.
    car(6, names, {
      options: Array.from({ length: 20 }, (_, n) => `Option ${n}`),
      readAt: Date.now(),
    }),
    car(7, names, { removedByUser: true }),
    car(2, names),
    // Fewer miles than the others, so that the comparison has a best to mark.
    car(8, names, { mileage: 9_000 }),
    car(9, names),
  ];
  await store(page, {
    models: [modelOf(names)],
    cars: Object.fromEntries(cars.map((each) => [each.id, each])),
    readTrouble: { cardsSince: Date.now(), savingSince: Date.now(), labelsSince: Date.now() },
  });
}

/** From here nothing that the popup asks to have saved is saved, until the returned call. */
async function failSaving(popup: Page): Promise<() => Promise<void>> {
  await popup.evaluate(() => {
    const runtime = chrome.runtime;
    const real = runtime.sendMessage;
    (globalThis as { mendSaving?: () => void }).mendSaving = () => {
      runtime.sendMessage = real;
    };
    runtime.sendMessage = () => Promise.resolve({ ok: false });
  });
  return () => popup.evaluate(() => (globalThis as { mendSaving?: () => void }).mendSaving!());
}

/** From here the popup can't read what is stored, until the returned call. */
async function failReading(popup: Page): Promise<() => Promise<void>> {
  await popup.evaluate(() => {
    const local = chrome.storage.local;
    const real = local.get;
    (globalThis as { mendReading?: () => void }).mendReading = () => {
      local.get = real;
    };
    local.get = () => Promise.reject(new Error('made up'));
  });
  return () => popup.evaluate(() => (globalThis as { mendReading?: () => void }).mendReading!());
}

// Every state of every screen.

/** What is done in each state, which shows these words. */
type Look = (popup: Page, words: (string | RegExp)[]) => Promise<void>;

/** Takes the shortlist and the comparison through each state that they have, with every part of them open. */
async function walkShortlist(popup: Page, names: Names, look: Look): Promise<void> {
  const button = (name: string | RegExp) => popup.getByRole('button', { name, exact: true });
  await button('Shortlist').click();
  await expect(popup.getByText('Add a model to start')).toBeVisible();
  await look(popup, ['Add a model to start', 'Add a model', 'All models']);

  await store(popup, { models: [modelOf(names)] });
  await expect(popup.getByText(/No cars to show/)).toBeVisible();
  await look(popup, ['No cars to show', "open Sytner's search"]);

  await storeEveryState(popup, names);
  await button('1 car hidden: missing a must-have').click();
  await button('Show removed cars').click();
  const details = popup.getByRole('button', { name: /^Details of / });
  await expect(details).toHaveCount(6);
  for (const each of await details.all()) await each.click();
  // Every row is open, and every box is empty.
  await look(popup, ['Reserved', 'Put back']);
  await popup.getByRole('combobox', { name: 'Model' }).selectOption('saved');
  for (const digit of [5, 8, 9]) {
    await popup.getByRole('checkbox', { name: `Compare ${carNamed(names, digit)}` }).check();
  }
  await expect(popup.getByText('3 cars ticked. Three cars at most')).toBeVisible();
  const mend = await failSaving(popup);
  await button(`Remove ${carNamed(names, 2)}`).click();
  await expect(popup.locator('#removal')).toHaveText("Couldn't save. Nothing was changed.");
  await expect(popup.locator('#removal')).toBeInViewport();
  await look(popup, ["Couldn't save. Nothing was changed."]);
  await mend();
  await button(`Remove ${carNamed(names, 2)}`).click();
  await expect(popup.locator('#removal')).toContainText('from the shortlist');
  await look(popup, [
    "couldn't be read since",
    "Couldn't save new cars since",
    "Couldn't work out labels for cars since",
    'Reserved',
    'Ex-demonstrator',
    'may be sold',
    `Missing: ${names.mustHave}`,
    'Score',
    'Put back',
    'from the shortlist',
    'Three cars at most',
  ]);

  await button('Compare').click();
  const table = popup.getByRole('table', { name: 'Compare' });
  await expect(table.getByRole('columnheader')).toHaveCount(3);
  await look(popup, ['Back', 'Score', 'Best', names.mustHave]);
  await button('Back').click();

  const mendReading = await failReading(popup);
  await store(popup, { cars: {} });
  await expect(popup.getByText("Your cars couldn't be read.")).toBeVisible();
  await look(popup, ["Your cars couldn't be read.", 'Try again']);
  await mendReading();
  await button('Try again').click();
  await expect(popup.getByText(/No cars to show/)).toBeVisible();
}

/** Takes Setup through each state that it has, with every part of it open. */
async function walkSetup(popup: Page, names: Names, look: Look): Promise<void> {
  const button = (name: string) => popup.getByRole('button', { name, exact: true });
  const named = modelNamed(names);
  await button('Setup').click();
  await expect(popup.getByText("You don't follow any models yet.")).toBeVisible();
  await button('Add model').click();
  await popup.locator('#normal-miles').fill('99999');
  await button('Save').click();
  await look(popup, [
    "You don't follow any models yet.",
    'Open a search on Sytner',
    'Enter a make.',
    'Enter a model.',
    'Not saved.',
    'Enter a number from 1,000 to 50,000.',
  ]);

  const seenModel = { make: names.make, model: `${names.model.slice(0, 79)}Z` };
  await store(popup, { models: [modelOf(names)], seenModels: [seenModel] });
  await expect(button(`Add ${seenModel.make} ${seenModel.model}`)).toBeVisible();
  const finder = popup.getByRole('searchbox', { name: 'Add a model seen on Sytner' });
  await finder.fill('zzz');
  await expect(popup.getByText('No model seen on Sytner matches.')).toBeVisible();
  await look(popup, ['No model seen on Sytner matches.']);
  await finder.fill('');

  await button(named).click();
  await button('Heated seats').click();
  await expect(button(`Wordings (1) of ${names.mustHave}`)).toBeVisible();
  await popup.getByRole('textbox', { name: 'Other must-have' }).fill(names.mustHave);
  await button('Add must-have').click();
  await button(`Wordings (1) of ${names.mustHave}`).click();
  const wordings = popup.getByRole('form', { name: `Wordings of ${names.mustHave}` });
  await wordings.getByRole('textbox', { name: 'Name' }).fill('');
  await wordings
    .getByRole('textbox', { name: /Other wordings/ })
    .fill(Array.from({ length: 10 }, (_, n) => `${names.mustHave}${n}`).join('\n'));
  await wordings.getByRole('button', { name: 'Save must-have' }).click();
  await button(`Edit ${named}`).click();
  const edit = popup.getByRole('form', { name: `Edit ${named}` });
  await edit.getByRole('textbox', { name: 'Model' }).fill('');
  await button('Save changes').click();
  await button(`Remove ${named}`).click();
  await expect(popup.getByRole('group').filter({ hasText: 'Its cars are removed' })).toBeVisible();
  await look(popup, [
    'already has this must-have',
    'Enter a name with a letter or a number.',
    'Enter at most 9 other wordings.',
    'Enter a model.',
    'Its cars are removed too.',
  ]);

  await popup.getByRole('group').getByRole('button', { name: 'Cancel' }).click();
  await button('Cancel editing').click();
  await button('Cancel changes').click();
  await button(`Remove ${names.mustHave}`).click();
  await expect(button('Undo')).toBeVisible();
  const mend = await failSaving(popup);
  await button('Tow bar').click();
  await expect(popup.locator('#usual-status')).toHaveText("Couldn't save. Nothing was changed.");
  await expect(popup.locator('#usual-status')).toBeInViewport();
  await look(popup, [`Removed ${names.mustHave}.`, 'Undo', "Couldn't save. Nothing was changed."]);
  // Each other place that says it: a must-have's wordings, under the models, and under the mileage.
  await button('Undo').click();
  await expect(popup.locator('#usual-status')).toHaveText("Couldn't save. Nothing was changed.");
  await button(`Add ${seenModel.make} ${seenModel.model}`).click();
  await expect(popup.locator('#models-status')).toHaveText("Couldn't save. Nothing was changed.");
  await popup.locator('#normal-miles').fill('12000');
  await button('Save').click();
  const mileageSaid = popup.getByRole('form', { name: 'Mileage' }).getByRole('status');
  await expect(mileageSaid).toHaveText("Couldn't save. Nothing was changed.");
  await look(popup, ["Couldn't save. Nothing was changed."]);
  await mend();

  await button('Undo').click();
  await expect(button(`Wordings (1) of ${names.mustHave}`)).toBeVisible();
  const mendWordings = await failSaving(popup);
  await button(`Wordings (1) of ${names.mustHave}`).click();
  await wordings.getByRole('button', { name: 'Save must-have' }).click();
  await expect(wordings.getByRole('status')).toHaveText("Couldn't save. Nothing was changed.");
  await look(popup, ["Couldn't save. Nothing was changed."]);
  await mendWordings();
  await wordings.getByRole('button', { name: 'Cancel changes' }).click();
  await popup.getByRole('textbox', { name: 'Other must-have' }).fill(`${names.mustHave.slice(1)}Z`);
  await button('Add must-have').click();
  await expect(popup.locator('#usual-status')).toContainText('Added');
  await button('Save').click();
  await expect(mileageSaid).toHaveText('Saved.');
  await look(popup, ['Added', 'Saved.']);

  // As many models, and in the open one as many must-haves, as there can be.
  const mustHaves = Array.from({ length: 20 }, (_, n) =>
    mustHaveNamed(`${names.mustHave.slice(0, 78)}${n + 10}`),
  );
  const others = Array.from({ length: 9 }, (_, n) => ({
    ...modelOf(names),
    id: `other-${n}`,
    model: `${names.model.slice(0, 79)}${n}`,
  }));
  await store(popup, { models: [{ ...modelOf(names), mustHaves }, ...others] });
  await expect(popup.getByText(/No more can be added/)).toBeVisible();
  await expect(popup.getByText(/Remove one to add another/)).toBeVisible();
  await look(popup, ['No more can be added', 'Remove one to add another']);

  await button(`Remove ${named}`).click();
  await popup
    .getByRole('group')
    .getByRole('button', { name: `Remove ${named}` })
    .click();
  await expect(popup.locator('#models-status')).toHaveText(`Removed ${named}.`);
  await look(popup, [`Removed ${named}.`]);

  await failReading(popup);
  await store(popup, { models: [] });
  await expect(popup.locator('#models-status')).toContainText("couldn't be read");
  await look(popup, ["Your models couldn't be read."]);

  // The mileage numbers are read as the popup opens, so it is opened again with that read failing.
  await popup.context().addInitScript(() => {
    if (location.protocol !== 'chrome-extension:') return;
    const local = chrome.storage.local;
    const real = local.get.bind(local);
    local.get = ((keys: string) =>
      String(keys).includes('settings')
        ? Promise.reject(new Error('made up'))
        : real(keys)) as unknown as typeof local.get;
  });
  await popup.reload();
  await expect(popup.getByText("Your settings couldn't be read.")).toBeVisible();
  await look(popup, ["Your settings couldn't be read."]);
}

const walks = [
  ['the shortlist and the comparison', walkShortlist],
  ['Setup', walkSetup],
] as const;

// The keyboard.

/** The colour behind this, which is that of the nearest element around it that has one. */
const behindOf = (target: Locator) =>
  target.evaluate((element) => {
    for (let at = element.parentElement; at; at = at.parentElement) {
      const colour = getComputedStyle(at).backgroundColor;
      if (colour !== 'rgba(0, 0, 0, 0)') return colour;
    }
    throw new Error(`Nothing is behind ${element.outerHTML}`);
  });

/**
 * What has the focus has a name, is in sight with nothing over it, and has a ring around it that stands out from
 * what's behind.
 */
async function focusShows(page: Page): Promise<void> {
  const focused = page.locator(':focus');
  await expect(focused).toHaveAccessibleName(/\S/);
  await expect(focused).toBeInViewport();
  const { tag, ring, colour } = await focused.evaluate((element) => {
    const { outlineStyle, outlineWidth, outlineColor } = getComputedStyle(element);
    return {
      tag: element.outerHTML.slice(0, 120),
      ring: outlineStyle === 'solid' && parseFloat(outlineWidth) >= 2,
      colour: outlineColor,
    };
  });
  expect(ring, `no visible focus on ${tag}`).toBe(true);
  const covered = await focused.evaluate((element) => {
    const { left, top, width, height } = element.getBoundingClientRect();
    const there = document.elementFromPoint(left + width / 2, top + height / 2);
    return there && !element.contains(there) && !there.contains(element)
      ? there.outerHTML.slice(0, 120)
      : null;
  });
  expect(covered, `over ${tag}`).toBeNull();
  const behind = await behindOf(focused);
  expect(contrast(colour, behind), `${colour} around ${tag}`).toBeGreaterThanOrEqual(3);
}

const hasFocus = (target: Locator) =>
  target.evaluate((element) => element === document.activeElement);

/** Presses Tab until this has the focus, checking each stop on the way. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 100; presses += 1) {
    await page.keyboard.press('Tab');
    // Past the last control it's on none of them for a moment.
    if ((await page.locator(':focus').count()) === 0) continue;
    await focusShows(page);
    if (await hasFocus(target)) return;
  }
  throw new Error(`Tab never reached ${target}`);
}

/** Goes to a control with Tab, and presses a key on it. */
async function press(page: Page, target: Locator, key = 'Enter'): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press(key);
}

/** Goes to a field with Tab, and types this over what is in it. */
async function typeIn(page: Page, field: Locator, text: string): Promise<void> {
  // Tab passes over a field that is disabled, as the mileage ones are until the saved numbers are in them.
  await expect(field).toBeEnabled();
  await tabTo(page, field);
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.type(text);
}

const controls = [
  'a[href]',
  'button:not(:disabled)',
  'input:not(:disabled)',
  'select:not(:disabled)',
  'textarea:not(:disabled)',
].join(', ');

/** Tab reaches every control that can be used, and each has a name and shows that it has the focus. */
async function tour(page: Page): Promise<void> {
  const all = page.locator(controls).filter({ visible: true });
  const count = await all.count();
  expect(count).toBeGreaterThan(0);
  const reached = new Set<number>();
  for (let presses = 0; presses < count + 3 && reached.size < count; presses += 1) {
    await page.keyboard.press('Tab');
    const at = await all.evaluateAll((found) =>
      found.indexOf(document.activeElement as HTMLElement),
    );
    if (at < 0) continue;
    await focusShows(page);
    reached.add(at);
  }
  const missed: string[] = [];
  for (let at = 0; at < count; at += 1) {
    if (!reached.has(at)) missed.push(await all.nth(at).evaluate((element) => element.outerHTML));
  }
  expect(missed, 'Tab never reached these').toEqual([]);
}

test('goes through the shortlist with the keyboard alone', async ({ extension }) => {
  const page = await extension.open('popup.html');
  const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true });

  // With nothing saved, then with a model and no cars, and when the cars can't be read.
  await press(page, button('Shortlist'));
  await focusShows(page);
  await expect(page.getByText('Add a model to start')).toBeVisible();
  await tour(page);
  await store(page, { models: [modelOf(short)] });
  await expect(page.getByText(/No cars to show/)).toBeVisible();
  await tour(page);
  const mend = await failReading(page);
  await store(page, { cars: {} });
  await expect(button('Try again')).toBeVisible();
  await tour(page);
  await mend();
  await press(page, button('Try again'));
  await expect(page.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeFocused();
  await focusShows(page);

  await storeEveryState(page, short);
  const list = page.getByRole('list', { name: 'Cars, best first' });
  await expect(list.getByRole('article')).toHaveCount(4);

  const order = page.getByRole('combobox', { name: 'Sort by' });
  await tabTo(page, order);
  await page.keyboard.press('ArrowDown');
  await expect(order).toHaveValue('price');
  await page.keyboard.press('ArrowUp');
  await expect(order).toHaveValue('best');
  const filter = page.getByRole('combobox', { name: 'Model' });
  await tabTo(page, filter);
  await page.keyboard.press('ArrowDown');
  await expect(filter).toHaveValue('saved');
  await page.keyboard.press('ArrowUp');
  await expect(filter).toHaveValue('');

  await press(page, button('1 car hidden: missing a must-have'));
  await expect(page.getByRole('list', { name: 'Hidden cars' })).toBeVisible();
  await press(page, button('Show removed cars'), 'Space');
  const removed = page.getByRole('list', { name: 'Removed cars' });
  await expect(removed).toBeVisible();

  const opens = button(`Details of ${carNamed(short, 8)}`);
  await press(page, opens);
  await expect(opens).toHaveAttribute('aria-expanded', 'true');
  await focusShows(page);
  await tour(page);
  await press(page, button(`Remove ${carNamed(short, 8)}`));
  await expect(removed.getByRole('article')).toHaveCount(2);
  await focusShows(page);
  await press(page, button(`Put back ${carNamed(short, 8)}`));
  await expect(removed.getByRole('article')).toHaveCount(1);
  await focusShows(page);

  await tour(page);
});

test('goes through the comparison with the keyboard alone', async ({ extension }) => {
  const page = await extension.open('popup.html');
  await press(page, page.getByRole('button', { name: 'Shortlist', exact: true }));
  await storeEveryState(page, short);
  const box = (digit: number) =>
    page.getByRole('checkbox', { name: `Compare ${carNamed(short, digit)}` });

  for (const digit of [5, 8, 9]) {
    await press(page, box(digit), 'Space');
    await expect(box(digit)).toBeChecked();
  }
  await expect(page.getByText('3 cars ticked. Three cars at most')).toBeVisible();
  await tour(page);

  await press(page, page.getByRole('button', { name: 'Compare', exact: true }));
  await expect(page.getByRole('heading', { level: 2, name: 'Compare' })).toBeFocused();
  await focusShows(page);
  await expect(page.getByRole('table').getByRole('link')).toHaveCount(3);
  await tour(page);
  await press(page, page.getByRole('button', { name: 'Back', exact: true }));
  // The list is where it was left, so the heading that has the focus may be above it. Tab goes on from it.
  await expect(page.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeFocused();

  await press(page, page.getByRole('button', { name: 'Clear', exact: true }));
  await focusShows(page);
  await expect(box(5)).not.toBeChecked();
});

test('goes through Setup with the keyboard alone', async ({ extension }) => {
  const page = await extension.open('popup.html');
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  // With nothing saved the popup opens here.
  await press(page, button('Setup'));
  await expect(page.getByRole('heading', { level: 2, name: 'Setup' })).toBeFocused();
  await focusShows(page);
  const mileage = page.getByRole('form', { name: 'Mileage' });
  await typeIn(page, mileage.getByRole('spinbutton', { name: 'Normal miles a year' }), '12000');
  await page.keyboard.press('Enter');
  await expect(mileage.getByRole('status')).toHaveText('Saved.');

  const modelForm = page.getByRole('form', { name: 'Type a model' });
  await press(page, button('Type a model instead'));
  await expect(modelForm).toBeHidden();
  await press(page, button('Type a model instead'), 'Space');
  await typeIn(page, modelForm.getByRole('textbox', { name: 'Make' }), 'Audi');
  await typeIn(page, modelForm.getByRole('textbox', { name: 'Model' }), 'A4');
  await press(page, button('Add model'));
  await expect(button('Audi A4')).toBeFocused();
  await expect(button('Audi A4')).toHaveAttribute('aria-expanded', 'true');
  await focusShows(page);

  await press(page, button('Heated seats'));
  await expect(button('Heated seats')).toHaveAttribute('aria-pressed', 'true');
  await typeIn(page, page.getByRole('textbox', { name: 'Other must-have' }), 'Towing hitch');
  await press(page, button('Add must-have'));
  await expect(page.locator('#usual-status')).toHaveText('Added Towing hitch.');
  await focusShows(page);

  await press(page, button('Wordings (1) of Towing hitch'));
  await focusShows(page);
  await tour(page);
  await press(page, button('Cancel changes'));
  await focusShows(page);
  await press(page, button('Remove Towing hitch'), 'Space');
  await expect(page.locator('#must-have-removed')).toHaveText('Removed Towing hitch.');
  await focusShows(page);
  await press(page, button('Undo'));
  await expect(button('Wordings (1) of Towing hitch')).toBeFocused();
  await focusShows(page);

  await press(page, button('Edit Audi A4'));
  await focusShows(page);
  await tour(page);
  await press(page, button('Cancel editing'));
  await focusShows(page);

  await press(page, button('Remove Audi A4'));
  await expect(page.getByRole('group').getByRole('button', { name: 'Cancel' })).toBeFocused();
  await tour(page);
  await store(page, { seenModels: [{ make: 'Ford', model: 'Puma' }] });
  await expect(button('Add Ford Puma')).toBeVisible();
  await tour(page);
  await press(page, page.getByRole('group').getByRole('button', { name: 'Remove Audi A4' }));
  await expect(page.locator('#models-status')).toHaveText('Removed Audi A4.');
  await focusShows(page);
  await press(page, button('Add Ford Puma'));
  await expect(button('Ford Puma')).toBeFocused();
  await focusShows(page);
});

// 200% zoom, and what is pressed.

/**
 * What makes a screen scroll sideways: whatever is wider than its room, or reaches past the window. A field
 * scrolls what is typed in it, and what is for a screen reader alone is cut to a pixel.
 */
const sideways = (page: Page) =>
  page.evaluate(() => {
    // A row out of sight isn't laid out, so it would measure as nothing.
    for (const row of document.querySelectorAll<HTMLElement>('.rows article')) {
      row.style.contentVisibility = 'visible';
    }
    const window = document.documentElement.clientWidth;
    return [document.documentElement, ...document.querySelectorAll('body, body *')]
      .filter((element) => element.checkVisibility())
      .filter((element) => !element.matches('option, .visually-hidden, .visually-hidden *, svg *'))
      .filter((element) => {
        const { left, right } = element.getBoundingClientRect();
        const scrolls =
          !element.matches('input, textarea, select') &&
          element.clientWidth > 0 &&
          element.scrollWidth > element.clientWidth;
        return scrolls || left < -0.5 || right > window + 0.5;
      })
      .map((element) => element.outerHTML.slice(0, 120));
  });

/** Every button is 32 pixels high or more, and every tick box has an area of 24 by 24. */
async function bigEnough(page: Page): Promise<void> {
  const small = await page.evaluate(() =>
    [...document.querySelectorAll('button, input[type="checkbox"]')]
      .filter((element) => element.checkVisibility())
      .filter((element) => {
        // A row out of sight isn't laid out, so it would measure as nothing.
        const row = element.closest<HTMLElement>('.rows article');
        if (row) row.style.contentVisibility = 'visible';
        const { width, height } = element.getBoundingClientRect();
        return element instanceof HTMLInputElement ? width < 24 || height < 24 : height < 32;
      })
      .map((element) => element.outerHTML.slice(0, 120)),
  );
  expect(small).toEqual([]);
}

for (const [screen, walk] of walks) {
  test(`does not scroll sideways at 200% zoom in ${screen}, and has targets that are big enough`, async ({
    extension,
  }) => {
    const popup = await extension.open('popup.html');
    await resize(popup, zoomed);
    let states = 0;
    await walk(popup, long, async () => {
      states += 1;
      expect(await sideways(popup)).toEqual([]);
      await bigEnough(popup);
      // Zoomed there is little room, and nothing may be over what has the focus.
      await tour(popup);
    });
    expect(states).toBeGreaterThan(5);
  });
}

/** Scrolls so that this is the lowest thing in sight, where a message that stays at the bottom would be over it. */
const toTheBottom = (target: Locator) =>
  target.evaluate((element) => {
    const main = element.closest('main')!;
    main.scrollTop +=
      element.getBoundingClientRect().bottom - main.getBoundingClientRect().bottom + 4;
  });

/** A failed save is said in sight, and what was pressed keeps the focus, in sight, with neither over the other. */
async function saidBesideFocus(popup: Page, said: Locator, pressed: Locator): Promise<void> {
  await expect(said).toHaveText("Couldn't save. Nothing was changed.");
  await expect(said).toBeInViewport({ ratio: 0.99 });
  await expect(pressed).toBeFocused();
  await expect(pressed).toBeInViewport({ ratio: 0.99 });
  await focusShows(popup);
  const message = (await said.boundingBox())!;
  const control = (await pressed.boundingBox())!;
  const apart = control.y + control.height <= message.y || message.y + message.height <= control.y;
  expect(apart, `${JSON.stringify(message)} is over ${JSON.stringify(control)}`).toBe(true);
}

test('keeps what was pressed in sight when a save fails at 200% zoom', async ({ extension }) => {
  const popup = await extension.open('popup.html');
  await resize(popup, zoomed);
  const button = (name: string) => popup.getByRole('button', { name, exact: true });

  // The first of a long list of cars: the message's own place is far below it.
  await storeEveryState(popup, long);
  await press(popup, button('Shortlist'));
  const first = popup.getByRole('list', { name: 'Cars, best first' }).getByRole('article').first();
  await press(popup, first.getByRole('button', { name: /^Details of / }));
  const remove = first.getByRole('button', { name: /^Remove / });
  await tabTo(popup, remove);
  await toTheBottom(remove);
  const mend = await failSaving(popup);
  await popup.keyboard.press('Enter');
  await saidBesideFocus(popup, popup.locator('#removal'), remove);
  await mend();

  // A usual must-have, with a long list of the model's own between it and the message.
  const mustHaves = Array.from({ length: 19 }, (_, n) =>
    mustHaveNamed(`${long.mustHave.slice(0, 78)}${n + 10}`),
  );
  await store(popup, { models: [{ ...modelOf(long), mustHaves }] });
  await press(popup, button('Setup'));
  await press(popup, button(modelNamed(long)));
  const usual = button('Tow bar');
  const said = popup.locator('#usual-status');
  await tabTo(popup, usual);
  await toTheBottom(usual);
  const mendAgain = await failSaving(popup);
  await popup.keyboard.press('Enter');
  await saidBesideFocus(popup, said, usual);
  await mendAgain();

  // The same with a removal on offer, whose words are long, and then its Undo.
  await press(popup, button(`Remove ${mustHaves[0]!.name}`));
  await expect(popup.locator('#must-have-removed')).toHaveText(`Removed ${mustHaves[0]!.name}.`);
  await failSaving(popup);
  await tabTo(popup, usual);
  await toTheBottom(usual);
  await popup.keyboard.press('Enter');
  await saidBesideFocus(popup, said, usual);
  const undo = button('Undo');
  await tabTo(popup, undo);
  await popup.keyboard.press('Enter');
  await saidBesideFocus(popup, said, undo);
});

// Colours.

/**
 * Every piece of text in these elements and their shadow roots, with how far it stands out from what's behind it,
 * as WCAG 2.2 counts it (1 to 21), and how light that is (0 to 1). A control that can't be used is left out, as
 * WCAG does.
 */
const texts = (within: Locator) =>
  within.evaluateAll((roots) => {
    type Colour = [number, number, number, number];
    const parse = (colour: string): Colour => {
      const parts = /^rgba?\(([^)]+)\)$/.exec(colour)?.[1]!.split(/[ ,/]+/);
      if (!parts) throw new Error(`Can't read the colour ${colour}`);
      const [red, green, blue, alpha = 1] = parts.map(Number);
      return [red!, green!, blue!, alpha];
    };
    const over = (top: Colour, under: Colour): Colour => {
      const mix = (at: 0 | 1 | 2) => top[at] * top[3] + under[at] * (1 - top[3]);
      return [mix(0), mix(1), mix(2), 1];
    };
    const lightness = (colour: Colour) => {
      const [red, green, blue] = colour.slice(0, 3).map((part) => {
        const share = part / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
    };
    const parentOf = (element: Element) =>
      element.parentElement ?? (element.getRootNode() as Partial<ShadowRoot>).host ?? null;
    /** The page's own background, which no element need have set. */
    const canvas = (): Colour => {
      const probe = document.body.appendChild(document.createElement('div'));
      probe.style.background = 'Canvas';
      const colour = parse(getComputedStyle(probe).backgroundColor);
      probe.remove();
      return colour;
    };
    const behind = (element: Element) => {
      const layers: Colour[] = [];
      for (let at: Element | null = element; at; at = parentOf(at)) {
        const colour = parse(getComputedStyle(at).backgroundColor);
        if (colour[3] > 0) layers.push(colour);
        if (colour[3] === 1) break;
      }
      return layers.reduceRight((under, top) => over(top, under), canvas());
    };
    const textOf = (element: Element) => {
      if (element instanceof HTMLSelectElement) return element.selectedOptions[0]?.text ?? '';
      if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
        return element.value;
      }
      return [...element.childNodes]
        .filter((node) => node.nodeType === Node.TEXT_NODE)
        .map((node) => node.textContent!.trim())
        .join(' ');
    };

    const found: { text: string; ratio: number; behind: number }[] = [];
    const visit = (element: Element) => {
      for (const child of element.shadowRoot?.children ?? []) visit(child);
      // A list's options are drawn by the browser.
      if (!(element instanceof HTMLSelectElement)) {
        for (const child of element.children) visit(child);
      }
      const text = textOf(element).trim();
      if (!text || element.matches(':disabled') || !element.checkVisibility()) return;
      const background = behind(element);
      const ink = over(parse(getComputedStyle(element).color), background);
      const [dark, light] = [lightness(ink), lightness(background)].sort((a, b) => a - b);
      const ratio = (light! + 0.05) / (dark! + 0.05);
      found.push({ text, ratio, behind: lightness(background) });
    };
    roots.forEach(visit);
    return found;
  });

/** All of the text there is 4.5:1 or more against its background, and these are among it. */
async function readable(within: Locator, includes: (string | RegExp)[]): Promise<void> {
  const found = await texts(within);
  for (const expected of includes) {
    const matches = found.filter(({ text }) =>
      typeof expected === 'string' ? text.includes(expected) : expected.test(text),
    );
    expect(matches, `${expected} was not measured`).not.toEqual([]);
  }
  expect(found.filter(({ ratio }) => ratio < 4.5)).toEqual([]);
}

/** The edge of each field and button that can be used stands out 3:1 or more from what's behind it. */
async function edgesShow(page: Page): Promise<void> {
  const edges = await page.evaluate(() => {
    const clear = 'rgba(0, 0, 0, 0)';
    const behind = (element: Element) => {
      for (let at = element.parentElement; at; at = at.parentElement) {
        const colour = getComputedStyle(at).backgroundColor;
        if (colour !== clear) return colour;
      }
      return clear;
    };
    const drawn = 'button, select, textarea, input:not([type="checkbox"])';
    return [...document.querySelectorAll(drawn)]
      .filter((element) => element.checkVisibility() && !element.matches(':disabled'))
      .map((element) => {
        const style = getComputedStyle(element);
        const lined = style.borderTopStyle !== 'none' && parseFloat(style.borderTopWidth) > 0;
        return {
          tag: element.outerHTML.slice(0, 120),
          edge: lined ? style.borderTopColor : style.backgroundColor,
          behind: behind(element),
        };
      });
  });
  expect(edges.length).toBeGreaterThan(0);
  expect(edges.filter(({ edge, behind }) => contrast(edge, behind) < 3)).toEqual([]);
}

/** The browser draws a tick box itself, so its edge is looked for in a picture of it, from the left and the top. */
async function tickBoxesShow(page: Page): Promise<void> {
  for (const box of await page.getByRole('checkbox').filter({ visible: true }).all()) {
    if (await box.isDisabled()) continue;
    await box.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const picture = (await box.screenshot()).toString('base64');
    const colours = await page.evaluate(async (data) => {
      const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
      const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = new OffscreenCanvas(image.width, image.height);
      const drawing = canvas.getContext('2d')!;
      drawing.drawImage(image, 0, 0);
      const middle = [image.width >> 1, image.height >> 1] as const;
      return [0, 1, 2, 3]
        .flatMap((step) => [
          [step, middle[1]],
          [middle[0], step],
        ])
        .map(([x, y]) => `rgb(${drawing.getImageData(x!, y!, 1, 1).data.slice(0, 3).join(', ')})`);
    }, picture);
    const behind = await behindOf(box);
    const most = Math.max(...colours.map((colour) => contrast(colour, behind)));
    const name = await box.getAttribute('aria-label');
    const state = (await box.isChecked()) ? 'ticked' : 'empty';
    expect(most, `the ${state} box ${name} on ${behind}`).toBeGreaterThanOrEqual(3);
  }
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const [screen, walk] of walks) {
    test(`has text, edges and a focus ring that stand out in ${screen} in ${colorScheme}`, async ({
      extension,
    }) => {
      const popup = await extension.open('popup.html');
      await resize(popup, full);
      await popup.emulateMedia({ colorScheme });
      // The scheme that was asked for is the one that is measured.
      const screenHeading = popup.getByRole('heading', { level: 2 }).filter({ visible: true });
      await expect(screenHeading).toBeVisible();
      const [paper] = await texts(screenHeading);
      expect(paper!.behind > 0.5 ? 'light' : 'dark').toBe(colorScheme);
      const body = popup.locator('body');
      await walk(popup, short, async (_popup, words) => {
        await readable(body, words);
        await edgesShow(popup);
        await bigEnough(popup);
        await tickBoxesShow(popup);
        await tour(popup);
      });
    });
  }

  test(`has labels and a note that can be read in ${colorScheme}`, async ({
    extension,
    page,
    sample,
  }) => {
    const popup = await extension.open('popup.html');
    await store(popup, { models: [modelOf(short)] });
    await popup.close();

    // The labels and the note are on Sytner's pages, which have colours of their own.
    await sample(search, 'search');
    await page.emulateMedia({ colorScheme });
    await page.goto(search);
    const labels = page.locator('pick-of-the-lot-labels');
    await expect(labels.first()).toBeVisible();
    await readable(labels, ['Open to check options', 'Heavy miles']);

    await sample(carPage, 'car');
    await page.goto(carPage);
    const note = page.locator('pick-of-the-lot-note');
    await expect(note.getByRole('status')).toContainText('options read.');
    await readable(note, ['options read.', 'Close']);
  });
}

// The labels on Sytner's cards.

/** The tone of each label that the cards get from what `storeForEveryTone` stores. */
const toneOfWords: Record<string, 'good' | 'caution' | 'bad'> = {
  'Score 45 out of 100': 'bad',
  'Score 55 out of 100': 'bad',
  'Score 90 out of 100': 'good',
  'Not listed: Tow bar': 'caution',
  'Open to check options': 'caution',
  'Heavy miles': 'bad',
  'Good price': 'good',
  'Looks good': 'good',
};

/** The ink and fill of each tone, as "How it looks" in the spec has them for light. */
const lookOfTone = {
  good: ['rgb(11, 90, 47)', 'rgb(227, 245, 234)'],
  caution: ['rgb(122, 74, 0)', 'rgb(255, 242, 214)'],
  bad: ['rgb(156, 28, 28)', 'rgb(253, 231, 231)'],
};

/**
 * Both cars of the search that are of the saved model have been read: one lists the must-have, and the list of the
 * other is too short to say that it lacks it. The car of a second model costs much less than five like it.
 */
async function storeForEveryTone(page: Page): Promise<void> {
  const other = { ...short, make: 'Audi', model: 'A4' };
  const read = (options: string[]) => ({ options, readAt: Date.now() });
  const cars = [
    car(1, short, read(['Heated seats'])),
    car(4, short, read(['Tow bar'])),
    ...[5, 6, 7, 8, 9].map((digit) => car(digit, other, { year: 2024, mileage: 180_000 })),
  ];
  await store(page, {
    models: [modelOf(short), { ...modelOf(other), id: 'second' }],
    cars: Object.fromEntries(cars.map((each) => [each.id, each])),
  });
}

/** What each strip looks like: its own colours, the product's name, its labels and the fonts of its text. */
const stripLooks = (strips: Locator) =>
  strips.evaluateAll((hosts) =>
    hosts.map((host) => {
      const inside = (selector: string) => [...host.shadowRoot!.querySelectorAll(selector)];
      const coloursOf = (element: Element) => {
        const { color, backgroundColor } = getComputedStyle(element);
        return [color, backgroundColor];
      };
      const [strip] = inside('.strip');
      const [name] = inside('.name');
      return {
        strip: coloursOf(strip!),
        nameColours: coloursOf(name!),
        name: { words: name!.textContent, size: getComputedStyle(name!).fontSize },
        labels: inside('li').map((item) => ({ words: item.textContent, look: coloursOf(item) })),
        fonts: inside('.name, li').map((element) => getComputedStyle(element).fontFamily),
      };
    }),
  );

// The note, and the line that says that cards couldn't be checked.

/** How far two colours that the browser gives stand apart, as WCAG 2.2 counts it (1 to 21). */
function contrast(one: string, other: string): number {
  const lightness = (colour: string) => {
    const [red, green, blue] = colour
      .match(/\d+/g)!
      .slice(0, 3)
      .map((part) => {
        const share = Number(part) / 255;
        return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
      });
    return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
  };
  const [dark, light] = [lightness(one), lightness(other)].sort((a, b) => a - b);
  return (light! + 0.05) / (dark! + 0.05);
}

/** The panel of a note and its buttons, as the browser draws them. */
const noteLooks = (host: Locator) =>
  host.evaluate((element) => {
    const lookOf = (part: Element) => {
      const style = getComputedStyle(part);
      return {
        ink: style.color,
        fill: style.backgroundColor,
        line: [style.borderTopStyle, style.borderTopWidth],
        lineColour: style.borderTopColor,
        corner: style.borderTopLeftRadius,
        font: [style.fontFamily, style.fontSize, style.fontWeight],
      };
    };
    const panel = element.shadowRoot!.querySelector('section')!;
    const box = panel.getBoundingClientRect();
    return {
      panel: lookOf(panel),
      /** How far it is from the left and from the bottom of the window. */
      corner: [box.left, document.documentElement.clientHeight - box.bottom],
      buttons: [...element.shadowRoot!.querySelectorAll('button')].map((button) => ({
        words: button.textContent,
        height: button.getBoundingClientRect().height,
        ...lookOf(button),
      })),
    };
  });

const white = 'rgb(255, 255, 255)';
const ink = 'rgb(0, 13, 25)';
const action = 'rgb(0, 107, 153)';
const thin = ['solid', '1px'];
const typeOf = (weight: string) => ['Arial, sans-serif', '14px', weight];

/** The panel, and a button that isn't the main one, as "How it looks" in the spec has them for light. */
const panelLook = {
  ink,
  fill: white,
  line: thin,
  lineColour: 'rgb(191, 204, 217)',
  corner: '4px',
  font: typeOf('400'),
};
const buttonLook = {
  ...panelLook,
  lineColour: 'rgb(107, 123, 140)',
  font: typeOf('700'),
};
const mainLook = { ...buttonLook, ink: white, fill: action, lineColour: action };

/** A note looks like this, and its buttons are high enough, with lines that stand out from the panel. */
async function looksRight(host: Locator, buttons: [string, typeof buttonLook][]): Promise<void> {
  const found = await noteLooks(host);
  expect(found.panel).toEqual(panelLook);
  expect(found.corner).toEqual([16, 16]);
  expect(found.buttons.map(({ words }) => words)).toEqual(buttons.map(([words]) => words));
  for (const [at, { words, height, ...look }] of found.buttons.entries()) {
    expect(look, words).toEqual(buttons[at]![1]);
    expect(height, words).toBeGreaterThanOrEqual(32);
    expect(contrast(look.lineColour, found.panel.fill), words).toBeGreaterThanOrEqual(3);
  }
}

/** Tab takes the focus to this button, which has a ring of 2 pixels, 2 pixels away. */
async function ringsAt(page: Page, button: Locator): Promise<void> {
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS('outline', `2px solid ${action}`);
  await expect(button).toHaveCSS('outline-offset', '2px');
}

test('gives the note and the line about unchecked cards the look of "How it looks"', async ({
  extension,
  page,
  sample,
}) => {
  const popup = await extension.open('popup.html');
  await store(popup, { models: [modelOf(short)] });
  await popup.close();
  await sample(carPage, 'car');
  await sample(search, 'search');
  await page.goto(carPage);
  const note = page.locator('pick-of-the-lot-note');
  await expect(note.getByRole('status')).toContainText('options read.');

  // A move within the site to another car brings up the note with both of its buttons.
  await page.evaluate(
    (to) => {
      history.pushState(null, '', to);
      document.querySelector('h1')!.textContent = 'Another car';
    },
    new URL(`vehicle-details/${idOf(5)}`, address).href,
  );
  const words = "Reload this page to read this car's options";
  await expect(note.getByRole('status')).toHaveText(words);
  await page.bringToFront();
  await ringsAt(page, note.getByRole('button', { name: 'Reload' }));
  await ringsAt(page, note.getByRole('button', { name: 'Close the Pick of the Lot note' }));

  // Sytner's pages are always light, so the note is too.
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await looksRight(note, [
      ['Reload', mainLook],
      ['Close', buttonLook],
    ]);
    await readable(note, [words, 'Reload', 'Close']);
  }

  // From here no message gets an answer: this answers first, with nothing.
  await extension.context.serviceWorkers()[0]!.evaluate(() => {
    chrome.runtime.onMessage.addListener((_message, _sender, sendResponse) => {
      sendResponse(undefined);
    });
  });
  await page.goto(search);
  const trouble = page.locator('pick-of-the-lot-trouble');
  const couldNot = "Pick of the Lot couldn't check these cars. Reload the page to try again.";
  await expect(trouble.getByRole('status')).toHaveText(couldNot);
  await page.bringToFront();
  await ringsAt(page, trouble.getByRole('button', { name: 'Close the Pick of the Lot note' }));
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    await looksRight(trouble, [['Close', buttonLook]]);
    await readable(trouble, [couldNot, 'Close']);
  }
});

// No meaning by colour alone.

/** What is coloured apart from the page, and says nothing. A field or a button says what it is by its name. */
const colourAlone = (page: Page) =>
  page.evaluate(() => {
    const clear = 'rgba(0, 0, 0, 0)';
    const pageColour = getComputedStyle(document.body).backgroundColor;
    return [...document.body.querySelectorAll('*')]
      .filter((element) => !element.matches('button, input, select, textarea, option'))
      .filter((element) => element.checkVisibility() && !element.textContent!.trim())
      .filter((element) => {
        const style = getComputedStyle(element);
        const filled = ![clear, pageColour].includes(style.backgroundColor);
        const bordered = parseFloat(style.borderTopWidth) > 0 && style.borderTopStyle !== 'none';
        return filled || bordered || style.backgroundImage !== 'none';
      })
      .map((element) => element.outerHTML);
  });

test('says in words whatever a colour might', async ({ extension, page, sample }) => {
  const popup = await extension.open('popup.html');
  await resize(popup, full);

  const saysIt: Look = async () => {
    expect(await colourAlone(popup)).toEqual([]);
    // A tone has words, and any but the neutral one a mark that a screen reader passes over.
    const mute = await popup.evaluate(() =>
      [...document.querySelectorAll('[data-tone]')]
        .filter((element) => element.checkVisibility())
        .filter(
          (element) =>
            !element.textContent!.trim() ||
            (element.getAttribute('data-tone') !== 'neutral' &&
              !element.querySelector('svg[aria-hidden="true"]')),
        )
        .map((element) => element.outerHTML),
    );
    expect(mute).toEqual([]);
    const invalid = popup.locator('[aria-invalid="true"]').filter({ visible: true });
    for (const field of await invalid.all()) await expect(field).toHaveAccessibleDescription(/\S/);
    // The screen that is open is underlined, and a must-have that is pressed has a tick.
    await expect(popup.locator('header [aria-current]')).toHaveCSS(
      'text-decoration-line',
      'underline',
    );
    const pressed = popup.locator('[aria-pressed]').filter({ visible: true });
    for (const each of await pressed.all()) {
      const tick = await each.evaluate(
        (element) => getComputedStyle(element, '::before').visibility,
      );
      expect(tick).toBe(
        (await each.getAttribute('aria-pressed')) === 'true' ? 'visible' : 'hidden',
      );
    }
  };
  await walkShortlist(popup, short, saysIt);
  await popup.evaluate(() => chrome.storage.local.clear());
  await walkSetup(popup, short, saysIt);
  await popup.reload();

  // On Sytner's pages a label's colour is that of its tone, and its words say what the colour does. What is stored
  // here gives the cards of the sample search labels that are good, that ask for caution and that are bad.
  await storeForEveryTone(popup);
  await sample(search, 'search');
  await page.goto(search);
  const strips = page.locator('pick-of-the-lot-labels');
  const items = strips.locator('li');
  const words = Object.keys(toneOfWords);
  // The labels of the first card, of the second and of the last: each has words, before which a mark says nothing.
  await expect(items).toHaveText([
    'Score 45 out of 100',
    'Not listed: Tow bar',
    'Heavy miles',
    'Score 55 out of 100',
    'Heavy miles',
    'Good price',
    'Open to check options',
    'Score 90 out of 100',
    'Looks good',
  ]);
  await expect(strips.locator('li > svg[aria-hidden="true"]')).toHaveCount(9);
  await expect(strips.getByRole('list', { name: 'Pick of the Lot' })).toHaveCount(3);

  const light = await stripLooks(strips);
  const labels = light.flatMap((strip) => strip.labels);
  expect(new Set(labels.map((label) => label.words))).toEqual(new Set(words));
  // Labels of one tone look alike, each in the fill and ink of its tone, and those of other tones differ.
  for (const label of labels) {
    expect(label.look, label.words).toEqual(lookOfTone[toneOfWords[label.words]!]);
  }
  const tones = new Set(labels.map((label) => toneOfWords[label.words]));
  expect(tones.size).toBe(3);
  expect(new Set(labels.map((label) => label.look.join())).size).toBe(tones.size);
  for (const { name, fonts } of light) {
    expect(name).toEqual({ words: 'Pick of the Lot', size: '12px' });
    expect(new Set(fonts)).toEqual(new Set(['Arial, sans-serif']));
  }
  const pieces = words.flatMap((each) => each.split(/ (?=out of)/));
  await readable(strips, ['Pick of the Lot', ...pieces]);

  // Sytner's pages are always light, so the strip is too.
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await stripLooks(strips)).toEqual(light);
  await readable(strips, ['Pick of the Lot', ...pieces]);
});
