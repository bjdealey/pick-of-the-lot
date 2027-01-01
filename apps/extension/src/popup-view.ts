import { isCarId, type CarId, type Order } from '@pick-of-the-lot/shared';
import { fieldsOf, isText, readModels } from './stored.ts';

// Keeps and restores where the user was in the popup: `popupView`, in session storage, which the popup alone
// writes. The browser closes a popup without a warning, so the whole view is written at each change. The page can
// be open in a tab too, and then the one that was used last decides what is kept.
// https://developer.chrome.com/docs/extensions/reference/api/storage#property-session

const screens = ['shortlist', 'compare', 'setup'] as const;
export const orders: readonly Order[] = ['best', 'price', 'mileage', 'newest', 'last-seen'];

export const mostTicked = 3;
const mostDrafts = 50;
const longestDraft = 2_000;
/** The longest that the shortlist's scrolling is gathered before it's kept, in milliseconds. */
const scrollGatheredFor = 200;

export type Screen = (typeof screens)[number];

export interface PopupView {
  screen: Screen;
  modelId: string | null; // the one that the shortlist is narrowed to
  order: Order;
  scroll: number; // of the shortlist, in pixels
  openCars: CarId[];
  ticked: CarId[]; // three at most
  showHidden: boolean;
  showRemoved: boolean;
  setup: {
    openModelId: string | null;
    drafts: Record<string, string>; // what isn't saved, by the field's name
  };
}

/** What a change to the view names: the fields that change, and in Setup the parts that do. */
export type ViewChange = Partial<Omit<PopupView, 'setup'>> & {
  setup?: Partial<PopupView['setup']>;
};

const oneOf = <Value extends string>(
  values: readonly Value[],
  found: unknown,
  fallback: Value,
): Value => values.find((value) => value === found) ?? fallback;

const idOrNull = (value: unknown) => (isText(value) ? value : null);

/** The checked ids in what was kept, each once. */
const carIds = (value: unknown): CarId[] =>
  Array.isArray(value) ? [...new Set(value.filter(isCarId))] : [];

function parseDrafts(value: unknown): Record<string, string> {
  const drafts = Object.entries(fieldsOf(value)).flatMap(([name, text]) =>
    typeof text === 'string' ? [[name, text.slice(0, longestDraft)] as const] : [],
  );
  return Object.fromEntries(drafts.slice(0, mostDrafts));
}

/**
 * The view in what was kept, whatever that is: field by field, with a default for each. The fields that it doesn't
 * know stay, so that going back a version and forward again loses nothing.
 */
export function parsePopupView(stored: unknown): PopupView {
  const found = fieldsOf(stored);
  const setup = fieldsOf(found.setup);
  const { scroll } = found;
  return {
    ...found,
    screen: oneOf(screens, found.screen, 'shortlist'),
    modelId: idOrNull(found.modelId),
    order: oneOf(orders, found.order, 'best'),
    scroll: typeof scroll === 'number' && Number.isFinite(scroll) && scroll >= 0 ? scroll : 0,
    openCars: carIds(found.openCars),
    ticked: carIds(found.ticked).slice(0, mostTicked),
    showHidden: found.showHidden === true,
    showRemoved: found.showRemoved === true,
    setup: {
      ...setup,
      openModelId: idOrNull(setup.openModelId),
      drafts: parseDrafts(setup.drafts),
    },
  };
}

/** The view that was kept, or null when there's nothing to restore: none was kept, or it can't be read. */
async function readKept(): Promise<PopupView | null> {
  try {
    const { popupView } = await chrome.storage.session.get('popupView');
    return Object.keys(fieldsOf(popupView)).length > 0 ? parsePopupView(popupView) : null;
  } catch {
    return null;
  }
}

/** Whether there's no saved model. When the models can't be read that isn't known, so the answer is no. */
async function hasNoModel(): Promise<boolean> {
  try {
    return (await readModels()).models.length === 0;
  } catch {
    return false;
  }
}

/** The view to open with: the one that was kept, or else the usual one. */
export async function readPopupView(): Promise<PopupView> {
  const kept = await readKept();
  if (kept) return kept;
  return { ...parsePopupView(undefined), screen: (await hasNoModel()) ? 'setup' : 'shortlist' };
}

async function write(view: PopupView): Promise<void> {
  try {
    await chrome.storage.session.set({ popupView: view });
  } catch {
    // Only the place isn't kept, which may be lost. The popup works all the same.
    return;
  }
}

/** Asked before each write of the view: false when this page isn't to make it. */
export type MayKeep = (view: PopupView) => boolean;

/** What a person does to a page that they use. */
const uses = ['pointerdown', 'keydown', 'wheel', 'click', 'input', 'change'];
/** The most of a page's own writes that are remembered until storage tells of them. */
const mostUnheard = 20;

/** The same text for the same view. Storage may give the fields back in another order. */
const textOf = (view: unknown) =>
  JSON.stringify(view, (_name, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.fromEntries(Object.entries(value).sort())
      : value,
  );

/**
 * With the popup open and the page also in a tab, both keep the view, and the last one used decides what is
 * restored. A page also writes with nothing done to it, such as to drop the tick of a car that the other one
 * removed. So once another page has written, this one keeps nothing until it's used again.
 */
export function whileInUse(page: EventTarget): MayKeep {
  /** What this page has written, and storage hasn't told of yet. */
  let unheard: string[] = [];
  let anotherWrote = false;
  chrome.storage.session.onChanged.addListener(({ popupView }) => {
    if (!popupView) return;
    const at = unheard.indexOf(textOf(popupView.newValue));
    if (at < 0) anotherWrote = true;
    else unheard = unheard.slice(at + 1);
  });
  // Before the page's own listeners, which keep what was done.
  for (const type of uses) page.addEventListener(type, () => (anotherWrote = false), true);
  return (view) => {
    if (anotherWrote) return false;
    unheard = [...unheard, textOf(view)].slice(-mostUnheard);
    return true;
  };
}

/**
 * Takes each change to the view that the popup opened with, and writes the whole of it, without waiting. A change
 * that it may not write yet goes with the next one that it may.
 */
export function keeperOf(
  opened: PopupView,
  mayKeep: MayKeep = () => true,
): (change: ViewChange) => void {
  let view = opened;
  return (change) => {
    view = parsePopupView({ ...view, ...change, setup: { ...view.setup, ...change.setup } });
    if (mayKeep(view)) void write(view);
  };
}

/** What the popup opened with: the view, and how each change to it is kept. */
export interface OpenedPopup {
  view: PopupView;
  keep: (change: ViewChange) => void;
  drafts: Drafts;
}

/** The text in Setup that isn't saved yet, by the field's name. */
export interface Drafts {
  /** The fields that have text which isn't saved. */
  names(): string[];
  get(name: string): string | undefined;
  keep(name: string, text: string): void;
  /** For what is saved or cancelled. */
  drop(name: string): void;
}

/**
 * The drafts of the view that the popup opened with. Every form of Setup shares the one, since each change is
 * written with all of them.
 */
export function draftsOf(opened: PopupView, keep: (change: ViewChange) => void): Drafts {
  const drafts = new Map(Object.entries(opened.setup.drafts));
  const write = () => keep({ setup: { drafts: Object.fromEntries(drafts) } });
  return {
    names: () => [...drafts.keys()],
    get: (name) => drafts.get(name),
    keep(name, text) {
      drafts.set(name, text);
      write();
    },
    drop(name) {
      if (drafts.delete(name)) write();
    },
  };
}

/** How far the shortlist is scrolled, in pixels. */
export interface Scroll {
  /** Where it was last said to be, whether or not that is kept yet. */
  get(): number;
  /** Takes where it is now. */
  set(top: number): void;
}

/**
 * The scroll position of the view that the popup opened with. It changes many times a second, so what comes within
 * 200 ms of a change is written with it, once. The wait isn't started again by what comes meanwhile: scrolling
 * that goes on is still kept.
 */
export function scrollOf(opened: PopupView, keep: (change: ViewChange) => void): Scroll {
  let scroll = opened.scroll;
  let gathering = false;
  return {
    get: () => scroll,
    set(top) {
      if (top === scroll) return;
      scroll = top;
      if (gathering) return;
      gathering = true;
      setTimeout(() => {
        gathering = false;
        keep({ scroll });
      }, scrollGatheredFor);
    },
  };
}
