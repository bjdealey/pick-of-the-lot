// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CarPageNote } from '@pick-of-the-lot/shared';
import { carIdOf, noteCarPage, noteText } from './car-note.ts';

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

const readNote: CarPageNote = { kind: 'read', options: 1, missing: [], notListed: [] };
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
const words = () => noteRoot().querySelector('[role="status"]')?.textContent;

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
  vi.stubGlobal('chrome', { runtime: { sendMessage } });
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
    noteText({ kind: 'read', options, missing, notListed });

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
    answers({ kind: 'read', options: 2, missing: ['<img src=x>'], notListed: [] });
    await note();
    expect(noteRoot().querySelector('img')).toBeNull();
    expect(words()).toBe('2 options read. Missing: <img src=x>.');
  });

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

  test.each<[string, () => void]>([
    ['a car of no saved model', () => answers({ kind: 'none' })],
    ['a worker that could not save', () => failed()],
    ['an extension that was updated', () => gone()],
  ])('shows no note for %s', async (_, arrange) => {
    arrange();
    await note();
    expect(hosts()).toHaveLength(0);
  });

  function failed(): void {
    sendMessage.mockResolvedValue({ ok: false, error: 'storage' });
  }

  function gone(): void {
    sendMessage.mockRejectedValue(new Error('Extension context invalidated.'));
  }
});
