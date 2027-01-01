// @vitest-environment jsdom
// What the popup opens on. The toolbar button's old tab, which this file tested before, is covered by the
// flows in e2e/toolbar.spec.ts until it goes.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { openPopup } from './popup-screens.ts';

const html = readFileSync(join(import.meta.dirname, 'popup.html'), 'utf8');

const bmw = { id: 'model-1', make: 'BMW', model: '3 Series', mustHaves: [] };

/** What the two areas of storage hold. */
let session: Record<string, unknown>;
let local: Record<string, unknown>;

const getSession = vi.fn(async () => structuredClone(session));
const setSession = vi.fn(async (items: object) => {
  Object.assign(session, structuredClone(items));
});
const setLocal = vi.fn(async () => undefined);

beforeEach(() => {
  session = {};
  local = {};
  vi.clearAllMocks();
  vi.stubGlobal('chrome', {
    storage: {
      session: { get: getSession, set: setSession },
      local: { get: async () => structuredClone(local), set: setLocal },
    },
  });
  loadPage();
});

/** A popup that is just opening, with whatever the page says before its script has run. */
function loadPage(): void {
  const page = new DOMParser().parseFromString(html, 'text/html');
  document.documentElement.replaceWith(document.importNode(page.documentElement, true));
}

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

const header = () => document.querySelector('header h1');

test('opens on Setup when there is no saved model and nothing to restore', async () => {
  await openPopup(document);

  expect(shown()).toEqual(['Setup']);
  expect(marked()).toEqual(['Setup']);
  expect(setSession).not.toHaveBeenCalled();
});

test('opens on the shortlist when there is a saved model and nothing to restore', async () => {
  local = { models: [bmw] };

  await openPopup(document);

  expect(shown()).toEqual(['Shortlist']);
  expect(marked()).toEqual(['Shortlist']);
});

test.each([
  ['shortlist', 'Shortlist', 'Shortlist'],
  ['compare', 'Compare', 'Shortlist'],
  ['setup', 'Setup', 'Setup'],
])('opens on the %s that was open', async (screen, heading, current) => {
  // With no saved model, which alone would open Setup.
  session = { popupView: { screen } };

  await openPopup(document);

  expect(shown()).toEqual([heading]);
  expect(marked()).toEqual([current]);
});

test('shows nothing before it has read the view, and reads it once', async () => {
  const opening = openPopup(document);
  expect(document.body.hidden).toBe(true);

  await opening;
  expect(document.body.hidden).toBe(false);

  button('Shortlist').click();
  button('Setup').click();
  expect(getSession).toHaveBeenCalledExactlyOnceWith('popupView');
});

test('moves the focus to the header, not to a field', async () => {
  session = { popupView: { screen: 'setup' } };

  await openPopup(document);

  expect(document.activeElement).toBe(header());
});

test('keeps the screen at each press, whole and in session storage only', async () => {
  local = { models: [bmw] };
  await openPopup(document);

  button('Setup').click();

  expect(setSession).toHaveBeenLastCalledWith({
    popupView: {
      screen: 'setup',
      modelId: null,
      order: 'best',
      scroll: 0,
      openCars: [],
      ticked: [],
      showHidden: false,
      showRemoved: false,
      setup: { openModelId: null, drafts: {} },
    },
  });
  expect(document.activeElement).toBe(document.querySelector('#setup h2'));

  button('Shortlist').click();

  expect(setSession).toHaveBeenCalledTimes(2);
  expect(session.popupView).toMatchObject({ screen: 'shortlist' });
  expect(setLocal).not.toHaveBeenCalled();
});

test('opens again where it was left', async () => {
  local = { models: [bmw] };
  await openPopup(document);
  button('Setup').click();

  loadPage();
  await openPopup(document);

  expect(shown()).toEqual(['Setup']);
  expect(document.activeElement).toBe(header());
});

test.each([
  ['with no saved model', [], ['Setup']],
  ['with a saved model', [bmw], ['Shortlist']],
])('starts at its usual place %s when the view cannot be read', async (_, models, heading) => {
  local = { models };
  getSession.mockRejectedValueOnce(new Error('Session storage is broken'));

  await openPopup(document);

  expect(shown()).toEqual(heading);
  expect(document.body.hidden).toBe(false);
});

test('works when the view cannot be kept', async () => {
  setSession.mockRejectedValue(new Error('Quota exceeded'));
  await openPopup(document);

  button('Shortlist').click();
  expect(shown()).toEqual(['Shortlist']);
  await new Promise((done) => setTimeout(done));
  button('Setup').click();

  expect(shown()).toEqual(['Setup']);
  expect(marked()).toEqual(['Setup']);
});
