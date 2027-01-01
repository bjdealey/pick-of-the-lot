// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { setUp, showScreen } from './popup-screens.ts';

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
  expect(screens.map((screen) => screen.children.length)).toEqual([13, 1, 3]);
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
