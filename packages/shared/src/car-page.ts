/** Reads a car from the JSON in a car page's `<script id="__NEXT_DATA__">`, which is untrusted. */
import { differentLines, normalise } from './options.ts';
import type { CarId, SeenCar } from './types.ts';

export type CarPageResult =
  | { kind: 'car'; car: SeenCar }
  | { kind: 'gone' }
  | { kind: 'not-used' }
  | { kind: 'other-page' } // its `page` isn't a car page's, or its `query.id[0]` isn't `id`
  | { kind: 'unreadable' };

const carPage = '/vehicle-details/[[...id]]';
const optionLists = [
  'highlights',
  'packs',
  'security',
  'driverConvenience',
  'exterior',
  'interior',
  'entertainment',
];
const demonstratorTags = ['demonstrator', 'ex demo'];

// So that one odd page can't fill the storage.
const maxLines = 300;
const maxLength = 300;

/** The value's fields, or none if it isn't an object. */
const fields = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const items = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** The text, trimmed and cut to length, or '' if it isn't text. */
const textOf = (value: unknown): string =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

const isCount = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0;

/** YYYY-MM-DD from a date with or without a time, or null if there's no such day. */
function dayOf(value: unknown): string | null {
  const day = typeof value === 'string' ? /^\d{4}-\d{2}-\d{2}(?=T|$)/.exec(value)?.[0] : undefined;
  // Years before 1900 are a placeholder for "no date", such as 0001-01-01.
  if (!day || day < '1900') return null;
  const time = Date.parse(day);
  // A day that doesn't exist, such as 30 February, rolls over into another one.
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(day) ? day : null;
}

function linesOf(details: Record<string, unknown>): string[] {
  const lines = optionLists.flatMap((list) => items(details[list]).map(textOf));
  return differentLines(lines).slice(0, maxLines);
}

function isExDemo(details: Record<string, unknown>): boolean {
  const tagged = items(details.vehicleTags).some((tag) =>
    demonstratorTags.includes(normalise(textOf(fields(tag).tagName))),
  );
  return (
    tagged ||
    items(details.highlights).some((line) =>
      normalise(textOf(line)).split(' ').includes('demonstrator'),
    )
  );
}

/** The car that a used car's details describe, or null without what every car has. */
function carOf(details: Record<string, unknown>, id: CarId): SeenCar | null {
  const make = textOf(details.make);
  const model = textOf(details.model);
  const price = fields(details.pricing).sellingPrice;
  if (!make || !model || typeof price !== 'number' || !Number.isFinite(price) || price <= 0) {
    return null;
  }
  // With none of the lists, the page has changed: an empty result would say the car has no options.
  if (!optionLists.some((list) => Array.isArray(details[list]))) return null;

  const car: SeenCar = {
    id,
    make,
    model,
    price,
    exDemo: isExDemo(details),
    options: linesOf(details),
  };
  const variant = textOf(details.variant);
  if (variant) car.variant = variant;
  if (isCount(details.year) && details.year >= 1900) car.year = details.year;
  if (isCount(details.mileage)) car.mileage = details.mileage;
  const registeredOn = dayOf(details.dateFirstRegistered);
  if (registeredOn) car.registeredOn = registeredOn;
  const dealer = textOf(fields(details.dealership).name);
  if (dealer) car.dealer = dealer;
  if (typeof details.isPriceExcludingVat === 'boolean') {
    car.priceExcludesVat = details.isPriceExcludingVat;
  }
  if (typeof details.isReserved === 'boolean') car.reserved = details.isReserved;
  return car;
}

/**
 * What the data block says about the car with this id. Only the facts above are taken from it, so
 * the registration, VIN, dealer contacts and keys that it also has go no further. Never throws.
 */
export function parseCarPage(block: unknown, id: CarId): CarPageResult {
  const { page, query, props } = fields(block);
  if (typeof page !== 'string') return { kind: 'unreadable' };
  // Whose block it is comes first: after a move within the site it is still another page's.
  const [pageId] = items(fields(query).id);
  if (page !== carPage || typeof pageId !== 'string' || pageId.toLowerCase() !== id) {
    return { kind: 'other-page' };
  }

  const { vehicleNotFound, vehicleDetails } = fields(fields(props).pageProps);
  const details = fields(vehicleDetails);
  if (vehicleNotFound === true || details.isUnavailable === true) return { kind: 'gone' };
  const newOrUsed = textOf(details.newOrUsed);
  if (!newOrUsed) return { kind: 'unreadable' };
  if (newOrUsed !== 'Used') return { kind: 'not-used' };

  const car = carOf(details, id);
  return car ? { kind: 'car', car } : { kind: 'unreadable' };
}
