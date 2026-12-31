# Spec: Pick of the Lot, V1

Built from [INTENT.md](INTENT.md). Contracts are in [interfaces.md](interfaces.md), limits in
[CONSTRAINTS.md](../CONSTRAINTS.md), reasons in [docs/adr](../docs/adr/).

## Objective

A browser extension for one person hunting for a used car on `https://www.sytner.co.uk`. It ranks the used cars of a
few chosen models by must-have options, mileage for age, and price for spec, and gives each reason in plain words.

**Done well:** the user opens the shortlist, and the top few cars are ones they'd seriously consider.

### Two ways of reading, and only the first is on

1. **Browse mode, always on.** The extension reads the Sytner pages that the user opens. It sends Sytner no request.
2. **Automatic checks, off until the user confirms in Settings that Sytner has given permission.** Then it requests a
   few pages a day and can send an alert. Sytner's `robots.txt` disallows the addresses this needs, and its security
   service blocked a plain request on 2026-12-31, so nothing may turn this on but that confirmation.

### Words used here

| Word           | Meaning                                                                                            |
| -------------- | -------------------------------------------------------------------------------------------------- |
| Card           | One car in Sytner's search results                                                                 |
| Car page       | `https://www.sytner.co.uk/vehicle-details/<id>`, where `<id>` is a UUID                            |
| Data block     | The JSON in a page's `<script id="__NEXT_DATA__">`                                                 |
| Saved model    | A make and a model that the user follows, with its must-haves                                      |
| Must-have      | An option the user needs, with one or more wordings that a listing may use for it                  |
| Read           | A car whose car page's data block has been read. Other cars are known from their card only         |
| Full spec list | At least 15 different option lines in a car's data block. Fewer is too thin to tell what's missing |

## User stories and acceptance criteria

### S1. Follow a model

- In Settings the user adds a make and a model, edits them and removes them. At most 10 saved models.
- The model field suggests the makes and models that have been seen on cards. Any text can be typed.
- A car matches when its make is equal and its model is equal to, or starts with, the saved model's words, ignoring
  case: `X5` matches `X5 ESTATE` and not `X50`. If several match, the longest wins.
- Removing a model asks for confirmation on the page, and removes its cars.

### S2. Set must-haves for a model

- Each saved model has 0 to 20 must-haves. Each has a name and 1 to 10 wordings; the name is the first wording.
- For the names in "Starter wordings" below, the other wordings are filled in, and the user can change them.
- A wording matches when all its words are, as whole words and in any order, in one option line. Both are lower-cased,
  stripped of accents, and have everything but letters and digits turned into spaces.

### S3. Read cards while browsing

- On any Sytner page the user opens, each card of a saved model is stored or updated, including cards that load later
  through "Show more", a changed filter or a move within the site without a page load.
- Cards of other models are not stored. Only their make and model names are kept, for the suggestions in S1.
- A card with under 100 miles is taken as a new car and ignored.

### S4. Read a car page

- On a car page of a saved model, the extension stores the car's facts and options from the data block.
- A small note in the corner then says what it found: "110 options read. Missing: panoramic roof." It can be closed.
- The data block is used only if it belongs to this page: its `page` is `/vehicle-details/[[...id]]` and its `query.id[0]` is the id in the
  address. This is checked before anything else. When the user has moved within the site, the block is still the one of the page that was
  loaded first, such as the search or another car: the note then says "Reload this page to read this car's options", with a Reload
  button. The extension never reloads by itself.
- If the data block says that the car is unavailable or not found, the car is marked gone and leaves the shortlist and
  the price comparisons. Its card doesn't bring it back; only a later good read of its car page does.
- With no saved models, no note is shown.

### S5. See labels in Sytner's results

- Each card of a saved model gets up to three short labels, in this order: `Missing: <first must-have>` (`+2` if more), or else
  `Not listed: <first must-have>` (the same); `Heavy miles` or `High miles`; `Pricey for spec` or `Good price`. With none of them, the car read
  and every must-have listed: `Looks good`.
- A car that isn't read, and whose model has must-haves, also has `Open to check options`.
- Labels never cover or block Sytner's own links and buttons, and Sytner's order isn't changed.
- They change without a reload when a model or a setting changes, and when a car is read in another tab.

### S6. Open the shortlist

- The toolbar button opens the shortlist page, or brings it to the front if it's open. The page always has a Settings button.
- It lists the cars of all saved models, best score first, and can be narrowed to one model.
- Each car shows make, model, variant, year, mileage, price, dealer, when it was last seen, its score and its reasons.
  Its title opens the car page in a new tab.
- Cars that are read, and have a full spec list without a must-have, are hidden behind a button with their count:
  "3 cars hidden: missing a must-have". Pressing it shows them, each with what's missing. Pressing it again hides them.
- A must-have that can't be judged shows as "Not listed, worth checking: X" (read, but not a full spec list) or
  "Options not read yet. Open the car to check." Such a car is never hidden.
- "Ex-demonstrator" is noted when the listing says so, and doesn't change the score. "Reserved" is noted too.
- A car not seen for 7 days shows "Not seen for N days, may be sold". After 30 days it's deleted.
- The user can remove a car from the shortlist. It stays away, also when seen again, until "Show removed cars" is
  used to put it back. This lasts as long as the car is stored: a car deleted after 30 days unseen, and then seen again, is a new one.

### S7. Change the mileage numbers

- Settings has "Normal miles a year" (10,000) and "Heavy miles a year" (15,000): whole numbers from 1,000 to 50,000,
  normal below heavy. Anything else isn't saved, and the field says why.
- The shortlist and labels use the new numbers at once.

### S8. Automatic checks (off by default)

- Settings has a section "Automatic checks". Its text says that Sytner's `robots.txt` disallows these pages, that the
  site may block the user's connection, and that written permission from Sytner is needed first.
- They can be turned on only after ticking "Sytner has given me permission to request these pages automatically". The
  date is stored and shown. Unticking it turns them off at once and clears the queue.
- For each saved model, the user pastes the address of a Sytner search that they've filtered and sorted. It must be
  `https://www.sytner.co.uk/search`, or an address below it such as `/search/<make>/<model>`, with or without a query. Another path or host, a user name, a port or a
  fragment is refused, and the field says why. A model without one isn't checked.
- Every 6 hours while the browser is open, and when it opens if the last check was over 6 hours ago, the extension
  requests each search address once. It reads the 20 cars in the data block, then queues the car pages of up to 10
  cars that it hasn't read, best score first.
- It makes at most one request a minute and 60 in any 24 hours, without cookies, and never two at once.
- If a search has more cars than were read, Settings says so: "Read 20 of 57. Narrow the search or sort it."
- **A refusal ends it.** After a 401, 403 or 429, or a page that is a security check (which any page without a data block is taken for), automatic checks turn off, the
  queue is cleared, and Settings says "Sytner refused on <date>, so automatic checks are off". Only the user can turn
  them on again. The extension never retries, hides what it is, or looks for another way in.
- On a 5xx, a timeout after 30 seconds or no network, that check stops, and the next one is at its usual time.
- "Check now" starts a check, and its first request goes at once if the limits allow. While a check has jobs left, no other starts, and the
  button says "Checking".
- However a check ends, the same is done: its alerts are sent, the queue is cleared and the result is stored.

### S9. Get an alert

- Alerts come only from automatic checks. A strong match is a car that is read, has every must-have listed, isn't
  heavy on miles, has a price comparison of at most 5% above similar cars, and scores 80 or more.
- Only a new car is alerted: one that an automatic check saw first, after an earlier check had read that model's search. So the first check of a
  saved model, or of a changed search address, alerts nothing, and neither do the cars it found, whenever their pages are read.
- A car is judged for an alert once, when a check reads its page. A later change of price, must-haves or numbers doesn't alert it, and
  no car is alerted twice while it's stored.
- One alert shows model, price, mileage and the best reason, and opens the car page. Over 3 in one check become one
  alert that opens the shortlist.

## How a car is judged

All of this is pure code in `packages/shared`, with the time passed in. `clamp(x, a, b)` keeps `x` between `a` and `b`.

**Age.** From the date of first registration if known. If not, the middle of the part of its year that has passed: for
2024, 1 July 2024; for the current year, halfway from 1 January to today. Never under 0.5 years.

**Mileage.** `perYear = mileage / age`.

| `perYear`    | Points taken off                             | Reason shown                                       |
| ------------ | -------------------------------------------- | -------------------------------------------------- |
| up to normal | 0                                            | "About 8,000 miles a year: normal"                 |
| above normal | `20 × (perYear − normal) / (heavy − normal)` | "About 12,000 miles a year: high" (`High miles`)   |
| above heavy  | `min(40, 20 + 4 × (perYear − heavy) / 1000)` | "About 19,000 miles a year: heavy" (`Heavy miles`) |

A car without a mileage has 0 points and "Mileage not listed"; one without a year or date has "Age not listed". Such a car isn't compared on
price ("Can't be compared without its mileage and age"), isn't used as a similar car, and is never a strong match.

**Price for spec.** Compared only with other stored cars that are used, not gone, priced with VAT and seen in the last
30 days. That is Sytner's prices, not the market's.

1. Similar cars are those with the same model and variant. With fewer than 5, those with the same full model. With
   fewer than 5 again, there's no comparison: 0 points, and "Too few similar cars to compare (3 seen)".
2. Each similar car's price is adjusted to this car's mileage and age: times
   `clamp((1 − 0.005 × milesMore / 1000) × 0.92 ^ yearsOlder, 0.5, 1.5)`, where `milesMore` and `yearsOlder` are how
   much more this car has than the similar one. The expected price is their median.
3. If this car and at least 5 of the similar ones have a full spec list, it's allowed `clamp(0.5% × (its number of
option lines − their median number), 0%, 5%)` more.
4. `diff = price / (expected × (1 + allowance)) − 1`. The pounds in the reason are `price − expected × (1 + allowance)`, to the nearest £100.

| `diff`    | Points                  | Reason shown, with the number of similar cars               |
| --------- | ----------------------- | ----------------------------------------------------------- |
| above +5% | `−min(40, 200 × diff)`  | "About £2,300 more than 8 similar cars" (`Pricey for spec`) |
| 0% to +5% | `−200 × diff`           | "Priced like 8 similar cars"                                |
| −5% to 0% | `+100 × −diff`          | "Priced like 8 similar cars"                                |
| below −5% | `+min(10, 100 × −diff)` | "About £1,900 less than 8 similar cars" (`Good price`)      |

When the second kind of similar car was used, the reason adds "of any version". A price without VAT isn't compared:
"Price excludes VAT, so it isn't compared".

**Must-haves that can't be judged:** 5 points off for each, 15 at most.

**Score** = `clamp(90 − mileage + price − unjudged, 0, 100)`, rounded for show only. Equal scores: lower price, then id.

The constants 0.005, 0.92, 0.5% and 5% are our estimates, kept in one file. They aren't taken from market data.

**Worked example.** First registered 2024-09-30, 42,909 miles, judged on 2026-12-31: age 2.25, about 19,000 miles a
year, so heavy, with about 36 points off.

### Starter wordings

| Must-have         | Wordings filled in                                                               |
| ----------------- | -------------------------------------------------------------------------------- |
| Panoramic roof    | panoramic roof; panoramic sunroof; panoramic glass roof; panoramic glass sunroof |
| Heated seats      | heated seats; seat heating; heated front seats                                   |
| 360 camera        | 360 camera; 360 degree camera; surround view                                     |
| Head-up display   | head up display                                                                  |
| Adaptive cruise   | adaptive cruise control; active cruise control; distronic                        |
| Apple CarPlay     | apple carplay                                                                    |
| Electric tailgate | electric tailgate; powered tailgate; power tailgate; easy pack tailgate          |
| Keyless entry     | keyless entry; keyless go; comfort access                                        |
| Tow bar           | tow bar; towbar; trailer coupling                                                |

## What it reads from each page

Seen on 2026-12-31 in two pages that the user saved. Class names end in a hash that changes, so none is matched whole.

**A card**, `article[data-vehicle-id]`:

| Fact          | Where                                                                                                                      |
| ------------- | -------------------------------------------------------------------------------------------------------------------------- |
| id            | `data-vehicle-id`                                                                                                          |
| make, model   | `data-vehicle-make`, `data-vehicle-model`                                                                                  |
| price         | `data-vehicle-price`                                                                                                       |
| variant, year | the text of `[class*="vehicle-card__variant"]`, such as `2.0 S Exclusive 5dr Auto, 2025`: the year is after the last comma |
| mileage       | the `li` whose text is `<number> miles`                                                                                    |
| dealer town   | `[class*="vehicle-card__location"]`                                                                                        |

The search page's data block holds only its first 20 cars, so cards are read from the page itself.

**A car page's data block**: at the top, `page` and `query.id[0]`, which say whose block it is. In `props.pageProps`: `vehicleNotFound`, and in `vehicleDetails`: `id`, `make`, `model`,
`variant`, `year`, `mileage`, `dateFirstRegistered`, `newOrUsed`, `pricing.sellingPrice`, `isPriceExcludingVat`,
`isUnavailable`, `isReserved`, `dealership.name`, `vehicleTags[].tagName`, and the option lines in `highlights`,
`packs`, `security`, `driverConvenience`, `exterior`, `interior` and `entertainment`, all lists of texts.

- Ex-demonstrator: a tag `Demonstrator` or `Ex-demo`, or a highlight with the word "demonstrator".
- Option lines are trimmed, and equal ones (after the normalising in S2) count once.
- `newOrUsed` other than `Used`: the car is ignored, and deleted if its card had been stored.

**A search page's data block** (automatic checks only), `props.pageProps.serverState.initialResults`: the first entry
whose `results[0].hits` is a list. From each hit: `objectID`, `make`, `model`, `variant`, `year`, `mileage`,
`newOrUsed`, `pricing.sellingPrice`, `isPriceExcludingVat`, `dealership.name`. From `results[0]`: `nbHits`.

**Never read or stored:** the registration, the VIN, dealer contacts, the visitor's address, the search key and
tokens in those blocks, and anything from an account page.

## Screens and what they do when things go wrong

| Screen             | Nothing saved yet                                                                                                                 | Page not as expected                                                            | Site slow or refusing                   | Signed out    |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- | --------------------------------------- | ------------- |
| Shortlist          | "Add a model to start", with a button to Settings. With models and no cars: how to browse to them, with a link to Sytner's search | "Some cars on Sytner couldn't be read since <date>. The site may have changed." | Works from what's stored                | No difference |
| Settings           | An empty form, with the defaults                                                                                                  | Not affected                                                                    | Shows the automatic checks' last result | No difference |
| Labels on cards    | None                                                                                                                              | A card without id, make, model or price gets none, and is counted as unreadable | They come as cards come                 | No difference |
| Note on a car page | None                                                                                                                              | "This car's details couldn't be read. Sytner may have changed the page."        | Comes once the page has loaded          | No difference |

- The extension never needs the user to be signed in to Sytner, and reads nothing about it.
- The page message is shown when, on one page load, there are cards and none can be read, or a car page has no usable
  data block. A later good read of the same kind clears it.
- Every screen works with the keyboard and a screen reader, at 200% zoom, and in light and dark. No meaning is carried
  by colour alone.
- If storage fails, the page says "Couldn't save. Nothing was changed." and keeps what was typed. If saving cars while
  browsing fails, the shortlist says "Couldn't save new cars since <date>" until a save works.

## Tech stack

TypeScript (strict), Vite 8, Vitest 5, Playwright 1.66, pnpm workspaces, Manifest V3, for Chrome and Edge 120 or later.
No UI framework and no runtime dependency. No server, no analytics, no store.

## Commands

```
pnpm install
pnpm factory:check       typecheck, lint, format, tests for what changed
pnpm test                all unit tests
pnpm build               the extension, into apps/extension/dist
pnpm e2e                 the flows, in Chromium, after a build
node apps/extension/scripts/check-package.mjs apps/extension/dist
```

## Project structure

```
packages/shared/src/      pure code: types, reading a data block, matching, judging. No browser, no DOM
apps/extension/src/
  content.ts              cards, labels, the note. Asks the worker with messages
  worker.ts               the only writer of cars, the only one that contacts Sytner
  shortlist.html, .ts     the shortlist page
  settings.html, .ts      the settings page
  stored.ts               reading and writing storage
apps/extension/e2e/       one flow for each journey, on sample pages made up by hand
```

The template's title badge and its setting are removed.

## Code style

Prettier and ESLint as configured. Named exports, small pure functions, `unknown` parsed at each edge, no `any`.

```ts
/** Miles a year, or null when the listing doesn't say enough. */
export function milesPerYear(car: Car, now: Date): number | null {
  if (car.mileage === null) return null;
  return car.mileage / ageInYears(car, now);
}
```

## Testing strategy

- **Unit (Vitest):** everything in `packages/shared`, including each boundary in the tables above, and the worked
  example. DOM reading with jsdom. Data blocks with missing, wrong and extra fields.
- **Flows (Playwright):** one for each story, on sample pages. The main ones are `@smoke`: add a model and see labels;
  open a car and see it on the shortlist; a hidden car is counted and shown; automatic checks stay off without the
  tick; a 403 turns them off; an alert opens the car.
- **The alert flow** starts from stored state: a model whose baseline is done, a new car's page queued, and older request times. The worker's
  alarm is then fired by the flow. The 60 seconds between requests are never made configurable, and are tested in a unit test with the time passed in.
- **Browse mode sends nothing:** in every flow with automatic checks off, an unexpected request already fails the flow.
- **By hand, by the owner, before each release:** on the real site, since a sample page can't show that it changed.

## Boundaries

- **Always:** parse what comes from a page or storage as unknown; put page text in with `textContent`; keep working
  when a field is missing; keep the time and the constants out of the functions that judge.
- **Never:** request anything from Sytner without the confirmed permission; call `/api/*` or the search service behind
  it; use the key in the page's data block; get round a refusal, a robot check or a rate limit; act for the user on the
  site; save a real page in the repo; reach another host.
- There's no one to ask during Build: what the spec doesn't settle is decided in its spirit and recorded in the PR.

## Success criteria

1. With one saved model, opening a search and three car pages gives a ranked shortlist with a reason for each point
   that was taken or given.
2. With automatic checks off, no request is made by the extension, in any flow.
3. A car with a full spec list that lacks a must-have is hidden and counted. A car with a thin one never is.
4. All of "How a car is judged" is covered by tests with the numbers above.
5. A refusal turns automatic checks off, and they stay off over a restart of the browser.
6. `check-package.mjs` passes, with only the approved site and permissions.

## Out of scope

- Other sites, new cars, finance, judging photos, reserving or enquiring, use by others, a store, phone and desktop apps.
- Reading more than the first page of a search automatically. Narrowing the search does instead.
- Alerts from browsing. The user is already looking.
- Prices from the wider market, and price history.
- Must-haves by version or trim, nice-to-have options with weights, and import or export of settings.
- Sending the shortlist anywhere.

## Known risks

- Sytner's terms or `robots.txt` may not allow automatic checks. They stay off until the user confirms permission.
- Sytner can change its pages at any time. The extension says when it can't read them, and a new version is needed then.
- In browse mode a car that has sold stays on the list until it's 30 days old or its page is opened.
- A must-have that the listing words in another way looks missing. The hidden cars are counted and can be seen, and
  wordings can be added.
- The number of option lines is a rough measure of spec, and the constants for price are estimates.

## Open questions

None. What was open is decided above, and merging the spec PR approves it.
