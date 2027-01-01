import {
  differentLines,
  modelLimits,
  normalise,
  starterNames,
  starterWordings,
  type MustHave,
  type SavedModel,
} from '@pick-of-the-lot/shared';
import { nameOf } from './models-form.ts';
import { find, maker, say, send } from './page.ts';
import { isWording, readModels } from './stored.ts';

/** The most wordings besides the name, which is the first one. */
const mostOthers = modelLimits.wordings - 1;

/** What a name from the starter list fills in besides itself, one on each line. '' for any other name. */
function filledFor(name: string): string {
  const own = normalise(name);
  return (starterWordings(name.trim()) ?? [])
    .filter((wording) => normalise(wording) !== own)
    .join('\n');
}

/**
 * Fills in the Must-haves part of the settings page, for the model whose Must-haves button in the list of models is
 * pressed, and adds, changes and removes what is asked for.
 */
export async function setUp(page: Document): Promise<void> {
  const modelList = find<HTMLUListElement>(page, '#models');
  const section = find<HTMLElement>(page, '#must-haves');
  const heading = find<HTMLElement>(page, '#must-haves-heading');
  const list = find<HTMLUListElement>(page, '#must-have-list');
  const status = find(page, '#must-haves-status');
  const none = find<HTMLElement>(page, '#no-must-haves');
  const full = find<HTMLElement>(page, '#must-haves-full');
  const form = find<HTMLFormElement>(page, '#must-have-form');
  const formHeading = find(page, '#must-have-form-heading');
  const nameField = find<HTMLInputElement>(page, '#must-have-name');
  const wordingsField = find<HTMLTextAreaElement>(page, '#must-have-wordings');
  const saveButton = find<HTMLButtonElement>(page, '#must-have-save');
  const cancelButton = find<HTMLButtonElement>(page, '#must-have-cancel');
  const closeButton = find<HTMLButtonElement>(page, '#must-haves-close');
  const { element, action } = maker(page);

  let models: SavedModel[] = [];
  /** The id of the model whose must-haves are shown. None: the section is hidden. */
  let open: string | undefined;
  /** The name of the must-have in the form. None: the form adds one. */
  let editing: string | undefined;
  /** What a starter name last put in the wordings field. */
  let filled = '';
  let busy = false;

  const opened = () => models.find((saved) => saved.id === open);

  function item({ name, wordings }: MustHave): HTMLLIElement {
    const row = element('li');
    row.dataset.name = name;
    const all = element('ul');
    all.setAttribute('aria-label', `Wordings of ${name}`);
    all.append(...wordings.map((wording) => element('li', wording)));
    row.append(
      element('span', name),
      all,
      action('edit', 'Edit', `Edit ${name}`),
      action('remove', 'Remove', `Remove ${name}`),
    );
    return row;
  }

  /** The button in a must-have's row, if the list has it. */
  function buttonOf(name: string | undefined, does: string | undefined) {
    const row = [...list.querySelectorAll<HTMLLIElement>(':scope > li')].find(
      (each) => each.dataset.name === name,
    );
    return row?.querySelector<HTMLButtonElement>(`[data-action="${does}"]`);
  }

  function show(): void {
    const model = opened();
    section.hidden = !model;
    if (!model) return;
    // The list is made again, so the focus goes back to the same button.
    const focused = list.contains(page.activeElement) ? (page.activeElement as HTMLElement) : null;
    const focusedName = focused?.closest('li')?.dataset.name;
    list.replaceChildren(...model.mustHaves.map(item));
    if (focused) buttonOf(focusedName, focused.dataset.action)?.focus();

    const old = model.mustHaves.find((mustHave) => mustHave.name === editing);
    const count = model.mustHaves.length;
    const isFull = count >= modelLimits.mustHaves;
    heading.textContent = `Must-haves of ${nameOf(model)}`;
    none.hidden = count > 0;
    full.hidden = !isFull;
    full.textContent = isFull
      ? `${nameOf(model)} has ${count} must-haves. Remove one to add another.`
      : '';
    form.hidden = isFull && !old;
    formHeading.textContent = old ? `Edit ${old.name}` : 'Add a must-have';
    saveButton.textContent = old ? 'Save must-have' : 'Add must-have';
    cancelButton.hidden = !old;
  }

  /** Empties the form, which then adds a must-have. */
  function reset(): void {
    editing = undefined;
    nameField.value = '';
    wordingsField.value = '';
    filled = '';
    say(nameField, '');
    say(wordingsField, '');
  }

  /** Reads what is stored, and shows it. False: it can't be read, and the page says so. */
  async function refresh(): Promise<boolean> {
    try {
      ({ models } = await readModels());
    } catch {
      section.hidden = open === undefined;
      form.hidden = true;
      status.textContent = "Your must-haves couldn't be read. Reload this page to try again.";
      return false;
    }
    const model = opened();
    // Gone, such as a model that was removed.
    if (!model) {
      open = undefined;
      reset();
    } else if (!model.mustHaves.some((mustHave) => mustHave.name === editing)) {
      // What is typed stays, to be added again.
      editing = undefined;
    }
    show();
    return true;
  }

  /** Has the worker save the model with these must-haves. False: it didn't, and the page says so. */
  async function save(model: SavedModel, mustHaves: MustHave[]): Promise<boolean> {
    busy = true;
    const saved = await send({ type: 'save-model', model: { ...model, mustHaves } });
    busy = false;
    if (!saved) status.textContent = "Couldn't save. Nothing was changed.";
    return saved;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const model = opened();
    if (busy || !model) return;
    status.textContent = '';
    const old = model.mustHaves.find((mustHave) => mustHave.name === editing);
    const name = nameField.value.trim();
    const own = normalise(name);
    const others = differentLines(wordingsField.value.split('\n')).filter(
      (wording) => normalise(wording) !== own,
    );

    let nameWhy = '';
    if (!isWording(name)) nameWhy = 'Enter a name with a letter or a number.';
    else if (model.mustHaves.some((other) => other !== old && normalise(other.name) === own))
      nameWhy = `${nameOf(model)} already has this must-have.`;
    const wordingsWhy =
      others.length > mostOthers
        ? `Enter at most ${mostOthers} other wordings. With the name, that makes ${modelLimits.wordings}.`
        : '';
    say(nameField, nameWhy);
    say(wordingsField, wordingsWhy);
    if (nameWhy || wordingsWhy) {
      (nameWhy ? nameField : wordingsField).focus();
      status.textContent = 'Not saved.';
      return;
    }

    const typed = { name, wordings: [name, ...others] };
    const mustHaves = old
      ? model.mustHaves.map((other) => (other === old ? typed : other))
      : [...model.mustHaves, typed];
    if (!(await save(model, mustHaves))) return;
    reset();
    if (!(await refresh())) return;
    status.textContent = old ? 'Saved.' : `Added ${name}.`;
    // To what was changed, or to the next one to add, or with no room for one to what was added.
    if (old || form.hidden) buttonOf(name, 'edit')?.focus();
    else nameField.focus();
  });

  list.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest('button');
    const name = button?.closest('li')?.dataset.name;
    const model = opened();
    const at = model?.mustHaves.findIndex((mustHave) => mustHave.name === name) ?? -1;
    const mustHave = model?.mustHaves[at];
    if (busy || !button || !model || !mustHave) return;
    status.textContent = '';
    if (button.dataset.action === 'edit') {
      reset();
      editing = mustHave.name;
      nameField.value = mustHave.name;
      // The first wording is the name, which has its own field.
      wordingsField.value = mustHave.wordings.slice(1).join('\n');
      show();
      nameField.focus();
      return;
    }
    const wasEdited = editing === mustHave.name;
    const left = model.mustHaves.filter((other) => other !== mustHave);
    if (!(await save(model, left))) return;
    if (wasEdited) reset();
    if (!(await refresh())) return;
    status.textContent = `Removed ${mustHave.name}.`;
    // To the one that took its place, or the one before, or with none left to the form.
    const near = left[at] ?? left[at - 1];
    if (near) buttonOf(near.name, 'edit')?.focus();
    else nameField.focus();
  });

  modelList.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest('button[data-action="must-haves"]');
    const id = button?.closest('li')?.dataset.id;
    if (busy || !id) return;
    if (id !== open) {
      reset();
      status.textContent = '';
      open = id;
    }
    await refresh();
    heading.focus();
  });

  cancelButton.addEventListener('click', () => {
    if (busy) return;
    const name = editing;
    reset();
    status.textContent = '';
    show();
    buttonOf(name, 'edit')?.focus();
  });

  closeButton.addEventListener('click', () => {
    if (busy) return;
    const row = [...modelList.querySelectorAll('li')].find((each) => each.dataset.id === open);
    open = undefined;
    reset();
    status.textContent = '';
    show();
    row?.querySelector<HTMLButtonElement>('[data-action="must-haves"]')?.focus();
  });

  nameField.addEventListener('input', () => {
    // What the user has written is left alone.
    if (wordingsField.value !== '' && wordingsField.value !== filled) return;
    filled = filledFor(nameField.value);
    wordingsField.value = filled;
  });

  // What the page said is no longer true of what is being typed.
  form.addEventListener('input', () => {
    status.textContent = '';
  });

  // Such as a change in another tab, or to the model's name above.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.models) void refresh();
  });

  find(page, '#starter-names').replaceChildren(
    ...starterNames.map((name) => {
      const option = element('option');
      option.value = name;
      return option;
    }),
  );
  await refresh();
}
