# Spec: Pick of the Lot, V2

Built from [INTENT.md](INTENT.md), with [the popup](features/sytner-popup.md) on top of V1. Contracts are in [interfaces.md](interfaces.md), limits in
[CONSTRAINTS.md](../CONSTRAINTS.md), reasons in [docs/adr](../docs/adr/).

## Objective

A browser extension for one person hunting for a used car on `https://www.sytner.co.uk`. It ranks the used cars of a
few chosen models by must-have options, mileage for age, and price for spec, and gives each reason in plain words.

**Done well:** the user opens the popup over Sytner's site, sees at a glance which car is best and why, and the top few cars are ones they'd
seriously consider.

### It reads what the user opens, and nothing else

The extension reads the Sytner pages that the user opens. It sends Sytner no request of its own. Automatic checks and alerts, which the
intent asks for, are left out of V1: see "Out of scope".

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

## The popup

The toolbar button opens `popup.html` as the browser's popup for it. It's the extension's only page of its own.

- It has a header with the product's name and two buttons, **Shortlist** and **Setup**, which say which of the two is open. Comparing is a third
  screen, reached from the shortlist.
- It asks for 760 pixels wide and 560 high, in fixed pixels: a width taken from the window collapses a popup, as tried in Chromium on 2027-01-01. Only the part under the header scrolls, also when the browser gives it less height. In a tab it has the same width, centred, and the height of the
  window. At 200% zoom a popup gets about 400 by 300. From 300 to 700 pixels wide a row's facts stack, and from 380 everything is there without scrolling sideways. Under 300 the wide layout stays, since a popup that is just opening can be that small for a moment.
- With no saved model and nothing to restore, it opens on Setup. Else it opens on the shortlist.
- **It opens again as it was left**, until the browser closes: the screen, the model chosen, the order, how far the list was scrolled, which cars are open and
  ticked, whether hidden and removed cars are shown, and in Setup the open model and the text in each field that isn't saved yet. Each is kept at once as it changes,
  since the browser closes a popup without a warning.
- What has gone since, such as a ticked car or the open model, is left out without a message. Text that belongs to a model that has gone is dropped.
- A part of Setup that is closed, such as "Type a model instead" or a must-have's wordings, is opened when there is kept text in it.
- Saving or cancelling a form clears what was kept of it.
- If the view can't be kept or read, the popup works all the same and starts at its usual place.
- The browser's "Extension options" entry opens the same page in a tab. With both open, they show the same cars and models, and the last one used decides
  what is restored.
- Changing the screen moves the focus to the new screen's heading. Opening again moves it to the header, not to a field.

## User stories and acceptance criteria

### S1. Follow a model

- In Setup the user adds a make and a model, edits them and removes them. At most 10 saved models.
- **Adding starts with what was seen.** One search field filters the makes and models that have been seen on cards, newest first, without those that
  are saved already. Each word typed must be in the make or the model, ignoring case. At most 8 are shown, each a button; pressing one saves it.
- "Type a model instead" opens a make and a model field, where any text can be given. It's open from the start when no models have been seen, with
  "Open a search on Sytner to see its models here", and a link to Sytner's search.
- A saved model is then opened, for its must-haves (S2). Only one is open at a time.
- A car matches when its make is equal and its model is equal to, or starts with, the saved model's words, ignoring
  case: `X5` matches `X5 ESTATE` and not `X50`. If several match, the longest wins.
- Removing a model asks for confirmation in the popup, and removes its cars.

### S2. Set must-haves for a model

- Each saved model has 0 to 20 must-haves. Each has a name and 1 to 10 wordings; the name is the first wording.
- **The names in "Starter wordings" below are buttons**, each pressed or not. Pressing one adds that must-have with its wordings, and pressing it again removes it.
  One counts as pressed when the model has a must-have of that name, as a wording is compared.
- Presses are saved one after another, each on top of the one before, and none is dropped, however fast they come. If one can't be saved, its button goes back and the popup says so.
- Any other must-have is added by its name alone, in one field.
- The wordings of each must-have are behind a "Wordings" button, with how many there are. There the user can change its name and its wordings.
- Removing a must-have offers "Undo" until the next change or until the popup closes. Undo puts it back as it was, in its place, with its wordings.
- When 20 are saved, adding is disabled and the popup says why.
- A wording matches when all its words are, as whole words and in any order, in one option line. Both are lower-cased,
  stripped of accents, and have everything but letters and digits turned into spaces.

### S3. Read cards while browsing

- On any Sytner page the user opens, each card of a saved model is stored or updated, including cards that load later
  through "Show more", a changed filter or a move within the site without a page load.
- Cards of other models are not stored. Only their make and model names are kept, for the suggestions in S1.
- A card with under 100 miles is taken as a new car and ignored.

### S4. Read a car page

- On a car page of a saved model, the extension stores the car's facts and options from the data block.
- A note in the bottom left corner then gives the car's score and its three verdicts (see "Verdicts"), and then what was read: "110 options read." with each must-have
  that is missing or not listed by name. A car that lacks a must-have shows no score. It can be closed.
- **It follows a change** to a model, a must-have, the mileage numbers or another car: the note changes in place. One that the user closed stays closed
  until the next page. A note that says the same isn't announced again.
- Looking again like this isn't a new sighting. When the car is stored, nothing about it is written. When it isn't, as after its model is added, it's stored as on a first read.
- The data block is used only if it belongs to this page: its `page` is `/vehicle-details/[[...id]]` and its `query.id[0]` is the id in the
  address. This is checked before anything else. When the user has moved within the site, the block is still the one of the page that was
  loaded first, such as the search or another car: the note then says "Reload this page to read this car's options", with a Reload
  button. The extension never reloads by itself.
- If the data block says that the car is unavailable or not found, the car is marked gone and leaves the shortlist and
  the price comparisons. Its card doesn't bring it back; only a later good read of its car page does.
- With no saved models, no note is shown.

### S5. See labels in Sytner's results

- Each card of a saved model gets a strip with the product's name in small, and then: `Score 92`, and up to three short labels in this order: `Missing: <first must-have>` (`+2` if more), or else
  `Not listed: <first must-have>` (the same); `Heavy miles` or `High miles`; `Pricey for spec` or `Good price`. With none of the three, the car read
  and every must-have listed: `Looks good`.
- A car that isn't read, and whose model has must-haves, also has `Open to check options`.
- A car that lacks a must-have has no `Score`.
- Each label has the look of its tone: good for `Good price` and `Looks good`; caution for `Not listed` and `High miles`; bad for `Missing`, `Heavy miles` and `Pricey for spec`; caution for `Open to check options`; and for `Score` the tone that the score has in "Verdicts". The words say it all without the colour.
- Labels never cover or block Sytner's own links and buttons, and Sytner's order isn't changed.
- They change without a reload when a model or a setting changes, and when a car is read in another tab.

### S6. See the shortlist

- The popup's Shortlist lists the cars of all saved models, and can be narrowed to one model.
- **Each car is one row**, closed at first, with the same facts in the same columns: its score; make, model and variant, over year and dealer; price over its verdict; mileage
  over its verdict; and the must-have verdict. The verdicts are in "Verdicts" below. A row also says "Reserved", "Ex-demonstrator" and "Not seen for N days, may be sold" when they hold.
- A "Details" button in the row opens it for its reasons in full, each must-have with what is known of it, when it was last seen, and Remove. More than one can be open.
- A row's title opens the car page in a new tab.
- **Order:** "Best first" (score), "Lowest price", "Lowest mileage", "Newest" (date of first registration, or else the year) and "Last seen". A car without the fact goes last. Equal ones are
  in the order of "Best first". Hidden and removed cars are in the same order in their own lists.
- Cars that are read, and have a full spec list without a must-have, are hidden behind a button with their count:
  "3 cars hidden: missing a must-have". Pressing it shows them, each with what's missing. Pressing it again hides them. In place of a score they have "No score".
- A must-have that can't be judged shows in the details as "Not listed, worth checking: X" (read, but not a full spec list) or
  "Options not read yet. Open the car to check." Such a car is never hidden.
- "Ex-demonstrator" is noted when the listing says so, and doesn't change the score. "Reserved" is noted too.
- A car not seen for 7 days shows "Not seen for N days, may be sold". After 30 days it's deleted.
- The user can remove a car from the shortlist. It stays away, also when seen again, until "Show removed cars" is
  used to put it back. This lasts as long as the car is stored: a car deleted after 30 days unseen, and then seen again, is a new one.

### S7. Change the mileage numbers

- Setup has "Normal miles a year" (10,000) and "Heavy miles a year" (15,000): whole numbers from 1,000 to 50,000,
  normal below heavy. Anything else isn't saved, and the field says why.
- The shortlist, the labels and the note use the new numbers at once.

### S8. Compare cars side by side

- Each row in the shortlist and in the hidden cars has a "Compare" tick box. With three ticked, the others are disabled and the popup says "Three cars at most".
- With one ticked or more, a bar at the bottom says how many, with "Clear" and "Compare". Compare needs two.
- Ticks stay when the model or the order is changed. A car that is removed, gone or deleted loses its tick. When fewer than two are left while comparing, the popup goes back to the shortlist.
- The comparison is a table with a column for each car, in the order of "Best first" with those without a score last, under its name, which opens its page. Back returns to the shortlist as it was.

| Row                         | Shows                                                                                                              | Best                                    |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| Score                       | The score, or "No score"                                                                                           | Highest                                 |
| Price                       | Pounds, and "excludes VAT" when it does                                                                            | Lowest, unless one of them excludes VAT |
| Price for spec              | The difference in whole percent: "6% less than 8 similar cars", "Same as 8 similar cars", or why it isn't compared | Lowest percentage                       |
| Mileage                     | Miles                                                                                                              | Lowest                                  |
| Miles a year                | The mileage reason, such as "About 12,000 miles a year: high"                                                      | Lowest number of miles in it            |
| Year                        | The year                                                                                                           | Newest                                  |
| One for each must-have      | Listed, Missing, Not listed or Not read yet                                                                        | Listed                                  |
| Options read                | How many, or "Not read yet"                                                                                        | None                                    |
| Dealer, Last seen and Notes | The dealer, the date, and "Reserved" or "Ex-demonstrator"                                                          | None                                    |

- **Best** is marked with the word. It needs two cars with a known value, and values that aren't all the same. Cars that share the best value are all marked. A value that isn't known is "Not listed"
  or what the reason says, and is never best. Every value is compared as it's shown, rounded, so two cells with the same number are never told apart.
- Must-haves of different models are one row when their names are the same, as a wording is compared. A car whose model doesn't have that must-have shows "Not a must-have", is never best and doesn't count
  as known.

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
price ("Can't be compared without its mileage and age"), and isn't used as a similar car.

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

### Verdicts

A verdict is a few words and a tone, for the shortlist, the note and the labels. It's worked out from the judgement and changes nothing in it. The tones are good, caution, bad and neutral.

| About      | When                                          | Words                               | Tone               |
| ---------- | --------------------------------------------- | ----------------------------------- | ------------------ |
| Price      | `diff` below −5%                              | "Good price"                        | good               |
|            | −5% to +5%                                    | "Fair price"                        | neutral            |
|            | above +5%                                     | "Pricey for spec"                   | bad                |
|            | not compared                                  | "Not compared"                      | neutral            |
| Mileage    | up to normal                                  | "Normal miles"                      | good               |
|            | above normal                                  | "High miles"                        | caution            |
|            | above heavy                                   | "Heavy miles"                       | bad                |
|            | no mileage or no age                          | "Not judged"                        | neutral            |
| Must-haves | the model has none                            | "None set"                          | neutral            |
|            | one or more missing                           | "Missing: X", "+1" if more          | bad                |
|            | else, not read                                | "Options not read"                  | caution            |
|            | else, one or more not listed                  | "Not listed: X", "+1" if more       | caution            |
|            | else                                          | "All 3 listed", or "Listed" for one | good               |
| Score      | the car lacks a must-have                     | "No score"                          | neutral            |
|            | 80 or more, 60 to 79, under 60, as it's shown | The number                          | good, caution, bad |

A screen reader hears the score as "Score 92 out of 100".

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

**Never read or stored:** the registration, the VIN, dealer contacts, the visitor's address, the search key and
tokens in those blocks, and anything from an account page.

## Screens and what they do when things go wrong

| Screen             | Nothing saved yet                                                                                                              | Page not as expected                                                            | Site slow or refusing          | Signed out    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | ------------------------------ | ------------- |
| Shortlist          | "Add a model to start", with a button to Setup. With models and no cars: how to browse to them, with a link to Sytner's search | "Some cars on Sytner couldn't be read since <date>. The site may have changed." | Works from what's stored       | No difference |
| Compare            | Can't be opened                                                                                                                | Not affected                                                                    | Works from what's stored       | No difference |
| Setup              | The way to add a model, and the default mileage numbers                                                                        | Not affected                                                                    | No difference                  | No difference |
| Labels on cards    | None                                                                                                                           | A card without id, make, model or price gets none, and is counted as unreadable | They come as cards come        | No difference |
| Note on a car page | None                                                                                                                           | "This car's details couldn't be read. Sytner may have changed the page."        | Comes once the page has loaded | No difference |

- These messages of V1 stay as they are: on the shortlist "Couldn't work out labels for cars since <date>"; on Sytner's results "Pick of the Lot couldn't check these cars. Reload the page to try again."; and on a
  car page "Couldn't save what this page says. Try again." and "Pick of the Lot couldn't check this car. Reload the page to try again."
- The extension never needs the user to be signed in to Sytner, and reads nothing about it.
- The page message is shown when, on one page load, there are cards and none can be read, or a car page has no usable
  data block. A later good read of the same kind clears it.
- Every screen works with the keyboard and a screen reader, at 200% zoom, and in light and dark. No meaning is carried
  by colour alone.
- If storage fails, the popup says "Couldn't save. Nothing was changed." and keeps what was typed. If saving cars while
  browsing fails, the shortlist says "Couldn't save new cars since <date>" until a save works.
- If the stored cars can't be read, the popup says so, with a button to try again.

## How it looks

Near to Sytner's site as seen on 2027-01-01, so that it looks at home there: a dark navy header, blue buttons, white panels with thin grey-blue lines and barely rounded corners. It never uses
Sytner's logo, name as its own, pictures or font files, and always shows its own name.

- **Type:** in the popup, Inter if the computer has it, else Arial, else any sans-serif. On Sytner's pages Arial, else any sans-serif: the site has a font of its own called Inter, and asking for it could make the browser fetch it. 400 for text and 700 for headings, buttons, scores and labels. Text is 14 pixels or larger, but for the product's name in the strip, at 12.
- **Shape:** corners of 4 pixels, and full rounding for the score and for verdicts. Spaces in steps of 4 pixels. Lines of 1 pixel.
- **Buttons:** the main one in each form or bar is filled with `action`, and in dark has a line of 1 pixel in `link`, so that its edge stands out. The others have a line around them. Each is at least 32 pixels high, and a tick box has an area of at least 24 by 24.
- **Focus:** a ring of 2 pixels in `link`, or white on the header, 2 pixels away from what it's around.
- **Movement:** none that lasts longer than 150 milliseconds, and none when the user asks for reduced motion.
- A tone has its own fill and ink, and a mark before the words: a tick for good, an exclamation mark for caution, a cross for bad and none for neutral. Marks are drawn, not typed, and hidden from a screen reader.

| Colour    | For                                      | Light                | Dark                 |
| --------- | ---------------------------------------- | -------------------- | -------------------- |
| `header`  | The header, with white text              | `#001a33`            | `#001a33`            |
| `page`    | Behind everything                        | `#ffffff`            | `#00101f`            |
| `surface` | An open row, a panel, the bar            | `#f2f5f8`            | `#0a2036`            |
| `ink`     | Text                                     | `#000d19`            | `#f2f6fa`            |
| `muted`   | Less important text                      | `#4a5a6a`            | `#b3c2d1`            |
| `line`    | Lines between things, which mean nothing | `#bfccd9`            | `#2f4a63`            |
| `control` | The line around a field, box or button   | `#6b7b8c`            | `#7f96ab`            |
| `action`  | The main button, with white text         | `#006b99`            | `#006b99`            |
| `link`    | Links and the focus ring                 | `#006b99`            | `#66c7f0`            |
| `good`    | Fill, ink                                | `#e3f5ea`, `#0b5a2f` | `#0f3a24`, `#a6e8c0` |
| `caution` | Fill, ink                                | `#fff2d6`, `#7a4a00` | `#43300a`, `#ffd98a` |
| `bad`     | Fill, ink                                | `#fde7e7`, `#9c1c1c` | `#4a1a1a`, `#ffc2c2` |
| `neutral` | Fill, ink                                | `#e9eef3`, `#33414f` | `#1b3249`, `#d5e0ea` |

All of the text pairs are 4.5:1 or more, and `control` and `link` are 3:1 or more on `page` and `surface`. On Sytner's pages, which are always light, the strip and the note use the light colours only.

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
  worker.ts               the only writer of cars, which makes no request
  popup.html, .ts         the popup, and the only page of the extension's own
  popup-view.ts           keeps and restores where the user was
  looks.ts, popup.css     the colours and shapes of "How it looks", for Sytner's pages and for the popup
  stored.ts               reading and writing storage
apps/extension/e2e/       one flow for each journey, on sample pages made up by hand
```

The template's title badge and its setting are removed, and so are the shortlist and settings pages of V1 with what opened them.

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
- **Flows (Playwright):** one for each story, on sample pages. They open `popup.html` in a tab, at 760 by 560 pixels. One opens the real popup, with `chrome.action.openPopup()` in the worker, and checks that it's there and as wide as asked for. The main ones are `@smoke`: add a model and see labels;
  open a car and see it on the shortlist; a hidden car is counted and shown.
- **It sends nothing:** no flow has a request from the extension. The fixture already fails a flow for an unexpected one.
- **By hand, by the owner, before each release:** on the real site, since a sample page can't show that it changed, and with the real popup, at 100% and 200% zoom.

## Boundaries

- **Always:** parse what comes from a page or storage as unknown; put page text in with `textContent`; keep working
  when a field is missing; keep the time and the constants out of the functions that judge.
- **Never:** request anything from Sytner, its `/api/*` or the search service behind it; use the key in the page's data block; get round a robot check; act for the user on the
  site; save a real page in the repo; reach another host.
- There's no one to ask during Build: what the spec doesn't settle is decided in its spirit and recorded in the PR.

## Success criteria

1. With one saved model, opening a search and three car pages gives a ranked shortlist with a reason for each point
   that was taken or given.
2. The extension makes no request, in any flow.
3. A car with a full spec list that lacks a must-have is hidden and counted. A car with a thin one never is.
4. All of "How a car is judged" is covered by tests with the numbers above.
5. `check-package.mjs` passes, with only the approved site and permissions.
6. What [the popup's feature file](features/sytner-popup.md) has under "How it's checked".

## Out of scope

- Other sites, new cars, finance, judging photos, reserving or enquiring, use by others, a store, phone and desktop apps.
- **Automatic checks and alerts.** They need pages that Sytner's `robots.txt` disallows, and its security service blocked a plain
  request on 2026-12-31. They'd be of no use until Sytner gives permission. They can be added then, as a feature. How
  they could work is in this repo's history, in the spec at commit `ed0492e`.
- Prices from the wider market, and price history.
- Must-haves by version or trim, nice-to-have options with weights, and import or export of settings.
- Sending the shortlist anywhere.
- Car photos in the popup, a panel inside Sytner's pages, a keyboard shortcut, and a count on the toolbar button.

## Known risks

- Sytner's terms may limit reading its pages with an extension at all, even those that the user opens.
- Sytner can change its pages at any time. The extension says when it can't read them, and a new version is needed then.
- A car that has sold stays on the list until it's 30 days old or its page is opened.
- A must-have that the listing words in another way looks missing. The hidden cars are counted and can be seen, and
  wordings can be added.
- A browser decides how large a popup may be, and when it closes. At 200% zoom it's about 400 pixels wide, so rows stack.
- Sytner can change how its site looks, and the popup then looks less at home until a new version.
- The number of option lines is a rough measure of spec, and the constants for price are estimates.

## Open questions

None. What was open is decided above, and merging the spec PR approves it.
