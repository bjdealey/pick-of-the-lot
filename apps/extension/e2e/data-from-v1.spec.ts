import { expect, test, type Extension } from './factory/extension.ts';
import { mustHavesOf, openPopup } from './setup.ts';

// Someone who used version 0.1.0 updates. The flow starts from storage as that version wrote it, and everything is
// in the popup. The shapes here are 0.1.0's own, so don't change them with the ones of this version: add to them
// only `fromLater`, which stands for a field that this version doesn't know.

type Page = Awaited<ReturnType<Extension['open']>>;

const day = 24 * 60 * 60 * 1000;

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const x5 = '10000000-0000-4000-8000-000000000001';
const gle = '10000000-0000-4000-8000-000000000002';
const q7 = '10000000-0000-4000-8000-000000000003';

/** A list of options that is full enough to tell what's missing. */
const fullList = (...lines: string[]) => [
  ...lines,
  ...Array.from({ length: 15 }, (_, n) => `Option ${n}`),
];

/** A stored car that was registered two years ago, so that its miles a year are half its mileage. */
function car(n: number, facts: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: new Date(now).getUTCFullYear() - 2,
    // About 9,000 a year: high by the saved numbers, and normal by the ones that the extension starts with.
    mileage: 18_000,
    price: 40_000 + n * 100,
    priceExcludesVat: false,
    registeredOn: new Date(now - 730 * day).toISOString().slice(0, 10),
    dealer: 'Sytner Leicester',
    exDemo: false,
    reserved: false,
    options: null as string[] | null,
    firstSeenAt: now - 10 * day,
    lastSeenAt: now - day,
    readAt: null as number | null,
    goneAt: null,
    removedByUser: false,
    fromLater: `car ${n}`,
    ...facts,
  };
}

const read = (...lines: string[]) => ({ options: fullList(...lines), readAt: Date.now() - day });

const mustHave = (name: string, ...others: string[]) => ({
  name,
  wordings: [name, ...others],
  fromLater: `must-have ${name}`,
});

const model = (
  id: string,
  make: string,
  name: string,
  mustHaves: ReturnType<typeof mustHave>[],
) => ({ id, make, model: name, mustHaves, fromLater: `model ${name}` });

/** All of `chrome.storage.local`, as 0.1.0 left it. */
function fromVersion1() {
  const cars = [
    // Read, with each must-have under a wording that isn't its name.
    car(1, read('Trailer coupling', 'Seat heating', 'Adaptive suspension', 'Comfort access')),
    // Seen on a card, and its page never read.
    car(2, { reserved: true, dealer: 'Sytner Nottingham' }),
    // Lacks the tow bar, so it is hidden.
    car(3, read('Seat heating', 'Adaptive suspension', 'Comfort access')),
    car(4, { ...read('Towbar', 'Heated seats', 'Air suspension'), removedByUser: true }),
    car(5, { make: 'Mercedes-Benz', model: 'GLE ESTATE', ...read('Surround view') }),
  ];
  const noon = (date: number) => Date.UTC(2026, 11, date, 12);
  return {
    settings: { normalMiles: 8_000, heavyMiles: 12_000, fromLater: 'settings' },
    models: [
      model(x5, 'BMW', 'X5', [
        mustHave('Tow bar', 'towbar', 'trailer coupling'),
        mustHave('Heated seats', 'seat heating', 'heated front seats'),
        mustHave('Air suspension', 'adaptive suspension'),
      ]),
      model(gle, 'Mercedes-Benz', 'GLE', [
        mustHave('360 camera', '360 degree camera', 'surround view'),
      ]),
      // Followed, with no car seen yet.
      model(q7, 'Audi', 'Q7', []),
    ],
    cars: Object.fromEntries(cars.map((each) => [each.id, each])),
    seenModels: [
      { make: 'BMW', model: 'X5', fromLater: 'seen X5' },
      { make: 'Land Rover', model: 'Discovery', fromLater: 'seen Discovery' },
    ],
    readTrouble: {
      cardsSince: noon(10),
      carPagesSince: null,
      savingSince: noon(11),
      labelsSince: noon(12),
      fromLater: 'trouble',
    },
  };
}

const worker = (extension: Extension) => extension.context.serviceWorkers()[0]!;

/** Puts in the browser what 0.1.0 saved, before the popup is first opened. Returns it. */
async function saveAsVersion1(extension: Extension) {
  const saved = fromVersion1();
  await worker(extension).evaluate((stored) => chrome.storage.local.set(stored), saved);
  return saved;
}

const stored = (extension: Extension) =>
  worker(extension).evaluate(() => chrome.storage.local.get(null));

async function openShortlist(extension: Extension): Promise<Page> {
  const popup = await openPopup(extension, 'Shortlist');
  await expect(popup.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeVisible();
  return popup;
}

const show = (popup: Page, screen: 'Shortlist' | 'Setup') =>
  popup.getByRole('button', { name: screen, exact: true }).click();

const titles = (popup: Page, list: string | RegExp) =>
  popup.getByRole('list', { name: list }).getByRole('heading', { level: 3 });

const rowOf = (popup: Page, name: string) => popup.getByRole('article', { name, exact: true });

const car1 = 'BMW X5 ESTATE Car 1';
const car2 = 'BMW X5 ESTATE Car 2';
const car3 = 'BMW X5 ESTATE Car 3';
const car4 = 'BMW X5 ESTATE Car 4';
const car5 = 'Mercedes-Benz GLE ESTATE Car 5';

const modelButton = (popup: Page, name: string) => popup.getByRole('button', { name, exact: true });

const usual = (popup: Page) => popup.getByRole('group', { name: 'Usual must-haves' });

const mileage = (popup: Page) => {
  const form = popup.getByRole('form', { name: 'Mileage' });
  return {
    normal: form.getByRole('spinbutton', { name: 'Normal miles a year' }),
    heavy: form.getByRole('spinbutton', { name: 'Heavy miles a year' }),
    save: form.getByRole('button', { name: 'Save' }),
    status: form.getByRole('status'),
  };
};

/** Opens a must-have's wordings in the open model, and returns its fields. */
async function wordingsOf(popup: Page, name: string, count: number) {
  await popup.getByRole('button', { name: `Wordings (${count}) of ${name}` }).click();
  const form = popup.getByRole('form', { name: `Wordings of ${name}` });
  return {
    name: form.getByRole('textbox', { name: 'Name' }),
    others: form.getByRole('textbox', { name: /^Other wordings/ }),
    save: form.getByRole('button', { name: 'Save must-have' }),
    cancel: form.getByRole('button', { name: 'Cancel changes' }),
  };
}

test('shows all that version 0.1.0 saved @smoke', async ({ extension }) => {
  const saved = await saveAsVersion1(extension);
  const popup = await openShortlist(extension);

  // The cars: those that have every must-have or aren't read, then the hidden and the removed ones.
  await expect(titles(popup, 'Cars, best first')).toHaveCount(3);
  for (const name of [car1, car2, car5]) await expect(rowOf(popup, name)).toBeVisible();
  await expect(rowOf(popup, car1)).toContainText('£40,100');
  await expect(rowOf(popup, car1)).toContainText('18,000 miles');
  await expect(rowOf(popup, car1)).toContainText('Must-haves: All 3 listed');
  await expect(rowOf(popup, car2)).toContainText('Sytner Nottingham');
  await expect(rowOf(popup, car2)).toContainText('Reserved');
  await expect(rowOf(popup, car2)).toContainText('Must-haves: Options not read');
  await expect(rowOf(popup, car5)).toContainText('Must-haves: Listed');

  await popup.getByRole('button', { name: '1 car hidden: missing a must-have' }).click();
  await expect(titles(popup, 'Hidden cars')).toHaveText([car3]);
  await expect(rowOf(popup, car3)).toContainText('Missing: Tow bar');
  await popup.getByRole('button', { name: 'Show removed cars' }).click();
  await expect(titles(popup, 'Removed cars')).toHaveText([car4]);

  // A read car says how it has each must-have, by the wordings, and judges its miles by the saved numbers.
  await popup.getByRole('button', { name: `Details of ${car1}` }).click();
  const details = rowOf(popup, car1);
  await expect(details.getByRole('list', { name: 'Must-haves' }).getByRole('listitem')).toHaveText([
    'Listed: Tow bar',
    'Listed: Heated seats',
    'Listed: Air suspension',
  ]);
  await expect(details.getByRole('list', { name: 'Reasons' })).toContainText(
    'About 9,000 miles a year: high',
  );

  await expect(popup.getByRole('combobox', { name: 'Model' }).getByRole('option')).toHaveText([
    'All models',
    'BMW X5',
    'Mercedes-Benz GLE',
    'Audi Q7',
  ]);
  // The troubles that it had noted are told of.
  await expect(popup.getByText(/couldn't be read since 10 December 2026/)).toBeVisible();
  await expect(popup.getByText("Couldn't save new cars since 11 December 2026")).toBeVisible();
  await expect(
    popup.getByText("Couldn't work out labels for cars since 12 December 2026"),
  ).toBeVisible();

  // Setup: the models, their must-haves and wordings, the other seen model, and the mileage numbers.
  await show(popup, 'Setup');
  for (const name of ['BMW X5', 'Mercedes-Benz GLE', 'Audi Q7']) {
    await expect(modelButton(popup, name)).toBeVisible();
  }
  await expect(popup.getByRole('button', { name: 'Add Land Rover Discovery' })).toBeVisible();
  await expect(popup.getByRole('button', { name: 'Add BMW X5' })).toHaveCount(0);
  await expect(mileage(popup).normal).toHaveValue('8000');
  await expect(mileage(popup).heavy).toHaveValue('12000');

  await modelButton(popup, 'BMW X5').click();
  await expect(mustHavesOf(popup, 'BMW X5')).toHaveText([
    'Tow bar',
    'Heated seats',
    'Air suspension',
  ]);
  await expect(usual(popup).getByRole('button', { pressed: true })).toHaveText([
    'Heated seats',
    'Tow bar',
  ]);
  for (const [name, others] of [
    ['Tow bar', 'towbar\ntrailer coupling'],
    ['Heated seats', 'seat heating\nheated front seats'],
    ['Air suspension', 'adaptive suspension'],
  ] as const) {
    const fields = await wordingsOf(popup, name, others.split('\n').length + 1);
    await expect(fields.name).toHaveValue(name);
    await expect(fields.others).toHaveValue(others);
    await fields.cancel.click();
  }
  await modelButton(popup, 'Mercedes-Benz GLE').click();
  await expect(mustHavesOf(popup, 'Mercedes-Benz GLE')).toHaveText(['360 camera']);
  await expect((await wordingsOf(popup, '360 camera', 3)).others).toHaveValue(
    '360 degree camera\nsurround view',
  );

  // Looking changes nothing.
  expect(await stored(extension)).toEqual(saved);
});

test('changes one thing and leaves the rest, and keeps none of it in session storage alone', async ({
  extension,
}) => {
  const expected = await saveAsVersion1(extension);
  // Every write to session storage from here on.
  await worker(extension).evaluate(() => {
    const writes: Record<string, unknown>[] = [];
    Object.assign(globalThis, { sessionWrites: writes });
    chrome.storage.session.onChanged.addListener((changes) => void writes.push(changes));
  });
  /** Waits for the change to be saved. The whole of storage is then as it was, but for that change. */
  const savedOnly = () => expect.poll(() => stored(extension)).toEqual(expected);

  const popup = await openShortlist(extension);

  await popup.getByRole('button', { name: `Details of ${car2}` }).click();
  await popup.getByRole('button', { name: `Remove ${car2}` }).click();
  expected.cars[idOf(2)]!.removedByUser = true;
  await savedOnly();

  await popup.getByRole('button', { name: 'Show removed cars' }).click();
  await popup.getByRole('button', { name: `Put back ${car4}` }).click();
  expected.cars[idOf(4)]!.removedByUser = false;
  await savedOnly();

  await show(popup, 'Setup');
  const numbers = mileage(popup);
  await numbers.heavy.fill('8500');
  await numbers.save.click();
  await expect(numbers.status).toHaveText('Saved.');
  expected.settings.heavyMiles = 8_500;
  await savedOnly();

  const [towBar, , air] = expected.models[0]!.mustHaves;
  await modelButton(popup, 'BMW X5').click();
  const wordings = await wordingsOf(popup, 'Tow bar', 3);
  await wordings.others.fill('towbar\ntrailer coupling\ntow hitch');
  await wordings.save.click();
  towBar!.wordings.push('tow hitch');
  await savedOnly();

  const renamed = await wordingsOf(popup, 'Air suspension', 2);
  await renamed.name.fill('Air ride');
  await renamed.save.click();
  air!.name = 'Air ride';
  air!.wordings[0] = 'Air ride';
  await savedOnly();

  await usual(popup).getByRole('button', { name: 'Keyless entry' }).click();
  // Not from later: this version adds it.
  (expected.models[0]!.mustHaves as object[]).push({
    name: 'Keyless entry',
    wordings: ['Keyless entry', 'keyless go', 'comfort access'],
  });
  await savedOnly();

  await modelButton(popup, 'Audi Q7').click();
  await popup.getByRole('button', { name: 'Edit Audi Q7' }).click();
  const edit = popup.getByRole('form', { name: 'Edit Audi Q7' });
  await edit.getByRole('textbox', { name: 'Model' }).fill('Q8');
  await edit.getByRole('button', { name: 'Save changes' }).click();
  await expect(modelButton(popup, 'Audi Q8')).toBeVisible();
  expected.models[2]!.model = 'Q8';
  await savedOnly();

  // Session storage has only the place in the popup: which screen, what is open, and ids. Nothing is left unsaved.
  const drafts = () =>
    worker(extension).evaluate(async () => {
      const { popupView } = await chrome.storage.session.get('popupView');
      return (popupView as { setup: { drafts: object } }).setup.drafts;
    });
  await expect.poll(drafts).toEqual({});
  const writes = await worker(extension).evaluate(
    () => (globalThis as unknown as { sessionWrites: Record<string, unknown>[] }).sessionWrites,
  );
  expect(writes.length).toBeGreaterThan(0);
  const views = writes.map((changes) => {
    expect(Object.keys(changes)).toEqual(['popupView']);
    return (changes.popupView as { newValue: { setup: object } }).newValue;
  });
  for (const view of views) {
    expect(Object.keys(view).sort()).toEqual([
      'modelId',
      'openCars',
      'order',
      'screen',
      'scroll',
      'setup',
      'showHidden',
      'showRemoved',
      'ticked',
    ]);
    expect(Object.keys(view.setup).sort()).toEqual(['drafts', 'openModelId']);
  }

  // The browser is closed and opened again, which empties session storage. Every change is still there.
  await worker(extension).evaluate(() => chrome.storage.session.clear());
  await popup.reload();
  await expect(titles(popup, 'Cars, best first')).toHaveCount(2);
  // The Mercedes, and car 1, whose options have the new wording of what was added.
  for (const name of [car1, car5]) await expect(rowOf(popup, name)).toBeVisible();
  await expect(rowOf(popup, car1)).toContainText('Heavy miles');
  await popup.getByRole('button', { name: '2 cars hidden: missing a must-have' }).click();
  // Car 3 still lacks the tow bar. Car 4 is back, and lacks what was added.
  await expect(titles(popup, 'Hidden cars')).toHaveCount(2);
  for (const name of [car3, car4]) await expect(rowOf(popup, name)).toBeVisible();
  await popup.getByRole('button', { name: 'Show removed cars' }).click();
  await expect(titles(popup, 'Removed cars')).toHaveText([car2]);

  await show(popup, 'Setup');
  await expect(mileage(popup).normal).toHaveValue('8000');
  await expect(mileage(popup).heavy).toHaveValue('8500');
  await expect(modelButton(popup, 'Audi Q8')).toBeVisible();
  await modelButton(popup, 'BMW X5').click();
  await expect(mustHavesOf(popup, 'BMW X5')).toHaveText([
    'Tow bar',
    'Heated seats',
    'Air ride',
    'Keyless entry',
  ]);
  await expect((await wordingsOf(popup, 'Tow bar', 4)).others).toHaveValue(
    'towbar\ntrailer coupling\ntow hitch',
  );
  expect(await stored(extension)).toEqual(expected);
});
