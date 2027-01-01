// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CarId, Label, SeenCar } from '@pick-of-the-lot/shared';
import { labelCards } from './card-labels.ts';

const idOf = (n: number) => `0a1b2c3d-1111-4222-8333-${String(n).padStart(12, '0')}`;

// Made up by hand, with only the structure that is read.
const card = (n: number, { price = '21500', miles = '12,345' } = {}) => `
  <article data-vehicle-id="${idOf(n)}" data-vehicle-make="BMW" data-vehicle-model="X5"
    data-vehicle-price="${price}">
    <h3><a href="/vehicle-details/${idOf(n)}">BMW X5</a></h3>
    <ul><li>${miles} miles</li></ul>
    <button type="button">Reserve</button>
  </article>`;

interface Sent {
  type: string;
  cars: SeenCar[];
  unreadable: number;
}

const heavy: Label[] = [{ kind: 'heavy-miles' }, { kind: 'unread' }];

/** What the worker answers: these labels for the cars that are sent, and for no other. */
let labelled: Record<CarId, Label[]>;
const answer = async ({ cars }: Sent) => ({
  ok: true,
  value: {
    labels: Object.fromEntries(
      cars.flatMap(({ id }) => (labelled[id] ? [[id, labelled[id]]] : [])),
    ),
  },
});
const sendMessage = vi.fn(answer);

const show = (...cards: string[]) => {
  document.body.innerHTML = cards.join('');
};
const cards = () => [...document.querySelectorAll('article')];
const hostOf = (element: Element) => element.querySelector('pick-of-the-lot-labels');
const labelsOf = (element: Element) =>
  [...(hostOf(element)?.shadowRoot?.querySelectorAll('li') ?? [])].map((item) => item.textContent);

beforeEach(() => {
  labelled = {};
  sendMessage.mockReset().mockImplementation(answer);
  vi.stubGlobal('chrome', { runtime: { sendMessage } });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

test('sends the cards, and how many could not be read', async () => {
  show(card(1), card(2, { price: 'POA' }), card(3, { miles: '10' }));
  await labelCards(cards());
  expect(sendMessage.mock.calls).toEqual([
    [
      {
        type: 'cards-seen',
        cars: [{ id: idOf(1), make: 'BMW', model: 'X5', price: 21500, mileage: 12345 }],
        unreadable: 1,
      },
    ],
  ]);
});

test('puts each card its labels, as a named list in a shadow root', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: [{ kind: 'missing', name: 'Tow bar', more: 2 }] };
  show(card(1), card(2));
  await labelCards(cards());
  const [first, second] = cards();
  expect(labelsOf(first!)).toEqual(['Heavy miles', 'Open to check options']);
  expect(labelsOf(second!)).toEqual(['Missing: Tow bar +2']);
  const list = hostOf(first!)!.shadowRoot!.querySelector('ul');
  expect(list?.getAttribute('aria-label')).toBe('Pick of the Lot');
});

test('adds nothing to a card without labels, of another model or that can not be read', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(3)]: [] };
  // The second can't be read, though it has the id of a car that gets labels.
  show(card(1), card(1, { price: 'POA' }), card(2), card(3), card(1, { miles: '10' }));
  await labelCards(cards());
  expect(cards().map((element) => hostOf(element) !== null)).toEqual([
    true,
    false,
    false,
    false,
    false,
  ]);
});

test('puts the labels after all that a card has, and moves nothing', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: heavy };
  show(card(1), card(2));
  const before = cards().map((element) => [element, ...element.children]);
  await labelCards(cards());
  const after = cards();
  expect(after).toEqual(before.map(([element]) => element));
  after.forEach((element, index) => {
    expect([element, ...element.children]).toEqual([...before[index]!, hostOf(element)]);
  });
});

test('shows a name from Settings as text, never as markup', async () => {
  const name = '<img src="x" onerror="alert(1)">';
  labelled = { [idOf(1)]: [{ kind: 'not-listed', name, more: 0 }] };
  show(card(1));
  await labelCards(cards());
  expect(labelsOf(cards()[0]!)).toEqual([`Not listed: ${name}`]);
  expect(hostOf(cards()[0]!)!.shadowRoot!.querySelector('img')).toBeNull();
});

test('sends more than 100 cards in messages of at most 100, and counts the unreadable once', async () => {
  const numbers = Array.from({ length: 250 }, (_, n) => n);
  labelled = Object.fromEntries(numbers.map((n) => [idOf(n), heavy]));
  show(...numbers.map((n) => card(n)), card(999, { price: 'POA' }));
  await labelCards(cards());
  const sent = sendMessage.mock.calls.map(([message]) => message);
  expect(sent.map(({ cars }) => cars.length)).toEqual([100, 100, 50]);
  expect(sent.map(({ unreadable }) => unreadable)).toEqual([1, 0, 0]);
  expect(sent.flatMap(({ cars }) => cars.map(({ id }) => id))).toEqual(numbers.map(idOf));
  expect(cards().filter((element) => hostOf(element) !== null)).toHaveLength(250);
});

test('still tells of a page where no card can be read', async () => {
  show(card(1, { price: 'POA' }));
  await labelCards(cards());
  expect(sendMessage.mock.calls).toEqual([[{ type: 'cards-seen', cars: [], unreadable: 1 }]]);
});

test.each([
  ['has no cards', '<main><p>About us</p></main>'],
  ['has only new cars', card(1, { miles: '10' })],
  // Some card could be read, so the page isn't one to tell the shortlist of.
  [
    'has new cars and a card that can not be read',
    card(1, { miles: '10' }) + card(2, { price: '' }),
  ],
])('sends nothing from a page that %s', async (_, html) => {
  show(html);
  await labelCards(cards());
  expect(sendMessage).not.toHaveBeenCalled();
});

test.each<[string, () => Promise<never>]>([
  ['the extension was updated', () => Promise.reject(new Error('Extension context invalidated.'))],
  ['the worker could not save', async () => ({ ok: false, error: 'storage' }) as never],
  ['the worker could not work them out', async () => ({ ok: false, error: 'failed' }) as never],
  ['nothing answers', async () => undefined as never],
])('leaves the page as it was, without an error, when %s', async (_, fails) => {
  sendMessage.mockImplementation(fails);
  show(...Array.from({ length: 101 }, (_, n) => card(n)));
  const before = document.body.innerHTML;
  await expect(labelCards(cards())).resolves.toBeUndefined();
  expect(document.body.innerHTML).toBe(before);
  expect(sendMessage).toHaveBeenCalledTimes(1);
});
