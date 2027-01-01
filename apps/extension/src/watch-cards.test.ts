// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CarId, Label, SeenCar } from '@pick-of-the-lot/shared';
import { readCard } from './cards.ts';
import { watchCards } from './watch-cards.ts';

// The real reading, watched, to see which cards are read.
vi.mock('./cards.ts', async (actual) => {
  const cards = await actual<typeof import('./cards.ts')>();
  return { ...cards, readCard: vi.fn(cards.readCard) };
});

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
  again?: boolean;
}

const heavy: Label[] = [{ kind: 'heavy-miles' }];
const high: Label[] = [{ kind: 'high-miles' }];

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

// A page of its own for each test, so that no earlier watcher sees what a later test does.
let page: Document;
const listOf = () => page.querySelector('main')!;
const cards = () => [...page.querySelectorAll('article')];
const cardAt = (index: number) => cards()[index]!;
const troubles = () => [...page.querySelectorAll('pick-of-the-lot-trouble')];
const add = (...html: string[]) => listOf().insertAdjacentHTML('beforeend', html.join(''));
const hostsOf = (element: Element) => element.querySelectorAll('pick-of-the-lot-labels');
const labelsOf = (element: Element) =>
  [...hostsOf(element)].flatMap((host) =>
    [...host.shadowRoot!.querySelectorAll('li')].map((item) => item.textContent),
  );

/** Every id that has been sent, message by message. */
const sent = () => sendMessage.mock.calls.map(([message]) => message.cars.map(({ id }) => id));
const readIds = () =>
  vi.mocked(readCard).mock.calls.map(([element]) => element.getAttribute('data-vehicle-id'));

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Starts watching a page with these cards, and waits until they are labelled. Returns what reads them all again. */
async function watch(...html: string[]): Promise<() => void> {
  listOf().innerHTML = html.join('');
  const readAgain = watchCards(page);
  await pass(0);
  return readAgain;
}

/** The site reuses the first card for another car: it changes what is there, and keeps the elements. */
function reuse(element: Element, n: number, miles = '12,345'): void {
  element.setAttribute('data-vehicle-id', idOf(n));
  element.querySelector('li')!.firstChild!.textContent = `${miles} miles`;
}

beforeEach(() => {
  vi.useFakeTimers();
  page = document.implementation.createHTMLDocument('Made up');
  page.body.innerHTML = '<main></main>';
  labelled = {};
  sendMessage.mockReset().mockImplementation(answer);
  vi.mocked(readCard).mockClear();
  vi.stubGlobal('chrome', { runtime: { id: 'made-up', sendMessage } });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('labels the cards that the page has already, without a wait', async () => {
  labelled = { [idOf(1)]: heavy };
  await watch(card(1), card(2));
  expect(sent()).toEqual([[idOf(1), idOf(2)]]);
  expect(labelsOf(cardAt(0))).toEqual(['Heavy miles']);
});

test('gathers the changes for 300 ms, from the first of them, into one reading', async () => {
  labelled = { [idOf(2)]: heavy, [idOf(3)]: high };
  await watch(card(1));
  sendMessage.mockClear();
  vi.mocked(readCard).mockClear();

  add(card(2));
  await pass(200);
  // A later change doesn't start the wait again, so a page that never rests is still read.
  add(card(3));
  await pass(99);
  expect(readCard).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();

  await pass(1);
  expect(sent()).toEqual([[idOf(2), idOf(3)]]);
  expect(labelsOf(cardAt(1))).toEqual(['Heavy miles']);
  expect(labelsOf(cardAt(2))).toEqual(['High miles']);
});

test('reads only the cards that are new or changed', async () => {
  await watch(card(1), card(2), card(3));
  vi.mocked(readCard).mockClear();

  add(card(4));
  cardAt(1).setAttribute('data-vehicle-price', '19000');
  await pass(300);

  expect(readIds().sort()).toEqual([idOf(2), idOf(4)]);
  expect(sent()[1]!.sort()).toEqual([idOf(2), idOf(4)]);
});

test('finds the cards inside what the site adds', async () => {
  await watch();
  const results = page.createElement('div');
  results.innerHTML = `<section>${card(1)}</section>`;
  listOf().append(results);
  await pass(300);
  expect(sent()).toEqual([[idOf(1)]]);
});

test('sends nothing when a card changes and what it says does not', async () => {
  labelled = { [idOf(1)]: heavy };
  await watch(card(1));
  cardAt(0).querySelector('button')!.textContent = 'Reserved';
  cardAt(0).querySelector('h3')!.append(page.createElement('span'));
  await pass(300);
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(labelsOf(cardAt(0))).toEqual(['Heavy miles']);
});

test('reads nothing for changes that are not to a card', async () => {
  await watch(card(1));
  vi.mocked(readCard).mockClear();
  page.querySelector('main')!.before(page.createElement('nav'));
  page.body.append('Some more text');
  await pass(1_000);
  expect(readCard).not.toHaveBeenCalled();
});

test('never reads a card again for its own labels, put on or taken off', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: high };
  await watch(card(1));
  await pass(1_000);
  expect(readCard).toHaveBeenCalledTimes(1);
  expect(sendMessage).toHaveBeenCalledTimes(1);

  reuse(cardAt(0), 2);
  await pass(5_000);
  expect(readCard).toHaveBeenCalledTimes(2);
  expect(sendMessage).toHaveBeenCalledTimes(2);
});

test('takes the old labels off a card that is reused for another car, and gives it its own', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: high };
  await watch(card(1));
  const reused = cardAt(0);

  reuse(reused, 2);
  await pass(300);

  expect(hostsOf(reused)).toHaveLength(1);
  expect(labelsOf(reused)).toEqual(['High miles']);
  expect(reused.lastElementChild).toBe(hostsOf(reused)[0]);
});

test.each([
  ['a car without labels', (element: Element) => reuse(element, 2)],
  [
    'a car that can not be read',
    (element: Element) => element.removeAttribute('data-vehicle-price'),
  ],
  ['a new car', (element: Element) => reuse(element, 2, '10')],
])('leaves no labels on a card that is reused for %s', async (_, change) => {
  labelled = { [idOf(1)]: heavy };
  await watch(card(1));
  change(cardAt(0));
  await pass(300);
  expect(hostsOf(cardAt(0))).toHaveLength(0);
});

test('reads a card again when only a text in it changes', async () => {
  await watch(card(1));
  cardAt(0).querySelector('li')!.firstChild!.textContent = '15,000 miles';
  await pass(300);
  expect(sendMessage.mock.calls[1]![0].cars[0]!.mileage).toBe(15000);
});

test('puts the labels back, without asking again, when the site writes a card anew', async () => {
  labelled = { [idOf(1)]: heavy };
  await watch(card(1));
  const template = page.createElement('template');
  template.innerHTML = card(1);
  cardAt(0).replaceChildren(...template.content.firstElementChild!.childNodes);
  expect(hostsOf(cardAt(0))).toHaveLength(0);

  await pass(300);
  expect(labelsOf(cardAt(0))).toEqual(['Heavy miles']);
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

test('does not put the labels of one car on a card that shows another by the time they come', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: high };
  let reply = () => {};
  sendMessage.mockImplementationOnce(
    (message) =>
      new Promise((done) => {
        reply = () => done(answer(message));
      }),
  );
  await watch(card(1));

  reuse(cardAt(0), 2);
  reply();
  await pass(0);
  expect(hostsOf(cardAt(0))).toHaveLength(0);

  await pass(300);
  expect(labelsOf(cardAt(0))).toEqual(['High miles']);
});

test('does not read a card that has gone from the page by the time of the reading', async () => {
  await watch();
  add(card(1));
  await pass(100);
  cardAt(0).remove();
  await pass(300);
  expect(readCard).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();
});

test('tells of later cards that can not be read only when no card of the page could be', async () => {
  await watch(card(1, { price: 'POA' }));
  expect(sendMessage.mock.calls).toEqual([[{ type: 'cards-seen', cars: [], unreadable: 1 }]]);
  add(card(2));
  await pass(300);
  sendMessage.mockClear();

  add(card(3, { price: 'POA' }));
  await pass(300);
  expect(sendMessage).not.toHaveBeenCalled();
});

test('stops watching, without an error, when the extension was updated', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: high };
  await watch(card(1));
  // A line from an earlier trouble goes too: the page is told nothing more.
  sendMessage.mockImplementationOnce(async () => undefined as never);
  add(card(5));
  await pass(300);
  expect(troubles()).toHaveLength(1);
  vi.stubGlobal('chrome', { runtime: { sendMessage } });
  sendMessage.mockImplementation(() => {
    throw new Error('Extension context invalidated.');
  });
  add(card(2));
  await pass(300);
  // Labels that can no longer be kept right are taken off: the site may reuse any card.
  expect(page.querySelectorAll('pick-of-the-lot-labels')).toHaveLength(0);
  expect(troubles()).toHaveLength(0);
  vi.mocked(readCard).mockClear();
  sendMessage.mockClear();

  add(card(3));
  reuse(cardAt(0), 4);
  await pass(5_000);
  expect(readCard).not.toHaveBeenCalled();
  expect(sendMessage).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

test('stops watching when the first message can not be sent', async () => {
  vi.stubGlobal('chrome', { runtime: { sendMessage } });
  sendMessage.mockRejectedValue(new Error('Extension context invalidated.'));
  await watch(card(1));
  add(card(2));
  await pass(5_000);
  expect(sendMessage).toHaveBeenCalledTimes(1);
  expect(troubles()).toHaveLength(0);
});

test.each<[string, () => Promise<never>]>([
  ['rejected', () => Promise.reject(new Error('Receiving end does not exist.'))],
  ['not answered', async () => undefined as never],
])('goes on reading the page after a message was %s', async (_, fails) => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: high };
  sendMessage.mockImplementationOnce(fails);
  await watch(card(1));
  expect(troubles()).toHaveLength(1);

  add(card(2));
  await pass(300);

  expect(cards().map(labelsOf)).toEqual([['Heavy miles'], ['High miles']]);
  expect(troubles()).toHaveLength(0);
});

test('has one line, however many messages are not answered', async () => {
  sendMessage.mockResolvedValue(undefined as never);
  await watch(card(1));
  add(card(2));
  await pass(300);
  expect(sendMessage).toHaveBeenCalledTimes(2);
  expect(troubles()).toHaveLength(1);
});

test('does not send again for a change that leaves a card saying what it did', async () => {
  sendMessage.mockImplementationOnce(async () => undefined as never);
  await watch(card(1));
  cardAt(0).querySelector('button')!.textContent = 'Reserved';
  await pass(5_000);
  expect(sendMessage).toHaveBeenCalledTimes(1);
});

test('sends again, as a new sighting, a card that got no answer, when asked to send all', async () => {
  sendMessage.mockImplementationOnce(async () => undefined as never);
  labelled = { [idOf(1)]: heavy };
  const readAgain = await watch(card(1));

  readAgain();
  await pass(0);

  expect(sendMessage.mock.calls.map(([message]) => message.again)).toEqual([undefined, undefined]);
  expect(labelsOf(cardAt(0))).toEqual(['Heavy miles']);
  expect(troubles()).toHaveLength(0);
});

test('sends again, not as a new sighting, the cards whose labels got no answer', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: heavy };
  const readAgain = await watch(card(1));
  sendMessage.mockImplementationOnce(async () => undefined as never);
  labelled = { [idOf(1)]: high, [idOf(2)]: heavy };
  readAgain();
  await pass(0);
  expect(labelsOf(cardAt(0))).toEqual(['Heavy miles']);
  sendMessage.mockClear();

  add(card(2));
  await pass(300);

  expect(
    sendMessage.mock.calls.map(([{ cars, again }]) => [cars.map(({ id }) => id), again]),
  ).toEqual([
    [[idOf(2)], undefined],
    [[idOf(1)], true],
  ]);
  expect(cards().map(labelsOf)).toEqual([['High miles'], ['Heavy miles']]);
});

test('goes on watching after the worker could not save', async () => {
  sendMessage.mockImplementationOnce(async () => ({ ok: false, error: 'storage' }) as never);
  labelled = { [idOf(2)]: heavy };
  await watch(card(1));
  add(card(2));
  await pass(300);
  expect(labelsOf(cardAt(1))).toEqual(['Heavy miles']);
});

test('sends all its cards again when asked, and shows what the worker then says', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: heavy };
  const readAgain = await watch(card(1), card(2), card(3));

  // A mileage number, a model's must-haves or a car has changed since.
  labelled = { [idOf(1)]: high, [idOf(3)]: heavy };
  readAgain();
  await pass(0);

  expect(sent()).toEqual([
    [idOf(1), idOf(2), idOf(3)],
    [idOf(1), idOf(2), idOf(3)],
  ]);
  // Marked, so that the worker doesn't take it for a new sighting of them.
  expect(sendMessage.mock.calls.map(([message]) => message.again)).toEqual([undefined, true]);
  expect(cards().map(labelsOf)).toEqual([['High miles'], [], ['Heavy miles']]);
  expect(cards().map((element) => hostsOf(element).length)).toEqual([1, 0, 1]);
});

test('sends as seen the cards that are new or changed when it is asked to send them again', async () => {
  labelled = { [idOf(1)]: heavy, [idOf(2)]: heavy, [idOf(3)]: high };
  const readAgain = await watch(card(1), card(2));
  sendMessage.mockClear();

  // The site has changed the page, and the changes are still being gathered.
  cardAt(1).setAttribute('data-vehicle-price', '19000');
  add(card(3));
  readAgain();
  await pass(300);

  expect(
    sendMessage.mock.calls.map(([{ cars, again }]) => [cars.map(({ id }) => id), again]),
  ).toEqual([
    [[idOf(2), idOf(3)], undefined],
    [[idOf(1)], true],
  ]);
  expect(cards().map(labelsOf)).toEqual([['Heavy miles'], ['Heavy miles'], ['High miles']]);
});

test('drops an answer from before it was asked to send them again', async () => {
  labelled = { [idOf(1)]: heavy };
  let reply = () => {};
  sendMessage.mockImplementationOnce(
    (message) =>
      new Promise((done) => {
        const old = answer(message);
        reply = () => done(old);
      }),
  );
  const readAgain = await watch(card(1));

  labelled = {};
  readAgain();
  await pass(0);
  reply();
  await pass(0);

  expect(hostsOf(cardAt(0))).toHaveLength(0);
});

test('does not tell again of cards when none of the page could be read', async () => {
  const readAgain = await watch(card(1, { price: 'POA' }));
  sendMessage.mockClear();
  readAgain();
  await pass(0);
  // A later good read elsewhere may have cleared the trouble, and this one is no newer than that.
  expect(sendMessage).not.toHaveBeenCalled();
});
