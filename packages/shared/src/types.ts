/** The contracts in spec/interfaces.md. Stored ones only ever gain fields. */

export type CarId = string; // a lower-case UUID, checked

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export const isCarId = (value: unknown): value is CarId =>
  typeof value === 'string' && uuid.test(value);

export interface Car {
  id: CarId;
  make: string;
  model: string;
  variant: string;
  year: number | null;
  mileage: number | null;
  price: number; // pounds
  priceExcludesVat: boolean; // false until a data block says otherwise
  registeredOn: string | null; // YYYY-MM-DD
  dealer: string;
  exDemo: boolean;
  reserved: boolean;
  options: string[] | null; // null: the car page hasn't been read
  firstSeenAt: number; // ms since 1970, as all times here
  lastSeenAt: number;
  readAt: number | null;
  goneAt: number | null; // cleared only by a later good read of its car page
  removedByUser: boolean;
}

/** What one page says about a car. What the page doesn't have is left out, never null. */
export type SeenCar = Pick<Car, 'id' | 'make' | 'model' | 'price'> & {
  [
    Field in
      | 'variant'
      | 'year'
      | 'mileage'
      | 'priceExcludesVat'
      | 'registeredOn'
      | 'dealer'
      | 'exDemo'
      | 'reserved'
      | 'options'
  ]?: NonNullable<Car[Field]>;
};

export interface MustHave {
  name: string;
  wordings: string[]; // the first is the name
}

export interface SavedModel {
  id: string; // crypto.randomUUID()
  make: string;
  model: string;
  mustHaves: MustHave[];
}

export interface Settings {
  normalMiles: number;
  heavyMiles: number;
}

export type Label =
  | { kind: 'score'; score: number } // rounded
  | { kind: 'missing' | 'not-listed'; name: string; more: number }
  | { kind: 'heavy-miles' | 'high-miles' | 'pricey' | 'good-price' | 'unread' | 'looks-good' };

/** What the shortlist is sorted by. */
export type Order = 'best' | 'price' | 'mileage' | 'newest' | 'last-seen';

export type Tone = 'good' | 'caution' | 'bad' | 'neutral';

export interface Verdict {
  words: string;
  tone: Tone;
}

export interface Verdicts {
  score: { shown: number; tone: Tone } | null; // rounded. null: it lacks a must-have
  price: Verdict;
  mileage: Verdict;
  mustHaves: Verdict;
}

export type MustHaveState = 'listed' | 'missing' | 'not-listed' | 'unread';

/** The table that compares two or three cars. */
export interface Comparison {
  rows: { name: string; cells: { words: string; best: boolean }[] }[]; // a cell for each car, in the order given
}

export interface Judgement {
  score: number; // 0 to 100, not rounded
  read: boolean; // its car page has been read
  hidden: boolean;
  mustHaves: { name: string; state: MustHaveState }[];
  mileage:
    | { kind: 'judged'; perYear: number; band: 'normal' | 'high' | 'heavy'; points: number }
    | { kind: 'no-mileage' | 'no-age' };
  price:
    | {
        kind: 'compared';
        diff: number;
        pounds: number;
        similar: number;
        anyVersion: boolean;
        points: number;
      }
    | { kind: 'too-few'; similar: number }
    | { kind: 'excludes-vat' }
    | { kind: 'no-facts' }; // no mileage or no age
}

/** What the note on a car page says, which the worker answers to `car-page-seen`. */
export type CarPageNote =
  | { kind: 'none' } // no saved model matches, or the car isn't a used one
  | { kind: 'read'; options: number; missing: string[]; notListed: string[]; verdicts: Verdicts }
  | { kind: 'reload' } // other-page, and there are saved models
  | { kind: 'gone' }
  | { kind: 'unreadable' };

/** What the worker answers to every message. 'storage' is a refused write, and 'failed' whatever else went wrong. */
export type Answer<T> =
  { ok: true; value: T } | { ok: false; error: 'invalid' | 'limit' | 'storage' | 'failed' };
