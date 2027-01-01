import { expect, test, type Extension } from './factory/extension.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

/** Which window to look at: the flow's own tab, or the real popup. */
type Of = 'tab' | 'popup';

/** Opens the popup's page in a tab, and waits until it shows, which is when it knows where it was left. */
async function openTab(extension: Extension): Promise<Page> {
  const page = await extension.open('popup.html');
  await expect(page.locator('body')).toBeVisible();
  return page;
}

/** With a saved model, the popup opens on the shortlist. Without one it opens on Setup. */
const saveModel = (extension: Extension) =>
  extension.context.serviceWorkers()[0]!.evaluate(async () => {
    const model = { id: 'model-1', make: 'BMW', model: '3 Series', mustHaves: [] };
    await chrome.storage.local.set({ models: [model] });
  });

/**
 * Opens the real popup from the worker, as a press of the button will once the manifest names it. Playwright
 * is given no page for a popup, so this returns a tab of the extension's, which can look into it.
 */
async function openPopup(extension: Extension, windowWidth?: number): Promise<Page> {
  const tab = await openTab(extension);
  const worker = extension.context.serviceWorkers()[0]!;
  // A popup is no wider than its window allows. Opening the tab sets the window's size, so this comes after.
  await worker.evaluate(async (width) => {
    const { id } = await chrome.windows.getCurrent();
    if (width) await chrome.windows.update(id!, { width });
    await chrome.action.setPopup({ popup: 'popup.html' });
    await chrome.action.openPopup();
  }, windowWidth);
  await expect
    .poll(() =>
      tab.evaluate(() =>
        chrome.extension
          .getViews({ type: 'popup' })
          .map((view) => view.document.body?.hidden === false),
      ),
    )
    .toEqual([true]);
  return tab;
}

/**
 * What the popup says of itself: its size, the size that the page asks for, its name, and any error that the
 * recorder has kept in it.
 */
const popupSays = (tab: Page) =>
  tab.evaluate(() => {
    const [popup] = chrome.extension.getViews({ type: 'popup' });
    const asks = popup!.document.documentElement.getBoundingClientRect();
    return {
      width: popup!.innerWidth,
      height: popup!.innerHeight,
      asks: { width: asks.width, height: asks.height },
      name: popup!.document.querySelector('h1')?.textContent,
      errors: (popup as { __factoryErrors?: string[] }).__factoryErrors,
    };
  });

/** Puts something taller than the popup on the screen that is shown, as the later screens will be. */
const fill = (page: Page, of: Of) =>
  page.evaluate((where) => {
    const view = where === 'popup' ? chrome.extension.getViews({ type: 'popup' })[0]! : window;
    const tall = view.document.createElement('div');
    tall.style.height = '2000px';
    view.document.querySelector('main > section:not([hidden])')!.append(tall);
  }, of);

/**
 * Where the header and the screen are after scrolling as far as there is to go, and what scrolled: only the
 * part under the header should.
 */
const scrolled = (page: Page, of: Of) =>
  page.evaluate((where) => {
    const view = where === 'popup' ? chrome.extension.getViews({ type: 'popup' })[0]! : window;
    const root = view.document.documentElement;
    const main = view.document.querySelector('main')!;
    main.scrollTop = main.scrollHeight;
    const header = view.document.querySelector('header')!.getBoundingClientRect();
    return {
      header: { top: header.top, left: header.left, width: header.width },
      main: { bottom: main.getBoundingClientRect().bottom, scrolled: main.scrollTop > 0 },
      page: {
        overflow: view.getComputedStyle(root).overflow,
        scrolled: view.scrollY,
        sideways: root.scrollWidth - root.clientWidth,
      },
    };
  }, of);

test('opens as a real popup, 760 wide @smoke', async ({ extension }) => {
  const tab = await openPopup(extension);

  await expect
    .poll(() => popupSays(tab))
    .toMatchObject({
      width: 760,
      asks: { width: 760, height: 560 },
      name: 'Pick of the Lot',
      errors: [],
    });
  // The browser may give less height than that, as the small screen of a flow's browser does.
  expect((await popupSays(tab)).height).toBeLessThanOrEqual(560);
});

test('switches screens with the buttons in the header, and says which is open @smoke', async ({
  extension,
}) => {
  await saveModel(extension);
  const page = await extension.open('popup.html');
  const header = page.getByRole('banner');
  const shortlist = header.getByRole('button', { name: 'Shortlist', exact: true });
  const setup = header.getByRole('button', { name: 'Setup', exact: true });
  const heading = (name: string) => page.getByRole('heading', { level: 2, name });

  await expect(heading('Shortlist')).toBeVisible();
  await expect(shortlist).toHaveAttribute('aria-current', 'page');
  await expect(setup).not.toHaveAttribute('aria-current');

  await setup.click();
  await expect(heading('Setup')).toBeFocused();
  await expect(heading('Shortlist')).toBeHidden();
  await expect(setup).toHaveAttribute('aria-current', 'page');
  await expect(shortlist).not.toHaveAttribute('aria-current');

  // By keyboard, where the ring shows on the button and then on the heading.
  await shortlist.focus();
  await page.keyboard.press('Enter');
  await expect(heading('Shortlist')).toBeFocused();
  await expect(heading('Shortlist')).toHaveCSS('outline-style', 'solid');
  await expect(heading('Setup')).toBeHidden();
  await expect(shortlist).toHaveAttribute('aria-current', 'page');
});

test('in a tab is 760 wide, centred and as high as the window', async ({ extension }) => {
  const page = await openTab(extension);
  await page.setViewportSize({ width: 1200, height: 800 });

  expect(await scrolled(page, 'tab')).toMatchObject({
    header: { top: 0, left: 220, width: 760 },
    main: { bottom: 800, scrolled: false },
  });
});

test('scrolls only what is under the header, also in less height', async ({ extension }) => {
  const tab = await openPopup(extension);
  await expect.poll(() => popupSays(tab)).toMatchObject({ width: 760 });
  const { height } = await popupSays(tab);
  await fill(tab, 'popup');

  expect(await scrolled(tab, 'popup')).toMatchObject({
    header: { top: 0 },
    main: { bottom: height, scrolled: true },
    page: { overflow: 'hidden', scrolled: 0, sideways: 0 },
  });

  // Less height again, with the wheel, in a tab's window.
  await tab.setViewportSize({ width: 760, height: 300 });
  await fill(tab, 'tab');
  await tab.locator('main').hover();
  await tab.mouse.wheel(0, 500);
  await expect.poll(() => tab.evaluate(() => document.querySelector('main')!.scrollTop)).toBe(500);

  expect(await scrolled(tab, 'tab')).toMatchObject({
    header: { top: 0 },
    main: { bottom: 300, scrolled: true },
    page: { scrolled: 0 },
  });
});

test('keeps to a popup narrower than it asks for, without scrolling sideways', async ({
  extension,
}) => {
  // As narrow as at 200% zoom, which a flow can't give a popup.
  const tab = await openPopup(extension, 500);

  // From 300 to 700 wide, the page takes the width that it gets.
  await expect
    .poll(async () => {
      const { width, asks } = await popupSays(tab);
      return width >= 300 && width <= 700 && asks.width === width;
    })
    .toBe(true);
  const { width } = await popupSays(tab);
  await fill(tab, 'popup');

  expect(await scrolled(tab, 'popup')).toMatchObject({
    header: { top: 0, left: 0, width },
    main: { scrolled: true },
    page: { scrolled: 0, sideways: 0 },
  });
});

/** What the popup keeps of where it was, as the worker finds it in session storage. */
const kept = (extension: Extension) =>
  extension.context.serviceWorkers()[0]!.evaluate(async () => {
    const { popupView } = await chrome.storage.session.get('popupView');
    return popupView as { screen?: string } | undefined;
  });

test('opens again where it was left, with the focus on the header @smoke', async ({
  extension,
}) => {
  const heading = (page: Page, name: string) => page.getByRole('heading', { level: 2, name });
  const name = (page: Page) => page.getByRole('heading', { level: 1, name: 'Pick of the Lot' });
  const button = (page: Page, text: string) =>
    page.getByRole('banner').getByRole('button', { name: text, exact: true });

  // With no saved model and nothing to restore.
  let page = await extension.open('popup.html');
  await expect(heading(page, 'Setup')).toBeVisible();
  await expect(name(page)).toBeFocused();

  await button(page, 'Shortlist').click();
  await expect.poll(() => kept(extension)).toMatchObject({ screen: 'shortlist' });
  await page.close();

  page = await extension.open('popup.html');
  await expect(heading(page, 'Shortlist')).toBeVisible();
  await expect(heading(page, 'Setup')).toBeHidden();
  await expect(button(page, 'Shortlist')).toHaveAttribute('aria-current', 'page');
  await expect(name(page)).toBeFocused();

  // By keyboard, from the header, where the focus starts.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(heading(page, 'Setup')).toBeFocused();
  await expect.poll(() => kept(extension)).toMatchObject({ screen: 'setup' });
  await page.close();

  // A saved model doesn't move it: what was left counts.
  await saveModel(extension);
  page = await extension.open('popup.html');
  await expect(heading(page, 'Setup')).toBeVisible();
  await expect(name(page)).toBeFocused();
});

test('opens on the shortlist with a saved model and nothing to restore', async ({ extension }) => {
  await saveModel(extension);

  const page = await openTab(extension);

  await expect(page.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeVisible();
  expect(await kept(extension)).toBeUndefined();
});

test('works when the view cannot be kept or read, and starts at its usual place', async ({
  extension,
}) => {
  // From now on every page of the extension finds that session storage refuses it.
  await extension.context.addInitScript(() => {
    if (location.protocol !== 'chrome-extension:') return;
    const refuse = () => Promise.reject(new Error('Session storage is not available'));
    Object.assign(chrome.storage.session, { get: refuse, set: refuse });
  });

  const page = await openTab(extension);
  await expect(page.getByRole('heading', { level: 2, name: 'Setup' })).toBeVisible();

  await page.getByRole('button', { name: 'Shortlist', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeFocused();
  await page.close();

  const again = await openTab(extension);
  await expect(again.getByRole('heading', { level: 2, name: 'Setup' })).toBeVisible();
});

/** The table under "How it looks" in the spec. */
const colours = {
  light: {
    header: '#001a33',
    'header-ink': '#ffffff',
    page: '#ffffff',
    surface: '#f2f5f8',
    ink: '#000d19',
    muted: '#4a5a6a',
    line: '#bfccd9',
    control: '#6b7b8c',
    action: '#006b99',
    'action-ink': '#ffffff',
    link: '#006b99',
    'good-fill': '#e3f5ea',
    'good-ink': '#0b5a2f',
    'caution-fill': '#fff2d6',
    'caution-ink': '#7a4a00',
    'bad-fill': '#fde7e7',
    'bad-ink': '#9c1c1c',
    'neutral-fill': '#e9eef3',
    'neutral-ink': '#33414f',
  },
  dark: {
    header: '#001a33',
    'header-ink': '#ffffff',
    page: '#00101f',
    surface: '#0a2036',
    ink: '#f2f6fa',
    muted: '#b3c2d1',
    line: '#2f4a63',
    control: '#7f96ab',
    action: '#006b99',
    'action-ink': '#ffffff',
    link: '#66c7f0',
    'good-fill': '#0f3a24',
    'good-ink': '#a6e8c0',
    'caution-fill': '#43300a',
    'caution-ink': '#ffd98a',
    'bad-fill': '#4a1a1a',
    'bad-ink': '#ffc2c2',
    'neutral-fill': '#1b3249',
    'neutral-ink': '#d5e0ea',
  },
};

for (const scheme of ['light', 'dark'] as const) {
  test(`has the colours, type and shapes of the spec in ${scheme}`, async ({ extension }) => {
    await saveModel(extension);
    const page = await openTab(extension);
    await page.emulateMedia({ colorScheme: scheme });

    const custom = await page.evaluate((names) => {
      const style = getComputedStyle(document.documentElement);
      return Object.fromEntries(
        names.map((name) => [name, style.getPropertyValue(`--${name}`).trim()]),
      );
    }, Object.keys(colours[scheme]));
    expect(custom).toEqual(colours[scheme]);

    // A field and each kind of button, which the screens don't have yet.
    await page.evaluate(() => {
      document
        .querySelector('#shortlist')!
        .insertAdjacentHTML(
          'beforeend',
          '<button type="button">Other</button><button type="button" class="primary">Main</button>' +
            '<input aria-label="Field" /><input type="checkbox" aria-label="Tick" />',
        );
    });
    const looks = (selector: string) =>
      page.locator(selector).evaluate((element) => {
        const style = getComputedStyle(element);
        return {
          height: element.getBoundingClientRect().height,
          width: element.getBoundingClientRect().width,
          font: `${style.fontWeight} ${style.fontSize}`,
          family: style.fontFamily,
          fill: style.backgroundColor,
          border: `${style.borderTopWidth} ${style.borderTopColor}`,
          corners: style.borderTopLeftRadius,
        };
      });
    const rgb = (hex: string) =>
      `rgb(${[1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)).join(', ')})`;
    const { control, action, link } = colours[scheme];

    // Not the screen's own buttons, which are hidden or are looked at elsewhere.
    const other = await looks(
      '#shortlist button:not(.primary, #show-hidden, #show-removed, #try-again)',
    );
    expect(other).toMatchObject({
      font: '700 14px',
      family: 'Inter, Arial, sans-serif',
      border: `1px ${rgb(control)}`,
      corners: '4px',
    });
    expect(other.height).toBeGreaterThanOrEqual(32);

    // In dark it has a line in the link's colour, so that its edge stands out.
    expect(await looks('#shortlist .primary:not(#add-first-model)')).toMatchObject({
      fill: rgb(action),
      border: `1px ${rgb(scheme === 'dark' ? link : action)}`,
    });

    const field = await looks('#shortlist input:not([type="checkbox"])');
    expect(field).toMatchObject({ border: `1px ${rgb(control)}`, corners: '4px' });
    expect(field.height).toBeGreaterThanOrEqual(32);

    const tick = await looks('#shortlist input[type="checkbox"]');
    expect(Math.min(tick.width, tick.height)).toBeGreaterThanOrEqual(24);

    // With a model and no cars, the way to find some is on the screen, and Tab reaches it.
    await expect(page.locator('#no-cars')).toBeVisible();

    // The ring: 2 pixels, 2 pixels away, and white on the header.
    const ring = (selector: string) =>
      page.locator(selector).evaluate((element) => {
        const style = getComputedStyle(element);
        return `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor} ${style.outlineOffset}`;
      });
    await page.keyboard.press('Tab');
    expect(await ring('header button:focus')).toBe('2px solid rgb(255, 255, 255) 2px');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    // The order comes first, then the model, and then what the list has.
    expect(await ring('#shortlist select:focus')).toBe(`2px solid ${rgb(link)} 2px`);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    expect(await ring('#no-cars a:focus')).toBe(`2px solid ${rgb(link)} 2px`);
    await page.keyboard.press('Tab');
    expect(await ring('#shortlist button:focus')).toBe(`2px solid ${rgb(link)} 2px`);
  });
}

test('does not move when reduced motion is asked for, and loads no font or picture', async ({
  extension,
}) => {
  await saveModel(extension);
  const page = await openTab(extension);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => {
    const moving = document.createElement('div');
    moving.id = 'moving';
    moving.style.transition = 'opacity 150ms';
    moving.style.animation = 'spin 150ms';
    document.querySelector('#shortlist')!.append(moving);
  });

  await expect(page.locator('#moving')).toHaveCSS('transition-duration', '0s');
  await expect(page.locator('#moving')).toHaveCSS('animation-name', 'none');

  const rules = await page.evaluate(() =>
    [...document.styleSheets]
      .flatMap((sheet) => [...sheet.cssRules])
      .map((rule) => rule.cssText)
      .join('\n'),
  );
  expect(rules).toContain('prefers-reduced-motion');
  expect(rules).not.toMatch(/url\(|@font-face|@import/);
});
