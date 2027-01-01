// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { starterNames, type MustHave, type SavedModel } from '@pick-of-the-lot/shared';
import { beforeEach, expect, test, vi } from 'vitest';
import { onMessage } from './messages.ts';
import { setUp as setUpModels } from './models-form.ts';
import { setUp as setUpMustHaves } from './must-haves-form.ts';
import { setUp as setUpPopup } from './popup-models.ts';
import { showScreen } from './popup-screens.ts';
import { draftsOf, keeperOf, parsePopupView } from './popup-view.ts';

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
const popupHtml = readFileSync(join(import.meta.dirname, 'popup.html'), 'utf8');

const bodyOf = (source: string) =>
  new DOMParser().parseFromString(source, 'text/html').body.innerHTML;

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
  document.body.innerHTML = bodyOf(html);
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

const failures = [
  ["answers 'storage'", () => sendMessage.mockResolvedValue({ ok: false, error: 'storage' })],
  ["can't be reached", () => sendMessage.mockRejectedValue(new Error('gone'))],
  ["can't write", () => set.mockRejectedValue(new Error('full'))],
] as const;

const changed = (area = 'local') => listeners.forEach((listener) => listener({ models: {} }, area));

// The popup, whose open model has a button for each of the usual must-haves.

/** The saved model's own button, which opens it. */
function modelButton(name: string): HTMLButtonElement {
  const found = [...byId('models').querySelectorAll<HTMLButtonElement>('li > button')].find(
    (each) => each.textContent === name,
  );
  if (!found) throw new Error(`there is no model ${name}`);
  return found;
}

/** The popup's Setup with these models, and one of them open. */
async function openInPopup(
  models: SavedModel[] = [x5],
  name = 'BMW X5',
  kept: Record<string, string> = {},
) {
  stored = { models };
  document.body.innerHTML = bodyOf(popupHtml);
  showScreen(document, 'setup');
  const view = parsePopupView({ setup: { drafts: kept } });
  const keep = keeperOf(view);
  const drafts = draftsOf(view, keep);
  await setUpPopup(document, { view, keep, drafts });
  modelButton(name).click();
  return { drafts };
}

const usualButtons = () => [...byId('usual').querySelectorAll('button')];

function usual(name: string): HTMLButtonElement {
  const found = usualButtons().find((each) => each.textContent === name);
  if (!found) throw new Error(`there is no button ${name}`);
  return found;
}

const pressed = () =>
  usualButtons()
    .filter((each) => each.getAttribute('aria-pressed') === 'true')
    .map((each) => each.textContent);
const usualStatus = () => byId('usual-status').textContent;
const rows = () => [...byId('open-must-haves').querySelectorAll('li')];
const nameIn = (row: HTMLLIElement) => row.querySelector(':scope > span')!.textContent;
/** The names that the open model lists. */
const listed = () => rows().map(nameIn);
/** A must-have of the open model: its button, and the form that the button opens. */
function wordingsIn(name: string) {
  const row = rows().find((each) => nameIn(each) === name);
  if (!row) throw new Error(`there is no must-have ${name}`);
  const form = row.querySelector('form')!;
  return {
    button: row.querySelector<HTMLButtonElement>(':scope > button')!,
    form,
    name: form.querySelector('input')!,
    others: form.querySelector('textarea')!,
    save: form.querySelector<HTMLButtonElement>('button:not([type="button"])')!,
    cancel: form.querySelector<HTMLButtonElement>('button[type="button"]')!,
    status: () => form.querySelector('[role="status"]')!.textContent,
  };
}
function openWordings(name: string) {
  wordingsIn(name).button.click();
  return wordingsIn(name);
}
const whyOf = (field: HTMLElement) => byId(`${field.id}-why`).textContent;
/** What is half typed in a must-have, as it's kept. */
const draftOf = (field: 'name' | 'wordings', mustHave: string, id = 'one') =>
  `must-have-${field}:${id}\n${mustHave}`;
const savedNames = () => saved().map(({ name }) => name);
/** The field for any other must-have, and its button. */
const ownField = () => byId<HTMLInputElement>('own-name');
const ownButton = () => byId<HTMLButtonElement>('own-add');
const ownWhy = () => byId('own-name-why').textContent;
/** Why no more can be added. */
const ownFull = () => byId('own-full');
/** The usual buttons that can be pressed. */
const enabled = () =>
  usualButtons()
    .filter((each) => !each.disabled)
    .map((each) => each.textContent);
const usualSays = (text: string) => vi.waitFor(() => expect(usualStatus()).toBe(text));

function addOwn(name: string): void {
  type(ownField(), name);
  ownButton().click();
}

/** Every press that was made has had its turn. */
const settled = (count: number) =>
  vi.waitFor(() => {
    expect(sendMessage).toHaveBeenCalledTimes(count);
    expect(listed()).toEqual(savedNames());
  });

/** Holds every write back until it's let go. */
function holdWrites(): () => void {
  let letGo = () => {};
  const held = new Promise<void>((done) => (letGo = done));
  set.mockImplementation(async (items: Record<string, unknown>) => {
    await held;
    stored = { ...stored, ...structuredClone(items) };
  });
  return letGo;
}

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
  await openInPopup();
  const group = byId('usual').closest('fieldset')!;
  expect(group.querySelector('legend')!.textContent).toBe('Usual must-haves');
  expect(usualButtons()).toHaveLength(9);
  expect(usualButtons().map((each) => each.textContent)).toEqual(starterNames);
  expect(usualButtons().map((each) => each.type)).toEqual(Array(9).fill('button'));
  expect(usualButtons().map((each) => each.getAttribute('aria-pressed'))).toEqual(
    Array(9).fill('false'),
  );
});

test('fills in the other wordings of a starter name, and adds it', async () => {
  await openInPopup();
  expect(pressed()).toEqual([]);
  usual('Panoramic roof').focus();
  usual('Panoramic roof').click();
  // Before it's saved.
  expect(pressed()).toEqual(['Panoramic roof']);
  await settled(1);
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
  expect(listed()).toEqual(['Panoramic roof']);
  expect(pressed()).toEqual(['Panoramic roof']);
  expect(usualStatus()).toBe('');
  expect(document.activeElement).toBe(usual('Panoramic roof'));
});

test.each([
  ['Adaptive cruise', ['adaptive cruise control', 'active cruise control', 'distronic']],
  ['Tow bar', ['towbar', 'trailer coupling']],
  ['Head-up display', []],
  ['Apple CarPlay', []],
])('starts %s with itself as the first wording', async (name, others) => {
  await openInPopup();
  usual(name).click();
  await settled(1);
  expect(saved()).toEqual([{ name, wordings: [name, ...others] }]);
});

test('removes a usual must-have when it is pressed again, and leaves the others', async () => {
  await openInPopup([withMustHaves(massage, towBar)]);
  expect(pressed()).toEqual(['Tow bar']);
  usual('Tow bar').click();
  expect(pressed()).toEqual([]);
  await settled(1);
  expect(saved()).toEqual([massage]);
  expect(listed()).toEqual(['Massage seats']);
});

test('counts one as pressed by its name, as a wording is compared', async () => {
  const written = (name: string): MustHave => ({ name, wordings: [name] });
  await openInPopup([
    withMustHaves(written('TOW-BAR'), written('  h\u00e9ated   SEATS '), written('Tow bar cover')),
  ]);
  expect(pressed()).toEqual(['Heated seats', 'Tow bar']);
  usual('Tow bar').click();
  await settled(1);
  expect(savedNames()).toEqual(['h\u00e9ated   SEATS', 'Tow bar cover']);
  expect(pressed()).toEqual(['Heated seats']);
});

test('saves all nine when they are pressed before the first is saved', async () => {
  await openInPopup();
  const letGo = holdWrites();
  usualButtons().forEach((each) => each.click());
  expect(pressed()).toEqual(starterNames);
  await vi.waitFor(() => expect(set).toHaveBeenCalledTimes(1));
  // One at a time: the second waits for the first.
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(saved()).toEqual([]);

  letGo();
  await settled(9);
  expect(savedNames()).toEqual(starterNames);
  expect(pressed()).toEqual(starterNames);
});

test('ends as it was when one is pressed twice before it is saved', async () => {
  await openInPopup();
  const letGo = holdWrites();
  usual('Tow bar').click();
  usual('Tow bar').click();
  expect(pressed()).toEqual([]);
  letGo();
  await settled(2);
  expect(saved()).toEqual([]);
  expect(pressed()).toEqual([]);
});

const unsaved = [
  ...failures,
  ["can't read", () => get.mockRejectedValue(new Error('broken'))],
] as const;

test.each(unsaved)('puts the button back, and says so, when the worker %s', async (_, fail) => {
  await openInPopup([withMustHaves(massage)]);
  fail();
  usual('Tow bar').click();
  expect(pressed()).toEqual(['Tow bar']);
  await vi.waitFor(() => expect(usualStatus()).toBe(failed));
  expect(pressed()).toEqual([]);
  expect(listed()).toEqual(['Massage seats']);
});

test('saves the others when one can not be saved', async () => {
  await openInPopup();
  sendMessage
    .mockImplementationOnce(worker)
    .mockImplementationOnce(async () => ({ ok: false, error: 'storage' }));
  usualButtons().forEach((each) => each.click());
  const others = starterNames.filter((name) => name !== starterNames[1]);
  await vi.waitFor(() => expect(savedNames()).toEqual(others));
  await vi.waitFor(() => expect(pressed()).toEqual(others));
  expect(usualStatus()).toBe(failed);

  // It can be pressed again.
  usual(starterNames[1]!).click();
  expect(usualStatus()).toBe('');
  await vi.waitFor(() => expect(savedNames()).toHaveLength(9));
});

test('says so under the models when the model has been closed', async () => {
  await openInPopup();
  sendMessage.mockResolvedValue({ ok: false, error: 'storage' });
  usual('Tow bar').click();
  modelButton('BMW X5').click();
  await vi.waitFor(() => expect(byId('models-status').textContent).toBe(failed));
});

test('shows each model its own, also while another is being saved', async () => {
  await openInPopup([x5, a4]);
  const letGo = holdWrites();
  usual('Keyless entry').click();
  modelButton('Audi A4').click();
  expect(pressed()).toEqual(['Tow bar']);
  usual('Apple CarPlay').click();
  letGo();
  await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
  await vi.waitFor(() => expect(listed()).toEqual(['Tow bar', 'Apple CarPlay']));
  expect(pressed()).toEqual(['Apple CarPlay', 'Tow bar']);
  modelButton('BMW X5').click();
  expect(pressed()).toEqual(['Keyless entry']);
});

test('does not bring back a model that was removed before the press had its turn', async () => {
  await openInPopup([x5, a4]);
  const letGo = holdWrites();
  usual('Tow bar').click();
  usual('Keyless entry').click();
  byId('remove-button').click();
  byId('remove-yes').click();
  usual('Apple CarPlay').click();
  letGo();
  await vi.waitFor(() => expect(byId('models-status').textContent).toBe('Removed BMW X5.'));
  // The two presses before the removal, and the removal. The one after it has nothing to save.
  await new Promise((done) => setTimeout(done, 20));
  expect(sent().map((message) => (message as { type: string }).type)).toEqual([
    'save-model',
    'save-model',
    'remove-model',
  ]);
  expect((stored.models as SavedModel[]).map(({ id }) => id)).toEqual(['two']);
});

test('keeps the presses when the model is given another name before they are saved', async () => {
  await openInPopup();
  const letGo = holdWrites();
  usual('Tow bar').click();
  usual('Keyless entry').click();
  byId('edit-button').click();
  type(byId<HTMLInputElement>('edit-model'), 'X3');
  byId('edit-save').click();
  letGo();
  await vi.waitFor(() => expect(byId('models-status').textContent).toBe('Saved.'));
  expect((stored.models as SavedModel[])[0]!.model).toBe('X3');
  expect(savedNames()).toEqual(['Tow bar', 'Keyless entry']);
});

test('takes no press from a double click that began on something else', async () => {
  await openInPopup();
  const click = (name: string, detail: number) =>
    usual(name).dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
  // The second press of the double click that opened the model.
  click('Tow bar', 2);
  expect(pressed()).toEqual([]);
  // Twice on the same button is two presses.
  click('Keyless entry', 1);
  click('Keyless entry', 2);
  expect(pressed()).toEqual([]);
  await settled(2);
});

test('follows what is stored, and leaves the buttons where they are', async () => {
  await openInPopup();
  const model = modelButton('BMW X5');
  usual('Tow bar').focus();
  usual('Tow bar').click();
  await settled(1);
  // The list isn't made again, which would move the open model under a press.
  expect(modelButton('BMW X5')).toBe(model);

  stored = { models: [withMustHaves(massage)] };
  changed();
  await vi.waitFor(() => expect(pressed()).toEqual([]));
  expect(listed()).toEqual(['Massage seats']);
  expect(document.activeElement).toBe(usual('Tow bar'));
});

test('lets the filled wordings of a usual must-have be changed', async () => {
  await openInPopup();
  usual('Tow bar').click();
  await settled(1);
  const tow = openWordings('Tow bar');
  expect(tow.others.value).toBe('towbar\ntrailer coupling');
  type(tow.others, 'towbar\ntow hitch');
  tow.save.click();
  await usualSays('Saved.');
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
  await openInPopup([withMustHaves(towBar)]);
  addOwn(name);
  expect(usualStatus()).toBe('Not saved.');
  expect(ownWhy()).toBe(why);
  expect(ownField().getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(ownField());
  expect(sendMessage).not.toHaveBeenCalled();
});

const lines = (count: number) => Array.from({ length: count }, (_, n) => `wording ${n}`).join('\n');

const sunroof: MustHave = { name: 'Sunroof', wordings: ['Sunroof'] };

test('takes 10 wordings and no more, and says so', async () => {
  await openInPopup([withMustHaves(sunroof)]);
  const form = openWordings('Sunroof');
  type(form.others, lines(10));
  form.save.click();
  expect(form.status()).toBe('Not saved.');
  expect(whyOf(form.others)).toBe('Enter at most 9 other wordings. With the name, that makes 10.');
  expect(form.others.getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(form.others);
  expect(sendMessage).not.toHaveBeenCalled();

  type(form.others, lines(9));
  form.save.click();
  await usualSays('Saved.');
  expect(saved()[0]!.wordings).toHaveLength(10);
  expect(wordingsIn('Sunroof').button.textContent).toBe('Wordings (10)');
});

test('leaves out empty lines and wordings that are written twice', async () => {
  await openInPopup([withMustHaves(sunroof)]);
  const form = openWordings('Sunroof');
  type(form.others, '\n sun roof \n\n---\nSunroof\nSun-Roof\n');
  form.save.click();
  await usualSays('Saved.');
  expect(saved()).toEqual([{ name: 'Sunroof', wordings: ['Sunroof', 'sun roof'] }]);
  expect(wordingsIn('Sunroof').others.value).toBe('sun roof');
});

test('renames a must-have, which renames its first wording', async () => {
  await openInPopup([withMustHaves(towBar, massage)]);
  const form = openWordings('Tow bar');
  expect(form.form.getAttribute('aria-label')).toBe('Wordings of Tow bar');
  expect(form.save.textContent).toBe('Save must-have');
  expect(form.form.hidden).toBe(false);
  expect(form.name.value).toBe('Tow bar');
  expect(form.others.value).toBe('towbar');
  expect(document.activeElement).toBe(form.name);

  type(form.name, 'Trailer hitch');
  form.save.click();
  await usualSays('Saved.');
  expect(saved()).toEqual([
    { name: 'Trailer hitch', wordings: ['Trailer hitch', 'towbar'] },
    massage,
  ]);
  expect(listed()).toEqual(['Trailer hitch', 'Massage seats']);
  expect(wordingsIn('Trailer hitch').form.hidden).toBe(true);
  expect(document.activeElement).toBe(wordingsIn('Trailer hitch').button);
});

test('adds, changes and removes wordings', async () => {
  await openInPopup([withMustHaves(towBar)]);
  const save = async (others: string) => {
    const form = openWordings('Tow bar');
    type(form.others, others);
    form.save.click();
    await usualSays('Saved.');
    const { wordings } = saved()[0]!;
    expect(wordingsIn('Tow bar').button.textContent).toBe(`Wordings (${wordings.length})`);
    return wordings;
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
  const { drafts } = await openInPopup([withMustHaves(towBar)]);
  const form = openWordings('Tow bar');
  type(form.name, 'Hitch');
  type(form.others, 'hook');
  form.cancel.click();
  expect(form.form.hidden).toBe(true);
  expect(form.name.value).toBe('Tow bar');
  expect(form.others.value).toBe('towbar');
  expect(document.activeElement).toBe(form.button);
  expect(sendMessage).not.toHaveBeenCalled();
  expect(drafts.names()).toEqual([]);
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

test('closes the wordings of a must-have that is removed', async () => {
  await openInPopup([withMustHaves(towBar)]);
  openWordings('Tow bar');
  usual('Tow bar').click();
  await settled(1);
  expect(listed()).toEqual([]);

  usual('Tow bar').click();
  await settled(2);
  const again = wordingsIn('Tow bar');
  expect(again.form.hidden).toBe(true);
  expect(again.name.value).toBe('Tow bar');
  expect(again.others.value).toBe('towbar\ntrailer coupling');
});

const limit = 'BMW X5 has 20 must-haves. Remove one to add another.';

test('takes no 21st must-have, and says so', async () => {
  await openInPopup([withMustHaves(...many(19))]);
  expect(ownFull().hidden).toBe(true);
  expect(ownFull().textContent).toBe('');

  ownField().focus();
  addOwn('Tow bar');
  await usualSays('Added Tow bar.');
  expect(listed()).toHaveLength(20);
  expect(ownField().disabled).toBe(true);
  expect(ownButton().disabled).toBe(true);
  // Not by the buttons either. The pressed one can still be pressed, which removes it.
  expect(enabled()).toEqual(['Tow bar']);
  expect(ownFull().hidden).toBe(false);
  expect(ownFull().textContent).toBe(limit);
  expect(document.activeElement).toBe(ownFull());
});

test('still edits a must-have when there are 20, and takes another once one is gone', async () => {
  await openInPopup([withMustHaves(towBar, ...many(19))]);
  expect(ownField().disabled).toBe(true);
  expect(ownFull().textContent).toBe(limit);

  const form = openWordings('Option 3');
  expect(form.form.hidden).toBe(false);
  form.cancel.click();
  expect(form.form.hidden).toBe(true);

  usual('Tow bar').click();
  await settled(1);
  expect(ownField().disabled).toBe(false);
  expect(ownFull().hidden).toBe(true);
});

test.each(failures)('keeps what was typed when the worker %s', async (_, fail) => {
  const { drafts } = await openInPopup();
  fail();
  ownField().focus();
  addOwn('Massage seats');
  await usualSays(failed);
  expect(ownField().value).toBe('Massage seats');
  expect(drafts.get('own-name:one')).toBe('Massage seats');
  expect(listed()).toEqual([]);
  expect(document.activeElement).toBe(ownField());
});

test.each(failures)('keeps the must-have when removing and the worker %s', async (_, fail) => {
  fail();
  await open([withMustHaves(towBar)]);
  button('Remove Tow bar').click();
  await says(failed);
  expect(names()).toEqual(['Tow bar']);
});

test('sends one save for a form that is submitted twice', async () => {
  await openInPopup();
  addOwn('Tow bar');
  ownButton().click();
  await usualSays('Added Tow bar.');
  expect(ownWhy()).toBe('');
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

test("keeps what is half typed under its model's id, for that model alone", async () => {
  const { drafts } = await openInPopup([x5, a4]);
  type(ownField(), 'Night vision');
  modelButton('Audi A4').click();
  expect(ownField().value).toBe('');
  type(ownField(), 'Massage');
  modelButton('BMW X5').click();
  expect(ownField().value).toBe('Night vision');
  expect(drafts.get('own-name:one')).toBe('Night vision');
  expect(drafts.get('own-name:two')).toBe('Massage');

  type(ownField(), '');
  expect(drafts.get('own-name:one')).toBeUndefined();
});

test("closes, and goes back to the model's button", async () => {
  await open([x5, a4], 'Audi A4');
  close().click();
  expect(section().hidden).toBe(true);
  expect(document.activeElement).toBe(button('Must-haves of Audi A4'));
});

test('follows changes in storage, keeping what is typed and where the focus is', async () => {
  await openInPopup([withMustHaves(towBar)]);
  const form = openWordings('Tow bar');
  type(form.name, 'Heat');
  form.button.focus();

  stored = { models: [{ ...x5, model: 'X3', mustHaves: [towBar, massage] }] };
  changed();
  await vi.waitFor(() => expect(listed()).toEqual(['Tow bar', 'Massage seats']));
  expect(byId('open-must-haves').querySelector('ul')!.getAttribute('aria-label')).toBe(
    'Must-haves of BMW X3',
  );
  expect(wordingsIn('Tow bar').name.value).toBe('Heat');
  expect(wordingsIn('Tow bar').form.hidden).toBe(false);
  expect(document.activeElement).toBe(wordingsIn('Tow bar').button);
});

test('keeps what is typed when the must-have being edited goes elsewhere', async () => {
  const { drafts } = await openInPopup([withMustHaves(towBar)]);
  type(openWordings('Tow bar').name, 'Hitch');

  stored = { models: [x5] };
  changed();
  await vi.waitFor(() => expect(listed()).toEqual([]));
  expect(drafts.get(draftOf('name', 'Tow bar'))).toBe('Hitch');

  stored = { models: [withMustHaves(towBar)] };
  changed();
  await vi.waitFor(() => expect(listed()).toEqual(['Tow bar']));
  expect(wordingsIn('Tow bar').name.value).toBe('Hitch');
  expect(wordingsIn('Tow bar').form.hidden).toBe(false);
});

test('closes when its model is removed', async () => {
  await open([x5, a4]);
  stored = { models: [a4] };
  changed();
  await vi.waitFor(() => expect(section().hidden).toBe(true));
});

test('shows a name and a wording from storage as text', async () => {
  const markup = '<img src=x>';
  await openInPopup([withMustHaves({ name: markup, wordings: [markup, '<b>bold</b>'] })]);
  expect(listed()).toEqual([markup]);
  const form = openWordings(markup);
  expect(form.name.value).toBe(markup);
  expect(form.others.value).toBe('<b>bold</b>');
  expect(byId('open-must-haves').querySelector('img, b')).toBeNull();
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

// The popup's field for any other must-have.

test('takes the name alone, which is the first wording', async () => {
  await openInPopup([withMustHaves(towBar)]);
  expect(ownField().labels![0]!.textContent).toBe('Other must-have');
  ownField().focus();
  addOwn('  Massage seats ');
  await usualSays('Added Massage seats.');
  expect(saved()).toEqual([towBar, massage]);
  expect(listed()).toEqual(['Tow bar', 'Massage seats']);
  expect(ownField().value).toBe('');
  expect(document.activeElement).toBe(ownField());
});

test('gives a usual name that is typed the wordings that its button gives', async () => {
  await openInPopup();
  addOwn('tow bar');
  expect(pressed()).toEqual(['Tow bar']);
  await usualSays('Added tow bar.');
  expect(saved()).toEqual([
    { name: 'tow bar', wordings: ['tow bar', 'towbar', 'trailer coupling'] },
  ]);
});

test('does not add a name that a press is about to add', async () => {
  await openInPopup();
  const letGo = holdWrites();
  usual('Tow bar').click();
  addOwn('Tow bar');
  expect(ownWhy()).toBe('BMW X5 already has this must-have.');
  letGo();
  await settled(1);
  expect(savedNames()).toEqual(['Tow bar']);
});

test('brings back what was half typed, and clears it when it is saved', async () => {
  const { drafts } = await openInPopup([x5], 'BMW X5', { 'own-name:one': 'Massage se' });
  expect(ownField().value).toBe('Massage se');
  addOwn('Massage seats');
  await usualSays('Added Massage seats.');
  expect(ownField().value).toBe('');
  expect(drafts.names()).toEqual([]);
});

test('keeps what is typed while a must-have is being saved', async () => {
  const { drafts } = await openInPopup();
  const letGo = holdWrites();
  addOwn('Massage seats');
  type(ownField(), 'Night vision');
  letGo();
  await usualSays('Added Massage seats.');
  expect(ownField().value).toBe('Night vision');
  expect(drafts.get('own-name:one')).toBe('Night vision');
});

test('says so under the models when the model is closed before a name can be saved', async () => {
  const { drafts } = await openInPopup();
  sendMessage.mockResolvedValue({ ok: false, error: 'storage' });
  addOwn('Massage seats');
  modelButton('BMW X5').click();
  await vi.waitFor(() => expect(byId('models-status').textContent).toBe(failed));
  expect(drafts.get('own-name:one')).toBe('Massage seats');
});

test('drops what was half typed for a model that has gone', async () => {
  const { drafts } = await openInPopup([x5, a4]);
  type(ownField(), 'Night vision');
  stored = { models: [a4] };
  changed();
  await vi.waitFor(() => expect(drafts.names()).toEqual([]));
});

test('takes no more by a button or the field with 20 saved, until one is removed', async () => {
  await openInPopup([withMustHaves(towBar, ...many(19))]);
  expect(ownField().disabled).toBe(true);
  expect(ownButton().disabled).toBe(true);
  expect(enabled()).toEqual(['Tow bar']);
  expect(ownFull().textContent).toBe(limit);
  usual('Keyless entry').click();
  expect(sendMessage).not.toHaveBeenCalled();

  usual('Tow bar').click();
  expect(ownField().disabled).toBe(false);
  expect(ownButton().disabled).toBe(false);
  expect(enabled()).toEqual(starterNames);
  expect(ownFull().hidden).toBe(true);
  await settled(1);
});

test('counts the presses that are not saved yet towards the 20', async () => {
  await openInPopup([withMustHaves(...many(18))]);
  const letGo = holdWrites();
  usual('Tow bar').click();
  usual('Keyless entry').click();
  expect(enabled()).toEqual(['Keyless entry', 'Tow bar']);
  expect(ownField().disabled).toBe(true);
  usual('Apple CarPlay').click();
  letGo();
  await settled(2);
  expect(savedNames()).toHaveLength(20);
});

// The popup's Wordings button on each must-have, and what it opens.

test('has a Wordings button on each must-have, with how many there are', async () => {
  await openInPopup([withMustHaves(towBar, massage)]);
  const tow = wordingsIn('Tow bar');
  expect(tow.button.textContent).toBe('Wordings (2)');
  expect(tow.button.getAttribute('aria-label')).toBe('Wordings (2) of Tow bar');
  expect(wordingsIn('Massage seats').button.textContent).toBe('Wordings (1)');
  expect(tow.button.getAttribute('aria-expanded')).toBe('false');
  expect(tow.button.getAttribute('aria-controls')).toBe(tow.form.id);
  expect(tow.form.hidden).toBe(true);
  expect([...tow.name.labels!].map((each) => each.textContent)).toEqual(['Name']);
  expect(tow.others.labels![0]!.textContent).toBe('Other wordings, one on each line (up to 9)');

  tow.button.click();
  expect(tow.button.getAttribute('aria-expanded')).toBe('true');
  expect(tow.form.hidden).toBe(false);
  expect(wordingsIn('Massage seats').form.hidden).toBe(true);
  tow.button.click();
  expect(tow.button.getAttribute('aria-expanded')).toBe('false');
  expect(tow.form.hidden).toBe(true);
});

test.each([
  ['', 'Enter a name with a letter or a number.'],
  ['  - ', 'Enter a name with a letter or a number.'],
  ['massage-SEATS', 'BMW X5 already has this must-have.'],
])('does not rename a must-have to %j, and the field says why', async (name, why) => {
  await openInPopup([withMustHaves(towBar, massage)]);
  const form = openWordings('Tow bar');
  type(form.name, name);
  form.save.click();
  expect(form.status()).toBe('Not saved.');
  expect(whyOf(form.name)).toBe(why);
  expect(form.name.getAttribute('aria-invalid')).toBe('true');
  expect(document.activeElement).toBe(form.name);
  expect(sendMessage).not.toHaveBeenCalled();
});

test('takes the same name written another way', async () => {
  await openInPopup([withMustHaves(towBar)]);
  const form = openWordings('Tow bar');
  type(form.name, ' TOW BAR ');
  form.save.click();
  await usualSays('Saved.');
  expect(saved()).toEqual([{ name: 'TOW BAR', wordings: ['TOW BAR', 'towbar'] }]);
});

test('does not take a name that a press is about to add', async () => {
  await openInPopup([withMustHaves(massage)]);
  const letGo = holdWrites();
  usual('Tow bar').click();
  const form = openWordings('Massage seats');
  type(form.name, 'Tow bar');
  form.save.click();
  expect(whyOf(form.name)).toBe('BMW X5 already has this must-have.');
  letGo();
  await settled(1);
  expect(savedNames()).toEqual(['Massage seats', 'Tow bar']);
});

test('does not give two must-haves one name when both are saved at once', async () => {
  await openInPopup([withMustHaves(towBar, massage)]);
  const letGo = holdWrites();
  const tow = openWordings('Tow bar');
  type(tow.name, 'Hitch');
  tow.save.click();
  const seats = openWordings('Massage seats');
  type(seats.name, 'hitch');
  seats.save.click();
  letGo();
  await vi.waitFor(() => expect(seats.status()).toBe('Not saved.'));
  expect(whyOf(seats.name)).toBe('BMW X5 already has this must-have.');
  expect(savedNames()).toEqual(['Hitch', 'Massage seats']);
});

test("keeps what is half typed under the model's id and the must-have's name", async () => {
  const audi = { ...a4, mustHaves: [towBar] };
  const models = [withMustHaves(towBar, massage), audi];
  const { drafts } = await openInPopup(models);
  const tow = openWordings('Tow bar');
  type(tow.name, 'Hitch');
  type(tow.others, 'towbar\nhook');
  expect(drafts.get(draftOf('name', 'Tow bar'))).toBe('Hitch');
  expect(drafts.get(draftOf('wordings', 'Tow bar'))).toBe('towbar\nhook');

  modelButton('Audi A4').click();
  expect(wordingsIn('Tow bar').form.hidden).toBe(true);
  expect(wordingsIn('Tow bar').name.value).toBe('Tow bar');

  // The popup, closed and opened again.
  const kept = Object.fromEntries(drafts.names().map((each) => [each, drafts.get(each)!]));
  await openInPopup(models, 'BMW X5', kept);
  const back = wordingsIn('Tow bar');
  expect(back.form.hidden).toBe(false);
  expect(back.button.getAttribute('aria-expanded')).toBe('true');
  expect(back.name.value).toBe('Hitch');
  expect(back.others.value).toBe('towbar\nhook');
  expect(wordingsIn('Massage seats').form.hidden).toBe(true);
});

test('keeps nothing for a field that is as it was saved', async () => {
  const { drafts } = await openInPopup([withMustHaves(towBar)]);
  const form = openWordings('Tow bar');
  type(form.name, 'Tow ba');
  type(form.name, 'Tow bar');
  expect(drafts.names()).toEqual([]);
});

test('clears what was half typed when it is saved', async () => {
  const { drafts } = await openInPopup([withMustHaves(towBar)]);
  const form = openWordings('Tow bar');
  type(form.name, 'Hitch');
  type(form.others, 'hook');
  form.save.click();
  await usualSays('Saved.');
  expect(drafts.names()).toEqual([]);
});

test.each(unsaved)('keeps the typed wordings, and says so, when the worker %s', async (_, fail) => {
  const { drafts } = await openInPopup([withMustHaves(towBar)]);
  fail();
  const form = openWordings('Tow bar');
  type(form.name, 'Hitch');
  form.save.click();
  await vi.waitFor(() => expect(form.status()).toBe(failed));
  expect(form.form.hidden).toBe(false);
  expect(form.name.value).toBe('Hitch');
  expect(drafts.get(draftOf('name', 'Tow bar'))).toBe('Hitch');
  expect(listed()).toEqual(['Tow bar']);
});

test('sends one save for wordings that are submitted twice', async () => {
  await openInPopup([withMustHaves(towBar)]);
  const form = openWordings('Tow bar');
  form.save.click();
  form.save.click();
  await usualSays('Saved.');
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

test('keeps what is typed while the must-have is being renamed', async () => {
  const { drafts } = await openInPopup([withMustHaves(towBar)]);
  const letGo = holdWrites();
  const form = openWordings('Tow bar');
  type(form.name, 'Hitch');
  form.save.click();
  type(form.others, 'hook');
  letGo();
  await usualSays('Saved.');
  expect(wordingsIn('Hitch').form.hidden).toBe(false);
  expect(wordingsIn('Hitch').others.value).toBe('hook');
  expect(drafts.names()).toEqual([draftOf('wordings', 'Hitch')]);
});

test('keeps the focus when storage tells of the save before the worker answers', async () => {
  await openInPopup([withMustHaves(towBar)]);
  set.mockImplementation(async (items: Record<string, unknown>) => {
    stored = { ...stored, ...structuredClone(items) };
    changed();
    await new Promise((done) => setTimeout(done, 10));
  });
  const form = openWordings('Tow bar');
  type(form.name, 'Hitch');
  form.save.click();
  await usualSays('Saved.');
  expect(listed()).toEqual(['Hitch']);
  expect(document.activeElement).toBe(wordingsIn('Hitch').button);
});

test.each([
  ['the worker answers', () => {}],
  [
    'storage tells of it first',
    () =>
      set.mockImplementation(async (items: Record<string, unknown>) => {
        stored = { ...stored, ...structuredClone(items) };
        changed();
        await new Promise((done) => setTimeout(done, 10));
      }),
  ],
])(
  "shows a renamed must-have as saved, not a removed one's half-typed text, when %s",
  async (_, order) => {
    const hitch = { name: 'Hitch', wordings: ['Hitch'] };
    const { drafts } = await openInPopup([withMustHaves(hitch, towBar)]);
    const old = openWordings('Hitch');
    type(old.name, 'Hitch ball');
    type(old.others, 'hook');
    stored = { models: [withMustHaves(towBar)] };
    changed();
    await vi.waitFor(() => expect(listed()).toEqual(['Tow bar']));

    order();
    const form = openWordings('Tow bar');
    type(form.name, 'Hitch');
    form.save.click();
    await usualSays('Saved.');
    const renamed = wordingsIn('Hitch');
    expect(renamed.form.hidden).toBe(true);
    expect(renamed.button.getAttribute('aria-expanded')).toBe('false');
    expect(renamed.name.value).toBe('Hitch');
    expect(renamed.others.value).toBe('towbar');
    expect(drafts.names()).toEqual([]);
  },
);

test('does not bring back a must-have that was removed before its wordings were saved', async () => {
  await openInPopup([withMustHaves(towBar, massage)]);
  const letGo = holdWrites();
  usual('Tow bar').click();
  const form = openWordings('Tow bar');
  type(form.name, 'Hitch');
  form.save.click();
  letGo();
  await usualSays("Tow bar was removed, so it wasn't saved.");
  expect(savedNames()).toEqual(['Massage seats']);
  expect(listed()).toEqual(['Massage seats']);
});

test('says so under the models when the model is closed before the wordings can be saved', async () => {
  const { drafts } = await openInPopup([withMustHaves(towBar)]);
  sendMessage.mockResolvedValue({ ok: false, error: 'storage' });
  const form = openWordings('Tow bar');
  type(form.name, 'Hitch');
  form.save.click();
  modelButton('BMW X5').click();
  await vi.waitFor(() => expect(byId('models-status').textContent).toBe(failed));
  expect(drafts.get(draftOf('name', 'Tow bar'))).toBe('Hitch');
});

test('drops the half-typed wordings of a model that has gone', async () => {
  const { drafts } = await openInPopup([withMustHaves(towBar), a4]);
  type(openWordings('Tow bar').name, 'Hitch');
  stored = { models: [a4] };
  changed();
  await vi.waitFor(() => expect(drafts.names()).toEqual([]));
});
