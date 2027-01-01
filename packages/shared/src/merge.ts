import type { Car, SeenCar } from './types.ts';

/** What isn't known about a car until a page says it. */
const unknownFacts = {
  variant: '',
  year: null,
  mileage: null,
  priceExcludesVat: false,
  registeredOn: null,
  dealer: '',
  exDemo: false,
  reserved: false,
  options: null,
};

/**
 * The car to store after a page has shown it. A field that the page leaves out keeps its stored value. Only a car that
 * comes with options is a good read of its car page, so only that one counts as read and brings a gone car back.
 */
export function mergeCar(stored: Car | undefined, seen: SeenCar, now: number): Car {
  const said = Object.fromEntries(
    Object.entries(seen).filter(([, value]) => value !== undefined),
  ) as SeenCar;
  const read = said.options !== undefined;
  return {
    ...(stored ?? unknownFacts),
    ...said,
    firstSeenAt: stored?.firstSeenAt ?? now,
    lastSeenAt: now,
    readAt: read ? now : (stored?.readAt ?? null),
    goneAt: read ? null : (stored?.goneAt ?? null),
    removedByUser: stored?.removedByUser ?? false,
  };
}
