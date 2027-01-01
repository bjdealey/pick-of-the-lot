import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { keeperOf, parsePopupView, readPopupView, scrollOf, whileInUse } from './popup-view.ts';

/** The view with the default for everything. */
const usual = {
  screen: 'shortlist',
  modelId: null,
  order: 'best',
  scroll: 0,
  openCars: [],
  ticked: [],
  showHidden: false,
  showRemoved: false,
  setup: { openModelId: null, drafts: {} },
};

/** A view with nothing at its default. */
const full = {
  screen: 'setup',
  modelId: 'model-1',
  order: 'last-seen',
  scroll: 250,
  openCars: ['00000000-0000-4000-8000-000000000001'],
  ticked: ['00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003'],
  showHidden: true,
  showRemoved: true,
  setup: { openModelId: 'model-2', drafts: { 'normal-miles': '12000', make: '' } },
};

const car = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const get = vi.fn(async (): Promise<Record<string, unknown>> => ({}));
const set = vi.fn(async () => undefined);
const localGet = vi.fn(async (): Promise<Record<string, unknown>> => ({}));
const localSet = vi.fn(async () => undefined);

beforeEach(() => {
  vi.resetAllMocks();
  get.mockResolvedValue({});
  set.mockResolvedValue(undefined);
  localGet.mockResolvedValue({});
  vi.stubGlobal('chrome', {
    storage: { session: { get, set }, local: { get: localGet, set: localSet } },
  });
});

afterEach(() => {
  vi.useRealTimers();
});

test.each([undefined, null, 7, 'setup', true, [], [full], {}])(
  'gives the default for everything when what was kept is %j',
  (stored) => {
    expect(parsePopupView(stored)).toEqual(usual);
  },
);

test('reads every field that was kept', () => {
  expect(parsePopupView(full)).toEqual(full);
  expect(parsePopupView({ screen: 'compare' }).screen).toBe('compare');
  expect(parsePopupView({ order: 'price' }).order).toBe('price');
  expect(parsePopupView({ order: 'mileage' }).order).toBe('mileage');
  expect(parsePopupView({ order: 'newest' }).order).toBe('newest');
});

test.each([
  ['screen', 'help'],
  ['screen', 2],
  ['modelId', 7],
  ['modelId', ''],
  ['order', 'cheapest'],
  ['order', 'toString'],
  ['scroll', -1],
  ['scroll', '250'],
  ['scroll', Number.NaN],
  ['scroll', Number.POSITIVE_INFINITY],
  ['openCars', 'all'],
  ['openCars', {}],
  ['ticked', car(1)],
  ['showHidden', 'true'],
  ['showRemoved', 1],
] as const)('drops a broken %s of %j without losing the other fields', (field, broken) => {
  expect(parsePopupView({ ...full, [field]: broken })).toEqual({ ...full, [field]: usual[field] });
});

test.each([undefined, null, 'open', []])('gives Setup its defaults when it is %j', (setup) => {
  expect(parsePopupView({ ...full, setup })).toEqual({ ...full, setup: usual.setup });
});

test('drops a broken part of Setup without losing the other', () => {
  expect(parsePopupView({ setup: { openModelId: 5, drafts: { make: 'BMW' } } }).setup).toEqual({
    openModelId: null,
    drafts: { make: 'BMW' },
  });
  expect(parsePopupView({ setup: { openModelId: 'model-1', drafts: ['BMW'] } }).setup).toEqual({
    openModelId: 'model-1',
    drafts: {},
  });
  expect(parsePopupView({ setup: { drafts: { make: 'BMW', model: 3 } } }).setup.drafts).toEqual({
    make: 'BMW',
  });
});

test('keeps only checked ids of cars, each once', () => {
  const ids = [car(1), 'not-an-id', 4, null, car(1), car(2)];

  expect(parsePopupView({ openCars: ids }).openCars).toEqual([car(1), car(2)]);
  expect(parsePopupView({ ticked: ids }).ticked).toEqual([car(1), car(2)]);
});

test('holds to three ticked cars, and to no number of open ones', () => {
  const ids = [car(1), car(2), car(3), car(4)];

  expect(parsePopupView({ ticked: ids.slice(0, 3) }).ticked).toEqual(ids.slice(0, 3));
  expect(parsePopupView({ ticked: ids }).ticked).toEqual(ids.slice(0, 3));
  expect(parsePopupView({ openCars: ids }).openCars).toEqual(ids);
});

test('holds to 50 drafts, and does not count broken ones', () => {
  const drafts = Object.fromEntries(Array.from({ length: 51 }, (_, n) => [`field-${n}`, 'text']));
  const kept = (stored: object) =>
    Object.keys(parsePopupView({ setup: { drafts: stored } }).setup.drafts);

  expect(kept(drafts)).toHaveLength(50);
  expect(kept(drafts)).not.toContain('field-50');
  expect(kept({ broken: 1, ...drafts })).toContain('field-49');
});

test('holds to 2,000 characters in each draft', () => {
  const drafts = { full: 'a'.repeat(2_000), over: 'b'.repeat(2_001) };

  expect(parsePopupView({ setup: { drafts } }).setup.drafts).toEqual({
    full: 'a'.repeat(2_000),
    over: 'b'.repeat(2_000),
  });
});

test('keeps the fields that it does not know, which a later version added', () => {
  const later = { ...full, width: 'wide', setup: { ...full.setup, step: 2 } };

  expect(parsePopupView(later)).toEqual(later);
});

test('reads the view from session storage', async () => {
  get.mockResolvedValue({ popupView: full });

  await expect(readPopupView()).resolves.toEqual(full);
  expect(get).toHaveBeenCalledExactlyOnceWith('popupView');
  expect(localGet).not.toHaveBeenCalled();
});

test('starts on Setup with nothing kept and no saved model', async () => {
  await expect(readPopupView()).resolves.toEqual({ ...usual, screen: 'setup' });
});

test('starts on the shortlist with nothing kept and a saved model', async () => {
  localGet.mockResolvedValue({
    models: [{ id: 'model-1', make: 'BMW', model: '3 Series', mustHaves: [] }],
  });

  await expect(readPopupView()).resolves.toEqual(usual);
});

test('starts on the shortlist when the saved models cannot be read', async () => {
  localGet.mockRejectedValue(new Error('Storage is broken'));

  await expect(readPopupView()).resolves.toEqual(usual);
});

test('writes the whole view at each change, without waiting for the one before', () => {
  set.mockReturnValue(new Promise<undefined>(() => undefined));
  const keep = keeperOf(parsePopupView(full));

  keep({ order: 'price' });
  keep({ scroll: 10 });

  expect(set.mock.calls).toEqual([
    [{ popupView: { ...full, order: 'price' } }],
    [{ popupView: { ...full, order: 'price', scroll: 10 } }],
  ]);
  expect(localSet).not.toHaveBeenCalled();
});

test('keeps the rest of Setup when one part of it changes', () => {
  const later = { ...full, setup: { ...full.setup, step: 2 } };
  const keep = keeperOf(parsePopupView(later));

  keep({ setup: { drafts: { model: 'X1' } } });

  expect(set).toHaveBeenCalledExactlyOnceWith({
    popupView: { ...later, setup: { openModelId: 'model-2', step: 2, drafts: { model: 'X1' } } },
  });
});

test('writes no more than it reads back', () => {
  const keep = keeperOf(parsePopupView(undefined));

  keep({ ticked: [car(1), car(2), car(3), car(4)], setup: { drafts: { a: 'x'.repeat(2_001) } } });

  expect(set).toHaveBeenCalledExactlyOnceWith({
    popupView: {
      ...usual,
      ticked: [car(1), car(2), car(3)],
      setup: { openModelId: null, drafts: { a: 'x'.repeat(2_000) } },
    },
  });
});

test('goes on when a write is refused', async () => {
  set.mockRejectedValue(new Error('Quota exceeded'));
  const keep = keeperOf(parsePopupView(undefined));

  keep({ screen: 'setup' });
  await new Promise((done) => setTimeout(done));
  keep({ screen: 'shortlist' });

  expect(set).toHaveBeenCalledTimes(2);
});

/** The scroll positions that were written, in order. */
const written = () =>
  (set.mock.calls as unknown as [{ popupView: { scroll: number } }][]).map(
    ([items]) => items.popupView.scroll,
  );

/** The shortlist's scrolling as the popup opens with this kept, on a clock that the test moves. */
function scrolling(stored: unknown = undefined) {
  vi.useFakeTimers();
  const view = parsePopupView(stored);
  const keep = keeperOf(view);
  return { keep, scroll: scrollOf(view, keep) };
}

test('starts at the scroll position that was kept', () => {
  expect(scrolling(full).scroll.get()).toBe(250);
});

test('gathers the scrolling for 200 ms, and keeps where it got to', () => {
  const { scroll } = scrolling();

  scroll.set(10);
  vi.advanceTimersByTime(150);
  scroll.set(40);
  vi.advanceTimersByTime(49);
  expect(scroll.get()).toBe(40);
  expect(set).not.toHaveBeenCalled();

  vi.advanceTimersByTime(1);
  expect(written()).toEqual([40]);
});

test('does not put the write off while the scrolling goes on', () => {
  const { scroll } = scrolling();

  // Every 50 ms for a second, so that it never stops for 200.
  for (let step = 1; step <= 20; step += 1) {
    scroll.set(step);
    vi.advanceTimersByTime(50);
  }

  expect(written()).toEqual([4, 8, 12, 16, 20]);
});

test('writes nothing while the scroll position stays where it was', () => {
  const { scroll } = scrolling(full);

  scroll.set(250);
  vi.advanceTimersByTime(1_000);

  expect(set).not.toHaveBeenCalled();
});

test('writes the gathered scroll position with what else has changed meanwhile', () => {
  const { keep, scroll } = scrolling(full);

  scroll.set(300);
  keep({ order: 'price' });
  vi.advanceTimersByTime(200);

  expect(set).toHaveBeenLastCalledWith({ popupView: { ...full, order: 'price', scroll: 300 } });
});

// With the popup open and the page also in a tab, both keep the view. The last one used decides.

/** The page as it opens, told by storage of what is written, and what it may then keep. */
function opening() {
  let tell: (changes: { popupView?: { newValue?: unknown } }) => void = () => {};
  vi.stubGlobal('chrome', {
    storage: {
      local: { get: localGet, set: localSet },
      session: {
        get,
        set,
        onChanged: { addListener: (listener: typeof tell) => (tell = listener) },
      },
    },
  });
  const page = new EventTarget();
  const mayKeep = whileInUse(page);
  /** Storage's word that this was written, with the fields in the order that it likes. */
  const heard = (view: object) =>
    tell({ popupView: { newValue: Object.fromEntries(Object.entries(view).sort()) } });
  return { page, heard, keep: keeperOf(parsePopupView(undefined), mayKeep) };
}

const orders = () =>
  (set.mock.calls as unknown as [{ popupView: { order: string } }][]).map(
    ([items]) => items.popupView.order,
  );

test('goes on keeping while storage tells only of its own writes, however late', () => {
  const { heard, keep } = opening();

  keep({ order: 'price' });
  keep({ order: 'mileage' });
  heard({ ...usual, order: 'price' });
  keep({ order: 'newest' });
  heard({ ...usual, order: 'mileage' });
  heard({ ...usual, order: 'newest' });
  keep({ order: 'last-seen' });

  expect(orders()).toEqual(['price', 'mileage', 'newest', 'last-seen']);
});

test('writes nothing once another page has written, until it is used again', () => {
  const { page, heard, keep } = opening();
  heard({ ...usual, order: 'price' });

  // Such as a tick that is dropped because the other page removed the car.
  keep({ ticked: [] });
  expect(set).not.toHaveBeenCalled();

  page.dispatchEvent(new Event('click'));
  keep({ showHidden: true });

  expect(set).toHaveBeenCalledExactlyOnceWith({ popupView: { ...usual, showHidden: true } });
});

test('keeps what it did not write then with its next write', () => {
  const { page, heard, keep } = opening();
  heard({ ...usual, order: 'price' });

  keep({ order: 'newest' });
  page.dispatchEvent(new Event('keydown'));
  keep({ showRemoved: true });

  expect(set).toHaveBeenCalledExactlyOnceWith({
    popupView: { ...usual, order: 'newest', showRemoved: true },
  });
});

test.each(['pointerdown', 'keydown', 'wheel', 'click', 'input', 'change'])(
  'counts a %s as use of the page',
  (type) => {
    const { page, heard, keep } = opening();
    heard({ ...usual, order: 'price' });

    page.dispatchEvent(new Event(type));
    keep({ order: 'mileage' });

    expect(orders()).toEqual(['mileage']);
  },
);

test('takes no notice of a change to something else that is kept', () => {
  vi.stubGlobal('chrome', {
    storage: {
      session: {
        set,
        onChanged: {
          addListener: (listener: (changes: object) => void) =>
            queueMicrotask(() => listener({ other: { newValue: 1 } })),
        },
      },
    },
  });
  const keep = keeperOf(parsePopupView(undefined), whileInUse(new EventTarget()));

  return Promise.resolve().then(() => {
    keep({ order: 'price' });
    expect(orders()).toEqual(['price']);
  });
});
