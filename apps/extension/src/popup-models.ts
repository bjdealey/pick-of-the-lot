import { asWords, modelLimits, type SavedModel } from '@pick-of-the-lot/shared';
import { find, maker, send } from './page.ts';
import type { OpenedPopup } from './popup-view.ts';
import { readModels, type SeenModel } from './stored.ts';

// The Models part of the popup's Setup: the saved models, of which one can be open, and a field that finds those
// that were seen on Sytner. Pressing one of those saves it.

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

/** Fills the Models part in, and saves what is pressed. The open model and the text in the field are kept. */
export async function setUp(page: Document, { view, keep, drafts }: OpenedPopup): Promise<void> {
  const list = find<HTMLUListElement>(page, '#models');
  const none = find<HTMLElement>(page, '#no-models');
  const full = find<HTMLElement>(page, '#models-full');
  const search = find<HTMLInputElement>(page, '#model-search');
  const offers = find<HTMLUListElement>(page, '#seen-models');
  const noMatch = find(page, '#no-match');
  const status = find(page, '#models-status');

  let models: SavedModel[] = [];
  let seen: SeenModel[] = [];
  /** The id of the open model. One that has gone opens nothing. */
  let open = view.setup.openModelId;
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
      void add(one);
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

  /** Saves a seen model, and opens it. Presses that come while it's being saved do nothing. */
  async function add(one: SeenModel): Promise<void> {
    if (busy) return;
    busy = true;
    status.textContent = '';
    const typed = search.value;
    const id = crypto.randomUUID();
    const saved = await send({ type: 'save-model', model: { id, ...one, mustHaves: [] } });
    if (!saved) {
      status.textContent = "Couldn't save. Nothing was changed.";
    } else {
      keepOpen(id);
      // What was typed since then stays.
      if (search.value === typed) {
        search.value = '';
        drafts.drop(search.id);
      }
      if (await refresh()) {
        status.textContent = `Added ${nameOf(one)}.`;
        buttonOf(id)?.focus();
      }
    }
    busy = false;
  }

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

  search.value = drafts.get(search.id) ?? '';
  await refresh();
}
