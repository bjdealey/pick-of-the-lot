import { asWords, modelLimits, type SavedModel } from '@pick-of-the-lot/shared';
import { find, maker, say, send } from './page.ts';
import type { OpenedPopup } from './popup-view.ts';
import { readModels, type SeenModel } from './stored.ts';

// The Models part of the popup's Setup: the saved models, of which one can be open, a field that finds those
// that were seen on Sytner, and fields for any other. Pressing a seen one saves it.

const mostOffered = 8;

const nameOf = ({ make, model }: SeenModel) => `${make} ${model}`;

/** The same for two that differ only in case and spacing. */
const keyOf = ({ make, model }: SeenModel) => JSON.stringify([asWords(make), asWords(model)]);

/**
 * The seen ones to offer, newest first as they are stored: each typed word is in the make or the model, ignoring
 * case. Each once, and none that is saved.
 */
function matching(seen: SeenModel[], saved: SavedModel[], typed: string): SeenModel[] {
  const words = asWords(typed).split(' ');
  const taken = new Set(saved.map(keyOf));
  return seen
    .filter((one) => {
      const key = keyOf(one);
      if (taken.has(key)) return false;
      taken.add(key);
      const make = asWords(one.make);
      const model = asWords(one.model);
      return words.every((word) => make.includes(word) || model.includes(word));
    })
    .slice(0, mostOffered);
}

/** Fills the Models part in, and saves what is pressed or typed. The open model and unsaved text are kept. */
export async function setUp(page: Document, { view, keep, drafts }: OpenedPopup): Promise<void> {
  const list = find<HTMLUListElement>(page, '#models');
  const none = find<HTMLElement>(page, '#no-models');
  const full = find<HTMLElement>(page, '#models-full');
  const search = find<HTMLInputElement>(page, '#model-search');
  const offers = find<HTMLUListElement>(page, '#seen-models');
  const noMatch = find(page, '#no-match');
  const noneSeen = find<HTMLElement>(page, '#none-seen');
  const typeButton = find<HTMLButtonElement>(page, '#type-model');
  const form = find<HTMLFormElement>(page, '#model-form');
  const make = find<HTMLInputElement>(page, '#make');
  const model = find<HTMLInputElement>(page, '#model');
  const saveButton = find<HTMLButtonElement>(page, '#model-save');
  const cancelButton = find<HTMLButtonElement>(page, '#model-cancel');
  const status = find(page, '#models-status');

  let models: SavedModel[] = [];
  let seen: SeenModel[] = [];
  /** The id of the open model. One that has gone opens nothing. */
  let open = view.setup.openModelId;
  /** Whether the typed fields are open. Not yet known: they are when nothing was seen, or they hold text. */
  let typing: boolean | undefined;
  /** The typed model's id stays until it's saved or cancelled, so that a second try can't add it twice. */
  let newId: string = crypto.randomUUID();
  let busy = false;

  const { element, action } = maker(page);

  /** The button in either list that has this key. */
  const buttonOf = (key: string) =>
    [list, offers]
      .flatMap((each) => [...each.querySelectorAll('button')])
      .find((button) => button.dataset.key === key);

  function keepOpen(id: string | null): void {
    open = id;
    keep({ setup: { openModelId: id } });
  }

  function mustHavesOf(saved: SavedModel): HTMLElement {
    if (saved.mustHaves.length === 0) return element('p', 'No must-haves yet.');
    const names = element('ul');
    names.setAttribute('aria-label', `Must-haves of ${nameOf(saved)}`);
    names.append(...saved.mustHaves.map(({ name }) => element('li', name)));
    return names;
  }

  function savedItem(saved: SavedModel): HTMLLIElement {
    const button = action('open', nameOf(saved));
    button.dataset.key = saved.id;
    button.setAttribute('aria-expanded', String(saved.id === open));
    button.addEventListener('click', () => {
      keepOpen(open === saved.id ? null : saved.id);
      show();
      buttonOf(saved.id)?.focus();
    });
    const row = element('li');
    row.append(button);
    if (saved.id === open) {
      const panel = element('div');
      panel.id = 'open-model';
      panel.className = 'open-model';
      panel.append(mustHavesOf(saved));
      button.setAttribute('aria-controls', panel.id);
      row.append(panel);
    }
    return row;
  }

  function offerItem(one: SeenModel): HTMLLIElement {
    const button = action('add', nameOf(one), `Add ${nameOf(one)}`);
    button.dataset.key = keyOf(one);
    button.addEventListener('click', (event) => {
      // The second press of a double click. The list has moved, so it may be on another model.
      if (event.detail > 1) return;
      void add(crypto.randomUUID(), one, [search]);
    });
    const item = element('li');
    item.append(button);
    return item;
  }

  function show(): void {
    // Both lists are made again, so the focus goes back to the same button.
    const focused = page.activeElement as HTMLElement | null;
    const inLists = list.contains(focused) || offers.contains(focused);
    const key = inLists ? focused?.dataset.key : undefined;

    const isFull = models.length >= modelLimits.models;
    const offered = isFull ? [] : matching(seen, models, search.value);
    list.replaceChildren(...models.map(savedItem));
    offers.replaceChildren(...offered.map(offerItem));
    none.hidden = models.length > 0;
    search.disabled = isFull;
    // Empty when there's room: the field is described by it, hidden or not.
    full.hidden = !isFull;
    full.textContent = isFull
      ? `You follow ${models.length} models. No more can be added until you remove one.`
      : '';
    noMatch.textContent =
      !isFull && search.value.trim() && offered.length === 0
        ? 'No model seen on Sytner matches.'
        : '';
    noneSeen.hidden = isFull || seen.length > 0;
    typing ??= seen.length === 0 || Boolean(make.value || model.value);
    form.hidden = isFull || !typing;
    typeButton.disabled = isFull;
    typeButton.setAttribute('aria-expanded', String(!form.hidden));
    make.disabled = model.disabled = saveButton.disabled = false;
    if (key) (buttonOf(key) ?? search).focus();
  }

  /** Reads what is stored, and shows it. False: it can't be read, and the popup says so. */
  async function refresh(): Promise<boolean> {
    try {
      ({ models, seen } = await readModels());
    } catch {
      status.textContent = "Your models couldn't be read. Close this and open it again.";
      return false;
    }
    show();
    return true;
  }

  /** Empties a field, and what was kept of it. */
  function clear(field: HTMLInputElement): void {
    field.value = '';
    drafts.drop(field.id);
  }

  /**
   * Saves a new model, opens it, and empties the fields that it came from. Presses that come while it's being
   * saved do nothing. `added` is told as soon as it's saved.
   */
  async function add(
    id: string,
    one: SeenModel,
    fields: HTMLInputElement[],
    added: () => void = () => {},
  ): Promise<void> {
    if (busy) return;
    busy = true;
    status.textContent = '';
    const sent = fields.map((field) => ({ field, text: field.value }));
    const saved = await send({ type: 'save-model', model: { id, ...one, mustHaves: [] } });
    if (!saved) {
      status.textContent = "Couldn't save. Nothing was changed.";
    } else {
      keepOpen(id);
      // What was typed since then stays.
      for (const { field, text } of sent) if (field.value === text) clear(field);
      added();
      if (await refresh()) {
        status.textContent = `Added ${nameOf(one)}.`;
        buttonOf(id)?.focus();
      }
    }
    busy = false;
  }

  form.addEventListener('submit', (event) => {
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
    void add(newId, typed, [make, model], () => {
      newId = crypto.randomUUID();
      typing = undefined;
    });
  });

  for (const field of [make, model]) {
    field.addEventListener('input', () => {
      status.textContent = '';
      if (field.value) drafts.keep(field.id, field.value);
      else drafts.drop(field.id);
    });
  }

  typeButton.addEventListener('click', () => {
    typing = !typing;
    show();
  });

  cancelButton.addEventListener('click', () => {
    if (busy) return;
    for (const field of [make, model]) {
      clear(field);
      say(field, '');
    }
    status.textContent = '';
    newId = crypto.randomUUID();
    typing = undefined;
    show();
    typeButton.focus();
  });

  search.addEventListener('input', () => {
    // What the popup said is no longer true of what is being typed.
    status.textContent = '';
    if (search.value) drafts.keep(search.id, search.value);
    else drafts.drop(search.id);
    show();
  });

  // Such as a model that is seen while browsing.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && (changes.models || changes.seenModels)) void refresh();
  });

  for (const field of [search, make, model]) field.value = drafts.get(field.id) ?? '';
  await refresh();
}
