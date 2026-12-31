# Pick of the Lot: confirmed intent

Confirmed by the user on 2026-12-31.

- **Name:** `pick-of-the-lot`
- **Title:** Pick of the Lot
- **Platform:** `extension` (Chrome and Edge)
- **Sites:** `https://www.sytner.co.uk/*`
- **Permissions:** `storage` (always there), `alarms`, `notifications`

## Outcome

A browser extension that finds the best used examples of the few models the user wants on Sytner, so good cars
don't get lost among ones that are heavily used for their age or overpriced for their spec.

## User

One person, for their own car hunt. They install each version by hand from a zip on GitHub, and are happy with that.

## Why now

Sytner lists nearly 12,000 used cars. Its results show price, year and mileage, but not which cars are heavily used
for their age or overpriced for their spec. Options appear only on each car's own page.

## How it judges a car

The user starts from a few specific models.

1. **Must-haves come first**, set for each model.
   - The listing has a proper options list and a must-have isn't on it: the car is hidden, with a count that can be
     clicked to see the hidden cars.
   - The listing is too thin to tell: the car stays, marked "not listed, worth checking".
2. **Mileage for age.** About 10,000 miles a year is normal. Above that a car is marked down; over 15,000 a year is
   flagged as heavy. The user can change both numbers.
3. **Price against spec**, compared with other Sytner cars of the same model, not the wider market. Extra options make
   a higher price acceptable. With too few cars to compare, it says so.
4. **Ex-demonstrator or ex-business use** is noted when the listing mentions it. It doesn't affect the ranking.

Heavily used or overpriced cars stay visible, ranked lower, with the reason in plain words. Nothing else rules a car out.

## What the user sees

- **A shortlist page** of the extension's own, opened from the toolbar button: every car that matches the saved models,
  best first, with reasons. Clicking a car opens it on Sytner. Models, must-haves and mileage numbers are set here.
- **Small labels on Sytner's search results**, such as "Heavy miles" or "Missing: panoramic roof". Sytner's own results
  aren't reordered, since they load in batches.
- **A desktop alert** when a strong new match appears: it has every must-have and ranks well. Saved models are checked a
  few times a day while the browser is open, with a catch-up when it next opens.

## Success

The user opens the shortlist and the top few cars are ones they'd seriously consider. They hear about a good new one
without having to search.

## Constraints

- Only `https://www.sytner.co.uk/*`, and only the permissions above.
- It reads pages gently: slow requests, remembering cars it has already read, checking only the saved models.
- It can judge only what a listing says.

## Known risks

- Sytner's `robots.txt` (read 2026-12-31) disallows `/api/*`, `/vehicle-details/*` and URLs with `?refinementList` or
  `query=`. Permission from the site's owner should be in place before the alerts are used.
  It has not been confirmed.
- The site's own terms may limit this.
- Sytner can change its pages at any time without telling anyone.

## What was seen on the site (2026-12-31)

- A plain request for a filtered search page returned HTML with 20 vehicles and their prices.
- A plain request for a vehicle page returned HTML with its mileage and options.
- `/api/*` was not tried.

## Decided while writing the spec (2026-12-31)

Later the same day, Sytner's security service blocked a plain request for `robots.txt`. The user then chose:

- **Browse first.** V1 reads the Sytner pages that the user opens, and ranks and labels those cars. A car's options are
  known only once its page has been opened.
- **Automatic checks and alerts are built, but off** until the user confirms in settings that Sytner has given
  permission. Until then the extension requests nothing from Sytner by itself.
- The user saves a results page and a car's page by hand, to show their structure. Those files never go in the repo.

- Later still, for the budget, the user left the automatic checks and alerts **out of V1**. They can be added as a feature once Sytner
  has given permission.

Where this differs from what is above, this wins.

## Out of scope

Other car sites, new cars, finance deals, judging condition from photos, reserving or enquiring for the user, use by
colleagues or customers, a store listing, a phone app, a desktop app.
