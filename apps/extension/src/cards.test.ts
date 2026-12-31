// @vitest-environment jsdom
import { beforeEach, expect, test } from 'vitest';
import { readCards } from './cards.ts';

// Made up by hand, with only the structure that is read.
const id = '0a1b2c3d-1111-4222-8333-444455556666';

interface Sample {
  id?: string | null;
  make?: string | null;
  model?: string | null;
  price?: string | null;
  variant?: string | null;
  mileage?: string | null;
  dealer?: string | null;
  hash?: string;
  extra?: string;
}

function card(sample: Sample = {}): string {
  const {
    id: carId = id,
    make = 'Audi',
    model = 'A3',
    price = '21500',
    variant = '2.0 S Exclusive 5dr Auto, 2025',
    mileage = '12,345 miles',
    dealer = 'Sheffield',
    hash = 'a1B2c',
    extra = '',
  } = sample;
  const attribute = (name: string, value: string | null) =>
    value === null ? '' : ` ${name}="${value}"`;
  const paragraph = (name: string, text: string | null) =>
    text === null ? '' : `<p class="vehicle-card__${name}__${hash}">${text}</p>`;
  return `
    <article
      ${attribute('data-vehicle-id', carId)}
      ${attribute('data-vehicle-make', make)}
      ${attribute('data-vehicle-model', model)}
      ${attribute('data-vehicle-price', price)}
    >
      ${paragraph('variant', variant)}
      <ul>
        <li>Petrol</li>
        ${mileage === null ? '' : `<li>${mileage}</li>`}
        <li>Automatic</li>
      </ul>
      ${paragraph('location', dealer)}
      ${extra}
    </article>`;
}

const read = (...cards: string[]) => {
  document.body.innerHTML = cards.join('');
  return readCards(document);
};

const whole = {
  id,
  make: 'Audi',
  model: 'A3',
  price: 21500,
  variant: '2.0 S Exclusive 5dr Auto',
  year: 2025,
  mileage: 12345,
  dealer: 'Sheffield',
};

beforeEach(() => {
  document.body.innerHTML = '';
});

test('reads each fact of a card', () => {
  expect(read(card())).toStrictEqual({ cars: [whole], unreadable: 0 });
});

test('reads every card in the page, in order, and no other article', () => {
  const other = 'ffffffff-1111-4222-8333-444455556666';
  const page = read(card(), '<article><p>9,000 miles</p></article>', card({ id: other }));
  expect(page.cars.map((car) => car.id)).toEqual([id, other]);
  expect(page.unreadable).toBe(0);
});

test('takes the year after the last comma', () => {
  const [car] = read(card({ variant: '1.5 TSI Black Edition, Comfort Pack, 2023' })).cars;
  expect(car?.variant).toBe('1.5 TSI Black Edition, Comfort Pack');
  expect(car?.year).toBe(2023);
});

test.each(['2.0 S Exclusive 5dr Auto', '2.0 S, Exclusive'])(
  'keeps all of "%s" as the variant, since it ends in no year',
  (variant) => {
    const [car] = read(card({ variant })).cars;
    expect(car?.variant).toBe(variant);
    expect(car).not.toHaveProperty('year');
  },
);

test('reads a card with another hash in its class names the same', () => {
  expect(read(card({ hash: 'Zz9_q' }))).toStrictEqual({ cars: [whole], unreadable: 0 });
});

test('collapses the space around and inside the texts', () => {
  const spaced = card({
    make: ' Audi ',
    variant: '\n  2.0 S Exclusive\n  5dr Auto, 2025\n',
    mileage: '\n  <span>12,345</span>\n  miles\n',
    dealer: '\n  Sheffield\n',
  });
  expect(read(spaced).cars).toStrictEqual([whole]);
});

test.each([
  ['21500', 21500],
  ['21,500', 21500],
  ['£21,500', 21500],
  ['21500.00', 21500],
])('reads the price "%s"', (price, pounds) => {
  expect(read(card({ price })).cars[0]?.price).toBe(pounds);
});

test.each<[string, Sample]>([
  ['no id', { id: '' }],
  ['an id that is no UUID', { id: '12345' }],
  ['an id with more than a UUID', { id: `${id}/../x` }],
  ['no make', { make: null }],
  ['a blank make', { make: '  ' }],
  ['no model', { model: null }],
  ['a blank model', { model: '' }],
  ['no price', { price: null }],
  ['a blank price', { price: '' }],
  ['a price of words', { price: 'POA' }],
  ['a price of nothing', { price: '0' }],
  ['a price below nothing', { price: '-500' }],
])('counts a card with %s as unreadable', (_, sample) => {
  expect(read(card(sample))).toStrictEqual({ cars: [], unreadable: 1 });
});

test('counts each unreadable card, and still reads the others', () => {
  const page = read(card({ price: null }), card(), card({ make: null }));
  expect(page).toStrictEqual({ cars: [whole], unreadable: 2 });
});

test('reads a card without mileage, year or dealer, and leaves them out', () => {
  const bare = card({ mileage: null, variant: null, dealer: null });
  expect(read(bare)).toStrictEqual({
    cars: [{ id, make: 'Audi', model: 'A3', price: 21500 }],
    unreadable: 0,
  });
});

test.each(['0 miles', '10 miles', '99 miles'])('leaves out a new car with %s', (mileage) => {
  expect(read(card({ mileage }))).toStrictEqual({ cars: [], unreadable: 0 });
});

test('does not count a new car as unreadable, whatever else it lacks', () => {
  expect(read(card({ mileage: '5 miles', price: null }))).toStrictEqual({
    cars: [],
    unreadable: 0,
  });
});

test('reads a car with exactly 100 miles', () => {
  expect(read(card({ mileage: '100 miles' })).cars[0]?.mileage).toBe(100);
});

test.each(['25 miles away', 'Up to 1,000 miles', 'miles'])(
  'does not take "%s" for a mileage',
  (text) => {
    const [car] = read(card({ mileage: text })).cars;
    expect(car).toBeDefined();
    expect(car).not.toHaveProperty('mileage');
  },
);

test('takes nothing else from a card', () => {
  const extra = `
    <p>Registration AB12 CDE</p>
    <ul><li>AB12 CDE</li><li>VIN WAUZZZ00000000000</li></ul>
    <a href="tel:0000">Call the dealer</a>`;
  expect(read(card({ extra })).cars).toStrictEqual([whole]);
});
