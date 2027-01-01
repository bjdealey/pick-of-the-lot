import {
  modelLimits,
  normalise,
  starterNames,
  starterWordings,
  type MustHave,
  type SavedModel,
} from '@pick-of-the-lot/shared';
import { find, keepFocusInSight, maker, say, sayFailed, send } from './page.ts';
import type { Drafts } from './popup-view.ts';
import { isWording, readModels } from './stored.ts';

// What adds must-haves to the open model in the popup's Setup, and takes them away: a button for each usual one,
// pressed or not, and a field for any other, by its name. It also offers Undo after a removal. popup.html has the
// places for them. What is asked for is saved one after another, each on top of what the one before it saved.

const failed = "Couldn't save. Nothing was changed.";

/** What is half typed in the field is kept under the model's id, so that it never ends up in another model. */
const draftName = (id: string) => `own-name:${id}`;

/** What the buttons and the field need of the Models part. */
export interface MustHavesSaving {
  drafts: Drafts;
  /** Runs this after the changes before it. */
  inTurn(change: () => Promise<void>): Promise<void>;
  /** The saved models, as they were last read. */
  saved(): SavedModel[];
  /** Reads what is stored, and shows it. False: it can't be read, and the popup says so. */
  refresh(): Promise<boolean>;
  /** Says it under the models. */
  tell(words: string): void;
}

const isNamed = (name: string) => (mustHave: MustHave) =>
  normalise(mustHave.name) === normalise(name);

const has = (saved: SavedModel, name: string) => saved.mustHaves.some(isNamed(name));

/** The must-have that is added: its name, which is the first wording, and a usual one's other wordings. */
function named(name: string): MustHave {
  const others = (starterWordings(name) ?? []).filter(
    (wording) => normalise(wording) !== normalise(name),
  );
  return { name, wordings: [name, ...others] };
}

/** A removal that can be undone: what was taken from which model and where, and the saved models as it left them. */
interface Removal {
  id: string;
  mustHave: MustHave;
  at: number;
  left: string;
}

/** The same for saved models in which nothing was changed. */
const asLeft = (models: SavedModel[]) => JSON.stringify(models);

/**
 * Saves the model with or without this must-have, on top of what is stored now. With `back`, the one that was
 * removed goes back to where it was. Resolves to what was taken away, if anything, or to null: it couldn't.
 */
async function save(
  id: string,
  name: string,
  pressed: boolean,
  back?: Removal,
): Promise<{ taken?: Pick<Removal, 'mustHave' | 'at'> } | null> {
  let models: SavedModel[];
  try {
    ({ models } = await readModels());
  } catch {
    return null;
  }
  const saved = models.find((model) => model.id === id);
  // Removed since the press, already as it's to be, or changed since the removal that is to be undone.
  if (!saved || has(saved, name) === pressed || (back && asLeft(models) !== back.left)) return {};
  const at = saved.mustHaves.findIndex(isNamed(name));
  let mustHaves: MustHave[];
  if (!pressed) mustHaves = saved.mustHaves.filter((mustHave) => !isNamed(name)(mustHave));
  else if (back) {
    mustHaves = [...saved.mustHaves];
    mustHaves.splice(back.at, 0, back.mustHave);
  } else mustHaves = [...saved.mustHaves, named(name)];
  if (!(await send({ type: 'save-model', model: { ...saved, mustHaves } }))) return null;
  return pressed ? {} : { taken: { mustHave: saved.mustHaves[at]!, at } };
}

/** `focusOn` moves the focus to the open model's must-have of a name. */
export function mustHavesPart(
  page: Document,
  models: MustHavesSaving,
  focusOn: (name: string) => void,
) {
  const { drafts } = models;
  const group = find(page, '#usual');
  const status = find(page, '#usual-status');
  const full = find<HTMLElement>(page, '#own-full');
  const form = find<HTMLFormElement>(page, '#own-form');
  const field = find<HTMLInputElement>(page, '#own-name');
  const addButton = find<HTMLButtonElement>(page, '#own-add');
  const removed = find(page, '#must-have-removed');
  const undoButton = find<HTMLButtonElement>(page, '#undo-button');
  const { action } = maker(page);

  /** The open model. */
  let shown: SavedModel | undefined;
  /** What isn't all saved yet, by model and name: how it is to be, and how many changes of it are left. */
  const waiting = new Map<
    string,
    { id: string; name: string; pressed: boolean; changes: number }
  >();
  const keyOf = (id: string, name: string) => JSON.stringify([id, normalise(name)]);
  /** The names that the field is saving, so that a second try of one does nothing. */
  const adding = new Set<string>();
  /** The button that the last single click, or the first of a double click, was on. */
  let first: HTMLButtonElement | undefined;
  /** What can be undone, until the next change. It's held here alone, so it's gone when the popup closes. */
  let removal: Removal | undefined;
  /** Whether it's being undone. */
  let undoing = false;

  /** Whether the model has it, or is about to. */
  const isPressed = (saved: SavedModel, name: string) =>
    waiting.get(keyOf(saved.id, name))?.pressed ?? has(saved, name);

  /** How many the model has, with what is still to be saved. */
  function countOf(saved: SavedModel): number {
    let count = saved.mustHaves.length;
    for (const { id, name, pressed } of waiting.values())
      if (id === saved.id && has(saved, name) !== pressed) count += pressed ? 1 : -1;
    return count;
  }

  const buttons = starterNames.map((name) => {
    const button = action('usual', name);
    button.addEventListener('click', (event) => {
      // The second press of a double click that began elsewhere, such as on what added the model.
      if (event.detail > 1 && first !== button) return;
      first = button;
      if (shown) void change(shown, name, !isPressed(shown, name));
    });
    return { name, button };
  });
  group.replaceChildren(...buttons.map(({ button }) => button));

  /** Shows what is pressed, whether there's room for more, and what is half typed. */
  function render(): void {
    if (!shown) return;
    const count = countOf(shown);
    const isFull = count >= modelLimits.mustHaves;
    for (const { name, button } of buttons) {
      const pressed = isPressed(shown, name);
      button.setAttribute('aria-pressed', String(pressed));
      // A pressed one can still be pressed, which removes it.
      button.disabled = isFull && !pressed;
    }
    field.disabled = addButton.disabled = isFull;
    full.hidden = !isFull;
    full.textContent = isFull
      ? `${shown.make} ${shown.model} has ${count} must-haves. Remove one to add another.`
      : '';
    const text = drafts.get(draftName(shown.id)) ?? '';
    // Only when it differs, so that the cursor stays where it is.
    if (field.value !== text) field.value = text;

    const offered = removal?.id === shown.id ? removal : undefined;
    const words = offered ? `Removed ${offered.mustHave.name}.` : '';
    // Only when it differs, so that a screen reader doesn't hear it again.
    if (removed.textContent !== words) removed.textContent = words;
    // The button is about to go, and the focus mustn't go with it.
    if (!offered && page.activeElement === undoButton) (field.disabled ? full : field).focus();
    undoButton.hidden = !offered;
  }

  /**
   * Shows the change at once, and saves it in its turn. It goes back if it can't be saved. `saved` is told as
   * soon as it is. `back` is the removal that this undoes. Resolves to whether what was saved is shown.
   */
  async function change(
    model: SavedModel,
    name: string,
    pressed: boolean,
    { saved = () => {}, back }: { saved?: () => void; back?: Removal } = {},
  ): Promise<boolean> {
    const { id } = model;
    const key = keyOf(id, name);
    const changes = (waiting.get(key)?.changes ?? 0) + 1;
    waiting.set(key, { id, name, pressed, changes });
    status.textContent = '';
    models.tell('');
    render();
    let done = false;
    await models.inTurn(async () => {
      const outcome = await save(id, name, pressed, back);
      if (outcome) {
        saved();
        // What is stored is shown before this stops waiting, so that a button doesn't flicker.
        done = await models.refresh();
        if (done && outcome.taken) removal = { id, ...outcome.taken, left: asLeft(models.saved()) };
      }
      // Another model may be open by now, or none.
      else if (shown?.id === id) sayFailed(status, failed);
      else models.tell(failed);
      const left = waiting.get(key)!;
      left.changes -= 1;
      if (left.changes === 0) waiting.delete(key);
      render();
      // Once all is shown as it's to stay.
      if (!outcome && shown?.id === id) keepFocusInSight(page);
    });
    return done;
  }

  /** Puts back what was removed last, in its place. */
  async function undo(): Promise<void> {
    const model = shown;
    const back = removal;
    if (!model || !back || undoing) return;
    undoing = true;
    const done = await change(model, back.mustHave.name, true, { back });
    undoing = false;
    // It couldn't be saved: the offer stays, to be taken again.
    if (!done) return;
    if (removal === back) removal = undefined;
    // The focus goes to what is back, unless it has been taken elsewhere.
    const lost = page.activeElement === page.body || page.activeElement === undoButton;
    if (lost && shown?.id === back.id) focusOn(back.mustHave.name);
    render();
  }

  undoButton.addEventListener('click', (event) => {
    // The second press of a double click, as on Remove: Undo may have come under the pointer.
    if (event.detail > 1) return;
    void undo();
  });

  field.addEventListener('input', () => {
    if (!shown) return;
    // What the popup said is no longer true of what is being typed.
    status.textContent = '';
    models.tell('');
    if (field.value) drafts.keep(draftName(shown.id), field.value);
    else drafts.drop(draftName(shown.id));
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const model = shown;
    if (!model) return;
    const typed = field.value;
    const name = typed.trim();
    const key = keyOf(model.id, name);
    if (adding.has(key)) return;
    let why = '';
    if (!isWording(name)) why = 'Enter a name with a letter or a number.';
    else if (isPressed(model, name))
      why = `${model.make} ${model.model} already has this must-have.`;
    say(field, why);
    if (why) {
      models.tell('');
      status.textContent = 'Not saved.';
      field.focus();
      return;
    }
    const inForm = form.contains(page.activeElement);
    adding.add(key);
    const done = await change(model, name, true, {
      saved: () => {
        // What was typed since then stays.
        if (drafts.get(draftName(model.id)) === typed) drafts.drop(draftName(model.id));
      },
    });
    adding.delete(key);
    if (shown?.id !== model.id) return;
    if (done) status.textContent = `Added ${name}.`;
    // With no room left the field is disabled, so the focus goes to why, unless it has been taken elsewhere.
    if (inForm && (page.activeElement === page.body || form.contains(page.activeElement)))
      (field.disabled ? full : field).focus();
  });

  /** Shows this model's, or forgets the last one when none is open. */
  function show(saved: SavedModel | undefined): void {
    if (saved?.id !== shown?.id) {
      first = undefined;
      status.textContent = '';
      say(field, '');
    }
    // A change to what is saved ends the offer, wherever it was made. An undo ends it itself.
    if (removal && !undoing && asLeft(models.saved()) !== removal.left) removal = undefined;
    shown = saved;
    render();
  }

  /** Takes the must-have of this name from the open model. */
  function remove(name: string): void {
    if (shown && isPressed(shown, name)) void change(shown, name, false);
  }

  return { show, isPressed, remove };
}
