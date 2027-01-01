/** Puts ranked cars in the order that the user asks for. */
import { byRank, type Ranked } from './judge.ts';
import { firstRegisteredAt } from './mileage.ts';
import type { Car, Order } from './types.ts';

/** The date of first registration, or else the middle of the car's year. */
function newestAt(car: Car): number | null {
  return firstRegisteredAt(car) ?? (car.year === null ? null : Date.UTC(car.year, 6, 1));
}

/** What each order sorts by, the lowest first. null: the car doesn't have the fact. */
const sortedBy: Record<Order, (car: Car) => number | null> = {
  best: () => 0, // by rank alone
  price: (car) => car.price,
  mileage: (car) => car.mileage,
  newest: (car) => {
    const at = newestAt(car);
    return at === null ? null : -at;
  },
  'last-seen': (car) => -car.lastSeenAt,
};

/** A new list in this order. A car without the fact goes last, and equal cars are in the order of 'best'. */
export function inOrder(ranked: readonly Ranked[], order: Order): Ranked[] {
  const placeOf = ({ car }: Ranked) => sortedBy[order](car) ?? Number.MAX_VALUE;
  return [...ranked].sort((a, b) => placeOf(a) - placeOf(b) || byRank(a, b));
}
