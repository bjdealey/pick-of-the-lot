import {
  differentLines,
  modelLimits,
  normalise,
  type MustHave,
  type SavedModel,
} from '@pick-of-the-lot/shared';
import { find, maker, say, send } from './page.ts';
import type { MustHavesSaving } from './popup-must-haves.ts';
import { isWording, readModels } from './stored.ts';

// The open model's must-haves in the popup's Setup. Each has a Wordings button, which opens its name and its
// wordings to be changed, and a Remove button. popup.html has the place for the list.

/** The most wordings besides the name, which is the first one. */
const mostOthers = modelLimits.wordings - 1;

const failed = "Couldn't save. Nothing was changed.";

const fields = ['name', 'wordings'] as const;
type Field = (typeof fields)[number];

/** What is half typed is kept under the model's id and the must-have's name. */
const draftName = (field: Field, id: string, name: string) => `must-have-${field}:${id}\n${name}`;

/** What a field shows of a must-have as it's saved. The first wording is the name, which has its own field. */
const savedText = ({ name, wordings }: MustHave, field: Field) =>
  field === 'name' ? name : wordings.slice(1).join('\n');

/** What became of a save: `gone`, the must-have isn't there; `taken`, another has the name. */
type Outcome = 'saved' | 'failed' | 'gone' | 'taken';

/** Saves the model with this in the place of the must-have of that name, on top of what is stored now. */
async function save(id: string, old: string, typed: MustHave): Promise<Outcome> {
  let saved: SavedModel | undefined;
  try {
    saved = (await readModels()).models.find((model) => model.id === id);
  } catch {
    return 'failed';
  }
  const mustHave = saved?.mustHaves.find(({ name }) => name === old);
  if (!saved || !mustHave) return 'gone';
  const own = normalise(typed.name);
  const renamed = own !== normalise(old);
  if (renamed && saved.mustHaves.some(({ name }) => normalise(name) === own)) return 'taken';
  const mustHaves = saved.mustHaves.map((other) => (other === mustHave ? typed : other));
  const sent = await send({ type: 'save-model', model: { ...saved, mustHaves } });
  return sent ? 'saved' : 'failed';
}

/** What the list needs of the part that adds must-haves and takes them away. */
export interface MustHaves {
  /** Whether a model has a must-have of a name, or is about to. */
  isPressed(saved: SavedModel, name: string): boolean;
  /** Takes the must-have of this name from the open model. */
  remove(name: string): void;
}

export function wordingsPart(
  page: Document,
  models: MustHavesSaving,
  { isPressed, remove }: MustHaves,
) {
  const { drafts } = models;
  const host = find(page, '#open-must-haves');
  const status = find(page, '#usual-status');
  const ownField = find<HTMLInputElement>(page, '#own-name');
  const { element } = maker(page);

  /** The open model. */
  let shown: SavedModel | undefined;
  /** The names of the must-haves whose wordings are open. */
  const opened = new Set<string>();
  /** A row for each must-have, by its name. A row stays, so that the cursor and the focus stay in it. */
  const rows = new Map<string, ReturnType<typeof rowOf>>();
  const list = element('ul');
  list.className = 'must-haves';
  const none = element('p', 'No must-haves yet.');
  let made = 0;

  const taken = (model: SavedModel) => `${model.make} ${model.model} already has this must-have.`;

  function quiet(): void {
    status.textContent = '';
    models.tell('');
  }

  /** Shows whether it's open, and what is saved or half typed. */
  function update(row: ReturnType<typeof rowOf>): void {
    if (!shown) return;
    const { mustHave, button, removeButton, form, inputs, title } = row;
    const { name, wordings } = mustHave;
    title.textContent = name;
    button.textContent = `Wordings (${wordings.length})`;
    button.setAttribute('aria-label', `Wordings (${wordings.length}) of ${name}`);
    removeButton.setAttribute('aria-label', `Remove ${name}`);
    form.setAttribute('aria-label', `Wordings of ${name}`);
    form.hidden = !opened.has(name);
    button.setAttribute('aria-expanded', String(!form.hidden));
    for (const field of fields) {
      const text = drafts.get(draftName(field, shown.id, name)) ?? savedText(mustHave, field);
      // Only when it differs, so that the cursor stays where it is.
      if (inputs[field].value !== text) inputs[field].value = text;
    }
  }

  function rowOf(first: MustHave) {
    const id = `wordings-${++made}`;
    const item = element('li');
    const title = element('span');
    const button = element('button');
    button.type = 'button';
    button.setAttribute('aria-controls', id);
    const removeButton = element('button', 'Remove');
    removeButton.type = 'button';
    removeButton.dataset.action = 'remove';

    const form = element('form');
    form.id = id;
    form.noValidate = true;

    const labelled = (control: HTMLElement, words: string) => {
      const label = element('label', words);
      label.htmlFor = control.id;
      const paragraph = element('p');
      paragraph.append(label, control);
      return paragraph;
    };
    const why = (control: HTMLElement) => {
      const paragraph = element('p');
      paragraph.id = `${control.id}-why`;
      paragraph.className = 'why';
      return paragraph;
    };

    const name = element('input');
    name.id = `${id}-name`;
    name.autocomplete = 'off';
    name.setAttribute('aria-describedby', `${name.id}-why`);
    const others = element('textarea');
    others.id = `${id}-others`;
    others.rows = 5;
    others.setAttribute('aria-describedby', `${id}-hint ${others.id}-why`);
    const hint = element(
      'p',
      'A listing may use any of these for the must-have. Its name always counts.',
    );
    hint.id = `${id}-hint`;

    const submit = element('button', 'Save must-have');
    submit.className = 'primary';
    const cancel = element('button', 'Cancel changes');
    cancel.type = 'button';
    const buttons = element('p');
    buttons.className = 'buttons';
    buttons.append(submit, cancel);
    // Never hidden while empty, so that a screen reader hears what is put in it.
    const said = element('p');
    said.setAttribute('role', 'status');

    form.append(
      labelled(name, 'Name'),
      why(name),
      labelled(others, `Other wordings, one on each line (up to ${mostOthers})`),
      hint,
      why(others),
      buttons,
      said,
    );
    item.append(title, button, removeButton, form);

    const inputs = { name, wordings: others };
    /** Takes away what was said of the fields. */
    function forget(): void {
      say(name, '');
      say(others, '');
      said.textContent = '';
    }

    const row = {
      item,
      title,
      button,
      removeButton,
      form,
      inputs,
      said,
      forget,
      mustHave: first,
      saving: false,
    };

    removeButton.addEventListener('click', (event) => {
      // The second press of a double click: the next row's button has come under the pointer.
      if (event.detail > 1) return;
      remove(row.mustHave.name);
    });

    button.addEventListener('click', () => {
      const { name: of } = row.mustHave;
      quiet();
      const open = !opened.delete(of);
      if (open) opened.add(of);
      update(row);
      if (open) name.focus();
    });

    for (const field of fields) {
      inputs[field].addEventListener('input', () => {
        if (!shown) return;
        // What the popup said is no longer true of what is being typed.
        quiet();
        said.textContent = '';
        const key = draftName(field, shown.id, row.mustHave.name);
        const text = inputs[field].value;
        // What is saved is nothing half typed. While saving, what is saved is about to change.
        if (text === savedText(row.mustHave, field) && !row.saving) drafts.drop(key);
        else drafts.keep(key, text);
      });
    }

    cancel.addEventListener('click', () => {
      if (!shown || row.saving) return;
      const { name: of } = row.mustHave;
      for (const field of fields) drafts.drop(draftName(field, shown.id, of));
      opened.delete(of);
      forget();
      quiet();
      update(row);
      button.focus();
    });

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      void submitted(row);
    });

    return row;
  }

  /** Saves what is in a must-have's fields, or says why it can't be. */
  async function submitted(row: ReturnType<typeof rowOf>): Promise<void> {
    const model = shown;
    if (!model || row.saving) return;
    const old = row.mustHave.name;
    const { name: nameField, wordings: othersField } = row.inputs;
    const name = nameField.value.trim();
    const own = normalise(name);
    const others = differentLines(othersField.value.split('\n')).filter(
      (wording) => normalise(wording) !== own,
    );
    row.forget();
    quiet();

    let nameWhy = '';
    if (!isWording(name)) nameWhy = 'Enter a name with a letter or a number.';
    else if (own !== normalise(old) && isPressed(model, name)) nameWhy = taken(model);
    const wordingsWhy =
      others.length > mostOthers
        ? `Enter at most ${mostOthers} other wordings. With the name, that makes ${modelLimits.wordings}.`
        : '';
    say(nameField, nameWhy);
    say(othersField, wordingsWhy);
    if (nameWhy || wordingsWhy) {
      row.said.textContent = 'Not saved.';
      (nameWhy ? nameField : othersField).focus();
      return;
    }

    const sent = fields.map((field) => ({ field, text: row.inputs[field].value }));
    const inForm = row.form.contains(page.activeElement);
    row.saving = true;
    await models.inTurn(async () => {
      const outcome = await save(model.id, old, { name, wordings: [name, ...others] });
      // Another model may be open by now, or none.
      const here = shown?.id === model.id;
      if (outcome === 'saved') {
        opened.delete(old);
        // A removed must-have of the new name may have left text, which mustn't come back in this one. The list
        // may already show it, if storage told of the save first, and the refresh below puts that right.
        if (name !== old) {
          for (const field of fields) drafts.drop(draftName(field, model.id, name));
          if (here) opened.delete(name);
        }
        // What was typed since then stays, under the name that the must-have has now.
        for (const { field, text } of sent) {
          const key = draftName(field, model.id, old);
          const typed = drafts.get(key);
          drafts.drop(key);
          if (typed === undefined || typed === text) continue;
          drafts.keep(draftName(field, model.id, name), typed);
          opened.add(name);
        }
        // The form is about to close, and the focus mustn't be in it then.
        if (here && row.form.contains(page.activeElement)) row.button.focus();
        if (!(await models.refresh()) || shown?.id !== model.id) return;
        status.textContent = 'Saved.';
        // A new name has a new row, so the focus has gone with the old one.
        const after = rows.get(name);
        const lost = page.activeElement === page.body || page.activeElement === row.button;
        if (inForm && after && lost) after.button.focus();
      } else if (outcome === 'gone') {
        if (!(await models.refresh())) return;
        if (here) status.textContent = `${old} was removed, so it wasn't saved.`;
      } else if (!here) models.tell(failed);
      else if (outcome === 'failed') row.said.textContent = failed;
      else {
        say(nameField, taken(model));
        row.said.textContent = 'Not saved.';
      }
    });
    row.saving = false;
  }

  /** Shows this model's must-haves, or forgets the last one's when none is open. */
  function show(saved: SavedModel | undefined): void {
    if (saved?.id !== shown?.id) {
      rows.clear();
      opened.clear();
      list.replaceChildren();
    }
    shown = saved;
    if (!saved) {
      host.replaceChildren();
      return;
    }
    const names = new Set(saved.mustHaves.map(({ name }) => name));
    // The place of the row that has the focus, when it's about to go.
    const lostAt = [...rows]
      .filter(([name, row]) => !names.has(name) && row.item.contains(page.activeElement))
      .map(([, row]) => [...list.children].indexOf(row.item))[0];
    for (const [name, row] of rows) {
      if (names.has(name)) continue;
      row.item.remove();
      rows.delete(name);
      opened.delete(name);
    }
    saved.mustHaves.forEach((mustHave, at) => {
      const { name } = mustHave;
      let row = rows.get(name);
      if (!row) {
        row = rowOf(mustHave);
        rows.set(name, row);
        // A part that is closed is opened when there is kept text in it.
        if (fields.some((field) => drafts.get(draftName(field, saved.id, name)) !== undefined))
          opened.add(name);
      }
      row.mustHave = mustHave;
      update(row);
      // Only when it's out of place: moving it would take the focus from it.
      if (list.children[at] !== row.item) list.insertBefore(row.item, list.children[at] ?? null);
    });
    list.setAttribute('aria-label', `Must-haves of ${saved.make} ${saved.model}`);
    const wanted = saved.mustHaves.length > 0 ? list : none;
    if (host.firstChild !== wanted) host.replaceChildren(wanted);
    if (lostAt === undefined) return;
    // To the one that took its place, which is itself under a new name, or the one before, or else the field.
    const near = saved.mustHaves[Math.min(lostAt, saved.mustHaves.length - 1)];
    if (near) focusOn(near.name);
    else ownField.focus();
  }

  /** Moves the focus to the must-have of this name, if the open model lists it. */
  function focusOn(name: string): void {
    rows.get(name)?.button.focus();
  }

  return { show, focusOn };
}
