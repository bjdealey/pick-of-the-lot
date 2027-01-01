import type { SavedModel } from '@pick-of-the-lot/shared';
import { find, maker, say, send } from './page.ts';
import { mustHavesPart, type MustHavesSaving } from './popup-must-haves.ts';

// What is in the open model of the popup's Setup: its must-haves, the fields that give it another make and
// model, and the question before it's removed. popup.html has it, and it's moved into the open model's row. The
// buttons of the usual must-haves, and the field for any other, are in popup-must-haves.ts.

const fields = ['make', 'model'] as const;

/** What is half typed is kept under the model's id, so that it never ends up in another model. */
const draftName = (field: (typeof fields)[number], id: string) => `edit-${field}:${id}`;

/** The names of what is half typed in the open model, each with the model's id. */
const draftOfAModel = /^(?:edit-make|edit-model|own-name):(.*)$/s;

/** What the Models part does for its open one. */
export interface ModelsPart extends MustHavesSaving {
  /** The saved model with this id, as it was last read. */
  byId(id: string): SavedModel | undefined;
  /** Does one change at a time, after the presses on must-haves before it. */
  alone(change: () => Promise<void>): Promise<void>;
  /** Whether a change is being made. */
  busy(): boolean;
  /** Where the model with this id is in the list. */
  placeOf(id: string): number;
  /** Shows that the model has gone, which was in that place. */
  removed(saved: SavedModel, at: number): Promise<void>;
}

export function openModelPart(page: Document, models: ModelsPart) {
  const { drafts, tell } = models;
  const panel = find<HTMLElement>(page, '#open-model');
  const mustHaves = find(page, '#open-must-haves');
  const actions = find<HTMLElement>(page, '#model-actions');
  const editButton = find<HTMLButtonElement>(page, '#edit-button');
  const removeButton = find<HTMLButtonElement>(page, '#remove-button');
  const ask = find<HTMLElement>(page, '#remove-ask');
  const question = find(page, '#remove-question');
  const yes = find<HTMLButtonElement>(page, '#remove-yes');
  const no = find<HTMLButtonElement>(page, '#remove-no');
  const form = find<HTMLFormElement>(page, '#edit-form');
  const make = find<HTMLInputElement>(page, '#edit-make');
  const model = find<HTMLInputElement>(page, '#edit-model');
  const cancelButton = find<HTMLButtonElement>(page, '#edit-cancel');
  const inputs = { make, model };
  const adding = mustHavesPart(page, models);

  /** The open model. */
  let shown: SavedModel | undefined;
  /** Whether its fields are open, and whether it's being asked about. Both end when another is opened. */
  let editing = false;
  let asking = false;

  const { element } = maker(page);

  const hasDraft = (id: string) =>
    fields.some((field) => drafts.get(draftName(field, id)) !== undefined);

  function dropDrafts(id: string): void {
    for (const field of fields) drafts.drop(draftName(field, id));
  }

  function mustHavesOf({ make, model, mustHaves }: SavedModel): HTMLElement {
    if (mustHaves.length === 0) return element('p', 'No must-haves yet.');
    const names = element('ul');
    names.setAttribute('aria-label', `Must-haves of ${make} ${model}`);
    names.append(...mustHaves.map(({ name }) => element('li', name)));
    return names;
  }

  /** Shows the buttons or the question, and the fields if they're open or hold something half typed. */
  function render(): void {
    if (!shown) return;
    if (hasDraft(shown.id)) editing = true;
    actions.hidden = asking;
    ask.hidden = !asking;
    editButton.hidden = editing;
    form.hidden = !editing;
    for (const field of fields) {
      const text = drafts.get(draftName(field, shown.id)) ?? shown[field];
      // Only when it differs, so that the cursor stays where it is.
      if (inputs[field].value !== text) inputs[field].value = text;
    }
  }

  /** Shows this model's, or hides it all when none is open. It must be in the page. */
  function show(saved: SavedModel | undefined): void {
    if (saved?.id !== shown?.id) {
      editing = asking = false;
      say(make, '');
      say(model, '');
    }
    shown = saved;
    panel.hidden = !saved;
    adding.show(saved);
    if (!saved) return;
    const name = `${saved.make} ${saved.model}`;
    mustHaves.replaceChildren(mustHavesOf(saved));
    editButton.setAttribute('aria-label', `Edit ${name}`);
    removeButton.setAttribute('aria-label', `Remove ${name}`);
    form.setAttribute('aria-label', `Edit ${name}`);
    question.textContent = `Remove ${name}? Its cars are removed too.`;
    yes.textContent = `Remove ${name}`;
    render();
  }

  /** Drops what is half typed for a model that isn't there any more. */
  function dropGone(saved: SavedModel[]): void {
    const ids = new Set(saved.map(({ id }) => id));
    for (const name of drafts.names()) {
      const id = draftOfAModel.exec(name)?.[1];
      if (id !== undefined && !ids.has(id)) drafts.drop(name);
    }
  }

  editButton.addEventListener('click', () => {
    if (models.busy()) return;
    tell('');
    editing = true;
    render();
    make.focus();
  });

  cancelButton.addEventListener('click', () => {
    if (!shown || models.busy()) return;
    dropDrafts(shown.id);
    editing = asking = false;
    say(make, '');
    say(model, '');
    tell('');
    render();
    editButton.focus();
  });

  for (const field of fields) {
    inputs[field].addEventListener('input', () => {
      if (!shown) return;
      tell('');
      const name = draftName(field, shown.id);
      const text = inputs[field].value;
      // What is saved is nothing half typed. While saving, what is saved is about to change.
      if (text === shown[field] && !models.busy()) drafts.drop(name);
      else drafts.keep(name, text);
    });
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const old = shown;
    if (!old || models.busy()) return;
    tell('');
    const typed = { make: make.value.trim(), model: model.value.trim() };
    say(make, typed.make ? '' : 'Enter a make.');
    say(model, typed.model ? '' : 'Enter a model.');
    if (!typed.make || !typed.model) {
      (typed.make ? model : make).focus();
      tell('Not saved.');
      return;
    }
    const sent = fields.map((field) => ({
      name: draftName(field, old.id),
      text: inputs[field].value,
    }));
    void models.alone(async () => {
      // The same id and must-haves, with those that were pressed before this.
      const now = models.byId(old.id) ?? old;
      if (!(await send({ type: 'save-model', model: { ...now, ...typed } }))) {
        tell("Couldn't save. Nothing was changed.");
        return;
      }
      // What was typed since then stays.
      for (const { name, text } of sent) if (drafts.get(name) === text) drafts.drop(name);
      // Another model may be open by now.
      if (shown?.id === old.id) editing = asking = false;
      if (!(await models.refresh())) return;
      tell('Saved.');
      if (shown?.id === old.id && form.hidden) editButton.focus();
    });
  });

  // Remove moves to where Edit was, so the second press of a double click on Edit lands on it. That press
  // doesn't ask, and doesn't take the focus out of the Make field.
  removeButton.addEventListener('mousedown', (event) => {
    if (event.detail > 1) event.preventDefault();
  });

  removeButton.addEventListener('click', (event) => {
    if (models.busy() || event.detail > 1) return;
    tell('');
    asking = true;
    render();
    no.focus();
  });

  no.addEventListener('click', () => {
    if (models.busy()) return;
    tell('');
    asking = false;
    render();
    removeButton.focus();
  });

  yes.addEventListener('click', (event) => {
    const old = shown;
    // The second press of a double click on Remove, which was where this is: that isn't a yes.
    if (!old || event.detail > 1) return;
    void models.alone(async () => {
      tell('');
      const at = models.placeOf(old.id);
      if (!(await send({ type: 'remove-model', id: old.id }))) {
        tell("Couldn't save. Nothing was changed.");
        return;
      }
      await models.removed(old, at);
    });
  });

  return { panel, show, dropGone };
}
