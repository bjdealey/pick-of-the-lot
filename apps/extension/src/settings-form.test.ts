// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, expect, test, vi } from 'vitest';
import { setUp } from './settings-form.ts';

const get = vi.fn();
const set = vi.fn();
const sendMessage = vi.fn();

const html = readFileSync(join(import.meta.dirname, 'settings.html'), 'utf8');

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({});
  sendMessage.mockResolvedValue({ ok: true, value: null });
  vi.stubGlobal('chrome', { storage: { local: { get, set } }, runtime: { sendMessage } });
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
});

/** The field that has this label. */
function field(label: string): HTMLInputElement {
  const found = [...document.querySelectorAll('label')].find(
    (each) => each.textContent?.trim() === label,
  );
  return found!.control as HTMLInputElement;
}
const normal = () => field('Normal miles a year');
const heavy = () => field('Heavy miles a year');
const button = () => document.querySelector('button')!;
const status = () => document.querySelector('[role="status"]')!.textContent;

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
  await setUp(document);
  expect(normal().value).toBe('10000');
  expect(heavy().value).toBe('15000');
  expect(status()).toBe('');
  expect(button().disabled).toBe(false);
});

test('shows what was saved', async () => {
  get.mockResolvedValue({ settings: { normalMiles: 8_000, heavyMiles: 20_000 } });
  await setUp(document);
  expect(normal().value).toBe('8000');
  expect(heavy().value).toBe('20000');
});

test('takes no save until the numbers are filled in', async () => {
  get.mockReturnValue(new Promise(() => {}));
  void setUp(document);
  expect(button().disabled).toBe(true);
  button().click();
  expect(sendMessage).not.toHaveBeenCalled();
});

test('takes no typing in the number fields until the saved numbers are in them', async () => {
  let answer!: (stored: object) => void;
  get.mockReturnValue(new Promise((done) => (answer = done)));
  const ready = setUp(document);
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
  await setUp(document);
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
  await setUp(document);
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
  await setUp(document);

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
    await setUp(document);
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
  await setUp(document);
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
  await setUp(document);
  await save('8000', '20000');
  expect(status()).toBe("Couldn't save. Nothing was changed.");
  expect(normal().value).toBe('8000');
  expect(heavy().value).toBe('20000');
});

test('no longer says Saved once a number is typed again', async () => {
  await setUp(document);
  await save('8000', '20000');
  normal().value = '9000';
  normal().dispatchEvent(new Event('input', { bubbles: true }));
  expect(status()).toBe('');
});

test('says so when the settings can not be read, and takes no change', async () => {
  get.mockRejectedValue(new Error('broken'));
  await setUp(document);
  expect(status()).toMatch(/couldn't be read/);
  expect(normal().disabled).toBe(true);
  expect(heavy().disabled).toBe(true);
  expect(button().disabled).toBe(true);
});

test("has no box for the template's setting, whatever is stored", async () => {
  get.mockResolvedValue({ settings: { showTitle: false } });
  await setUp(document);
  expect(document.querySelector('input[type="checkbox"]')).toBeNull();
  expect(document.body.textContent).not.toContain('Show the title');
  await save('8000', '20000');
  expect(sendMessage).toHaveBeenCalledExactlyOnceWith({
    type: 'save-settings',
    settings: { normalMiles: 8_000, heavyMiles: 20_000 },
  });
});
