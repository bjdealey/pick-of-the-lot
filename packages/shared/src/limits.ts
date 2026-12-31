import type { Car, CarId } from './types.ts';

/** A car not seen for this long is dropped. */
const unseenMs = 30 * 24 * 60 * 60 * 1000;
const mostCars = 1000;
/** `chrome.storage.local` holds 10 MB, so the cars stay under 8, as JSON. */
const jsonBytes = 8_000_000;

const encoder = new TextEncoder();

/** Whether a car last seen then is still stored: after 30 days unseen it isn't, even before a write deletes it. */
export const seenLately = (lastSeenAt: number, now: number) => now - lastSeenAt < unseenMs;

/** The stored cars to keep: those seen lately, and of them the most recently seen ones that fit the limits. */
export function keptCars(cars: Record<CarId, Car>, now: number): Record<CarId, Car> {
  const recent = Object.entries(cars)
    .filter(([, car]) => seenLately(car.lastSeenAt, now))
    .sort(([, a], [, b]) => b.lastSeenAt - a.lastSeenAt)
    .slice(0, mostCars);
  const kept: [CarId, Car][] = [];
  let bytes = '{}'.length;
  for (const [id, car] of recent) {
    const comma = kept.length > 0 ? ',' : '';
    bytes += encoder.encode(`${comma}${JSON.stringify(id)}:${JSON.stringify(car)}`).length;
    if (bytes >= jsonBytes) break;
    kept.push([id, car]);
  }
  return Object.fromEntries(kept);
}
