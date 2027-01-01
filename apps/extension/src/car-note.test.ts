// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CarPageNote, Verdicts } from '@pick-of-the-lot/shared';
import { carIdOf, followCarPages, noteCarPage, noteText } from './car-note.ts';
import { colours, font, labelStyles, shapes, toneColours } from './looks.ts';

const id = '0a1b2c3d-1111-4222-8333-000000000001';

// A data block made up by hand, with the fields that are read and two that must never be.
const block = {
  page: '/vehicle-details/[[...id]]',
  query: { id: [id] },
  props: {
    pageProps: {
      vehicleDetails: {
        make: 'BMW',
        model: 'X5 ESTATE',
        newOrUsed: 'Used',
        pricing: { sellingPrice: 40000 },
        highlights: ['Tow Bar'],
        registration: 'MADE UP',
        vin: 'MADEUPVIN',
      },
    },
  },
};

const verdicts: Verdicts = {
  score: { shown: 90, tone: 'good' },
  price: { words: 'Not compared', tone: 'neutral' },
  mileage: { words: 'Not judged', tone: 'neutral' },
  mustHaves: { words: 'None set', tone: 'neutral' },
};
const readNote: CarPageNote = { kind: 'read', options: 1, missing: [], notListed: [], verdicts };
const sendMessage = vi.fn<(message: unknown) => Promise<unknown>>();
const answers = (note: CarPageNote) => sendMessage.mockResolvedValue({ ok: true, value: note });

/** Gives the page a data block with this text. */
function give(text: string): void {
  const script = document.createElement('script');
  script.id = '__NEXT_DATA__';
  script.type = 'application/json';
  script.textContent = text;
  document.body.append(script);
}

const hosts = () => document.querySelectorAll('pick-of-the-lot-note');
const noteRoot = () => hosts()[0]!.shadowRoot!;
const status = () => noteRoot().querySelector('[role="status"]')!;
/** What was read, or what else the note has to say. */
const words = () => status().querySelector('p')!.textContent;
const verdictItems = () => [...status().querySelectorAll('li')];
const shown = () => verdictItems().map((item) => [item.textContent, item.dataset.tone]);

/** Notes the car page at this path, and waits until what the note says is in it. */
async function note(path = `/vehicle-details/${id}`): Promise<void> {
  await noteCarPage(document, path);
  await vi.runAllTimersAsync();
}

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<a href="/">Made-up home</a>';
  sendMessage.mockReset();
  answers(readNote);
  vi.stubGlobal('chrome', { runtime: { id: 'made-up', sendMessage } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('carIdOf', () => {
  test.each([
    [`/vehicle-details/${id}`, id],
    [`/vehicle-details/${id}/`, id],
    [`/vehicle-details/${id.toUpperCase()}`, id],
  ])('takes the id from %s', (path, found) => {
    expect(carIdOf(path)).toBe(found);
  });

  test.each([
    '/',
    '/used-cars',
    '/vehicle-details/',
    '/vehicle-details/abc',
    `/vehicle-details/${id}/enquire`,
    `/offers/vehicle-details/${id}`,
  ])('finds no car page at %s', (path) => {
    expect(carIdOf(path)).toBeNull();
  });
});

describe('noteText', () => {
  const read = (options: number, missing: string[] = [], notListed: string[] = []) =>
    noteText({ kind: 'read', options, missing, notListed, verdicts });

  test('says how many options were read and what is missing', () => {
    expect(read(110, ['panoramic roof'])).toBe('110 options read. Missing: panoramic roof.');
  });

  test('names every missing must-have', () => {
    expect(read(20, ['Tow bar', 'Heated seats'])).toBe(
      '20 options read. Missing: Tow bar, Heated seats.',
    );
  });

  test('names what a thin list does not settle as not listed, worth checking', () => {
    expect(read(3, [], ['Tow bar', 'Heated seats'])).toBe(
      '3 options read. Not listed, worth checking: Tow bar, Heated seats.',
    );
  });

  test('says only how many options were read when nothing is lacking', () => {
    expect(read(40)).toBe('40 options read.');
    expect(read(1)).toBe('1 option read.');
    expect(read(0)).toBe('0 options read.');
  });

  test('says that a gone car is no longer for sale', () => {
    expect(noteText({ kind: 'gone' })).toBe('This car is no longer for sale.');
  });

  test("says that the car's details couldn't be read", () => {
    expect(noteText({ kind: 'unreadable' })).toBe(
      "This car's details couldn't be read. Sytner may have changed the page.",
    );
  });

  test("asks for a reload when the data block is another page's", () => {
    expect(noteText({ kind: 'reload' })).toBe("Reload this page to read this car's options");
  });

  test('says nothing for a car of no saved model', () => {
    expect(noteText({ kind: 'none' })).toBeNull();
  });
});

describe('noteCarPage', () => {
  test('sends the worker what the data block says, and nothing that must not be kept', async () => {
    give(JSON.stringify(block));
    await note();
    expect(sendMessage.mock.calls).toEqual([
      [
        {
          type: 'car-page-seen',
          id,
          result: {
            kind: 'car',
            car: {
              id,
              make: 'BMW',
              model: 'X5 ESTATE',
              price: 40000,
              exDemo: false,
              options: ['Tow Bar'],
            },
          },
        },
      ],
    ]);
  });

  test.each<[string, string | null]>([
    ['no data block', null],
    ['a data block that is not JSON', '{ broken'],
    ['a data block of another shape', '[1, 2]'],
  ])('tells the worker of a car page with %s', async (_, text) => {
    if (text !== null) give(text);
    await note();
    expect(sendMessage).toHaveBeenCalledWith({
      type: 'car-page-seen',
      id,
      result: { kind: 'unreadable' },
    });
  });

  test('does nothing on a page that is not a car page', async () => {
    give(JSON.stringify(block));
    await note('/used-cars');
    expect(sendMessage).not.toHaveBeenCalled();
    expect(hosts()).toHaveLength(0);
  });

  test('puts a named note with its words in a shadow root, and changes nothing else', async () => {
    const link = document.body.firstElementChild!;
    await note();
    expect(hosts()).toHaveLength(1);
    const section = noteRoot().querySelector('section')!;
    expect(section.getAttribute('aria-label')).toBe('Pick of the Lot');
    expect(words()).toBe('1 option read.');
    expect(link.outerHTML).toBe('<a href="/">Made-up home</a>');
    expect(document.body.textContent).not.toContain('read');
  });

  test('is there before its words, so that a screen reader says them', async () => {
    await noteCarPage(document, `/vehicle-details/${id}`);
    expect(words()).toBe('');
    await vi.runAllTimersAsync();
    expect(words()).toBe('1 option read.');
  });

  test('puts a name from storage in as text, never as HTML', async () => {
    answers({ kind: 'read', options: 2, missing: ['<img src=x>'], notListed: [], verdicts });
    await note();
    expect(noteRoot().querySelector('img')).toBeNull();
    expect(words()).toBe('2 options read. Missing: <img src=x>.');
  });

  const judged: Verdicts = {
    score: { shown: 92, tone: 'good' },
    price: { words: 'Good price', tone: 'good' },
    mileage: { words: 'High miles', tone: 'caution' },
    mustHaves: { words: 'Not listed: Tow bar', tone: 'caution' },
  };
  const readAs = (verdicts: Verdicts): CarPageNote => ({
    kind: 'read',
    options: 110,
    missing: [],
    notListed: ['Tow bar'],
    verdicts,
  });

  test('shows the score and the three verdicts, and then what was read', async () => {
    answers(readAs(judged));
    await note();
    expect(shown()).toEqual([
      ['Score 92 out of 100', 'good'],
      ['Good price', 'good'],
      ['High miles', 'caution'],
      ['Not listed: Tow bar', 'caution'],
    ]);
    expect(words()).toBe('110 options read. Not listed, worth checking: Tow bar.');
    expect(status().lastElementChild!.tagName).toBe('P');
  });

  test('gives each verdict the look of its tone, with its mark', async () => {
    answers(
      readAs({
        score: { shown: 55, tone: 'bad' },
        price: { words: 'Fair price', tone: 'neutral' },
        mileage: { words: 'Normal miles', tone: 'good' },
        mustHaves: { words: 'Options not read', tone: 'caution' },
      }),
    );
    await note();
    expect(shown().map(([, tone]) => tone)).toEqual(['bad', 'neutral', 'good', 'caution']);
    expect(verdictItems().map((item) => item.querySelector('svg') !== null)).toEqual([
      true,
      false,
      true,
      true,
    ]);
    expect(noteRoot().querySelector('style')!.textContent).toContain(labelStyles);
  });

  test('says "No score" for a car that lacks a must-have', async () => {
    answers(
      readAs({ ...judged, score: null, mustHaves: { words: 'Missing: Tow bar', tone: 'bad' } }),
    );
    await note();
    expect(shown()).toEqual([
      ['No score', 'neutral'],
      ['Good price', 'good'],
      ['High miles', 'caution'],
      ['Missing: Tow bar', 'bad'],
    ]);
    expect(status().textContent).not.toContain('out of 100');
  });

  test('is one message for a screen reader, which hears the score and then the verdicts', async () => {
    answers(readAs(judged));
    await noteCarPage(document, `/vehicle-details/${id}`);
    // Nothing is in it yet, so that all of it comes as one change.
    expect(status().textContent).toBe('');
    await vi.runAllTimersAsync();
    expect(noteRoot().querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(status().textContent).toBe(
      'Score 92 out of 100Good priceHigh milesNot listed: Tow bar' +
        '110 options read. Not listed, worth checking: Tow bar.',
    );
    // What the score is out of is heard, and not seen.
    const heard = status().querySelector('.heard')!;
    expect(heard.textContent).toBe(' out of 100');
    expect(heard.getAttribute('aria-hidden')).toBeNull();
  });

  test('puts a name in a verdict in as text, never as HTML', async () => {
    answers(readAs({ ...judged, mustHaves: { words: 'Missing: <img src=x>', tone: 'bad' } }));
    await note();
    expect(noteRoot().querySelector('img')).toBeNull();
    expect(verdictItems().at(-1)!.textContent).toBe('Missing: <img src=x>');
  });

  test.each<CarPageNote>([{ kind: 'gone' }, { kind: 'unreadable' }, { kind: 'reload' }])(
    'has no verdicts on the note of a $kind answer',
    async (answer) => {
      answers(answer);
      await note();
      expect(noteRoot().querySelector('ul')).toBeNull();
      expect(status().textContent).toBe(noteText(answer));
    },
  );

  test('can be closed with its button', async () => {
    await note();
    const close = noteRoot().querySelector('button')!;
    expect(close.type).toBe('button');
    expect(close.textContent).toBe('Close');
    expect(close.getAttribute('aria-label')).toBe('Close the Pick of the Lot note');
    close.click();
    expect(hosts()).toHaveLength(0);
  });

  test('has one note, however often it is asked for', async () => {
    await note();
    await note();
    expect(hosts()).toHaveLength(1);
  });

  const buttons = () => [...noteRoot().querySelectorAll('button')].map((each) => each.textContent);

  test('reloads the page when the Reload button is pressed, and not before', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { reload });
    answers({ kind: 'reload' });
    await note();
    expect(buttons()).toEqual(['Reload', 'Close']);
    const button = noteRoot().querySelector('button')!;
    expect(button.type).toBe('button');
    expect(reload).not.toHaveBeenCalled();
    button.click();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  test('has no Reload button on any other note', async () => {
    await note();
    expect(buttons()).toEqual(['Close']);
  });

  test('takes the note away on a page that is not a car page', async () => {
    await note();
    await note('/used-cars');
    expect(hosts()).toHaveLength(0);
  });

  test('shows no note for a page that was left before the worker answered', async () => {
    let reply = () => {};
    sendMessage.mockImplementationOnce(
      () =>
        new Promise((done) => {
          reply = () => done({ ok: true, value: readNote });
        }),
    );
    const asked = noteCarPage(document, `/vehicle-details/${id}`);
    await note('/used-cars');
    reply();
    await asked;
    await vi.runAllTimersAsync();
    expect(hosts()).toHaveLength(0);
  });

  const couldNotSave = "Couldn't save what this page says. Try again.";
  const failed = () => sendMessage.mockResolvedValue({ ok: false, error: 'storage' });

  test('says in plain words that what the page says could not be saved', async () => {
    failed();
    await note();
    expect(hosts()).toHaveLength(1);
    expect(noteRoot().querySelector('section')!.getAttribute('aria-label')).toBe('Pick of the Lot');
    expect(words()).toBe(couldNotSave);
    expect(buttons()).toEqual(['Close']);
  });

  test.each(['failed', 'invalid'])(
    "says in plain words that the car couldn't be checked when the answer is '%s'",
    async (error) => {
      sendMessage.mockResolvedValue({ ok: false, error });
      await note();
      expect(words()).toBe(
        "Pick of the Lot couldn't check this car. Reload the page to try again.",
      );
      expect(buttons()).toEqual(['Close']);
    },
  );

  test('says nothing of a failed save for a page that was left before the worker answered', async () => {
    let reply = () => {};
    sendMessage.mockImplementationOnce(
      () =>
        new Promise((done) => {
          reply = () => done({ ok: false, error: 'storage' });
        }),
    );
    const asked = noteCarPage(document, `/vehicle-details/${id}`);
    await note('/used-cars');
    reply();
    await asked;
    await vi.runAllTimersAsync();
    expect(hosts()).toHaveLength(0);
  });

  /** What is left of `chrome.runtime` for a page that was open while the extension was updated: no id. */
  const contextGone = () => vi.stubGlobal('chrome', { runtime: { sendMessage } });
  const noAnswers: [string, () => void][] = [
    [
      'the message is rejected',
      () => sendMessage.mockRejectedValue(new Error('Receiving end does not exist.')),
    ],
    ['there is no answer', () => sendMessage.mockResolvedValue(undefined)],
  ];

  test('shows no note for a car of no saved model', async () => {
    answers({ kind: 'none' });
    await note();
    expect(hosts()).toHaveLength(0);
  });

  test.each(noAnswers)('shows no note when the context is gone and %s', async (_, arrange) => {
    contextGone();
    arrange();
    await note();
    expect(hosts()).toHaveLength(0);
  });

  test.each(noAnswers)(
    "says in plain words that the car couldn't be checked when %s",
    async (_, arrange) => {
      arrange();
      await note();
      expect(words()).toBe(
        "Pick of the Lot couldn't check this car. Reload the page to try again.",
      );
      expect(buttons()).toEqual(['Close']);
    },
  );

  test('says nothing of a missing answer for a page that was left', async () => {
    let reply = () => {};
    sendMessage.mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reply = () => fail(new Error('The message channel closed.'));
        }),
    );
    const asked = noteCarPage(document, `/vehicle-details/${id}`);
    await note('/used-cars');
    reply();
    await asked;
    await vi.runAllTimersAsync();
    expect(hosts()).toHaveLength(0);
  });
});

// What the browser makes of these styles is measured in the accessibility flow.
describe('the look of the note', () => {
  const styles = () => noteRoot().querySelector('style')!.textContent;

  test('has no colour but the light ones of looks.ts, in light and in dark', async () => {
    await note();
    const { page, ink, line, control, action, link } = colours;
    const ofTones = Object.values(toneColours).flatMap((tone) => [tone.fill, tone.ink]);
    expect(new Set(styles().match(/#[0-9a-f]{3,8}\b|\b(?:rgb|hsl)a?\([^)]*\)/gi))).toEqual(
      new Set([page, ink, line, control, action, link, ...ofTones]),
    );
    expect(styles()).not.toContain('prefers-color-scheme');
  });

  test('has the type of looks.ts, and names nothing to load', async () => {
    await note();
    expect(styles()).toContain(`font: 400 14px/1.4 ${font};`);
    expect(styles()).not.toMatch(/url\(|@import|@font-face|system-ui|\bInter\b/);
  });

  test('is a panel with a thin line and the corners of looks.ts, in the bottom left', async () => {
    await note();
    expect(styles()).toContain('position: fixed; bottom: 16px; left: 16px;');
    expect(styles()).toContain(`border: ${shapes.line} solid ${colours.line};`);
    expect(styles()).toContain(`border-radius: ${shapes.corner};`);
  });

  test('has buttons 32 pixels high, with a line around them and a focus ring', async () => {
    await note();
    expect(styles()).toContain('min-height: 32px;');
    expect(styles()).toContain(`border: ${shapes.line} solid ${colours.control};`);
    expect(styles()).toContain(`outline: 2px solid ${colours.link}; outline-offset: 2px;`);
  });

  test('fills the Reload button, which is the main one, and not Close', async () => {
    answers({ kind: 'reload' });
    await note();
    const [reload, close] = noteRoot().querySelectorAll('button');
    expect(reload!.className).toBe('primary');
    expect(close!.className).toBe('');
    expect(styles()).toContain(
      `button.primary { border-color: ${colours.action}; background: ${colours.action}; color: ${colours.page}; }`,
    );
  });
});

describe('followCarPages', () => {
  const other = '0a1b2c3d-1111-4222-8333-000000000002';

  // A page of its own for each test, so that no earlier watcher sees what a later test does.
  let page: Document;
  const noteOf = () => page.querySelector('pick-of-the-lot-note');
  const said = () => noteOf()?.shadowRoot!.querySelector('[role="status"] p')?.textContent;

  /** What the site does on a move within it: a new address, and then other things on the page. */
  async function move(path: string): Promise<void> {
    history.pushState(null, '', path);
    page.querySelector('main')!.textContent = path;
    await vi.advanceTimersByTimeAsync(1_000);
  }

  /** Loads the page at this path, with a data block that is the block of the car with `id`. */
  async function load(path: string): Promise<void> {
    history.pushState(null, '', path);
    followCarPages(page);
    await vi.advanceTimersByTimeAsync(1_000);
  }

  beforeEach(() => {
    page = document.implementation.createHTMLDocument('Made up');
    page.body.innerHTML = '<main></main>';
    const script = page.createElement('script');
    script.id = '__NEXT_DATA__';
    script.type = 'application/json';
    script.textContent = JSON.stringify(block);
    page.body.append(script);
    sendMessage.mockImplementation(async (message) => {
      const { result } = message as { result: { kind: string } };
      return { ok: true, value: result.kind === 'other-page' ? { kind: 'reload' } : readNote };
    });
  });

  afterEach(() => {
    history.pushState(null, '', '/');
  });

  const sent = () => sendMessage.mock.calls.map(([message]) => message);
  const otherPage = (car: string) => ({
    type: 'car-page-seen',
    id: car,
    result: { kind: 'other-page' },
  });

  test('notes the car page that was loaded', async () => {
    await load(`/vehicle-details/${id}`);
    expect(sent()).toHaveLength(1);
    expect(said()).toBe('1 option read.');
  });

  test('asks for a reload on a move from a search to a car page', async () => {
    await load('/used-cars');
    expect(sendMessage).not.toHaveBeenCalled();
    await move(`/vehicle-details/${other}`);
    expect(sent()).toEqual([otherPage(other)]);
    expect(said()).toBe("Reload this page to read this car's options");
  });

  test("sends nothing of the first car's on a move to another", async () => {
    await load(`/vehicle-details/${id}`);
    sendMessage.mockClear();
    await move(`/vehicle-details/${other}`);
    expect(sent()).toEqual([otherPage(other)]);
    expect(said()).toBe("Reload this page to read this car's options");
  });

  test('takes the note away on a move to a page that is not a car page', async () => {
    await load(`/vehicle-details/${id}`);
    await move('/used-cars');
    expect(noteOf()).toBeNull();
    expect(sent()).toHaveLength(1);
  });

  test('leaves a closed note closed while the car stays the same', async () => {
    await load(`/vehicle-details/${id}`);
    noteOf()!.remove();
    await move(`/vehicle-details/${id}/?photo=2`);
    expect(noteOf()).toBeNull();
    expect(sent()).toHaveLength(1);
  });

  test('sees a move that only changes the text on the page', async () => {
    page.querySelector('main')!.textContent = 'A search';
    await load('/used-cars');
    history.pushState(null, '', `/vehicle-details/${other}`);
    page.querySelector('main')!.firstChild!.nodeValue = 'A car';
    await vi.advanceTimersByTimeAsync(1_000);
    expect(sent()).toEqual([otherPage(other)]);
  });
});

describe('a car page that is read again, after a change', () => {
  const other = '0a1b2c3d-1111-4222-8333-000000000002';
  const judged: Verdicts = { ...verdicts, mileage: { words: 'High miles', tone: 'caution' } };
  const changed: CarPageNote = { ...readNote, verdicts: judged };

  // A page of its own for each test, so that no earlier watcher sees what a later test does.
  let page: Document;
  let readAgain: () => void;
  const noteOf = () => page.querySelector('pick-of-the-lot-note');
  const root = () => noteOf()!.shadowRoot!;
  const said = () => root().querySelector('[role="status"] p')!.textContent;
  const labels = () => [...root().querySelectorAll('li')].map((item) => item.textContent);
  const buttons = () => [...root().querySelectorAll('button')].map((each) => each.textContent);
  const close = () => root().querySelector<HTMLButtonElement>('[aria-label^="Close"]')!.click();
  const sent = () => sendMessage.mock.calls.map(([message]) => message as { again?: boolean });
  const failure = { ok: false, error: 'storage' };
  const couldNotSave = "Couldn't save what this page says. Try again.";
  const askForReload = "Reload this page to read this car's options";

  const wait = () => vi.advanceTimersByTimeAsync(1_000);

  /** Loads the page at this path, with a data block that is the block of the car with `id`. */
  async function load(path = `/vehicle-details/${id}`): Promise<void> {
    history.pushState(null, '', path);
    readAgain = followCarPages(page);
    await wait();
  }

  /** What the site does on a move within it: a new address, and then other things on the page. */
  async function move(path: string): Promise<void> {
    history.pushState(null, '', path);
    page.querySelector('main')!.textContent = path;
    await wait();
  }

  /** What the content script does on `judgements-changed`. */
  async function change(): Promise<void> {
    readAgain();
    await wait();
  }

  /** The answer to the next message, which is given when `reply` is called. */
  function held(): (answer: unknown) => void {
    let reply: (answer: unknown) => void = () => {};
    sendMessage.mockImplementationOnce(
      () =>
        new Promise((done) => {
          reply = done;
        }),
    );
    return (answer) => reply(answer);
  }

  beforeEach(() => {
    page = document.implementation.createHTMLDocument('Made up');
    page.body.innerHTML = '<main></main>';
    const script = page.createElement('script');
    script.id = '__NEXT_DATA__';
    script.type = 'application/json';
    script.textContent = JSON.stringify(block);
    page.body.append(script);
  });

  afterEach(() => {
    history.pushState(null, '', '/');
  });

  test('sends the page once more, with again, and changes the note in place', async () => {
    await load();
    const host = noteOf();
    const closeButton = root().querySelector('button');
    answers(changed);
    await change();
    expect(sent()).toEqual([sent()[0], { ...sent()[0], again: true }]);
    expect(sent()[0]).not.toHaveProperty('again');
    expect(noteOf()).toBe(host);
    expect(page.querySelectorAll('pick-of-the-lot-note')).toHaveLength(1);
    // The button stays the one that it was, so the keyboard's focus stays on it.
    expect(root().querySelector('button')).toBe(closeButton);
    expect(labels()).toContain('High miles');
    expect(labels()).not.toContain('Not judged');
    expect(root().querySelectorAll('ul')).toHaveLength(1);
    expect(root().querySelector('[role="status"]')!.lastElementChild!.tagName).toBe('P');
  });

  test('changes the words, and takes the verdicts away when there are none to give', async () => {
    await load();
    answers({ kind: 'gone' });
    await change();
    expect(said()).toBe('This car is no longer for sale.');
    expect(root().querySelector('ul')).toBeNull();
    answers(changed);
    await change();
    expect(said()).toBe('1 option read.');
    expect(labels()).toContain('High miles');
  });

  test('touches nothing in a note that says the same, so that it is not announced again', async () => {
    await load();
    const seen = vi.fn();
    const watcher = new MutationObserver(seen);
    watcher.observe(root(), { subtree: true, childList: true, characterData: true });
    await change();
    await change();
    expect(sent()).toHaveLength(3);
    expect(seen).not.toHaveBeenCalled();
    watcher.disconnect();
  });

  test('says what holds last when the change comes before the words are in the note', async () => {
    history.pushState(null, '', `/vehicle-details/${id}`);
    readAgain = followCarPages(page);
    await vi.advanceTimersByTimeAsync(0);
    expect(said()).toBe('');
    answers(changed);
    readAgain();
    await wait();
    expect(labels()).toContain('High miles');
    expect(root().querySelectorAll('ul')).toHaveLength(1);
  });

  test('shows only the answer to what was asked last', async () => {
    await load();
    const reply = held();
    readAgain();
    answers(changed);
    await change();
    reply({ ok: true, value: { kind: 'gone' } });
    await wait();
    expect(said()).toBe('1 option read.');
    expect(labels()).toContain('High miles');
  });

  test('leaves a closed note closed until the next page', async () => {
    await load();
    close();
    answers(changed);
    await change();
    expect(noteOf()).toBeNull();
    // It's still sent, as the change may be what stores the car.
    expect(sent()).toHaveLength(2);
    await move(`/vehicle-details/${other}`);
    expect(noteOf()).not.toBeNull();
    await move('/used-cars');
    await move(`/vehicle-details/${id}`);
    expect(labels()).toContain('High miles');
  });

  test('keeps asking for a reload, also when the worker then fails', async () => {
    answers({ kind: 'reload' });
    await load();
    await change();
    expect(said()).toBe(askForReload);
    expect(buttons()).toEqual(['Reload', 'Close']);
    sendMessage.mockResolvedValue(failure);
    await change();
    expect(said()).toBe(askForReload);
    expect(buttons()).toEqual(['Reload', 'Close']);
  });

  test('gives a car whose model was just added its note', async () => {
    answers({ kind: 'none' });
    await load();
    expect(noteOf()).toBeNull();
    answers(readNote);
    await change();
    expect(said()).toBe('1 option read.');
    expect(sent()[1]).toHaveProperty('again', true);
  });

  // A tab of cards may reach the worker first: it stores the car without options, and `again` then writes nothing.
  const fromCard: CarPageNote = { ...readNote, options: 0 };

  test('sends the page as a first read when only its card was stored first', async () => {
    answers({ kind: 'none' });
    await load();
    sendMessage.mockResolvedValueOnce({ ok: true, value: fromCard });
    answers(readNote);
    await change();
    expect(sent().map(({ again }) => again)).toEqual([undefined, true, undefined]);
    expect(said()).toBe('1 option read.');
    await change();
    expect(sent().at(-1)).toHaveProperty('again', true);
  });

  test('asks no more than once when no option is stored of that first read either', async () => {
    await load();
    answers(fromCard);
    await change();
    expect(sent().map(({ again }) => again)).toEqual([undefined, true, undefined]);
    expect(said()).toBe('0 options read.');
  });

  test('marks a car as gone when only its card was stored first', async () => {
    const details = { ...block.props.pageProps.vehicleDetails, isUnavailable: true };
    const gone = { ...block, props: { pageProps: { vehicleDetails: details } } };
    page.querySelector('#__NEXT_DATA__')!.textContent = JSON.stringify(gone);
    answers({ kind: 'none' });
    await load();
    sendMessage.mockResolvedValueOnce({ ok: true, value: fromCard });
    answers({ kind: 'gone' });
    await change();
    expect(sent().map(({ again }) => again)).toEqual([undefined, true, undefined]);
    expect(said()).toBe('This car is no longer for sale.');
  });

  test('takes the note away when its model is removed, and gives it back with the model', async () => {
    await load();
    answers({ kind: 'none' });
    await change();
    expect(noteOf()).toBeNull();
    answers(changed);
    await change();
    expect(labels()).toContain('High miles');
  });

  test('puts the note back when the site took it off the page', async () => {
    await load();
    noteOf()!.remove();
    await change();
    expect(said()).toBe('1 option read.');
  });

  test('says in the note that the car could not be checked, until it can be', async () => {
    await load();
    const host = noteOf();
    sendMessage.mockResolvedValue({ ok: false, error: 'failed' });
    await change();
    expect(said()).toBe("Pick of the Lot couldn't check this car. Reload the page to try again.");
    expect(root().querySelector('ul')).toBeNull();
    answers(readNote);
    await change();
    expect(said()).toBe('1 option read.');
    expect(noteOf()).toBe(host);
    expect(sent().map(({ again }) => again)).toEqual([undefined, true, true]);
  });

  test('sends a page that the worker never took as a new sighting, until it takes it', async () => {
    sendMessage.mockResolvedValue(failure);
    await load();
    expect(said()).toBe(couldNotSave);
    await change();
    answers({ kind: 'reload' });
    await change();
    expect(said()).toBe(askForReload);
    expect(buttons()).toEqual(['Reload', 'Close']);
    await change();
    expect(sent().map(({ again }) => again)).toEqual([undefined, undefined, undefined, true]);
  });

  test('stops without a word when the extension was updated with the page open', async () => {
    await load();
    const before = root().innerHTML;
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    sendMessage.mockRejectedValue(new Error('Extension context invalidated.'));
    await change();
    expect(root().innerHTML).toBe(before);
  });

  test('sends nothing on a page that is not a car page', async () => {
    await load('/used-cars');
    await change();
    expect(sendMessage).not.toHaveBeenCalled();
    await move(`/vehicle-details/${id}`);
    await move('/used-cars');
    sendMessage.mockClear();
    await change();
    expect(sendMessage).not.toHaveBeenCalled();
    expect(noteOf()).toBeNull();
  });
});
