import {
  normalise,
  starterNames,
  starterWordings,
  type MustHave,
  type SavedModel,
} from '@pick-of-the-lot/shared';
import { find, maker, send } from './page.ts';
import { readModels } from './stored.ts';

// The usual must-haves of the open model in the popup's Setup: a button for each, pressed or not. popup.html has
// the place for them. Presses are saved one after another, each on top of what the one before it saved.

const failed = "Couldn't save. Nothing was changed.";

/** What the buttons need of the Models part. */
export interface MustHavesSaving {
  /** Runs this after the changes before it. */
  inTurn(change: () => Promise<void>): Promise<void>;
  /** Reads what is stored, and shows it. False: it can't be read, and the popup says so. */
  refresh(): Promise<boolean>;
  /** Says it under the models. */
  tell(words: string): void;
}

const isNamed = (name: string) => (mustHave: MustHave) =>
  normalise(mustHave.name) === normalise(name);

const has = (saved: SavedModel, name: string) => saved.mustHaves.some(isNamed(name));

/** The must-have that a button adds: its name, which is the first wording, and its other wordings. */
function usual(name: string): MustHave {
  const others = (starterWordings(name) ?? []).filter(
    (wording) => normalise(wording) !== normalise(name),
  );
  return { name, wordings: [name, ...others] };
}

/** Saves the model with or without this must-have, on top of what is stored now. False: it couldn't. */
async function save(id: string, name: string, pressed: boolean): Promise<boolean> {
  let saved: SavedModel | undefined;
  try {
    saved = (await readModels()).models.find((model) => model.id === id);
  } catch {
    return false;
  }
  // Removed since the press, or already as it's to be.
  if (!saved || has(saved, name) === pressed) return true;
  const mustHaves = pressed
    ? [...saved.mustHaves, usual(name)]
    : saved.mustHaves.filter((mustHave) => !isNamed(name)(mustHave));
  return send({ type: 'save-model', model: { ...saved, mustHaves } });
}

export function mustHavesPart(page: Document, models: MustHavesSaving) {
  const group = find(page, '#usual');
  const status = find(page, '#usual-status');
  const { action } = maker(page);

  /** The open model. */
  let shown: SavedModel | undefined;
  /** The buttons whose presses aren't all saved: how each is to be, and how many presses are left. */
  const waiting = new Map<string, { pressed: boolean; presses: number }>();
  const keyOf = (id: string, name: string) => JSON.stringify([id, name]);
  /** The button that the last single click, or the first of a double click, was on. */
  let first: HTMLButtonElement | undefined;

  const isPressed = (saved: SavedModel, name: string) =>
    waiting.get(keyOf(saved.id, name))?.pressed ?? has(saved, name);

  const buttons = starterNames.map((name) => {
    const button = action('usual', name);
    button.addEventListener('click', (event) => {
      // The second press of a double click that began elsewhere, such as on what added the model.
      if (event.detail > 1 && first !== button) return;
      first = button;
      press(name);
    });
    return { name, button };
  });
  group.replaceChildren(...buttons.map(({ button }) => button));

  function render(): void {
    if (!shown) return;
    for (const { name, button } of buttons)
      button.setAttribute('aria-pressed', String(isPressed(shown, name)));
  }

  /** Shows the press at once, and saves it in its turn. The button goes back if it can't be saved. */
  function press(name: string): void {
    if (!shown) return;
    const { id } = shown;
    const key = keyOf(id, name);
    const pressed = !isPressed(shown, name);
    waiting.set(key, { pressed, presses: (waiting.get(key)?.presses ?? 0) + 1 });
    status.textContent = '';
    models.tell('');
    render();
    void models.inTurn(async () => {
      // What is stored is shown before the press stops waiting, so that the button doesn't flicker.
      if (await save(id, name, pressed)) await models.refresh();
      // Another model may be open by now, or none.
      else if (shown?.id === id) status.textContent = failed;
      else models.tell(failed);
      const left = waiting.get(key)!;
      left.presses -= 1;
      if (left.presses === 0) waiting.delete(key);
      render();
    });
  }

  /** Shows this model's, or forgets the last one when none is open. */
  function show(saved: SavedModel | undefined): void {
    if (saved?.id !== shown?.id) {
      first = undefined;
      status.textContent = '';
    }
    shown = saved;
    render();
  }

  return { show };
}
