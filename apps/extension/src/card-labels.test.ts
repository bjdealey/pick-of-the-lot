// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CarId, Label, SeenCar } from '@pick-of-the-lot/shared';
import { labelCards, newPageLoad } from './card-labels.ts';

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
const troubles = () => [...document.querySelectorAll('pick-of-the-lot-trouble')];
const troubleRoot = () => troubles()[0]!.shadowRoot!;
const hostOf = (element: Element) => element.querySelector('pick-of-the-lot-labels');
const itemsOf = (element: Element) => [...hostOf(element)!.shadowRoot!.querySelectorAll('li')];
const labelsOf = (element: Element) =>
  [...(hostOf(element)?.shadowRoot?.querySelectorAll('li') ?? [])].map((item) => item.textContent);

beforeEach(() => {
  labelled = {};
  sendMessage.mockReset().mockImplementation(answer);
  vi.stubGlobal('chrome', { runtime: { id: 'made-up', sendMessage } });
});

afterEach(() => {
  vi.useRealTimers();
  for (const host of troubles()) host.remove();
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

test("starts the strip with the product's name, in Arial and at 12 pixels", async () => {
  labelled = { [idOf(1)]: heavy };
  show(card(1));
  await labelCards(cards());
  const root = hostOf(cards()[0]!)!.shadowRoot!;
  const name = root.querySelector('ul')!.previousElementSibling!;
  expect(name.textContent).toBe('Pick of the Lot');
  // The list has the name already, so a screen reader hears it once.
  expect(name.getAttribute('aria-hidden')).toBe('true');
  expect(name.className).toBe('name');
  const styles = root.querySelector('style')!.textContent;
  expect(styles).toMatch(/\.name \{[^}]*font-size: 12px;/);
  expect(styles).toContain('font: 400 14px/1.4 Arial, sans-serif;');
  expect(styles).not.toMatch(/url\(|@import|@font-face|\bInter\b|prefers-color-scheme/);
});

test('gives each label the tone of what it says, with its mark', async () => {
  labelled = {
    [idOf(1)]: [
      { kind: 'not-listed', name: 'Tow bar', more: 0 },
      { kind: 'heavy-miles' },
      { kind: 'good-price' },
    ],
    [idOf(2)]: [{ kind: 'score', score: 70 }, { kind: 'looks-good' }],
  };
  show(card(1), card(2));
  await labelCards(cards());
  const shown = cards().map((element) =>
    itemsOf(element).map((item) => [
      item.textContent,
      item.dataset.tone,
      item.querySelector('svg')?.getAttribute('aria-hidden'),
    ]),
  );
  expect(shown).toEqual([
    [
      ['Not listed: Tow bar', 'caution', 'true'],
      ['Heavy miles', 'bad', 'true'],
      ['Good price', 'good', 'true'],
    ],
    [
      ['Score 70 out of 100', 'caution', 'true'],
      ['Looks good', 'good', 'true'],
    ],
  ]);
});

test('shows "Score 92", which a screen reader hears as out of 100', async () => {
  labelled = { [idOf(1)]: [{ kind: 'score', score: 92 }, { kind: 'looks-good' }] };
  show(card(1));
  await labelCards(cards());
  const [score, other] = itemsOf(cards()[0]!);
  // What only a screen reader gets is in an element of its own, which the strip's style keeps out of sight.
  const heard = score!.querySelector('.heard')!;
  expect(heard.textContent).toBe(' out of 100');
  expect(heard.getAttribute('aria-hidden')).toBeNull();
  expect(score!.textContent).toBe('Score 92 out of 100');
  heard.remove();
  expect(score!.textContent).toBe('Score 92');
  expect(other!.querySelector('.heard')).toBeNull();
  const styles = hostOf(cards()[0]!)!.shadowRoot!.querySelector('style')!.textContent;
  expect(styles).toMatch(/\.heard \{[^}]*position: absolute;[^}]*clip-path: inset\(50%\);/);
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

/** What is left of `chrome.runtime` for a page that was open while the extension was updated: no id. */
const contextGone = () => vi.stubGlobal('chrome', { runtime: { sendMessage } });

const rejected = () => Promise.reject(new Error('Receiving end does not exist.'));
const noAnswer = async () => undefined as never;

test.each<[string, () => Promise<never>]>([
  ['the message is rejected', () => Promise.reject(new Error('Extension context invalidated.'))],
  ['there is no answer', noAnswer],
])(
  'leaves the page as it was, without a word, when the context is gone and %s',
  async (_, fails) => {
    contextGone();
    sendMessage.mockImplementation(fails);
    show(...Array.from({ length: 101 }, (_, n) => card(n)));
    const before = document.body.innerHTML;
    await expect(labelCards(cards())).resolves.toBeUndefined();
    expect(document.body.innerHTML).toBe(before);
    expect(sendMessage).toHaveBeenCalledTimes(1);
  },
);

test.each<[string, () => Promise<never>]>([
  ['the message is rejected', rejected],
  ['there is no answer', noAnswer],
  ['the worker could not save', async () => ({ ok: false, error: 'storage' }) as never],
  ['the worker could not work them out', async () => ({ ok: false, error: 'failed' }) as never],
])('says in one line that the cars could not be checked when %s', async (_, fails) => {
  vi.useFakeTimers();
  sendMessage.mockImplementation(fails);
  show(...Array.from({ length: 101 }, (_, n) => card(n)));
  const before = document.body.innerHTML;
  await expect(labelCards(cards())).resolves.toBeUndefined();
  await vi.runAllTimersAsync();

  expect(troubles()).toHaveLength(1);
  const line = troubleRoot().querySelector('[role="status"]');
  expect(line?.textContent).toBe(
    "Pick of the Lot couldn't check these cars. Reload the page to try again.",
  );
  expect([...troubleRoot().querySelectorAll('button')].map((each) => each.textContent)).toEqual([
    'Close',
  ]);
  // Nothing else on the page is changed.
  troubles()[0]!.remove();
  expect(document.body.innerHTML).toBe(before);
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

test.each<[string, () => Promise<never>]>([
  ['the message is rejected', rejected],
  ['there is no answer', noAnswer],
])('keeps the labels that the cards have when %s', async (_, fails) => {
  labelled = { [idOf(1)]: heavy };
  show(card(1));
  const load = newPageLoad();
  await labelCards(cards(), load);
  sendMessage.mockImplementation(fails);

  await labelCards(cards(), load, true);

  expect(labelsOf(cards()[0]!)).toEqual(['Heavy miles', 'Open to check options']);
  expect(troubles()).toHaveLength(1);
});

test('takes the line away at the next good answer', async () => {
  sendMessage.mockImplementationOnce(rejected);
  show(card(1));
  const load = newPageLoad();
  await labelCards(cards(), load);
  expect(troubles()).toHaveLength(1);

  await labelCards(cards(), load, true);

  expect(troubles()).toHaveLength(0);
});

test('sends the cards that got no answer again, with the next that are new', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: heavy };
  sendMessage.mockImplementationOnce(noAnswer);
  show(card(1));
  const load = newPageLoad();
  await labelCards(cards(), load);

  document.body.insertAdjacentHTML('beforeend', card(2));
  await labelCards([cards()[1]!], load);

  // As a sighting of both: the worker has answered for neither before.
  const [, second] = sendMessage.mock.calls.map(([message]) => message);
  expect(second).toMatchObject({ cars: [{ id: idOf(2) }, { id: idOf(1) }] });
  expect(second).not.toHaveProperty('again');
  expect(cards().map(labelsOf)).toEqual([
    ['Heavy miles', 'Open to check options'],
    ['Heavy miles', 'Open to check options'],
  ]);
});
