// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { SavedModel } from '@pick-of-the-lot/shared';
import { beforeEach, expect, test, vi } from 'vitest';
import { onMessage } from './messages.ts';
import { setUp } from './popup-models.ts';
import { showScreen } from './popup-screens.ts';
import { draftsOf, keeperOf, parsePopupView } from './popup-view.ts';

/** What is in storage. The real worker writes it, and the page reads it. */
let stored: Record<string, unknown> = {};
const get = vi.fn();
const set = vi.fn();
const sendMessage = vi.fn();
const keep = vi.fn();
let changed: (changes: Record<string, unknown>, area: string) => void;

const own = 'chrome-extension://abc/';

/** What the worker answers, from a page of the extension. */
const worker = (message: unknown) =>
  new Promise((done) => {
    onMessage(message, { id: 'abc', url: `${own}popup.html` }, done);
  });

const html = readFileSync(join(import.meta.dirname, 'popup.html'), 'utf8');
const bodyOf = (page: string) => new DOMParser().parseFromString(page, 'text/html').body.innerHTML;

/** What the popup last kept of where it was, in session storage. */
let kept: unknown;

beforeEach(() => {
  vi.resetAllMocks();
  stored = {};
  get.mockImplementation(async () => structuredClone(stored));
  set.mockImplementation(async (items: Record<string, unknown>) => {
    stored = { ...stored, ...structuredClone(items) };
  });
  sendMessage.mockImplementation(worker);
  kept = undefined;
  keep.mockImplementation(async ({ popupView }: { popupView: unknown }) => {
    kept = structuredClone(popupView);
  });
  vi.stubGlobal('chrome', {
    storage: {
      local: { get, set },
      session: { set: keep },
      onChanged: { addListener: (listener: typeof changed) => (changed = listener) },
    },
    runtime: { id: 'abc', getURL: (path: string) => own + path, sendMessage },
  });
  document.body.innerHTML = bodyOf(html);
});

const x5: SavedModel = { id: 'one', make: 'BMW', model: 'X5', mustHaves: [] };
const a4: SavedModel = {
  id: 'two',
  make: 'Audi',
  model: 'A4',
  mustHaves: [{ name: 'Tow bar', wordings: ['Tow bar', 'towbar'] }],
};
const ten = Array.from({ length: 10 }, (_, n) => ({ ...x5, id: `m${n}`, model: `X${n}` }));

/** A stored car of this model, seen just now. */
const carOf = ({ make, model }: SavedModel) => ({
  make,
  model,
  price: 20_000,
  lastSeenAt: Date.now(),
});
const x5Car = '11111111-1111-4111-8111-111111111111';
const a4Car = '22222222-2222-4222-8222-222222222222';
const storedCars = () => Object.keys((stored.cars ?? {}) as Record<string, unknown>);

const byId = <Found extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as Found;
const make = () => byId<HTMLInputElement>('make');
const model = () => byId<HTMLInputElement>('model');
const form = () => byId('model-form');
const submit = () => byId<HTMLButtonElement>('model-save');
const cancelTyping = () => byId<HTMLButtonElement>('model-cancel');
const status = () => byId('models-status').textContent;
const typeInstead = () => byId<HTMLButtonElement>('type-model');
const noneSeen = () => byId('none-seen');
const drafts = () => parsePopupView(kept).setup.drafts;

/** Whether it can be seen: neither it nor what holds it is hidden. */
const shown = (element: Element) => !element.closest('[hidden]');

// What is in the open model.
const editForm = () => byId<HTMLFormElement>('edit-form');
const editName = () => editForm().getAttribute('aria-label');
const editMake = () => byId<HTMLInputElement>('edit-make');
const editModel = () => byId<HTMLInputElement>('edit-model');
const editSave = () => byId<HTMLButtonElement>('edit-save');
const cancelEditing = () => byId<HTMLButtonElement>('edit-cancel');
/** The question about removing, as a screen reader gives it: none while it's hidden. */
const questions = () =>
  [...byId('models').querySelectorAll('[role="group"]')]
    .filter(shown)
    .map((group) => byId(group.getAttribute('aria-labelledby')!).textContent);

/** The button in the list with this name, as a screen reader gives it. */
function button(name: string): HTMLButtonElement {
  const found = [...byId('models').querySelectorAll('button')]
    .filter(shown)
    .find((each) => (each.getAttribute('aria-label') ?? each.textContent.trim()) === name);
  if (!found) throw new Error(`there is no button ${name}`);
  return found;
}

/** Opens the popup's Setup as an opening popup does, with what was kept of it. In place of the old page. */
async function openSetup(): Promise<void> {
  document.body.innerHTML = bodyOf(html);
  showScreen(document, 'setup');
  const view = parsePopupView(kept);
  const keeper = keeperOf(view);
  await setUp(document, { view, keep: keeper, drafts: draftsOf(view, keeper) });
}

const search = () => byId<HTMLInputElement>('model-search');
const noMatch = () => byId('no-match').textContent;
const offers = () => [...byId('seen-models').querySelectorAll('button')];
const offered = () => offers().map((each) => each.textContent);
const offer = (name: string) => offers().find((each) => each.textContent === name)!;
const savedButtons = () => [
  ...byId('models').querySelectorAll<HTMLButtonElement>(':scope > li > button'),
];
const saved = () => savedButtons().map((each) => each.textContent);
const savedButton = (name: string) => savedButtons().find((each) => each.textContent === name)!;
/** The names of the saved models that are open. */
const opened = () =>
  savedButtons()
    .filter((each) => each.getAttribute('aria-expanded') === 'true')
    .map((each) => each.textContent);
const addedIds = () => sent().map((message) => (message as { model: SavedModel }).model.id);

/** Opens the popup's Setup, and in it the saved model of this name. */
async function openModel(name: string): Promise<void> {
  await openSetup();
  savedButton(name).click();
}

function type(field: HTMLInputElement, text: string): void {
  field.value = text;
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

function add(typedMake: string, typedModel: string): void {
  type(make(), typedMake);
  type(model(), typedModel);
  submit().click();
}

const says = (text: string) => vi.waitFor(() => expect(status()).toBe(text));
const failed = "Couldn't save. Nothing was changed.";
const sent = () => sendMessage.mock.calls.map(([message]) => message);

test('has an empty form and no list when nothing is saved', async () => {
  await openSetup();
  expect(make().value).toBe('');
  expect(model().value).toBe('');
  expect(saved()).toEqual([]);
  expect(byId('no-models').hidden).toBe(false);
  expect(byId('models-full').hidden).toBe(true);
  expect(form().hidden).toBe(false);
  expect(typeInstead().textContent.trim()).toBe('Type a model instead');
  expect(typeInstead().getAttribute('aria-expanded')).toBe('true');
  expect(submit().textContent).toBe('Add model');
  expect(submit().disabled).toBe(false);
  expect(noneSeen().hidden).toBe(false);
  expect(noneSeen().textContent.replace(/\s+/g, ' ').trim()).toBe(
    'Open a search on Sytner to see its models here. Search on Sytner',
  );
  const link = noneSeen().querySelector('a')!;
  expect(link.href).toBe('https://www.sytner.co.uk/search');
  expect(link.target).toBe('_blank');
  expect(link.rel).toBe('noopener noreferrer');
  expect(status()).toBe('');
});

test('lists the saved models, each with buttons that name it', async () => {
  stored = { models: [x5, a4] };
  await openModel('BMW X5');
  expect(saved()).toEqual(['BMW X5', 'Audi A4']);
  expect(byId('no-models').hidden).toBe(true);
  button('Edit BMW X5');
  button('Remove BMW X5');
  savedButton('Audi A4').click();
  button('Edit Audi A4');
  button('Remove Audi A4');
});

test('takes no model until the saved ones are read', async () => {
  get.mockReturnValue(new Promise(() => {}));
  void openSetup();
  expect(make().disabled).toBe(true);
  expect(model().disabled).toBe(true);
  expect(submit().disabled).toBe(true);
  expect(typeInstead().disabled).toBe(true);
  add('BMW', 'X5');
  expect(sendMessage).not.toHaveBeenCalled();
});

test('adds a model through the worker, opens it, and is then ready for the next', async () => {
  await openSetup();
  add('  Land Rover ', ' Defender ');
  await says('Added Land Rover Defender.');
  expect(sent()).toEqual([
    {
      type: 'save-model',
      model: {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        make: 'Land Rover',
        model: 'Defender',
        mustHaves: [],
      },
    },
  ]);
  expect(saved()).toEqual(['Land Rover Defender']);
  expect(opened()).toEqual(['Land Rover Defender']);
  expect(make().value).toBe('');
  expect(model().value).toBe('');
  expect(drafts()).toEqual({});
  expect(document.activeElement).toBe(savedButton('Land Rover Defender'));
  // Nothing has been seen, so the fields stay open.
  expect(form().hidden).toBe(false);

  add('BMW', 'X5');
  await says('Added BMW X5.');
  expect(saved()).toEqual(['Land Rover Defender', 'BMW X5']);
  expect(opened()).toEqual(['BMW X5']);
  expect(new Set(addedIds()).size).toBe(2);
});

test.each([
  ['', 'X5', 'Enter a make.', ''],
  ['BMW', '  ', '', 'Enter a model.'],
  ['', '', 'Enter a make.', 'Enter a model.'],
])(
  'does not save make %j with model %j, and the field says why',
  async (typedMake, typedModel, makeWhy, modelWhy) => {
    await openSetup();
    add(typedMake, typedModel);
    expect(status()).toBe('Not saved.');
    expect(byId('make-why').textContent).toBe(makeWhy);
    expect(byId('model-why').textContent).toBe(modelWhy);
    expect(make().getAttribute('aria-invalid')).toBe(String(makeWhy !== ''));
    expect(model().getAttribute('aria-invalid')).toBe(String(modelWhy !== ''));
    expect(document.activeElement).toBe(makeWhy ? make() : model());
    expect(sendMessage).not.toHaveBeenCalled();
  },
);

test('edits a model, keeping its id and must-haves', async () => {
  stored = { models: [x5, a4] };
  await openModel('Audi A4');
  expect(shown(editForm())).toBe(false);
  button('Edit Audi A4').click();
  expect(shown(editForm())).toBe(true);
  expect(editName()).toBe('Edit Audi A4');
  expect(editSave().textContent).toBe('Save changes');
  expect(shown(cancelEditing())).toBe(true);
  expect(editMake().value).toBe('Audi');
  expect(editModel().value).toBe('A4');
  expect(document.activeElement).toBe(editMake());

  type(editModel(), ' A6 ');
  editSave().click();
  await says('Saved.');
  expect(sent()).toEqual([{ type: 'save-model', model: { ...a4, model: 'A6' } }]);
  expect(saved()).toEqual(['BMW X5', 'Audi A6']);
  expect(opened()).toEqual(['Audi A6']);
  expect(shown(editForm())).toBe(false);
  expect(drafts()).toEqual({});
  expect(document.activeElement).toBe(button('Edit Audi A6'));
});

test('leaves a model as it was when editing is cancelled', async () => {
  stored = { models: [x5] };
  await openModel('BMW X5');
  button('Edit BMW X5').click();
  type(editModel(), 'X3');
  expect(drafts()).toEqual({ 'edit-model:one': 'X3' });
  cancelEditing().click();
  expect(shown(editForm())).toBe(false);
  expect(saved()).toEqual(['BMW X5']);
  expect(drafts()).toEqual({});
  expect(document.activeElement).toBe(button('Edit BMW X5'));
  expect(sendMessage).not.toHaveBeenCalled();

  button('Edit BMW X5').click();
  expect(editMake().value).toBe('BMW');
  expect(editModel().value).toBe('X5');
});

const failures = [
  ["answers 'storage'", () => sendMessage.mockResolvedValue({ ok: false, error: 'storage' })],
  ["answers 'limit'", () => sendMessage.mockResolvedValue({ ok: false, error: 'limit' })],
  ['gives no answer', () => sendMessage.mockResolvedValue(undefined)],
  ["can't be reached", () => sendMessage.mockRejectedValue(new Error('gone'))],
  ["can't write", () => set.mockRejectedValue(new Error('full'))],
] as const;

test.each(failures)('keeps what was typed when the worker %s', async (_, fail) => {
  fail();
  await openSetup();
  add('BMW', 'X5');
  await says(failed);
  expect(make().value).toBe('BMW');
  expect(model().value).toBe('X5');
  expect(saved()).toEqual([]);
  expect(form().hidden).toBe(false);
  expect(drafts()).toEqual({ make: 'BMW', model: 'X5' });

  // The same model again, so that it can't be added twice.
  submit().click();
  await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
  expect(sent()[1]).toEqual(sent()[0]);
});

test.each(failures)('stays in the edit when the worker %s', async (_, fail) => {
  stored = { models: [x5] };
  fail();
  await openModel('BMW X5');
  button('Edit BMW X5').click();
  type(editModel(), 'X3');
  editSave().click();
  await says(failed);
  expect(shown(editForm())).toBe(true);
  expect(editName()).toBe('Edit BMW X5');
  expect(editModel().value).toBe('X3');
  expect(saved()).toEqual(['BMW X5']);
  expect(drafts()).toEqual({ 'edit-model:one': 'X3' });
});

test('saves a seen model once, however fast it is pressed, and opens it', async () => {
  stored = { seenModels: seen };
  await openSetup();
  const button = offer('BMW X5');
  button.click();
  button.click();
  await says('Added BMW X5.');
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(sent()).toEqual([
    {
      type: 'save-model',
      model: {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        make: 'BMW',
        model: 'X5',
        mustHaves: [],
      },
    },
  ]);
  expect(saved()).toEqual(['BMW X5']);
  expect(opened()).toEqual(['BMW X5']);
  expect(document.activeElement).toBe(savedButton('BMW X5'));
  expect(offered()).toEqual(['BMW 3 Series', 'Audi A4']);
});

test('takes the second press of a double click for the same one', async () => {
  stored = { seenModels: seen };
  await openSetup();
  // What is under the pointer may be another model by then.
  offer('Audi A4').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
  expect(sendMessage).not.toHaveBeenCalled();
});

test('asks on the page before removing, and can be cancelled', async () => {
  stored = { models: [x5, a4], cars: { [x5Car]: carOf(x5) } };
  await openModel('BMW X5');
  expect(questions()).toEqual([]);
  button('Remove BMW X5').click();

  expect(questions()).toEqual(['Remove BMW X5? Its cars are removed too.']);
  expect(document.activeElement).toBe(button('Cancel'));
  expect(button('Cancel').getAttribute('aria-describedby')).toBe('remove-question');
  expect(sendMessage).not.toHaveBeenCalled();

  button('Cancel').click();
  expect(questions()).toEqual([]);
  expect(document.activeElement).toBe(button('Remove BMW X5'));
  expect(saved()).toEqual(['BMW X5', 'Audi A4']);
  expect(storedCars()).toEqual([x5Car]);
  expect(sendMessage).not.toHaveBeenCalled();
});

test('asks about one model at a time', async () => {
  stored = { models: [x5, a4] };
  await openModel('BMW X5');
  button('Remove BMW X5').click();
  savedButton('Audi A4').click();
  expect(questions()).toEqual([]);
  button('Edit Audi A4');
  button('Remove Audi A4').click();
  expect(questions()).toEqual(['Remove Audi A4? Its cars are removed too.']);
});

test('removes a model and its cars once confirmed, and moves to the next one', async () => {
  stored = { models: [x5, a4], cars: { [x5Car]: carOf(x5), [a4Car]: carOf(a4) } };
  await openModel('BMW X5');
  button('Remove BMW X5').click();
  button('Remove BMW X5').click();
  await says('Removed BMW X5.');
  expect(sent()).toEqual([{ type: 'remove-model', id: 'one' }]);
  expect(saved()).toEqual(['Audi A4']);
  expect(opened()).toEqual([]);
  expect(storedCars()).toEqual([a4Car]);
  expect(parsePopupView(kept).setup.openModelId).toBeNull();
  expect(document.activeElement).toBe(savedButton('Audi A4'));

  savedButton('Audi A4').click();
  button('Remove Audi A4').click();
  button('Remove Audi A4').click();
  await says('Removed Audi A4.');
  expect(saved()).toEqual([]);
  expect(storedCars()).toEqual([]);
  expect(byId('no-models').hidden).toBe(false);
  expect(document.activeElement).toBe(make());
});

test('moves to the model before when the last one is removed', async () => {
  stored = { models: [x5, a4] };
  await openModel('Audi A4');
  button('Remove Audi A4').click();
  button('Remove Audi A4').click();
  await says('Removed Audi A4.');
  expect(document.activeElement).toBe(savedButton('BMW X5'));
});

test('moves to the search field when the only model is removed, with models seen', async () => {
  stored = { models: [x5], seenModels: [{ make: 'Audi', model: 'A4' }] };
  await openModel('BMW X5');
  button('Remove BMW X5').click();
  button('Remove BMW X5').click();
  await says('Removed BMW X5.');
  expect(document.activeElement).toBe(search());
});

test('removes nothing on the second press of a double click', async () => {
  stored = { models: [x5] };
  await openModel('BMW X5');
  button('Remove BMW X5').click();
  // The question's buttons come where Remove was.
  button('Remove BMW X5').dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 2 }));
  expect(sendMessage).not.toHaveBeenCalled();
  expect(questions()).toHaveLength(1);
});

test('asks nothing on the second press of a double click on Edit', async () => {
  stored = { models: [x5] };
  await openModel('BMW X5');
  button('Edit BMW X5').click();
  // Remove moves to where Edit was.
  const again = (kind: 'mousedown' | 'click') =>
    button('Remove BMW X5').dispatchEvent(
      new MouseEvent(kind, { bubbles: true, cancelable: true, detail: 2 }),
    );
  // Left to itself, the press would take the focus out of the field.
  expect(again('mousedown')).toBe(false);
  again('click');
  expect(questions()).toEqual([]);
  expect(document.activeElement).toBe(editMake());
});

test.each(failures)('keeps the question when removing and the worker %s', async (_, fail) => {
  stored = { models: [x5], cars: { [x5Car]: carOf(x5) } };
  fail();
  await openModel('BMW X5');
  button('Remove BMW X5').click();
  // As a keyboard or a mouse does: the focus is on the button that is pressed.
  button('Remove BMW X5').focus();
  button('Remove BMW X5').click();
  await says(failed);
  expect(saved()).toEqual(['BMW X5']);
  expect(storedCars()).toEqual([x5Car]);
  expect(questions()).toHaveLength(1);
  expect(document.activeElement).toBe(button('Remove BMW X5'));
  button('Cancel');
});

test('drops a half-typed edit when its model is removed', async () => {
  stored = { models: [x5] };
  await openModel('BMW X5');
  button('Edit BMW X5').click();
  type(editModel(), 'X3');
  button('Remove BMW X5').click();
  button('Remove BMW X5').click();
  await says('Removed BMW X5.');
  expect(shown(editForm())).toBe(false);
  expect(drafts()).toEqual({});
  expect(make().value).toBe('');
  expect(model().value).toBe('');
});

// The question takes the place of the model's Edit and Remove buttons, and Edit is where the focus goes next.
test.each([
  ['1 model', [x5]],
  ['10 models, which take no other', ten],
])(
  'closes the question when editing that model is cancelled, with %s',
  async (_, models: SavedModel[]) => {
    const { model: name } = models[0]!;
    stored = { models };
    await openModel(`BMW ${name}`);
    button(`Edit BMW ${name}`).click();
    button(`Remove BMW ${name}`).click();
    cancelEditing().click();
    expect(questions()).toEqual([]);
    expect(document.activeElement).toBe(button(`Edit BMW ${name}`));
    expect(sendMessage).not.toHaveBeenCalled();
  },
);

test.each([
  ['1 model', [x5]],
  ['10 models, which take no other', ten],
])('closes the question when that model is saved, with %s', async (_, models: SavedModel[]) => {
  const { model: name } = models[0]!;
  stored = { models };
  await openModel(`BMW ${name}`);
  button(`Edit BMW ${name}`).click();
  button(`Remove BMW ${name}`).click();
  type(editModel(), 'Z4');
  editSave().click();
  await says('Saved.');
  expect(questions()).toEqual([]);
  expect(document.activeElement).toBe(button('Edit BMW Z4'));
});

test('keeps a half-typed edit in its own model, whichever is opened', async () => {
  stored = { models: [x5, a4] };
  await openModel('BMW X5');
  button('Edit BMW X5').click();
  type(editModel(), 'X3');

  savedButton('Audi A4').click();
  expect(shown(editForm())).toBe(false);
  button('Edit Audi A4').click();
  expect(editName()).toBe('Edit Audi A4');
  expect(editMake().value).toBe('Audi');
  expect(editModel().value).toBe('A4');

  savedButton('BMW X5').click();
  expect(shown(editForm())).toBe(true);
  expect(editName()).toBe('Edit BMW X5');
  expect(editModel().value).toBe('X3');
  expect(drafts()).toEqual({ 'edit-model:one': 'X3' });
});

test('brings a half-typed edit back with its model', async () => {
  stored = { models: [x5, a4] };
  await openModel('BMW X5');
  button('Edit BMW X5').click();
  type(editMake(), 'Mini');
  type(editModel(), '');
  expect(drafts()).toEqual({ 'edit-make:one': 'Mini', 'edit-model:one': '' });

  await openSetup();
  expect(opened()).toEqual(['BMW X5']);
  expect(shown(editForm())).toBe(true);
  expect(editMake().value).toBe('Mini');
  expect(editModel().value).toBe('');

  // Typed back to what is saved, there's nothing half typed, and the fields stay.
  type(editMake(), 'BMW');
  type(editModel(), 'X5');
  expect(drafts()).toEqual({});
  changed({ models: {} }, 'local');
  await new Promise((done) => setTimeout(done));
  expect(shown(editForm())).toBe(true);
});

test('drops, on opening, a half-typed edit of a model that has gone', async () => {
  kept = { setup: { openModelId: 'gone', drafts: { 'edit-model:gone': 'X3', make: 'Au' } } };
  stored = { models: [x5] };
  await openSetup();
  expect(drafts()).toEqual({ make: 'Au' });
  expect(shown(editForm())).toBe(false);
});

test.each([
  ['', 'X5', 'Enter a make.', ''],
  ['BMW', '  ', '', 'Enter a model.'],
  ['', '', 'Enter a make.', 'Enter a model.'],
])(
  'does not change a model to make %j with model %j, and the field says why',
  async (typedMake, typedModel, makeWhy, modelWhy) => {
    stored = { models: [x5] };
    await openModel('BMW X5');
    button('Edit BMW X5').click();
    type(editMake(), typedMake);
    type(editModel(), typedModel);
    editSave().click();
    expect(status()).toBe('Not saved.');
    expect(byId('edit-make-why').textContent).toBe(makeWhy);
    expect(byId('edit-model-why').textContent).toBe(modelWhy);
    expect(editMake().getAttribute('aria-invalid')).toBe(String(makeWhy !== ''));
    expect(editModel().getAttribute('aria-invalid')).toBe(String(modelWhy !== ''));
    expect(document.activeElement).toBe(makeWhy ? editMake() : editModel());
    expect(sendMessage).not.toHaveBeenCalled();

    cancelEditing().click();
    button('Edit BMW X5').click();
    expect(byId('edit-make-why').textContent).toBe('');
    expect(byId('edit-model-why').textContent).toBe('');
  },
);

test('keeps what is typed while an edit is being saved, in its own model', async () => {
  let answer: () => void = () => {};
  sendMessage.mockImplementation(
    (message: unknown) => new Promise((done) => (answer = () => done(worker(message)))),
  );
  stored = { models: [x5, a4] };
  await openModel('BMW X5');
  button('Edit BMW X5').click();
  type(editModel(), 'X3');
  editSave().click();
  type(editModel(), 'X4');
  // A second press does nothing while the first is being saved.
  editSave().click();
  savedButton('Audi A4').click();
  answer();
  await says('Saved.');
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(opened()).toEqual(['Audi A4']);
  expect(shown(editForm())).toBe(false);
  expect(drafts()).toEqual({ 'edit-model:one': 'X4' });

  savedButton('BMW X3').click();
  expect(editModel().value).toBe('X4');
});

test('takes no eleventh model, and says so', async () => {
  stored = { models: ten.slice(1), seenModels: [{ make: 'BMW', model: 'X0' }, ...seen] };
  await openSetup();
  expect(search().disabled).toBe(false);
  offer('BMW X0').click();
  await says('Added BMW X0.');
  expect(search().disabled).toBe(true);
  expect(offered()).toEqual([]);
  expect(byId('models-full').hidden).toBe(false);
  expect(byId('models-full').textContent).toBe(
    'You follow 10 models. No more can be added until you remove one.',
  );
  expect(search().getAttribute('aria-describedby')).toBe('models-full');
  expect(document.activeElement).toBe(savedButton('BMW X0'));
});

test('still edits a model when there are 10, and takes another once one is gone', async () => {
  stored = { models: ten };
  await openModel('BMW X3');
  expect(form().hidden).toBe(true);
  expect(typeInstead().disabled).toBe(true);

  button('Edit BMW X3').click();
  expect(shown(editForm())).toBe(true);
  expect(document.activeElement).toBe(editMake());
  cancelEditing().click();
  expect(shown(editForm())).toBe(false);
  expect(document.activeElement).toBe(button('Edit BMW X3'));

  button('Remove BMW X3').click();
  button('Remove BMW X3').click();
  await says('Removed BMW X3.');
  expect(typeInstead().disabled).toBe(false);
  expect(form().hidden).toBe(false);
  expect(byId('models-full').hidden).toBe(true);
});

const seen = [
  { make: 'BMW', model: 'X5' },
  { make: 'BMW', model: '3 Series' },
  { make: 'Audi', model: 'A4' },
  { make: 'bmw', model: 'x5' },
  { make: 'Ford' },
  'Mini',
  null,
];

test('offers the models that were seen on cards, newest first, each a button', async () => {
  stored = { seenModels: seen };
  await openSetup();
  expect(offered()).toEqual(['BMW X5', 'BMW 3 Series', 'Audi A4']);
  expect(offers().map((each) => each.getAttribute('aria-label'))).toEqual([
    'Add BMW X5',
    'Add BMW 3 Series',
    'Add Audi A4',
  ]);
  expect(offers().map((each) => each.type)).toEqual(['button', 'button', 'button']);
  expect(search().disabled).toBe(false);
  expect(noMatch()).toBe('');
  expect(byId('no-models').hidden).toBe(false);
});

test('offers those with each typed word in the make or the model, ignoring case', async () => {
  stored = { seenModels: seen };
  await openSetup();
  type(search(), ' AUDI ');
  expect(offered()).toEqual(['Audi A4']);
  type(search(), 'ser bm');
  expect(offered()).toEqual(['BMW 3 Series']);
  type(search(), 'bmw a4');
  expect(offered()).toEqual([]);
  expect(noMatch()).toBe('No model seen on Sytner matches.');
  type(search(), '');
  expect(offered()).toEqual(['BMW X5', 'BMW 3 Series', 'Audi A4']);
  expect(noMatch()).toBe('');

  stored = { ...stored, models: [a4] };
  changed({ models: {} }, 'local');
  await vi.waitFor(() => expect(saved()).toEqual(['Audi A4']));
  expect(offered()).toEqual(['BMW X5', 'BMW 3 Series']);
});

test('offers 8 at most, the newest, and none that is saved already', async () => {
  const many = Array.from({ length: 12 }, (_, n) => ({ make: 'BMW', model: `M${n}` }));
  stored = { seenModels: many, models: [{ ...x5, make: 'bmw', model: 'm1' }] };
  await openSetup();
  expect(offered()).toEqual([0, 2, 3, 4, 5, 6, 7, 8].map((n) => `BMW M${n}`));
  type(search(), 'm1');
  expect(offered()).toEqual(['BMW M10', 'BMW M11']);
});

test('takes a make and model that no card had', async () => {
  stored = { seenModels: seen };
  await openSetup();
  typeInstead().click();
  add('Tesla', 'Model 3');
  await says('Added Tesla Model 3.');
  expect(saved()).toEqual(['Tesla Model 3']);
  expect(opened()).toEqual(['Tesla Model 3']);
  expect(document.activeElement).toBe(savedButton('Tesla Model 3'));
  // The part was opened for this one, and closes with it saved.
  expect(form().hidden).toBe(true);
});

test('opens the typed fields by their button alone, when models have been seen', async () => {
  stored = { seenModels: seen };
  await openSetup();
  expect(form().hidden).toBe(true);
  expect(typeInstead().getAttribute('aria-expanded')).toBe('false');
  expect(typeInstead().getAttribute('aria-controls')).toBe('model-form');
  expect(noneSeen().hidden).toBe(true);

  typeInstead().click();
  expect(form().hidden).toBe(false);
  expect(typeInstead().getAttribute('aria-expanded')).toBe('true');
  typeInstead().click();
  expect(form().hidden).toBe(true);
});

test('brings half-typed text back with the part open', async () => {
  stored = { seenModels: seen };
  await openSetup();
  typeInstead().click();
  type(make(), 'Tes');
  expect(drafts()).toEqual({ make: 'Tes' });

  await openSetup();
  expect(form().hidden).toBe(false);
  expect(make().value).toBe('Tes');
  expect(model().value).toBe('');

  // A field that is emptied again keeps nothing.
  type(make(), '');
  expect(drafts()).toEqual({});
  await openSetup();
  expect(form().hidden).toBe(true);
});

test.each([
  ['nothing seen, and stays open', [], false],
  ['models seen, and closes', [{ make: 'BMW', model: 'X5' }], true],
])('clears what was typed when it is cancelled, with %s', async (_, seenModels, closes) => {
  stored = { seenModels };
  await openSetup();
  if (closes) typeInstead().click();
  add('Tesla', '');
  type(model(), 'Mo');
  cancelTyping().click();
  expect(make().value).toBe('');
  expect(model().value).toBe('');
  expect(byId('model-why').textContent).toBe('');
  expect(model().getAttribute('aria-invalid')).toBe('false');
  expect(status()).toBe('');
  expect(drafts()).toEqual({});
  expect(form().hidden).toBe(closes);
  expect(document.activeElement).toBe(typeInstead());
  expect(sendMessage).not.toHaveBeenCalled();
});

test('does not close the typed fields when a model is seen while they are open', async () => {
  await openSetup();
  stored = { seenModels: seen };
  changed({ seenModels: {} }, 'local');
  await vi.waitFor(() => expect(offered()).toHaveLength(3));
  expect(form().hidden).toBe(false);
  expect(noneSeen().hidden).toBe(true);
});

test('keeps what is typed in the fields while a model is being saved', async () => {
  let answer: (answered: unknown) => void = () => {};
  sendMessage.mockImplementation(() => new Promise((done) => (answer = done)));
  await openSetup();
  add('BMW', 'X5');
  type(model(), 'X3');
  // A second press does nothing while the first is being saved.
  submit().click();
  answer({ ok: true, value: null });
  await vi.waitFor(() => expect(status()).toBe('Added BMW X5.'));
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(make().value).toBe('');
  expect(model().value).toBe('X3');
  expect(drafts()).toEqual({ model: 'X3' });
  expect(form().hidden).toBe(false);
});

test('has no fields for an eleventh model, and keeps what was typed for later', async () => {
  kept = { setup: { drafts: { make: 'Tesla' } } };
  stored = { models: ten };
  await openSetup();
  expect(form().hidden).toBe(true);
  expect(typeInstead().disabled).toBe(true);
  expect(typeInstead().getAttribute('aria-expanded')).toBe('false');
  expect(noneSeen().hidden).toBe(true);

  stored = { models: ten.slice(1) };
  changed({ models: {} }, 'local');
  await vi.waitFor(() => expect(form().hidden).toBe(false));
  expect(typeInstead().disabled).toBe(false);
  expect(make().value).toBe('Tesla');
});

test('follows changes in storage, keeping what is typed and where the focus is', async () => {
  stored = { models: [x5] };
  await openSetup();
  type(search(), 'a');
  savedButton('BMW X5').focus();

  stored = { models: [x5, a4], seenModels: [{ make: 'Mazda', model: 'MX-5' }] };
  changed({ models: {}, seenModels: {} }, 'local');
  await vi.waitFor(() => expect(saved()).toEqual(['BMW X5', 'Audi A4']));
  expect(offered()).toEqual(['Mazda MX-5']);
  expect(search().value).toBe('a');
  expect(document.activeElement).toBe(savedButton('BMW X5'));

  savedButton('BMW X5').click();
  button('Edit BMW X5').click();
  type(editModel(), 'X3');
  editModel().focus();
  stored = { ...stored, seenModels: [] };
  changed({ seenModels: {} }, 'local');
  await vi.waitFor(() => expect(offered()).toEqual([]));
  expect(editModel().value).toBe('X3');
  expect(document.activeElement).toBe(editModel());
});

test('drops a half-typed edit when its model goes elsewhere, and puts it in no other', async () => {
  stored = { models: [x5, a4] };
  await openModel('BMW X5');
  button('Edit BMW X5').click();
  type(editModel(), 'X3');

  stored = { models: [a4] };
  changed({ models: {} }, 'local');
  await vi.waitFor(() => expect(saved()).toEqual(['Audi A4']));
  expect(shown(editForm())).toBe(false);
  expect(drafts()).toEqual({});
  expect(model().value).toBe('');

  savedButton('Audi A4').click();
  expect(shown(editForm())).toBe(false);
  button('Edit Audi A4').click();
  expect(editModel().value).toBe('A4');
});

test('no longer says what it did once something is typed', async () => {
  await openSetup();
  add('BMW', 'X5');
  await says('Added BMW X5.');
  type(make(), 'A');
  expect(status()).toBe('');
});

test('shows a name from storage as text', async () => {
  stored = { models: [{ ...x5, make: '<img src=x>' }] };
  await openModel('<img src=x> X5');
  expect(saved()).toEqual(['<img src=x> X5']);
  button('Remove <img src=x> X5').click();
  expect(questions()).toEqual(['Remove <img src=x> X5? Its cars are removed too.']);
  expect(byId('models').querySelector('img')).toBeNull();
});

test('says so when the saved models can not be read, and takes no change', async () => {
  get.mockRejectedValue(new Error('broken'));
  await openSetup();
  expect(status()).toBe("Your models couldn't be read. Close this and open it again.");
  expect(make().disabled).toBe(true);
  expect(model().disabled).toBe(true);
  expect(submit().disabled).toBe(true);
  expect(typeInstead().disabled).toBe(true);
  expect(form().hidden).toBe(true);
  expect(byId('no-models').hidden).toBe(true);
});

test('keeps one saved model open at a time, and its must-haves are in it', async () => {
  stored = { models: [x5, a4] };
  await openSetup();
  expect(opened()).toEqual([]);

  savedButton('BMW X5').click();
  expect(opened()).toEqual(['BMW X5']);
  const panel = () =>
    byId(
      byId('models').querySelector(':scope > li > [aria-controls]')!.getAttribute('aria-controls')!,
    ).querySelector('#open-must-haves')!;
  expect(panel().textContent).toBe('No must-haves yet.');

  savedButton('Audi A4').click();
  expect(opened()).toEqual(['Audi A4']);
  expect(byId('models').querySelectorAll(':scope > li > [aria-controls]')).toHaveLength(1);
  expect([...panel().querySelectorAll('li > span')].map((each) => each.textContent)).toEqual([
    'Tow bar',
  ]);
  expect(document.activeElement).toBe(savedButton('Audi A4'));

  savedButton('Audi A4').click();
  expect(opened()).toEqual([]);
});

test('brings the open model and the text in the field back', async () => {
  stored = { models: [x5, a4], seenModels: seen };
  await openSetup();
  savedButton('Audi A4').click();
  type(search(), '3 ser');
  expect(parsePopupView(kept).setup).toEqual({
    openModelId: 'two',
    drafts: { 'model-search': '3 ser' },
  });

  await openSetup();
  expect(opened()).toEqual(['Audi A4']);
  expect(search().value).toBe('3 ser');
  expect(offered()).toEqual(['BMW 3 Series']);

  offer('BMW 3 Series').click();
  await says('Added BMW 3 Series.');
  expect(search().value).toBe('');
  expect(parsePopupView(kept).setup).toEqual({ openModelId: addedIds()[0], drafts: {} });
});

test('leaves out, without a message, an open model that has gone', async () => {
  kept = { setup: { openModelId: 'gone' } };
  stored = { models: [x5] };
  await openSetup();
  expect(opened()).toEqual([]);
  expect(status()).toBe('');
});

test.each(failures)('keeps the field and the offer when the worker %s', async (_, fail) => {
  stored = { seenModels: seen };
  fail();
  await openSetup();
  type(search(), 'x5');
  offer('BMW X5').click();
  await says(failed);
  expect(search().value).toBe('x5');
  expect(offered()).toEqual(['BMW X5']);
  expect(saved()).toEqual([]);
  expect(parsePopupView(kept).setup).toEqual({
    openModelId: null,
    drafts: { 'model-search': 'x5' },
  });

  // It can be pressed again.
  offer('BMW X5').click();
  await vi.waitFor(() => expect(sendMessage).toHaveBeenCalledTimes(2));
});

test("shows a seen model's name as text in the popup", async () => {
  stored = { seenModels: [{ make: '<img src=x>', model: 'X5' }] };
  await openSetup();
  expect(offered()).toEqual(['<img src=x> X5']);
  expect(byId('seen-models').querySelector('img')).toBeNull();
});

test('says so in the popup when the models can not be read, and takes no change', async () => {
  get.mockRejectedValue(new Error('broken'));
  await openSetup();
  expect(status()).toBe("Your models couldn't be read. Close this and open it again.");
  expect(search().disabled).toBe(true);
  expect(offered()).toEqual([]);
});
