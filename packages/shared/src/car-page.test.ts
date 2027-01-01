import { describe, expect, it } from 'vitest';
import { parseCarPage } from './car-page.ts';

const id = '0f8fad5b-d9cb-469f-a165-70867728950e';
const otherId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const carPage = '/vehicle-details/[[...id]]';

/** A car as a data block has it. Every value here is made up. */
const details = {
  id,
  make: 'Northwind',
  model: 'Voyager Estate',
  variant: '2.0 S Exclusive 5dr Auto',
  year: 2024,
  mileage: 12500,
  dateFirstRegistered: '2024-09-30T00:00:00',
  newOrUsed: 'Used',
  pricing: { sellingPrice: 27995 },
  isPriceExcludingVat: false,
  isUnavailable: false,
  isReserved: false,
  dealership: { name: 'Sampletown Motors' },
  vehicleTags: [{ tagName: 'Low Mileage' }],
  highlights: ['Panoramic Roof', 'Heated Seats'],
  packs: ['Winter Pack'],
  security: ['Alarm'],
  driverConvenience: ['Cruise Control'],
  exterior: ['Roof Rails'],
  interior: ['Leather Trim'],
  entertainment: ['DAB Radio'],
};

const allLines = [
  'Panoramic Roof',
  'Heated Seats',
  'Winter Pack',
  'Alarm',
  'Cruise Control',
  'Roof Rails',
  'Leather Trim',
  'DAB Radio',
];

const lists = [
  'highlights',
  'packs',
  'security',
  'driverConvenience',
  'exterior',
  'interior',
  'entertainment',
] as const;

const blockOf = (vehicleDetails: unknown, pageProps: object = {}) => ({
  page: carPage,
  query: { id: [id] },
  props: { pageProps: { vehicleNotFound: false, vehicleDetails, ...pageProps } },
});

const block = (changes: object = {}) => blockOf({ ...details, ...changes });

/** The car that a changed block gives. Fails the test if it gives none. */
function carFrom(changes: object = {}) {
  const result = parseCarPage(block(changes), id);
  if (result.kind !== 'car') throw new Error(`no car: ${result.kind}`);
  return result.car;
}

describe('parseCarPage', () => {
  it('gives the facts and options of a car', () => {
    expect(parseCarPage(block(), id)).toEqual({
      kind: 'car',
      car: {
        id,
        make: 'Northwind',
        model: 'Voyager Estate',
        variant: '2.0 S Exclusive 5dr Auto',
        year: 2024,
        mileage: 12500,
        price: 27995,
        priceExcludesVat: false,
        registeredOn: '2024-09-30',
        dealer: 'Sampletown Motors',
        exDemo: false,
        reserved: false,
        options: allLines,
      },
    });
  });
});

describe('whose block it is', () => {
  const notFound = { vehicleNotFound: true };

  it('gives other-page for a page that is not a car page', () => {
    const search = { ...block(), page: '/used-cars/[[...params]]' };
    expect(parseCarPage(search, id)).toEqual({ kind: 'other-page' });
  });

  it('gives other-page for the block of another car', () => {
    expect(parseCarPage(block(), otherId)).toEqual({ kind: 'other-page' });
  });

  it('looks at this before it looks whether the car is found', () => {
    const gone = blockOf(undefined, notFound);
    expect(parseCarPage(gone, otherId)).toEqual({ kind: 'other-page' });
    expect(parseCarPage({ ...gone, page: '/' }, id)).toEqual({ kind: 'other-page' });
  });

  it.each([
    ['no query', undefined],
    ['no id in the query', {}],
    ['an empty id', { id: [] }],
    ['an id that is not a list', { id }],
    ['an id that is not text', { id: [42] }],
  ])('gives other-page for a car page with %s', (_, query) => {
    expect(parseCarPage({ ...block(), query }, id)).toEqual({ kind: 'other-page' });
  });

  it('takes the same id in capitals as the same car', () => {
    const capitals = { ...block(), query: { id: [id.toUpperCase()] } };
    expect(parseCarPage(capitals, id).kind).toBe('car');
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['text', 'not a block'],
    ['a list', []],
    ['an empty object', {}],
    ['a page name that is not text', { ...block(), page: 7 }],
  ])('gives unreadable for %s in place of a block', (_, broken) => {
    expect(parseCarPage(broken, id)).toEqual({ kind: 'unreadable' });
  });
});

describe('a car that is not for the shortlist', () => {
  it('is gone when the block says it is not found', () => {
    expect(parseCarPage(blockOf(null, { vehicleNotFound: true }), id)).toEqual({ kind: 'gone' });
  });

  it('is gone when it is unavailable, also with little else known', () => {
    expect(parseCarPage(block({ isUnavailable: true }), id)).toEqual({ kind: 'gone' });
    expect(parseCarPage(blockOf({ isUnavailable: true }), id)).toEqual({ kind: 'gone' });
  });

  it.each(['New', 'Demo'])('is not-used when newOrUsed is %s', (newOrUsed) => {
    expect(parseCarPage(block({ newOrUsed }), id)).toEqual({ kind: 'not-used' });
  });
});

describe('a block without its expected fields', () => {
  it.each([
    ['no props', { page: carPage, query: { id: [id] } }],
    ['no pageProps', { page: carPage, query: { id: [id] }, props: {} }],
    ['no vehicleDetails', blockOf(undefined)],
    ['vehicleDetails that are a list', blockOf([details])],
  ])('is unreadable with %s', (_, broken) => {
    expect(parseCarPage(broken, id)).toEqual({ kind: 'unreadable' });
  });

  it.each([
    ['no make', { make: undefined }],
    ['an empty make', { make: '  ' }],
    ['no model', { model: undefined }],
    ['no newOrUsed', { newOrUsed: undefined }],
    ['no pricing', { pricing: undefined }],
    ['a price that is text', { pricing: { sellingPrice: '27995' } }],
    ['a price of nothing', { pricing: { sellingPrice: 0 } }],
    ['a price that is no number', { pricing: { sellingPrice: Number.NaN } }],
    ['none of the option lists', Object.fromEntries(lists.map((list) => [list, undefined]))],
  ])('is unreadable with %s', (_, changes) => {
    expect(parseCarPage(block(changes), id)).toEqual({ kind: 'unreadable' });
  });

  it('never throws, whatever a field holds', () => {
    const odd = [undefined, null, true, -1, 1.5, '', 'x', [], [null], [{}], {}, { name: 7 }];
    for (const field of Object.keys(details)) {
      for (const value of odd) {
        expect(() => parseCarPage(block({ [field]: value }), id)).not.toThrow();
      }
    }
  });

  it('pays no attention to fields it does not know', () => {
    const extra = { ...block({ colour: 'Blue', pricing: { sellingPrice: 27995, was: 1 } }), a: 1 };
    expect(parseCarPage(extra, id)).toEqual(parseCarPage(block(), id));
  });

  it('leaves out what it cannot read, and keeps the rest', () => {
    const car = carFrom({
      variant: 5,
      year: '2024',
      mileage: -1,
      dateFirstRegistered: null,
      isPriceExcludingVat: 'no',
      isReserved: undefined,
      dealership: null,
    });
    expect(Object.keys(car).sort()).toEqual(
      ['exDemo', 'id', 'make', 'model', 'options', 'price'].sort(),
    );
  });
});

describe('option lines', () => {
  it.each(lists)('come from %s', (list) => {
    expect(carFrom({ [list]: ['Tow bar'] }).options).toContain('Tow bar');
  });

  it('are trimmed, and equal ones are kept once', () => {
    const car = carFrom({
      highlights: ['  Heated Seats ', 'Sat-Nav'],
      interior: ['heated seats', 'Sat Nav', '   ', '--'],
    });
    expect(car.options?.filter((line) => /heated|sat/i.test(line))).toEqual([
      'Heated Seats',
      'Sat-Nav',
    ]);
    expect(car.options).not.toContain('');
    expect(car.options).not.toContain('--');
  });

  it('skip what is not text, and a list that is not a list', () => {
    const car = carFrom({ highlights: ['Tow bar', 7, null, {}], packs: 'Winter Pack' });
    expect(car.options).toEqual([
      'Tow bar',
      'Alarm',
      'Cruise Control',
      'Roof Rails',
      'Leather Trim',
      'DAB Radio',
    ]);
  });

  it('are an empty list when every list is empty', () => {
    const empty = Object.fromEntries(lists.map((list) => [list, []]));
    expect(carFrom(empty).options).toEqual([]);
  });

  it.each([
    [300, 300],
    [301, 300],
  ])('are at most 300: of %i lines, %i are kept', (count, kept) => {
    const exterior = Array.from({ length: count }, (_, i) => `Option ${i + 1}`);
    const empty = Object.fromEntries(lists.map((list) => [list, []]));
    expect(carFrom({ ...empty, exterior }).options).toHaveLength(kept);
  });

  it.each([
    [300, 300],
    [301, 300],
  ])('are at most 300 characters: %i become %i', (length, kept) => {
    expect(carFrom({ highlights: ['a'.repeat(length)] }).options?.[0]).toHaveLength(kept);
  });
});

describe('ex-demonstrator', () => {
  it.each(['Demonstrator', 'Ex-demo'])('is true for the tag %s', (tagName) => {
    expect(carFrom({ vehicleTags: [{ tagName: 'Offer' }, { tagName }] }).exDemo).toBe(true);
  });

  it('is true for a highlight with the word demonstrator', () => {
    expect(carFrom({ highlights: ['Ex-Demonstrator, one owner'] }).exDemo).toBe(true);
  });

  it.each([
    ['another tag', { vehicleTags: [{ tagName: 'Demonstrator offer' }] }],
    ['a longer word', { highlights: ['Demonstrators wanted'] }],
    ['the word in another list', { interior: ['Demonstrator'] }],
    ['no tags', { vehicleTags: undefined }],
    ['broken tags', { vehicleTags: [null, 'Demonstrator', { tagName: 3 }] }],
  ])('is false with %s', (_, changes) => {
    expect(carFrom(changes).exDemo).toBe(false);
  });
});

describe('the other facts', () => {
  it('says when the car is reserved and the price is without VAT', () => {
    const car = carFrom({ isReserved: true, isPriceExcludingVat: true });
    expect(car.reserved).toBe(true);
    expect(car.priceExcludesVat).toBe(true);
  });

  it('reads a registration date without a time', () => {
    expect(carFrom({ dateFirstRegistered: '2023-02-28' }).registeredOn).toBe('2023-02-28');
  });

  it.each(['30/09/2024', '2024-13-01T00:00:00', '2023-02-29', '0001-01-01T00:00:00', ''])(
    'leaves out %j as a registration date',
    (dateFirstRegistered) => {
      expect(carFrom({ dateFirstRegistered })).not.toHaveProperty('registeredOn');
    },
  );

  it('keeps a mileage of nothing', () => {
    expect(carFrom({ mileage: 0 }).mileage).toBe(0);
  });

  it('cuts a text that is too long, so that one page cannot fill the storage', () => {
    const long = 'a'.repeat(5000);
    const car = carFrom({ make: long, model: long, variant: long, dealership: { name: long } });
    for (const text of [car.make, car.model, car.variant, car.dealer]) {
      expect(text).toHaveLength(300);
    }
  });
});

describe('what is never read', () => {
  it('gives no registration, VIN, dealer contact or key', () => {
    const secrets = ['AB12CDE', 'WVWZZZ1JZXW000001', '01632 960000', 'sales@example.com', 'k3y'];
    const [registration, vin, phone, email, key] = secrets;
    const full = {
      ...blockOf(
        {
          ...details,
          registration,
          vin,
          dealership: { ...details.dealership, phone, email },
        },
        { searchKey: key },
      ),
      runtimeConfig: { searchKey: key },
    };

    const result = parseCarPage(full, id);

    expect(result.kind).toBe('car');
    for (const secret of secrets) expect(JSON.stringify(result)).not.toContain(secret);
  });
});
