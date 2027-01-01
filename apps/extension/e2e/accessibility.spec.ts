import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

// The spec's line on accessibility, for the shortlist, Settings, the labels and the note: the keyboard, names, a focus
// that shows, 200% zoom, 4.5:1 contrast in light and dark, and no meaning that a colour carries alone.

type Page = Awaited<ReturnType<Extension['open']>>;
type Locator = ReturnType<Page['locator']>;

const day = 24 * 60 * 60 * 1000;
const idOf = (digit: number) => '11111111-1111-4111-8111-111111111111'.replaceAll('1', `${digit}`);
const search = new URL('used-cars', address).href;
const carPage = new URL(`vehicle-details/${idOf(1)}`, address).href;

/** Half of a 1280 by 720 pixel window, which is what 200% zoom leaves of it. */
const zoomed = { width: 640, height: 360 };

/** What the names are made of. A long one has no space to break at, and none has a limit on its length. */
interface Names {
  make: string;
  model: string;
  mustHave: string;
  dealer: string;
}

const short: Names = { make: 'BMW', model: 'X5', mustHave: 'Tow bar', dealer: 'Sytner Leicester' };
const long: Names = {
  make: 'Madeupmake'.repeat(8),
  model: 'Madeupmodel'.repeat(8),
  mustHave: 'Madeupextra'.repeat(8),
  dealer: 'Madeupdealer'.repeat(8),
};

/** A stored car that was registered two years ago. */
function car(digit: number, names: Names, facts: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: idOf(digit),
    make: names.make,
    model: names.model,
    variant: `Car ${digit}`,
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

/** Puts these in storage, as browsing and Settings do. */
const store = (page: Page, items: Record<string, unknown>) =>
  page.evaluate((stored) => chrome.storage.local.set(stored), items);

const modelOf = ({ make, model, mustHave }: Names) => ({
  id: 'saved',
  make,
  model,
  mustHaves: [{ name: mustHave, wordings: [mustHave] }],
});

/** A car in each state that the shortlist has words for, and both of its messages about trouble. */
async function storeEveryState(page: Page, names: Names): Promise<void> {
  const cars = [
    car(5, names, { reserved: true, exDemo: true, lastSeenAt: Date.now() - 8 * day }),
    // Read, with a full list that lacks the must-have, so it is hidden.
    car(6, names, {
      options: Array.from({ length: 20 }, (_, n) => `Option ${n}`),
      readAt: Date.now(),
    }),
    car(7, names, { removedByUser: true }),
    car(8, names),
  ];
  await store(page, {
    models: [modelOf(names)],
    cars: Object.fromEntries(cars.map((each) => [each.id, each])),
    readTrouble: { cardsSince: Date.now(), savingSince: Date.now(), labelsSince: Date.now() },
  });
}

// The keyboard.

/** What has the focus has a name, is in sight, and has a ring around it. */
async function focusShows(page: Page): Promise<void> {
  const focused = page.locator(':focus');
  await expect(focused).toHaveAccessibleName(/\S/);
  await expect(focused).toBeInViewport();
  const { tag, ring } = await focused.evaluate((element) => {
    const { outlineStyle, outlineWidth } = getComputedStyle(element);
    return {
      tag: element.outerHTML.slice(0, 120),
      ring: outlineStyle !== 'none' && parseFloat(outlineWidth) > 0,
    };
  });
  expect(ring, `no visible focus on ${tag}`).toBe(true);
}

const hasFocus = (target: Locator) =>
  target.evaluate((element) => element === document.activeElement);

/** Presses Tab until this has the focus, checking each stop on the way. */
async function tabTo(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeVisible();
  for (let presses = 0; presses < 60; presses += 1) {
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

test('goes through Settings with the keyboard alone', async ({ extension }) => {
  const page = await extension.open('settings.html');
  const button = (name: string) => page.getByRole('button', { name, exact: true });

  const mileage = page.getByRole('form', { name: 'Mileage' });
  await typeIn(page, mileage.getByRole('spinbutton', { name: 'Normal miles a year' }), '12000');
  await page.keyboard.press('Enter');
  await expect(mileage.getByRole('status')).toHaveText('Saved.');

  const modelForm = page.locator('#model-form');
  await typeIn(page, modelForm.getByRole('combobox', { name: 'Make' }), 'Audi');
  await typeIn(page, modelForm.getByRole('combobox', { name: 'Model' }), 'A4');
  await press(page, button('Add model'));
  await expect(page.getByRole('list', { name: 'Models' })).toContainText('Audi A4');
  // The focus is on the make, to add the next one.
  await focusShows(page);

  await press(page, button('Must-haves of Audi A4'));
  // The focus moves to what was opened.
  await expect(page.getByRole('heading', { name: 'Must-haves of Audi A4' })).toBeFocused();
  await focusShows(page);
  const region = page.getByRole('region', { name: 'Must-haves of Audi A4' });
  await typeIn(page, region.getByRole('combobox', { name: 'Name' }), 'Towing hitch');
  await typeIn(page, region.getByRole('textbox', { name: /Other wordings/ }), 'Tow bar');
  await press(page, button('Add must-have'));
  await expect(region.getByRole('status')).toHaveText('Added Towing hitch.');
  await focusShows(page);

  await press(page, button('Edit Towing hitch'));
  await focusShows(page);
  await tour(page);
  await press(page, button('Cancel changes'));
  await focusShows(page);
  await press(page, button('Remove Towing hitch'), 'Space');
  await expect(region.getByRole('status')).toHaveText('Removed Towing hitch.');
  await focusShows(page);
  await press(page, button('Close must-haves'));
  await expect(button('Must-haves of Audi A4')).toBeFocused();
  await focusShows(page);

  await press(page, button('Edit Audi A4'));
  await focusShows(page);
  await tour(page);
  await press(page, button('Cancel editing'));
  await focusShows(page);

  await press(page, button('Remove Audi A4'));
  await expect(button('Cancel')).toBeFocused();
  await tour(page);
  await press(page, page.getByRole('group').getByRole('button', { name: 'Remove Audi A4' }));
  await expect(page.locator('#models-status')).toHaveText('Removed Audi A4.');
  await focusShows(page);
});

test('goes through the shortlist with the keyboard alone', async ({ extension }) => {
  const page = await extension.open('shortlist.html');
  const button = (name: string | RegExp) => page.getByRole('button', { name });

  // With nothing saved, and then with a model and no cars.
  await expect(page.getByText('Add a model to start')).toBeVisible();
  await tour(page);
  await store(page, { models: [modelOf(short)] });
  await expect(page.getByText(/No cars to show/)).toBeVisible();
  await tour(page);

  await storeEveryState(page, short);
  const list = page.getByRole('list', { name: 'Cars, best first' });
  await expect(list.getByRole('article')).toHaveCount(2);

  const [settings] = await Promise.all([
    extension.context.waitForEvent('page'),
    press(page, page.getByRole('button', { name: 'Settings', exact: true })),
  ]);
  await settings.close();
  await page.bringToFront();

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

  await press(page, button('Remove BMW X5 Car 8'));
  await expect(removed.getByRole('article')).toHaveCount(2);
  await focusShows(page);
  await press(page, button('Put back BMW X5 Car 8'));
  await expect(removed.getByRole('article')).toHaveCount(1);
  await focusShows(page);

  await tour(page);
});

// What is on the screens.

/** Brings up in Settings every message that a mistake does, and the question that comes before removing a model. */
async function settingsWithEveryState(page: Page, names: Names): Promise<void> {
  await store(page, { models: [modelOf(names)] });
  const named = `${names.make} ${names.model}`;
  await page.getByRole('button', { name: `Must-haves of ${named}` }).click();
  await page.getByRole('button', { name: `Edit ${names.mustHave}` }).click();
  await page.getByRole('textbox', { name: /Other wordings/ }).fill(names.mustHave.repeat(2));
  await page.getByRole('button', { name: 'Save must-have' }).click();
  await expect(page.locator('#must-haves-status')).toHaveText('Saved.');

  await page.getByRole('button', { name: `Edit ${names.mustHave}` }).click();
  await page.locator('#must-have-name').fill('');
  await page.getByRole('button', { name: 'Save must-have' }).click();
  await page.locator('#normal-miles').fill('99999');
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await page.getByRole('button', { name: `Edit ${named}` }).click();
  await page.locator('#model').fill('');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('button', { name: `Remove ${named}` }).click();
  await expect(page.getByRole('group')).toContainText('Its cars are removed too.');
}

/** The shortlist with every list open, and what it says after a car is removed. */
async function shortlistWithEveryState(page: Page, names: Names): Promise<void> {
  await storeEveryState(page, names);
  await page.getByRole('button', { name: '1 car hidden: missing a must-have' }).click();
  await page.getByRole('button', { name: 'Show removed cars' }).click();
  await page.getByRole('button', { name: `Remove ${names.make} ${names.model} Car 8` }).click();
  await expect(page.locator('#removal')).toContainText('from the shortlist');
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

test('does not scroll sideways at 200% zoom', async ({ extension }) => {
  const shortlist = await extension.open('shortlist.html');
  await shortlist.setViewportSize(zoomed);
  await expect(shortlist.getByText('Add a model to start')).toBeVisible();
  expect(await sideways(shortlist)).toBe(0);
  await shortlistWithEveryState(shortlist, long);
  expect(await sideways(shortlist)).toBe(0);
  await shortlist.close();

  const settings = await extension.open('settings.html');
  await settings.setViewportSize(zoomed);
  await settingsWithEveryState(settings, long);
  expect(await sideways(settings)).toBe(0);
  // What is said after a change has the name in it too.
  const named = `${long.make} ${long.model}`;
  await settings
    .getByRole('group')
    .getByRole('button', { name: `Remove ${named}` })
    .click();
  await expect(settings.locator('#models-status')).toHaveText(`Removed ${named}.`);
  expect(await sideways(settings)).toBe(0);
});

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

for (const colorScheme of ['light', 'dark'] as const) {
  test(`has text that can be read in ${colorScheme}`, async ({ extension, page, sample }) => {
    const shortlist = await extension.open('shortlist.html');
    await shortlist.emulateMedia({ colorScheme });
    const main = shortlist.locator('body');
    await expect(shortlist.getByText('Add a model to start')).toBeVisible();
    await readable(main, ['Shortlist', 'Add a model to start', 'Add a model', 'All models']);
    // The scheme that was asked for is the one that was measured.
    const [heading] = await texts(shortlist.getByRole('heading', { level: 1 }));
    expect(heading!.behind > 0.5 ? 'light' : 'dark').toBe(colorScheme);

    await store(shortlist, { models: [modelOf(short)] });
    await expect(shortlist.getByText(/No cars to show/)).toBeVisible();
    await readable(main, ['No cars to show', "open Sytner's search"]);
    await shortlistWithEveryState(shortlist, short);
    await readable(main, [
      "couldn't be read since",
      "Couldn't save new cars since",
      "Couldn't work out labels for cars since",
      'Reserved',
      'Ex-demonstrator',
      'may be sold',
      'Missing: Tow bar',
      'Score:',
      'Put back',
      'from the shortlist',
    ]);
    await shortlist.close();

    const settings = await extension.open('settings.html');
    await settings.emulateMedia({ colorScheme });
    await store(settings, { models: [], cars: {} });
    await expect(settings.getByText("You don't follow any models yet.")).toBeVisible();
    await readable(settings.locator('body'), ["You don't follow any models yet.", /^\d+$/]);
    await settingsWithEveryState(settings, short);
    await readable(settings.locator('body'), [
      'Enter a number from 1,000 to 50,000.',
      'Enter a model.',
      'Enter a name with a letter or a number.',
      'Not saved.',
      'Its cars are removed too.',
    ]);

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
  const settings = await extension.open('settings.html');
  await store(settings, { models: [modelOf(short)] });
  await settings.close();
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
  const shortlist = await extension.open('shortlist.html');
  await shortlistWithEveryState(shortlist, short);
  for (const words of ['Reserved', 'Ex-demonstrator', 'may be sold', 'Missing: Tow bar']) {
    await expect(shortlist.getByRole('main')).toContainText(words);
  }
  expect(await colourAlone(shortlist)).toEqual([]);
  await shortlist.close();

  const settings = await extension.open('settings.html');
  await settingsWithEveryState(settings, short);
  const invalid = settings.locator('[aria-invalid="true"]');
  await expect(invalid).toHaveCount(3);
  for (const field of await invalid.all()) await expect(field).toHaveAccessibleDescription(/\S/);
  expect(await colourAlone(settings)).toEqual([]);

  // On Sytner's pages a label's colour is that of its tone, and its words say what the colour does. What is stored
  // here gives the cards of the sample search labels that are good, that ask for caution and that are bad.
  await storeForEveryTone(settings);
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
