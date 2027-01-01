import { expect, test, type Extension } from './factory/extension.ts';
import { resize } from './setup.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

const popupAt = (extension: Extension) => `chrome-extension://${extension.id}/popup.html`;

const worker = (extension: Extension) => extension.context.serviceWorkers()[0]!;

/**
 * A flow can't press the button. This opens what a press opens: the popup that the manifest names. Playwright is
 * given no page for it, so a tab of the extension's looks into it.
 */
const press = (extension: Extension) => worker(extension).evaluate(() => chrome.action.openPopup());

/** The size and the name of each popup that is open and shows. */
const popups = (looker: Page) =>
  looker.evaluate(() =>
    chrome.extension
      .getViews({ type: 'popup' })
      .filter((view) => view.document.body?.hidden === false)
      .map((view) => ({
        width: view.innerWidth,
        name: view.document.querySelector('h1')?.textContent,
      })),
  );

const shownPopup = [{ width: 760, name: 'Pick of the Lot' }];

/** Closes the popup, as a press elsewhere does. */
async function close(looker: Page): Promise<void> {
  await looker.evaluate(() => {
    for (const view of chrome.extension.getViews({ type: 'popup' })) view.close();
  });
  await expect.poll(() => popups(looker)).toEqual([]);
}

/** The extension's tabs, as the browser counts them: a popup isn't one. */
const tabs = (extension: Extension) =>
  worker(extension).evaluate(async () =>
    (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).map((tab) => tab.documentUrl),
  );

/** Opens what the browser's "Extension options" entry opens, and returns its tab. */
async function openOptions(extension: Extension): Promise<Page> {
  await worker(extension).evaluate(() => chrome.runtime.openOptionsPage());
  // The browser may use the empty tab that it started with, so no new page is waited for.
  const found = () => extension.context.pages().filter((page) => page.url() === popupAt(extension));
  await expect.poll(() => found().length).toBe(1);
  return found()[0]!;
}

test('opens the popup from the toolbar button, 760 wide, also after the worker stopped @smoke', async ({
  extension,
}) => {
  const looker = await extension.open('popup.html');
  expect(await worker(extension).evaluate(() => chrome.action.getPopup({}))).toBe(
    popupAt(extension),
  );
  expect(await worker(extension).evaluate(() => chrome.action.getTitle({}))).toBe(
    'Pick of the Lot',
  );
  // The browser opens it. The worker has no part in a press.
  expect(await worker(extension).evaluate(() => chrome.action.onClicked.hasListeners())).toBe(
    false,
  );

  await press(extension);
  await expect.poll(() => popups(looker)).toEqual(shownPopup);
  await close(looker);

  await extension.restart();
  await press(extension);
  await expect.poll(() => popups(looker)).toEqual(shownPopup);
  // No tab of its own came with either press.
  expect(await tabs(extension)).toEqual([popupAt(extension)]);
});

test('opens the same popup in a tab as the options page', async ({ extension }) => {
  expect(await worker(extension).evaluate(() => chrome.runtime.getManifest().options_ui)).toEqual({
    page: 'popup.html',
    open_in_tab: true,
  });

  const page = await openOptions(extension);

  await expect(page).toHaveURL(popupAt(extension));
  expect(await tabs(extension)).toEqual([popupAt(extension)]);
  await expect(page.getByRole('heading', { level: 1, name: 'Pick of the Lot' })).toBeVisible();
  // With no saved model, the popup opens on Setup.
  await expect(page.getByRole('heading', { level: 2, name: 'Setup' })).toBeVisible();
  await resize(page, { width: 1200, height: 800 });
  expect(await page.getByRole('banner').boundingBox()).toMatchObject({ x: 220, width: 760 });
});

/** A stored car of the one saved model, seen just now. */
function car(n: number, price: number, mileage: number) {
  const now = Date.now();
  return {
    id: `00000000-0000-4000-8000-00000000000${n}`,
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: 2024,
    mileage,
    price,
    priceExcludesVat: false,
    registeredOn: null,
    dealer: 'Sytner Leicester',
    exDemo: false,
    reserved: false,
    options: null,
    firstSeenAt: now,
    lastSeenAt: now,
    readAt: null,
    goneAt: null,
    removedByUser: false,
  };
}

const nameOf = (n: number) => `BMW X5 ESTATE Car ${n}`;

/** The names of the cars in the shortlist of a tab, in the order of their rows. */
const inTab = (page: Page) =>
  page.getByRole('list', { name: /^Cars, / }).getByRole('heading', { level: 3 });

/** The same of the popup, with the order that it is set to. */
const inPopup = (looker: Page) =>
  looker.evaluate(() => {
    const [popup] = chrome.extension.getViews({ type: 'popup' });
    const { document } = popup!;
    return {
      order: document.querySelector<HTMLSelectElement>('#order')!.value,
      cars: [...document.querySelectorAll('#cars h3')].map((each) => each.textContent),
    };
  });

/** Chooses the order in the popup. */
const sortPopup = (looker: Page, order: string) =>
  looker.evaluate((value) => {
    const [popup] = chrome.extension.getViews({ type: 'popup' });
    const choice = popup!.document.querySelector<HTMLSelectElement>('#order')!;
    choice.value = value;
    choice.dispatchEvent(new Event('change', { bubbles: true }));
  }, order);

/** Presses the button or the box with this name in the popup. */
const pressInPopup = (looker: Page, label: string) =>
  looker.evaluate((name) => {
    const [popup] = chrome.extension.getViews({ type: 'popup' });
    popup!.document.querySelector<HTMLElement>(`[aria-label="${name}"]`)!.click();
  }, label);

test('shows the same cars in both, and restores what was used last', async ({ extension }) => {
  // Three cars that the orders put differently.
  const cars = [car(1, 40_000, 20_000), car(2, 30_000, 30_000), car(3, 35_000, 10_000)];
  await worker(extension).evaluate((stored) => chrome.storage.local.set(stored), {
    models: [{ id: 'x5', make: 'BMW', model: 'X5', mustHaves: [] }],
    cars: Object.fromEntries(cars.map((each) => [each.id, each])),
  });
  const tab = await openOptions(extension);
  await expect(inTab(tab)).toHaveCount(3);

  // The tab is used first: a car is ticked in it.
  await tab.getByRole('checkbox', { name: `Compare ${nameOf(1)}` }).check();
  await press(extension);
  await expect.poll(() => popups(tab)).toEqual(shownPopup);
  await expect
    .poll(async () => (await inPopup(tab)).cars)
    .toEqual(await inTab(tab).allTextContents());

  // Then the popup: it's sorted, and the ticked car is removed, which the tab takes the tick from.
  await sortPopup(tab, 'price');
  await pressInPopup(tab, `Details of ${nameOf(1)}`);
  await pressInPopup(tab, `Remove ${nameOf(1)}`);
  await expect(inTab(tab)).toHaveCount(2);
  await expect(tab.getByRole('status').filter({ hasText: 'ticked' })).toHaveCount(0);
  expect([...(await inTab(tab).allTextContents())].sort()).toEqual([nameOf(2), nameOf(3)]);
  await expect.poll(async () => (await inPopup(tab)).cars).toEqual([nameOf(2), nameOf(3)]);
  await close(tab);

  // The popup was used last, so it opens as the popup was left, and not as the tab is.
  await expect(tab.getByRole('combobox', { name: 'Sort by' })).toHaveValue('best');
  await press(extension);
  await expect.poll(() => inPopup(tab)).toEqual({ order: 'price', cars: [nameOf(2), nameOf(3)] });
  await close(tab);

  // The tab is used again, and now it decides.
  await tab.getByRole('combobox', { name: 'Sort by' }).selectOption('mileage');
  await expect(inTab(tab)).toHaveText([nameOf(3), nameOf(2)]);
  await press(extension);
  await expect.poll(() => inPopup(tab)).toEqual({ order: 'mileage', cars: [nameOf(3), nameOf(2)] });
});
