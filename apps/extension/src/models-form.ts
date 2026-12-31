import { asWords, modelLimits, type SavedModel } from '@pick-of-the-lot/shared';
import { find, say, send } from './page.ts';
import { readModels, type SeenModel } from './stored.ts';

const couldNotSave = "Couldn't save. Nothing was changed.";

const nameOf = ({ make, model }: SavedModel) => `${make} ${model}`;

/** Each different one once, ignoring case, as it was first written. */
function distinct(texts: string[]): string[] {
  const found = new Map<string, string>();
  for (const text of texts) if (!found.has(asWords(text))) found.set(asWords(text), text);
  return [...found.values()];
}

/** Fills in the Models part of the settings page, and adds, changes and removes what is asked for. */
export async function setUp(page: Document): Promise<void> {
  const list = find<HTMLUListElement>(page, '#models');
  const status = find(page, '#models-status');
  const none = find<HTMLElement>(page, '#no-models');
  const full = find<HTMLElement>(page, '#models-full');
  const form = find<HTMLFormElement>(page, '#model-form');
  const heading = find(page, '#model-form-heading');
  const make = find<HTMLInputElement>(page, '#make');
  const model = find<HTMLInputElement>(page, '#model');
  const saveButton = find<HTMLButtonElement>(page, '#model-save');
  const cancelButton = find<HTMLButtonElement>(page, '#model-cancel');

  let models: SavedModel[] = [];
  let seen: SeenModel[] = [];
  /** The id of the model in the form. None: the form adds one. */
  let editing: string | undefined;
  /** The id of the model that the page asks about removing. */
  let removing: string | undefined;
  /** The new model's id stays until it's saved, so that a second try can't add it twice. */
  let newId = crypto.randomUUID() as string;
  let busy = false;

  function element<Tag extends keyof HTMLElementTagNameMap>(tag: Tag, text = '') {
    const made = page.createElement(tag);
    made.textContent = text;
    return made;
  }

  function action(name: string, text: string, label?: string): HTMLButtonElement {
    const button = element('button', text);
    button.type = 'button';
    button.dataset.action = name;
    if (label) button.setAttribute('aria-label', label);
    return button;
  }

  function item(saved: SavedModel): HTMLLIElement {
    const row = element('li');
    row.dataset.id = saved.id;
    const name = nameOf(saved);
    if (saved.id !== removing) {
      row.append(
        element('span', name),
        action('edit', 'Edit', `Edit ${name}`),
        action('remove', 'Remove', `Remove ${name}`),
      );
      return row;
    }
    const group = element('div');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-labelledby', 'remove-question');
    const question = element('p', `Remove ${name}? Its cars are removed too.`);
    question.id = 'remove-question';
    const keep = action('keep', 'Cancel');
    keep.setAttribute('aria-describedby', 'remove-question');
    group.append(question, action('confirm', `Remove ${name}`), keep);
    row.append(group);
    return row;
  }

  /** The button in a model's row, if the list has it. */
  function buttonOf(id: string | undefined, name: string | undefined) {
    const row = [...list.querySelectorAll('li')].find((each) => each.dataset.id === id);
    return row?.querySelector<HTMLButtonElement>(`[data-action="${name}"]`);
  }

  function suggest(): void {
    const typed = asWords(make.value);
    const options = (id: string, values: string[]) =>
      find(page, id).replaceChildren(
        ...distinct(values).map((value) => {
          const option = element('option');
          option.value = value;
          return option;
        }),
      );
    options(
      '#makes',
      seen.map((one) => one.make),
    );
    options(
      '#model-names',
      seen.filter((one) => !typed || asWords(one.make) === typed).map((one) => one.model),
    );
  }

  function show(): void {
    // The list is made again, so the focus goes back to the same button.
    const focused = list.contains(page.activeElement) ? (page.activeElement as HTMLElement) : null;
    const focusedId = focused?.closest('li')?.dataset.id;
    list.replaceChildren(...models.map(item));
    if (focused) buttonOf(focusedId, focused.dataset.action)?.focus();

    const old = models.find((saved) => saved.id === editing);
    none.hidden = models.length > 0;
    full.hidden = models.length < modelLimits.models;
    full.textContent = `You follow ${models.length} models. No more can be added until you remove one.`;
    form.hidden = !full.hidden && !old;
    heading.textContent = old ? `Edit ${nameOf(old)}` : 'Add a model';
    saveButton.textContent = old ? 'Save changes' : 'Add model';
    cancelButton.hidden = !old;
    suggest();
  }

  /** Empties the form, which then adds a model. */
  function reset(): void {
    // A question about the model that was in the form closes, so that its row has its Edit button to go to.
    if (removing === editing) removing = undefined;
    editing = undefined;
    make.value = '';
    model.value = '';
    say(make, '');
    say(model, '');
  }

  /** Reads what is stored, and shows it. False: it can't be read, and the page says so. */
  async function refresh(): Promise<boolean> {
    try {
      ({ models, seen } = await readModels());
    } catch {
      status.textContent = "Your models couldn't be read. Reload this page to try again.";
      return false;
    }
    // Gone, such as removed in another tab. What is typed stays, to be added again.
    if (!models.some((saved) => saved.id === editing)) editing = undefined;
    if (!models.some((saved) => saved.id === removing)) removing = undefined;
    show();
    return true;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    status.textContent = '';
    const typed = { make: make.value.trim(), model: model.value.trim() };
    say(make, typed.make ? '' : 'Enter a make.');
    say(model, typed.model ? '' : 'Enter a model.');
    if (!typed.make || !typed.model) {
      (typed.make ? model : make).focus();
      status.textContent = 'Not saved.';
      return;
    }
    const old = models.find((saved) => saved.id === editing);
    const id = old?.id ?? newId;
    busy = true;
    const saved = await send({
      type: 'save-model',
      model: { id, ...typed, mustHaves: old?.mustHaves ?? [] },
    });
    busy = false;
    if (!saved) {
      status.textContent = couldNotSave;
      return;
    }
    if (!old) newId = crypto.randomUUID();
    reset();
    if (!(await refresh())) return;
    status.textContent = old ? 'Saved.' : `Added ${typed.make} ${typed.model}.`;
    // To the model that was changed, or to the next one to add, or with no room for one to what was added.
    if (old || form.hidden) buttonOf(id, 'edit')?.focus();
    else make.focus();
  });

  list.addEventListener('click', async (event) => {
    const button = (event.target as Element).closest('button');
    const id = button?.closest('li')?.dataset.id;
    const saved = models.find((each) => each.id === id);
    if (busy || !button || !saved) return;
    status.textContent = '';
    switch (button.dataset.action) {
      case 'edit':
        reset();
        removing = undefined;
        editing = saved.id;
        make.value = saved.make;
        model.value = saved.model;
        show();
        make.focus();
        break;
      case 'remove':
        removing = saved.id;
        show();
        buttonOf(saved.id, 'keep')?.focus();
        break;
      case 'keep':
        removing = undefined;
        show();
        buttonOf(saved.id, 'remove')?.focus();
        break;
      case 'confirm': {
        const at = models.indexOf(saved);
        const wasEdited = editing === saved.id;
        busy = true;
        const removed = await send({ type: 'remove-model', id: saved.id });
        busy = false;
        if (!removed) {
          status.textContent = couldNotSave;
          return;
        }
        removing = undefined;
        if (wasEdited) reset();
        if (!(await refresh())) return;
        status.textContent = `Removed ${nameOf(saved)}.`;
        // To the model that took its place, or the one before, or with none left to the form.
        const near = models[at] ?? models[at - 1];
        if (near) buttonOf(near.id, 'edit')?.focus();
        else make.focus();
      }
    }
  });

  cancelButton.addEventListener('click', () => {
    if (busy) return;
    const id = editing;
    reset();
    status.textContent = '';
    show();
    buttonOf(id, 'edit')?.focus();
  });

  // What the page said is no longer true of what is being typed.
  form.addEventListener('input', () => {
    status.textContent = '';
    suggest();
  });

  // Such as a change in another tab, or a model that is seen on a card.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.models || changes.seenModels)) void refresh();
  });

  if (await refresh()) saveButton.disabled = false;
  else make.disabled = model.disabled = true;
}
