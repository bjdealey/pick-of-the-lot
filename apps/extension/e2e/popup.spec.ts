import { expect, test, type Extension } from './factory/extension.ts';

type Page = Awaited<ReturnType<Extension['open']>>;

/** Which window to look at: the flow's own tab, or the real popup. */
type Of = 'tab' | 'popup';

/**
 * Opens the real popup from the worker, as a press of the button will once the manifest names it. Playwright
 * is given no page for a popup, so this returns a tab of the extension's, which can look into it.
 */
async function openPopup(extension: Extension, windowWidth?: number): Promise<Page> {
  const tab = await extension.open('popup.html');
  const worker = extension.context.serviceWorkers()[0]!;
  // A popup is no wider than its window allows. Opening the tab sets the window's size, so this comes after.
  await worker.evaluate(async (width) => {
    const { id } = await chrome.windows.getCurrent();
    if (width) await chrome.windows.update(id!, { width });
    await chrome.action.setPopup({ popup: 'popup.html' });
    await chrome.action.openPopup();
  }, windowWidth);
  await expect
    .poll(() => tab.evaluate(() => chrome.extension.getViews({ type: 'popup' }).length))
    .toBe(1);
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
  const page = await extension.open('popup.html');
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
    const page = await extension.open('popup.html');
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

    const other = await looks('#shortlist button:not(.primary)');
    expect(other).toMatchObject({
      font: '700 14px',
      family: 'Inter, Arial, sans-serif',
      border: `1px ${rgb(control)}`,
      corners: '4px',
    });
    expect(other.height).toBeGreaterThanOrEqual(32);

    // In dark it has a line in the link's colour, so that its edge stands out.
    expect(await looks('#shortlist .primary')).toMatchObject({
      fill: rgb(action),
      border: `1px ${rgb(scheme === 'dark' ? link : action)}`,
    });

    const field = await looks('#shortlist input:not([type="checkbox"])');
    expect(field).toMatchObject({ border: `1px ${rgb(control)}`, corners: '4px' });
    expect(field.height).toBeGreaterThanOrEqual(32);

    const tick = await looks('#shortlist input[type="checkbox"]');
    expect(Math.min(tick.width, tick.height)).toBeGreaterThanOrEqual(24);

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
    expect(await ring('#shortlist button:focus')).toBe(`2px solid ${rgb(link)} 2px`);
  });
}

test('does not move when reduced motion is asked for, and loads no font or picture', async ({
  extension,
}) => {
  const page = await extension.open('popup.html');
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
