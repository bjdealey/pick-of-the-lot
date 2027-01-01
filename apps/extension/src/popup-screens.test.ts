// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { openPopup, setUp, showScreen } from './popup-screens.ts';

const html = readFileSync(join(import.meta.dirname, 'popup.html'), 'utf8');

beforeEach(() => {
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  setUp(document);
});

const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('header button')].find(
    (each) => each.textContent === name,
  )!;

/** The headings of the screens that aren't hidden. */
const shown = () =>
  [...document.querySelectorAll<HTMLElement>('main > section:not([hidden]) > h2')].map(
    (heading) => heading.textContent,
  );

/** What the header's buttons say about which is open. */
const marked = () =>
  [...document.querySelectorAll('header button')]
    .filter((each) => each.hasAttribute('aria-current'))
    .map((each) => each.textContent);

test('has the name, and the two buttons, in its header', () => {
  expect(document.querySelector('header h1')?.textContent).toBe('Pick of the Lot');
  expect([...document.querySelectorAll('header button')].map((each) => each.textContent)).toEqual([
    'Shortlist',
    'Setup',
  ]);
});

test('has three screens, each under its heading, and Setup with Models and Mileage', () => {
  const screens = [...document.querySelectorAll('main > section')];
  expect(screens.map((screen) => screen.id)).toEqual(['shortlist', 'compare', 'setup']);
  expect(screens.map((screen) => screen.children.length)).toEqual([13, 3, 3]);
  expect(screens.map((screen) => screen.querySelector('h2')!.textContent.trim())).toEqual([
    'Shortlist',
    'Compare',
    'Setup',
  ]);
});

test('starts on the shortlist', () => {
  expect(shown()).toEqual(['Shortlist']);
  expect(marked()).toEqual(['Shortlist']);
});

test('shows Setup and moves the focus to its heading', () => {
  button('Setup').click();

  expect(shown()).toEqual(['Setup']);
  expect(marked()).toEqual(['Setup']);
  expect(document.activeElement).toBe(document.querySelector('#setup h2'));
});

test('goes back to the shortlist and moves the focus to its heading', () => {
  button('Setup').click();
  button('Shortlist').click();

  expect(shown()).toEqual(['Shortlist']);
  expect(marked()).toEqual(['Shortlist']);
  expect(document.activeElement).toBe(document.querySelector('#shortlist h2'));
});

test('counts the comparison as a part of the shortlist, and Shortlist leaves it', () => {
  showScreen(document, 'compare');

  expect(shown()).toEqual(['Compare']);
  expect(marked()).toEqual(['Shortlist']);
  // It's within the shortlist, and not the shortlist's own screen.
  expect(button('Shortlist').getAttribute('aria-current')).toBe('true');

  button('Shortlist').click();

  expect(shown()).toEqual(['Shortlist']);
  expect(button('Shortlist').getAttribute('aria-current')).toBe('page');
});

/** Opens the popup as it was left, with this kept of it, and returns what is written of it from then on. */
async function openAt(kept: object) {
  const set = vi.fn(async (_items: { popupView: { screen: string; scroll: number } }) => undefined);
  vi.stubGlobal('chrome', {
    storage: { session: { get: async () => ({ popupView: kept }), set } },
  });
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  const opened = await openPopup(document);
  vi.useFakeTimers();
  const main = document.querySelector('main')!;
  /** Scrolls what is under the header, as a user does, and waits for longer than it is gathered. */
  const scrollTo = (top: number) => {
    main.scrollTop = top;
    main.dispatchEvent(new Event('scroll'));
    vi.advanceTimersByTime(200);
  };
  const scrolls = () => set.mock.calls.map(([items]) => items.popupView.scroll);
  return { ...opened, main, scrollTo, scrolls };
}

test('keeps how far the shortlist is scrolled, and not how far another screen is', async () => {
  const { scrollTo, scrolls } = await openAt({ screen: 'shortlist' });

  scrollTo(120);
  expect(scrolls()).toEqual([120]);

  showScreen(document, 'setup');
  scrollTo(40);
  showScreen(document, 'compare');
  scrollTo(60);
  expect(scrolls()).toEqual([120]);
});

test('keeps where the shortlist is as the header opens it, even with nothing to scroll', async () => {
  const { main, scrolls } = await openAt({ screen: 'setup', scroll: 300 });

  // What Setup was scrolled to, which is where the browser leaves a shorter shortlist: at its start.
  main.scrollTop = 0;
  button('Shortlist').click();
  vi.advanceTimersByTime(200);

  expect(scrolls().at(-1)).toBe(0);
});

test('puts the shortlist back where it was, but not another screen', async () => {
  const { main, place } = await openAt({ screen: 'setup', scroll: 300 });

  place.putBack();
  expect(main.scrollTop).toBe(0);

  showScreen(document, 'shortlist');
  place.putBack();
  expect(main.scrollTop).toBe(300);
});

test('lays every row out once the list is scrolled, and not while it is at its start', async () => {
  const { scrollTo } = await openAt({ screen: 'shortlist' });
  const laidOut = () => document.querySelector('#shortlist')!.classList.contains('laid-out');

  scrollTo(0);
  expect(laidOut()).toBe(false);
  scrollTo(120);
  expect(laidOut()).toBe(true);
  scrollTo(0);
  expect(laidOut()).toBe(true);
});

test('lays every row out before it scrolls the list back', async () => {
  const { place } = await openAt({ screen: 'shortlist', scroll: 300 });

  place.putBack();

  expect(document.querySelector('#shortlist')!.classList.contains('laid-out')).toBe(true);
});
