import { isCarId, type SeenCar } from '@pick-of-the-lot/shared';

// Reads Sytner's results: see "What it reads from each page" in spec/SPEC.md. The markup is another party's, so it's
// checked here, and nothing but the facts in that table is taken from a card. Its class names end in a hash that
// changes, so none is matched whole.

export interface CardsRead {
  cars: SeenCar[];
  unreadable: number;
}

/** Each card in Sytner's results. */
export const cardSelector = 'article[data-vehicle-id]';

/** The attributes of a card that are read. The rest of what is read is its text. */
export const cardAttributes = [
  'data-vehicle-id',
  'data-vehicle-make',
  'data-vehicle-model',
  'data-vehicle-price',
];

/** A car with fewer miles is taken as new. */
const usedFromMiles = 100;

const textOf = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

const numberOf = (digits: string) => Number(digits.replaceAll(',', ''));

function milesOf(card: Element): number | null {
  for (const item of card.querySelectorAll('li')) {
    const digits = /^(\d[\d,]*) miles$/.exec(textOf(item))?.[1];
    if (digits) return numberOf(digits);
  }
  return null;
}

function priceOf(card: Element): number | null {
  const text = card.getAttribute('data-vehicle-price')?.trim() ?? '';
  const digits = /^£?(\d[\d,]*(?:\.\d+)?)$/.exec(text)?.[1];
  const pounds = digits ? numberOf(digits) : 0;
  return pounds > 0 && Number.isFinite(pounds) ? pounds : null;
}

/** The used car on this card, or why there is none to read. */
export function readCard(card: Element): SeenCar | 'new' | 'unreadable' {
  // First, so that a new car is never counted as unreadable.
  const mileage = milesOf(card);
  if (mileage !== null && mileage < usedFromMiles) return 'new';

  const id = card.getAttribute('data-vehicle-id') ?? '';
  const make = card.getAttribute('data-vehicle-make')?.trim();
  const model = card.getAttribute('data-vehicle-model')?.trim();
  const price = priceOf(card);
  if (!isCarId(id) || !make || !model || price === null) return 'unreadable';

  // "2.0 S Exclusive 5dr Auto, 2025": the year follows the last comma.
  const described = textOf(card.querySelector('[class*="vehicle-card__variant"]'));
  const [, variant = described, year] = /^(.*),\s*(\d{4})$/.exec(described) ?? [];
  const dealer = textOf(card.querySelector('[class*="vehicle-card__location"]'));

  return {
    id,
    make,
    model,
    price,
    ...(variant ? { variant: variant.trim() } : {}),
    ...(year ? { year: Number(year) } : {}),
    ...(mileage !== null ? { mileage } : {}),
    ...(dealer ? { dealer } : {}),
  };
}

/** The used cars on the cards in a page, and how many cards couldn't be read. */
export function readCards(page: ParentNode): CardsRead {
  const read: CardsRead = { cars: [], unreadable: 0 };
  for (const card of page.querySelectorAll(cardSelector)) {
    const car = readCard(card);
    if (car === 'unreadable') read.unreadable += 1;
    else if (car !== 'new') read.cars.push(car);
  }
  return read;
}
