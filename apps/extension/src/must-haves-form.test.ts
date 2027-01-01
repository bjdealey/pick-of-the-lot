// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MustHave, SavedModel } from '@pick-of-the-lot/shared';
import { beforeEach, expect, test, vi } from 'vitest';
import { onMessage } from './messages.ts';
import { setUp as setUpModels } from './models-form.ts';
import { setUp as setUpMustHaves } from './must-haves-form.ts';

/** What is in storage. The real worker writes it, and the page reads it. */
let stored: Record<string, unknown> = {};
const get = vi.fn();
const set = vi.fn();
const sendMessage = vi.fn();
let listeners: ((changes: Record<string, unknown>, area: string) => void)[] = [];

const own = 'chrome-extension://abc/';

/** What the worker answers, from a page of the extension. */
const worker = (message: unknown) =>
  new Promise((done) => {
    onMessage(message, { id: 'abc', url: `${own}settings.html` }, done);
  });

const html = readFileSync(join(import.meta.dirname, 'settings.html'), 'utf8');

beforeEach(() => {
  vi.resetAllMocks();
  stored = {};
  listeners = [];
  get.mockImplementation(async () => structuredClone(stored));
  set.mockImplementation(async (items: Record<string, unknown>) => {
    stored = { ...stored, ...structuredClone(items) };
  });
  sendMessage.mockImplementation(worker);
  vi.stubGlobal('chrome', {
    storage: {
      local: { get, set },
      onChanged: {
        addListener: (listener: (typeof listeners)[number]) => listeners.push(listener),
      },
    },
    runtime: { id: 'abc', getURL: (path: string) => own + path, sendMessage },
  });
  document.body.innerHTML = new DOMParser().parseFromString(html, 'text/html').body.innerHTML;
});

const towBar: MustHave = { name: 'Tow bar', wordings: ['Tow bar', 'towbar'] };
const massage: MustHave = { name: 'Massage seats', wordings: ['Massage seats'] };
const x5: SavedModel = { id: 'one', make: 'BMW', model: 'X5', mustHaves: [] };
const a4: SavedModel = { id: 'two', make: 'Audi', model: 'A4', mustHaves: [towBar] };
const withMustHaves = (...mustHaves: MustHave[]): SavedModel => ({ ...x5, mustHaves });
const many = (count: number): MustHave[] =>
  Array.from({ length: count }, (_, n) => ({ name: `Option ${n}`, wordings: [`Option ${n}`] }));

const byId = <Found extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as Found;
const section = () => byId('must-haves');
const heading = () => byId('must-haves-heading');
const form = () => byId('must-have-form');
const formHeading = () => byId('must-have-form-heading').textContent;
const nameField = () => byId<HTMLInputElement>('must-have-name');
const wordingsField = () => byId<HTMLTextAreaElement>('must-have-wordings');
const submit = () => byId<HTMLButtonElement>('must-have-save');
const cancelEditing = () => byId<HTMLButtonElement>('must-have-cancel');
const close = () => byId<HTMLButtonElement>('must-haves-close');
const full = () => byId('must-haves-full');
const status = () => byId('must-haves-status').textContent;

/** The button in a list with this name, as a screen reader gives it. */
function button(name: string): HTMLButtonElement {
  const found = [...document.querySelectorAll<HTMLButtonElement>('ul button')].find(
    (each) => (each.getAttribute('aria-label') ?? each.textContent) === name,
  );
  if (!found) throw new Error(`there is no button ${name}`);
  return found;
}

const names = () =>
  [...byId('must-have-list').querySelectorAll(':scope > li > span')].map(
    (each) => each.textContent,
  );

/** The wordings that the list shows for a must-have. */
const wordingsOf = (name: string) =>
  [...document.querySelectorAll(`ul[aria-label="Wordings of ${name}"] li`)].map(
    (each) => each.textContent,
  );

function type(field: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

function add(name: string): void {
  type(nameField(), name);
  submit().click();
}

const says = (text: string) => vi.waitFor(() => expect(status()).toBe(text));
const failed = "Couldn't save. Nothing was changed.";
const sent = () => sendMessage.mock.calls.map(([message]) => message);

/** What the worker stored as the first model's must-haves. */
const saved = () => (stored.models as SavedModel[])[0]!.mustHaves;

/** The page with these models, and the must-haves of one of them open. */
async function open(models: SavedModel[] = [x5], name = 'BMW X5'): Promise<void> {
  stored = { models };
  await Promise.all([setUpModels(document), setUpMustHaves(document)]);
  button(`Must-haves of ${name}`).click();
  await vi.waitFor(() => expect(heading().textContent).toBe(`Must-haves of ${name}`));
}

const changed = (area = 'local') => listeners.forEach((listener) => listener({ models: {} }, area));

test("shows no must-haves until a model's are asked for", async () => {
  stored = { models: [x5] };
  await Promise.all([setUpModels(document), setUpMustHaves(document)]);
  expect(section().hidden).toBe(true);

  button('Must-haves of BMW X5').click();
  await vi.waitFor(() => expect(section().hidden).toBe(false));
  expect(heading().textContent).toBe('Must-haves of BMW X5');
  expect(document.activeElement).toBe(heading());
  expect(byId('no-must-haves').hidden).toBe(false);
  expect(names()).toEqual([]);
  expect(formHeading()).toBe('Add a must-have');
  expect(submit().textContent).toBe('Add must-have');
  expect(cancelEditing().hidden).toBe(true);
  expect(full().hidden).toBe(true);
  expect(status()).toBe('');
});

test("lists the model's must-haves, each with its wordings and buttons that name it", async () => {
  await open([x5, { ...a4, mustHaves: [towBar, massage] }], 'Audi A4');
  expect(names()).toEqual(['Tow bar', 'Massage seats']);
  expect(wordingsOf('Tow bar')).toEqual(['Tow bar', 'towbar']);
  expect(wordingsOf('Massage seats')).toEqual(['Massage seats']);
  expect(byId('no-must-haves').hidden).toBe(true);
  button('Edit Tow bar');
  button('Remove Massage seats');
});

test('suggests the names of the starter list', async () => {
  await open();
  const options = [...byId('starter-names').querySelectorAll('option')].map((o) => o.value);
  expect(nameField().getAttribute('list')).toBe('starter-names');
  expect(options).toHaveLength(9);
  expect(options).toContain('Panoramic roof');
});

test('fills in the other wordings of a starter name, and adds it', async () => {
  await open();
  type(nameField(), 'Panoramic roof');
  expect(wordingsField().value).toBe(
    'panoramic sunroof\npanoramic glass roof\npanoramic glass sunroof',
  );
  submit().click();
  await says('Added Panoramic roof.');
  expect(saved()).toEqual([
    {
      name: 'Panoramic roof',
      wordings: [
        'Panoramic roof',
        'panoramic sunroof',
        'panoramic glass roof',
        'panoramic glass sunroof',
      ],
    },
  ]);
  expect(wordingsOf('Panoramic roof')).toEqual(saved()[0]!.wordings);
  expect(nameField().value).toBe('');
  expect(wordingsField().value).toBe('');
  expect(document.activeElement).toBe(nameField());
});

test.each([
  ['Adaptive cruise', ['adaptive cruise control', 'active cruise control', 'distronic']],
  ['TOW BAR', ['towbar', 'trailer coupling']],
  ['Head-up display', []],
  ['Massage seats', []],
])('starts %s with itself as the first wording', async (name, others) => {
  await open();
  add(`  ${name} `);
  await says(`Added ${name}.`);
  expect(saved()).toEqual([{ name, wordings: [name, ...others] }]);
});

test('lets the filled wordings be changed before adding', async () => {
  await open();
  type(nameField(), 'Tow bar');
  type(wordingsField(), 'towbar\ntow hitch');
  submit().click();
  await says('Added Tow bar.');
  expect(saved()).toEqual([{ name: 'Tow bar', wordings: ['Tow bar', 'towbar', 'tow hitch'] }]);
});

test('takes the filled wordings away again when the name changes, but not what was written', async () => {
  await open();
  type(nameField(), 'Tow bar');
  type(nameField(), 'Tow bar cover');
  expect(wordingsField().value).toBe('');
  type(nameField(), 'Keyless entry');
  expect(wordingsField().value).toBe('keyless go\ncomfort access');

  type(wordingsField(), 'smart key');
  type(nameField(), 'Tow bar');
  expect(wordingsField().value).toBe('smart key');

  // An emptied field has nothing of the user's to lose.
  type(wordingsField(), '');
  type(nameField(), 'Apple CarPlay');
  type(nameField(), 'Keyless entry');
  expect(wordingsField().value).toBe('keyless go\ncomfort access');
});

test.each([
  ['', 'Enter a name with a letter or a number.'],
  ['  - ', 'Enter a name with a letter or a number.'],
  ['tow-BAR', 'BMW X5 already has this must-have.'],
])('does not add the name %j, and the field says why', async (name, why) => {
  await open([withMustHaves(towBar)]);
  add(name);
  expect(status()).toBe('Not saved.');
  expect(byId('must-have-name-why').textContent).toBe(why);
  expect(nameField().getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(nameField());
  expect(sendMessage).not.toHaveBeenCalled();
});

const lines = (count: number) => Array.from({ length: count }, (_, n) => `wording ${n}`).join('\n');

test('takes 10 wordings and no more, and says so', async () => {
  await open();
  type(nameField(), 'Sunroof');
  type(wordingsField(), lines(10));
  submit().click();
  expect(status()).toBe('Not saved.');
  expect(byId('must-have-wordings-why').textContent).toBe(
    'Enter at most 9 other wordings. With the name, that makes 10.',
  );
  expect(wordingsField().getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(wordingsField());
  expect(sendMessage).not.toHaveBeenCalled();

  type(wordingsField(), lines(9));
  submit().click();
  await says('Added Sunroof.');
  expect(saved()[0]!.wordings).toHaveLength(10);
});

test('leaves out empty lines and wordings that are written twice', async () => {
  await open();
  type(nameField(), 'Sunroof');
  type(wordingsField(), '\n sun roof \n\n---\nSunroof\nSun-Roof\n');
  submit().click();
  await says('Added Sunroof.');
  expect(saved()).toEqual([{ name: 'Sunroof', wordings: ['Sunroof', 'sun roof'] }]);
});

test('renames a must-have, which renames its first wording', async () => {
  await open([withMustHaves(towBar, massage)]);
  button('Edit Tow bar').click();
  expect(formHeading()).toBe('Edit Tow bar');
  expect(submit().textContent).toBe('Save must-have');
  expect(cancelEditing().hidden).toBe(false);
  expect(nameField().value).toBe('Tow bar');
  expect(wordingsField().value).toBe('towbar');
  expect(document.activeElement).toBe(nameField());

  type(nameField(), 'Trailer hitch');
  submit().click();
  await says('Saved.');
  expect(saved()).toEqual([
    { name: 'Trailer hitch', wordings: ['Trailer hitch', 'towbar'] },
    massage,
  ]);
  expect(names()).toEqual(['Trailer hitch', 'Massage seats']);
  expect(formHeading()).toBe('Add a must-have');
  expect(document.activeElement).toBe(button('Edit Trailer hitch'));
});

test('adds, changes and removes wordings', async () => {
  await open([withMustHaves(towBar)]);
  const save = async (others: string) => {
    button('Edit Tow bar').click();
    type(wordingsField(), others);
    submit().click();
    await says('Saved.');
    return wordingsOf('Tow bar');
  };
  expect(await save('towbar\ntow hitch')).toEqual(['Tow bar', 'towbar', 'tow hitch']);
  expect(await save('towbar\ntowing hitch')).toEqual(['Tow bar', 'towbar', 'towing hitch']);
  expect(await save('')).toEqual(['Tow bar']);
});

test('fills in the wordings when a must-have without others gets a starter name', async () => {
  await open([withMustHaves(massage)]);
  button('Edit Massage seats').click();
  type(nameField(), 'Keyless entry');
  expect(wordingsField().value).toBe('keyless go\ncomfort access');
});

test('leaves a must-have as it was when editing is cancelled', async () => {
  await open([withMustHaves(towBar)]);
  button('Edit Tow bar').click();
  type(nameField(), 'Hitch');
  cancelEditing().click();
  expect(formHeading()).toBe('Add a must-have');
  expect(nameField().value).toBe('');
  expect(wordingsField().value).toBe('');
  expect(document.activeElement).toBe(button('Edit Tow bar'));
  expect(sendMessage).not.toHaveBeenCalled();
});

test('removes a must-have, and moves to the one that takes its place', async () => {
  await open([withMustHaves(towBar, massage)]);
  button('Remove Tow bar').click();
  await says('Removed Tow bar.');
  expect(names()).toEqual(['Massage seats']);
  expect(document.activeElement).toBe(button('Edit Massage seats'));

  button('Remove Massage seats').click();
  await says('Removed Massage seats.');
  expect(saved()).toEqual([]);
  expect(byId('no-must-haves').hidden).toBe(false);
  expect(document.activeElement).toBe(nameField());
});

test('moves to the must-have before when the last one is removed', async () => {
  await open([withMustHaves(towBar, massage)]);
  button('Remove Massage seats').click();
  await says('Removed Massage seats.');
  expect(document.activeElement).toBe(button('Edit Tow bar'));
});

test('empties the form when the must-have being edited is removed', async () => {
  await open([withMustHaves(towBar)]);
  button('Edit Tow bar').click();
  button('Remove Tow bar').click();
  await says('Removed Tow bar.');
  expect(formHeading()).toBe('Add a must-have');
  expect(nameField().value).toBe('');
  expect(wordingsField().value).toBe('');
});

const limit = 'BMW X5 has 20 must-haves. Remove one to add another.';

test('takes no 21st must-have, and says so', async () => {
  await open([withMustHaves(...many(19))]);
  expect(full().hidden).toBe(true);
  expect(full().textContent).toBe('');

  add('Tow bar');
  await says('Added Tow bar.');
  expect(names()).toHaveLength(20);
  expect(form().hidden).toBe(true);
  expect(full().hidden).toBe(false);
  expect(full().textContent).toBe(limit);
  expect(document.activeElement).toBe(button('Edit Tow bar'));
});

test('still edits a must-have when there are 20, and takes another once one is gone', async () => {
  await open([withMustHaves(...many(20))]);
  expect(form().hidden).toBe(true);
  expect(full().textContent).toBe(limit);

  button('Edit Option 3').click();
  expect(form().hidden).toBe(false);
  cancelEditing().click();
  expect(form().hidden).toBe(true);

  button('Remove Option 3').click();
  await says('Removed Option 3.');
  expect(form().hidden).toBe(false);
  expect(full().hidden).toBe(true);
});

const failures = [
  ["answers 'storage'", () => sendMessage.mockResolvedValue({ ok: false, error: 'storage' })],
  ["can't be reached", () => sendMessage.mockRejectedValue(new Error('gone'))],
  ["can't write", () => set.mockRejectedValue(new Error('full'))],
] as const;

test.each(failures)('keeps what was typed when the worker %s', async (_, fail) => {
  fail();
  await open();
  add('Tow bar');
  await says(failed);
  expect(nameField().value).toBe('Tow bar');
  expect(wordingsField().value).toBe('towbar\ntrailer coupling');
  expect(names()).toEqual([]);
});

test.each(failures)('keeps the must-have when removing and the worker %s', async (_, fail) => {
  fail();
  await open([withMustHaves(towBar)]);
  button('Remove Tow bar').click();
  await says(failed);
  expect(names()).toEqual(['Tow bar']);
});

test('sends one save for a form that is submitted twice', async () => {
  await open();
  add('Tow bar');
  submit().click();
  await says('Added Tow bar.');
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(sent()).toEqual([
    {
      type: 'save-model',
      model: {
        ...x5,
        mustHaves: [{ name: 'Tow bar', wordings: ['Tow bar', 'towbar', 'trailer coupling'] }],
      },
    },
  ]);
});

test("starts afresh for another model's must-haves", async () => {
  await open([x5, a4]);
  type(nameField(), 'Keyless entry');
  button('Must-haves of Audi A4').click();
  await vi.waitFor(() => expect(names()).toEqual(['Tow bar']));
  expect(heading().textContent).toBe('Must-haves of Audi A4');
  expect(nameField().value).toBe('');
  expect(wordingsField().value).toBe('');
});

test("closes, and goes back to the model's button", async () => {
  await open([x5, a4], 'Audi A4');
  close().click();
  expect(section().hidden).toBe(true);
  expect(document.activeElement).toBe(button('Must-haves of Audi A4'));
});

test('follows changes in storage, keeping what is typed and where the focus is', async () => {
  await open([withMustHaves(towBar)]);
  type(nameField(), 'Heat');
  button('Remove Tow bar').focus();

  stored = { models: [{ ...x5, model: 'X3', mustHaves: [towBar, massage] }] };
  changed();
  await vi.waitFor(() => expect(names()).toEqual(['Tow bar', 'Massage seats']));
  expect(heading().textContent).toBe('Must-haves of BMW X3');
  expect(nameField().value).toBe('Heat');
  expect(document.activeElement).toBe(button('Remove Tow bar'));
});

test('keeps what is typed when the must-have being edited goes elsewhere', async () => {
  await open([withMustHaves(towBar)]);
  button('Edit Tow bar').click();
  type(nameField(), 'Hitch');

  stored = { models: [x5] };
  changed();
  await vi.waitFor(() => expect(formHeading()).toBe('Add a must-have'));
  expect(nameField().value).toBe('Hitch');
  expect(submit().textContent).toBe('Add must-have');
});

test('closes when its model is removed', async () => {
  await open([x5, a4]);
  stored = { models: [a4] };
  changed();
  await vi.waitFor(() => expect(section().hidden).toBe(true));
});

test('shows a name and a wording from storage as text', async () => {
  const markup = '<img src=x>';
  await open([withMustHaves({ name: markup, wordings: [markup, '<b>bold</b>'] })]);
  expect(names()).toEqual([markup]);
  expect(wordingsOf(markup)).toEqual([markup, '<b>bold</b>']);
  expect(section().querySelector('img, b')).toBeNull();
});

test('says so when the must-haves can not be read', async () => {
  stored = { models: [x5] };
  await Promise.all([setUpModels(document), setUpMustHaves(document)]);
  get.mockRejectedValue(new Error('broken'));
  button('Must-haves of BMW X5').click();
  await says("Your must-haves couldn't be read. Reload this page to try again.");
  expect(section().hidden).toBe(false);
  expect(form().hidden).toBe(true);
});
