# Interfaces

The contracts between the page, the worker, the extension's pages and storage. Types live in `packages/shared/src`,
and this file wins if they differ. Nothing here is offered to other sites or extensions.

## Who does what

| Part           | Reads storage | Writes storage                                                        | Contacts Sytner |
| -------------- | ------------- | --------------------------------------------------------------------- | --------------- |
| Worker         | yes           | everything but `popupView`, one write after another                   | no              |
| Content script | no            | no: it sends messages                                                 | no              |
| Popup          | yes           | only `popupView`, in `chrome.storage.session`. Else it sends messages | no              |

One writer means that two tabs can't overwrite each other's cars. The popup follows `chrome.storage.onChanged` for `local`.

## Types

```ts
type CarId = string; // a lower-case UUID, checked

interface Car {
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

interface MustHave {
  name: string;
  wordings: string[]; // the first is the name
}

interface SavedModel {
  id: string; // crypto.randomUUID()
  make: string;
  model: string;
  mustHaves: MustHave[];
}

interface Settings {
  normalMiles: number;
  heavyMiles: number;
}

type Label =
  | { kind: 'score'; score: number } // rounded
  | { kind: 'missing' | 'not-listed'; name: string; more: number }
  | { kind: 'heavy-miles' | 'high-miles' | 'pricey' | 'good-price' | 'unread' | 'looks-good' };

type Tone = 'good' | 'caution' | 'bad' | 'neutral';

interface Verdict {
  words: string;
  tone: Tone;
}

interface Verdicts {
  score: { shown: number; tone: Tone } | null; // rounded. null: it lacks a must-have
  price: Verdict;
  mileage: Verdict;
  mustHaves: Verdict;
}

type Order = 'best' | 'price' | 'mileage' | 'newest' | 'last-seen';

interface Comparison {
  rows: { name: string; cells: { words: string; best: boolean }[] }[]; // a cell for each car, in the order given
}

type MustHaveState = 'listed' | 'missing' | 'not-listed' | 'unread';

interface Judgement {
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
```

## Pure functions in `packages/shared`

```ts
parseCarPage(block: unknown, id: CarId): CarPageResult; // looks first at whose block it is
matchModel(car: { make: string; model: string }, models: SavedModel[]): SavedModel | null;
mergeCar(stored: Car | undefined, seen: SeenCar, now: number): Car;
judge(car: Car, model: SavedModel, all: Car[], settings: Settings, now: number): Judgement;
labelsFor(judgement: Judgement): Label[]; // the score first, unless it lacks a must-have
toneOf(label: Label): Tone;
verdictsFor(judgement: Judgement): Verdicts;
inOrder(ranked: Ranked[], order: Order): Ranked[]; // a new list. Equal ones keep the order of 'best'
compare(cars: Ranked[]): Comparison; // two or three

type CarPageResult =
  | { kind: 'car'; car: SeenCar }
  | { kind: 'gone' }
  | { kind: 'not-used' }
  | { kind: 'other-page' } // its `page` isn't a car page's, or its `query.id[0]` isn't `id`
  | { kind: 'unreadable' };
```

`SeenCar` is what one page says: the listing fields of `Car`, with those that the page doesn't have left out. `mergeCar`
keeps a stored field when the page leaves it out, so a card never wipes the options, the date or the VAT flag. `Ranked` is a car with its judgement, as `rankCars` gives them. These functions never throw for bad input.

## Messages to the worker

Sent with `chrome.runtime.sendMessage`. Every answer has one shape:

```ts
type Answer<T> =
  { ok: true; value: T } | { ok: false; error: 'invalid' | 'limit' | 'storage' | 'failed' };
```

| `type`          | From    | Payload                                                                 | Value                                                          |
| --------------- | ------- | ----------------------------------------------------------------------- | -------------------------------------------------------------- |
| `cards-seen`    | content | `{ cars: SeenCar[]; unreadable: number; again?: true }`, up to 100 cars | `{ labels: Record<CarId, Label[]> }`: ids of saved models only |
| `car-page-seen` | content | `{ id: CarId; result: CarPageResult; again?: true }`                    | `CarPageNote`, below                                           |
| `save-model`    | Popup   | `{ model: SavedModel }`: new, or changed by `id`                        | `null`                                                         |
| `remove-model`  | Popup   | `{ id: string }`                                                        | `null`                                                         |
| `save-settings` | Popup   | `{ settings: Settings }`                                                | `null`                                                         |
| `set-removed`   | Popup   | `{ id: CarId; removed: boolean }`                                       | `null`                                                         |

```ts
type CarPageNote =
  | { kind: 'none' } // no saved model matches, or the car isn't a used one
  | { kind: 'read'; options: number; missing: string[]; notListed: string[]; verdicts: Verdicts }
  | { kind: 'reload' } // other-page, and there are saved models
  | { kind: 'gone' }
  | { kind: 'unreadable' };
```

- The worker checks each payload as unknown, and `sender.id`. It takes the first two only from a tab on the site, and
  the others only from the extension's own pages (`sender.url`).
- `again` marks what a tab sent before and sends again after `judgements-changed`. It's never a new sighting: no time of a stored car changes.
- `car-page-seen` with `again`: when `result.kind` is `car` or `gone` and the car is stored, nothing is written and the note is worked out from what is stored, as `gone` when it has `goneAt`. When it isn't stored, `car`
  is taken as a first message. For `other-page`, `unreadable` and `not-used` the answer is the same as the first time, whether or not the car is stored, and nothing is written. So a note that asks for a
  reload keeps asking, an old tab can't bring back a message that was cleared, and two open tabs can't keep setting each other off.
- The note is judged against all the stored cars and the saved mileage numbers, as the shortlist is.
- All of them can be sent twice with the same result.
- If the extension was updated while a page was open, sending fails: the content script then stops without an error.

To the content scripts the worker sends one message, `{ type: 'judgements-changed' }`, after a model or a setting changes, and when a car
has been read or found gone or not used. It goes to every tab that `chrome.tabs.query({ url: 'https://www.sytner.co.uk/*' })` finds, which the access to
the site allows without another permission. The content script answers by sending its cards again and, on a car page, that page with `again`. A
tab that has gone is ignored.

## Requests

There are none: no part of the extension contacts Sytner or anything else.

## Storage

`chrome.storage.local`, never `sync`. Each key is read by a parser that takes anything and falls back to its default.

| Key           | Value                                                                                                                       | Default           |
| ------------- | --------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `settings`    | `Settings`                                                                                                                  | 10,000 and 15,000 |
| `models`      | `SavedModel[]`                                                                                                              | `[]`              |
| `cars`        | `Record<CarId, Car>`                                                                                                        | `{}`              |
| `seenModels`  | `{ make: string; model: string }[]`, 500 at most, newest first                                                              | `[]`              |
| `readTrouble` | `{ cardsSince: number \| null; carPagesSince: number \| null; savingSince?: number \| null; labelsSince?: number \| null }` | all `null`        |

`chrome.storage.session` has two more: `notUsed`, the ids in ADR 0002, which the worker alone writes, and `popupView`.

### `popupView`, in `chrome.storage.session`

Written by the popup alone, whole, at each change, without waiting for a pause in the typing. The scroll position may be gathered for 200 ms. It's read once, as the popup opens, before anything is shown.

```ts
interface PopupView {
  screen: 'shortlist' | 'compare' | 'setup';
  modelId: string | null; // the one that the shortlist is narrowed to
  order: Order;
  scroll: number; // of the shortlist, in pixels
  openCars: CarId[];
  ticked: CarId[]; // three at most
  showHidden: boolean;
  showRemoved: boolean;
  setup: {
    openModelId: string | null;
    drafts: Record<string, string>; // what isn't saved, by the field's name, 50 at most and 2,000 characters each
  };
}
```

The parser takes anything, field by field, with a default for each: the shortlist, 'best', 0, and empty or false. What names a model or a car that isn't there any more is dropped as it's shown.
A draft's name is the field's, and for a field of a model or a must-have it also has the model's id and the must-have's name, so that a draft never ends up in another one's field.

**Later and earlier versions.** Every parser takes what it knows, field by field, and drops a broken entry without
losing the others. New fields are optional and have a default. A version that writes an entry keeps the fields that it
doesn't know, so going back a version and forward again loses nothing. If a change can't be made like that, it goes under a new
key, and the old key stays.
