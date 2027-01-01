// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { showScreen } from './popup-screens.ts';
import { draftsOf, keeperOf, parsePopupView } from './popup-view.ts';
import { setUp } from './settings-form.ts';

const get = vi.fn();
const set = vi.fn();
const keep = vi.fn();
const sendMessage = vi.fn();

const html = readFileSync(join(import.meta.dirname, 'popup.html'), 'utf8');

/** What the popup last kept of where it was, in session storage. */
let kept: unknown;

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({});
  sendMessage.mockResolvedValue({ ok: true, value: null });
  kept = undefined;
  keep.mockImplementation(({ popupView }: { popupView: unknown }) => {
    kept = popupView;
    return Promise.resolve();
  });
  vi.stubGlobal('chrome', {
    storage: { local: { get, set }, session: { set: keep } },
    runtime: { sendMessage },
  });
  load();
});

function load(): void {
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
  // The form is on Setup, and nothing on a hidden screen takes the focus.
  showScreen(document, 'setup');
}

/** Sets the form up as an opening popup does, with what was kept of it. */
function open(): Promise<void> {
  const view = parsePopupView(kept);
  return setUp(document, draftsOf(view, keeperOf(view)));
}

/** Closes the popup and opens it again. */
function openAgain(): Promise<void> {
  load();
  return open();
}

const drafts = () => parsePopupView(kept).setup.drafts;

function type(input: HTMLInputElement, text: string): void {
  input.value = text;
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

/** The field that has this label. */
function field(label: string): HTMLInputElement {
  const found = [...document.querySelectorAll('label')].find(
    (each) => each.textContent?.trim() === label,
  );
  return found!.control as HTMLInputElement;
}
const normal = () => field('Normal miles a year');
const heavy = () => field('Heavy miles a year');
const button = () => document.querySelector<HTMLButtonElement>('#mileage button')!;
const status = () => document.querySelector('#mileage [role="status"]')!.textContent;

/** The text that a screen reader reads with the field. */
const why = (input: HTMLInputElement) =>
  document.getElementById(input.getAttribute('aria-describedby')!)!.textContent;

async function save(normalMiles: string, heavyMiles: string): Promise<void> {
  normal().value = normalMiles;
  heavy().value = heavyMiles;
  button().click();
  await vi.waitFor(() => expect(status()).not.toBe(''));
}

test('shows 10,000 and 15,000 when nothing is saved', async () => {
  await open();
  expect(normal().value).toBe('10000');
  expect(heavy().value).toBe('15000');
  expect(status()).toBe('');
  expect(button().disabled).toBe(false);
});

test('shows what was saved', async () => {
  get.mockResolvedValue({ settings: { normalMiles: 8_000, heavyMiles: 20_000 } });
  await open();
  expect(normal().value).toBe('8000');
  expect(heavy().value).toBe('20000');
});

test('takes no save until the numbers are filled in', async () => {
  get.mockReturnValue(new Promise(() => {}));
  void open();
  expect(button().disabled).toBe(true);
  button().click();
  expect(sendMessage).not.toHaveBeenCalled();
});

test('takes no typing in the number fields until the saved numbers are in them', async () => {
  let answer!: (stored: object) => void;
  get.mockReturnValue(new Promise((done) => (answer = done)));
  const ready = open();
  expect(normal().disabled).toBe(true);
  expect(heavy().disabled).toBe(true);

  answer({ settings: { normalMiles: 8_000, heavyMiles: 20_000 } });
  await ready;
  expect(normal().value).toBe('8000');
  expect(heavy().value).toBe('20000');
  expect(normal().disabled).toBe(false);
  expect(heavy().disabled).toBe(false);
});

test('asks the worker to save the numbers, and writes nothing itself', async () => {
  await open();
  await save('8000', '20000');
  expect(status()).toBe('Saved.');
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'save-settings',
    settings: { normalMiles: 8_000, heavyMiles: 20_000 },
  });
  expect(set).not.toHaveBeenCalled();
});

test.each([
  ['1000', '50000'],
  ['14999', '15000'],
])('saves %s and %s', async (normalMiles, heavyMiles) => {
  await open();
  await save(normalMiles, heavyMiles);
  expect(status()).toBe('Saved.');
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'save-settings',
    settings: { normalMiles: Number(normalMiles), heavyMiles: Number(heavyMiles) },
  });
});

const notWhole = 'Enter a whole number.';
const outside = 'Enter a number from 1,000 to 50,000.';

test.each([
  ['', notWhole],
  ['ten thousand', notWhole],
  ['8000.5', notWhole],
  ['999', outside],
  ['50001', outside],
  ['-8000', outside],
])('does not save %j, and the field says why', async (miles, reason) => {
  await open();

  await save(miles, '20000');
  expect(status()).toBe('Not saved.');
  expect(why(normal())).toBe(reason);
  expect(normal().getAttribute('aria-invalid')).toBe('true');
  expect(why(heavy())).toBe('');
  expect(heavy().getAttribute('aria-invalid')).toBe('false');
  expect(document.activeElement).toBe(normal());

  await save('8000', miles);
  expect(why(heavy())).toBe(reason);
  expect(heavy().getAttribute('aria-invalid')).toBe('true');
  expect(why(normal())).toBe('');
  expect(document.activeElement).toBe(heavy());

  expect(sendMessage).not.toHaveBeenCalled();
});

test.each([
  ['15000', '15000'],
  ['20000', '8000'],
])(
  'does not save normal %s with heavy %s, and both fields say why',
  async (normalMiles, heavyMiles) => {
    await open();
    await save(normalMiles, heavyMiles);
    expect(status()).toBe('Not saved.');
    expect(why(normal())).toBe('Normal miles must be below heavy miles.');
    expect(why(heavy())).toBe('Heavy miles must be above normal miles.');
    expect(normal().getAttribute('aria-invalid')).toBe('true');
    expect(heavy().getAttribute('aria-invalid')).toBe('true');
    expect(sendMessage).not.toHaveBeenCalled();
  },
);

test('takes the reasons away once the numbers can be saved', async () => {
  await open();
  await save('999', '60000');
  expect(why(normal())).toBe(outside);
  expect(why(heavy())).toBe(outside);

  await save('8000', '20000');
  expect(status()).toBe('Saved.');
  expect(why(normal())).toBe('');
  expect(why(heavy())).toBe('');
  expect(normal().getAttribute('aria-invalid')).toBe('false');
  expect(heavy().getAttribute('aria-invalid')).toBe('false');
});

test.each([
  ["answers 'storage'", () => sendMessage.mockResolvedValue({ ok: false, error: 'storage' })],
  ["answers 'invalid'", () => sendMessage.mockResolvedValue({ ok: false, error: 'invalid' })],
  ['gives no answer', () => sendMessage.mockResolvedValue(undefined)],
  ["can't be reached", () => sendMessage.mockRejectedValue(new Error('gone'))],
])('says so when the worker %s, and keeps what was typed', async (_, fail) => {
  fail();
  await open();
  await save('8000', '20000');
  expect(status()).toBe("Couldn't save. Nothing was changed.");
  expect(normal().value).toBe('8000');
  expect(heavy().value).toBe('20000');
});

test('no longer says Saved once a number is typed again', async () => {
  await open();
  await save('8000', '20000');
  type(normal(), '9000');
  expect(status()).toBe('');
});

test("keeps what is typed as a draft by the field's name, and saves nothing", async () => {
  await open();
  type(normal(), '80');
  expect(drafts()).toEqual({ 'normal-miles': '80' });
  type(heavy(), '2');
  expect(drafts()).toEqual({ 'normal-miles': '80', 'heavy-miles': '2' });
  expect(sendMessage).not.toHaveBeenCalled();
  expect(set).not.toHaveBeenCalled();
});

test.each(['80', ''])('shows the draft %j again when the popup opens again', async (text) => {
  await open();
  type(normal(), text);

  await openAgain();
  expect(normal().value).toBe(text);
  expect(heavy().value).toBe('15000');
});

test('clears the drafts of its fields, and no other, once saved', async () => {
  kept = { screen: 'setup', setup: { drafts: { make: 'Au' } } };
  await open();
  type(normal(), '8000');
  type(heavy(), '20000');
  button().click();
  await vi.waitFor(() => expect(status()).toBe('Saved.'));
  expect(drafts()).toEqual({ make: 'Au' });

  get.mockResolvedValue({ settings: { normalMiles: 8_000, heavyMiles: 20_000 } });
  await openAgain();
  expect(normal().value).toBe('8000');
  expect(heavy().value).toBe('20000');
});

test.each([
  ['the numbers can not be saved', '999', 'Not saved.'],
  ['saving fails', '8000', "Couldn't save. Nothing was changed."],
])('keeps the drafts when %s', async (_, miles, message) => {
  sendMessage.mockResolvedValue({ ok: false, error: 'storage' });
  await open();
  type(normal(), miles);
  button().click();
  await vi.waitFor(() => expect(status()).toBe(message));
  expect(drafts()).toEqual({ 'normal-miles': miles });

  await openAgain();
  expect(normal().value).toBe(miles);
});

test('keeps what is typed while the numbers are being saved', async () => {
  let answer!: (done: object) => void;
  sendMessage.mockReturnValue(new Promise((done) => (answer = done)));
  await open();
  type(normal(), '8000');
  type(heavy(), '20000');
  button().click();
  type(normal(), '900');

  answer({ ok: true, value: null });
  await vi.waitFor(() => expect(status()).toBe('Saved.'));
  expect(drafts()).toEqual({ 'normal-miles': '900' });
});

test('says so when the settings can not be read, and takes no change', async () => {
  get.mockRejectedValue(new Error('broken'));
  await open();
  expect(status()).toMatch(/couldn't be read/);
  expect(normal().disabled).toBe(true);
  expect(heavy().disabled).toBe(true);
  expect(button().disabled).toBe(true);
});

test("has no box for the template's setting, whatever is stored", async () => {
  get.mockResolvedValue({ settings: { showTitle: false } });
  await open();
  expect(document.querySelector('input[type="checkbox"]')).toBeNull();
  expect(document.body.textContent).not.toContain('Show the title');
  await save('8000', '20000');
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'save-settings',
    settings: { normalMiles: 8_000, heavyMiles: 20_000 },
  });
});
