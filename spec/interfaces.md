# Interfaces

The contracts between the page, the worker, the extension's pages and storage. Types live in `packages/shared/src`,
and this file wins if they differ. Nothing here is offered to other sites or extensions.

## Who does what

| Part                        | Reads storage | Writes storage                      | Contacts Sytner               |
| --------------------------- | ------------- | ----------------------------------- | ----------------------------- |
| Worker                      | yes           | everything, one write after another | only with automatic checks on |
| Content script              | no            | no: it sends messages               | no                            |
| Shortlist and Settings page | yes           | no: they send messages              | no                            |

One writer means that two tabs can't overwrite each other's cars. The pages follow `chrome.storage.onChanged`.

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
  alertable: boolean; // an automatic check saw it first, after its model's baseline
  alertedAt: number | null;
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
  searchAddress: string | null; // for automatic checks
  baselineDone: boolean; // true once a check has read its search. Cars first seen before that aren't alertable
  lastRead: { read: number; total: number } | null;
}

interface Settings {
  normalMiles: number;
  heavyMiles: number;
}

type Label =
  | { kind: 'missing' | 'not-listed'; name: string; more: number }
  | { kind: 'heavy-miles' | 'high-miles' | 'pricey' | 'good-price' | 'unread' | 'looks-good' };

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
  strong: boolean;
}
```

## Pure functions in `packages/shared`

```ts
parseCarPage(block: unknown, id: CarId): CarPageResult; // looks first at whose block it is
parseSearchPage(block: unknown): SearchPageResult;
findDataBlock(html: string): unknown | null; // from text: the worker has no DOM
matchModel(car: { make: string; model: string }, models: SavedModel[]): SavedModel | null;
mergeCar(stored: Car | undefined, seen: SeenCar, now: number): Car;
judge(car: Car, model: SavedModel, all: Car[], settings: Settings, now: number): Judgement;
labelsFor(judgement: Judgement): Label[];
checkSearchAddress(text: string): string | null; // the address in its normal form, or null

type CarPageResult =
  | { kind: 'car'; car: SeenCar }
  | { kind: 'gone' }
  | { kind: 'not-used' }
  | { kind: 'other-page' } // its `page` isn't a car page's, or its `query.id[0]` isn't `id`
  | { kind: 'unreadable' };
type SearchPageResult = { kind: 'cars'; cars: SeenCar[]; total: number } | { kind: 'unreadable' };
```

`SeenCar` is what one page says: the listing fields of `Car`, with those that the page doesn't have left out. `mergeCar`
keeps a stored field when the page leaves it out, so a card never wipes the options, the date or the VAT flag. These functions never throw for bad input.

## Messages to the worker

Sent with `chrome.runtime.sendMessage`. Every answer has one shape:

```ts
type Answer<T> =
  { ok: true; value: T } | { ok: false; error: 'invalid' | 'limit' | 'storage' | 'off' };
```

| `type`           | From      | Payload                                                   | Value                                                          |
| ---------------- | --------- | --------------------------------------------------------- | -------------------------------------------------------------- |
| `cards-seen`     | content   | `{ cars: SeenCar[]; unreadable: number }`, up to 100 cars | `{ labels: Record<CarId, Label[]> }`: ids of saved models only |
| `car-page-seen`  | content   | `{ id: CarId; result: CarPageResult }`                    | `CarPageNote`, below                                           |
| `save-model`     | Settings  | `{ model: SavedModel }`: new, or changed by `id`          | `null`                                                         |
| `remove-model`   | Settings  | `{ id: string }`                                          | `null`                                                         |
| `save-settings`  | Settings  | `{ settings: Settings }`                                  | `null`                                                         |
| `set-removed`    | Shortlist | `{ id: CarId; removed: boolean }`                         | `null`                                                         |
| `set-permission` | Settings  | `{ confirmed: boolean }`                                  | `null`                                                         |
| `set-automatic`  | Settings  | `{ on: boolean }`                                         | `null`, or `off` without the confirmed permission              |
| `check-now`      | Settings  | `{}`                                                      | `null`, or `off`                                               |

```ts
type CarPageNote =
  | { kind: 'none' } // no saved model matches, or the car isn't a used one
  | { kind: 'read'; options: number; missing: string[]; notListed: string[] }
  | { kind: 'reload' } // other-page, and there are saved models
  | { kind: 'gone' }
  | { kind: 'unreadable' };
```

- The worker checks each payload as unknown, and `sender.id`. It takes the first two only from a tab on the site, and
  the others only from the extension's own pages (`sender.url`).
- All of them can be sent twice with the same result.
- In `save-model` the worker ignores `baselineDone` and `lastRead`, which are its own. It sets `baselineDone` to false for a new
  model and when `searchAddress` changes.
- If the extension was updated while a page was open, sending fails: the content script then stops without an error.

To the content scripts the worker sends one message, `{ type: 'judgements-changed' }`, after a model or a setting changes, and when a car
has been read or found gone or not used. It goes to every tab that `chrome.tabs.query({ url: 'https://www.sytner.co.uk/*' })` finds, which the access to
the site allows without another permission. The content script answers by sending its cards again. A
tab that has gone is ignored.

## Requests to Sytner (automatic checks only)

`fetch(address, { credentials: 'omit', redirect: 'follow', signal: AbortSignal.timeout(30_000) })`, from the worker.

| What     | Address                                                            |
| -------- | ------------------------------------------------------------------ |
| Search   | the saved model's `searchAddress`                                  |
| Car page | `https://www.sytner.co.uk/vehicle-details/<id>`, from a checked id |

| Answer                                                                                          | What happens                                                 |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 200 with a data block                                                                           | It's read                                                    |
| 401, 403, 429, any answer with a `cf-mitigated` header, or a 200 with no `__NEXT_DATA__` script | Refused: automatic checks turn off, and the queue is cleared |
| 404 or 410 for a car page                                                                       | The car is gone                                              |
| 200 with a data block that lacks the expected fields                                            | Unreadable: noted, and the next job goes on                  |
| Anything else, a timeout, no network, or a redirect off the site                                | This check stops. The next one is at its usual time          |

**The queue.** An alarm `check` fires every 360 minutes, and one `step` a minute while there are jobs. A `step` takes one
job, stores the request's time **before** it sends it, and only then sends. If the newest request time is under 60 seconds old, it
leaves the job for the next `step`. 'Check now' runs a `step` at once, by the same rule. So a worker that stops half-way never
sends sooner or more than allowed; that job is lost, and the next check finds the car again. Alarms are set again when
the worker starts, if they're missing. If 60 requests have been sent in the last 24 hours, the check ends.

**A check** starts only when the queue is empty: a `check` that fires earlier does nothing. **Every ending is the same function**, for an empty queue, the
limit, a failure, a refusal, or the user turning the checks off: send the `alerts`, clear them and the queue, store `lastResult`. When the user turned them off, the alerts are dropped instead.

## Storage

`chrome.storage.local`, never `sync`. Each key is read by a parser that takes anything and falls back to its default.

| Key           | Value                                                                                         | Default            |
| ------------- | --------------------------------------------------------------------------------------------- | ------------------ |
| `settings`    | `Settings`                                                                                    | 10,000 and 15,000  |
| `models`      | `SavedModel[]`                                                                                | `[]`               |
| `cars`        | `Record<CarId, Car>`                                                                          | `{}`               |
| `seenModels`  | `{ make: string; model: string }[]`, 500 at most, newest first                                | `[]`               |
| `automatic`   | `AutomaticState`                                                                              | off, not confirmed |
| `readTrouble` | `{ cardsSince: number \| null; carPagesSince: number \| null; savingSince?: number \| null }` | all `null`         |

```ts
interface AutomaticState {
  permissionConfirmedAt: number | null;
  on: boolean;
  lastCheckAt: number | null;
  lastResult: 'ok' | 'refused' | 'failed' | 'unreadable' | 'limit' | null;
  refusedAt: number | null;
  requestTimes: number[]; // the last 24 hours
  queue: ({ kind: 'search'; modelId: string } | { kind: 'car'; id: CarId })[];
  alerts: CarId[]; // found in this check, sent when it ends
}
```

**Later and earlier versions.** Every parser takes what it knows, field by field, and drops a broken entry without
losing the others. New fields are optional and have a default. A version that writes an entry keeps the fields that it
doesn't know, so going back a version and forward again loses nothing. If a change can't be made like that, it goes under a new
key, and the old key stays.

**If in doubt, off.** `on` counts only while `permissionConfirmedAt` is a number. A broken `automatic` is off.

## Notifications

`chrome.notifications.create('car:<id>', …)` for one car, and `'shortlist'` for many. The id says what a click opens, so
it also works after the worker has stopped. `alertedAt` is stored before the alert is sent: a stop between the two
loses an alert, and never repeats one.
