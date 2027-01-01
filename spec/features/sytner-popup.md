# Feature: a toolbar popup that looks at home on Sytner

Confirmed by the user on 2027-01-01. It changes how the extension looks and is used, and not how it judges a car.

## Outcome

Clicking the toolbar button drops down a popup in the style of Sytner's site. The shortlist, a side-by-side comparison and setup are all
in it, in place of two plain pages in separate tabs. What the extension adds to Sytner's own pages is easier to see and says more.

**For whom:** the owner, browsing Sytner for their own next car.

**Why now:** version 0.1.0 works, but it is close to unstyled text in separate tabs. The user's words: it "feels like a bolt on page and
not something that blends with the website's ui like a popup". Cars are hard to compare, and setup is a chore.

## What the user can do

The contract for each is in [SPEC.md](../SPEC.md), in the story named.

| Id  | Requirement                                                                                                             | Spec            |
| --- | ----------------------------------------------------------------------------------------------------------------------- | --------------- |
| F1  | The toolbar button opens one popup with Shortlist and Setup. The shortlist and settings tabs are gone                   | S6, "The popup" |
| F2  | The popup opens again where the user left it, with what was half typed                                                  | "The popup"     |
| F3  | Each car is one compact row, with score, price, mileage and must-have verdicts lined up, and opens for the full reasons | S6, "Verdicts"  |
| F4  | The rows can be sorted by score, price, mileage, age or when they were last seen                                        | S6              |
| F5  | Two or three cars can be compared side by side, with the best value in each row marked                                  | S8              |
| F6  | A model is added by picking one that was seen on Sytner, and the usual must-haves by pressing them                      | S1, S2          |
| F7  | The labels on Sytner's cards show the score, and look good, a caution or bad, in words too                              | S5              |
| F8  | The note on a car page gives the score and verdicts, and follows a change that is made in the popup                     | S4              |
| F9  | All of it has one look, near to Sytner's, in light and dark                                                             | "How it looks"  |

## How it's checked

1. From an empty popup, a model that has been seen and three usual must-haves are saved with at most 6 presses and no typing. A flow counts them.
2. In a shortlist of cars with different verdicts, each verdict is in words on the closed row, and the same kind of fact starts at the same
   place in every row. A flow checks both at 760 pixels.
3. Closing the popup with a half-filled form, an open car, a sort order and two cars ticked, and opening it again, brings all of them back.
4. Models, must-haves, cars and mileage numbers saved by version 0.1.0 are all there, and a flow starts from them.
5. What a car scores is the same as before: no test of the judging changes its numbers.
6. The extension makes no request, and its sites and permissions are the same.

## Assumptions

- The user accepted these before the spec was written: the popup takes the place of both tabs; a browser limits a popup to about 800 by 600
  pixels and closes it when the user clicks elsewhere; it uses Sytner's kind of colours, shapes and spacing, and no logo, font file or name of theirs.
- "Where the user left it" lasts until the browser closes. After that it opens on the shortlist, best first.
- The browser's own "Extension options" entry opens the same popup page in a tab, for anyone who wants it to stay open.
- A car that is known to lack a must-have shows no score, since its score doesn't count that and would look too good.

## Out of scope

- Car photos: the extension's fixed security policy blocks them on its own pages.
- A panel inside Sytner's pages, and reordering Sytner's results.
- Any change to how a car is scored. Automatic checks and alerts. Other car sites.
- A keyboard shortcut, a count on the toolbar button, and opening the popup from a label or the note.
- Notes of the user's own on a car, and comparing more than three.

## What it changes

| File                 | Change                                                                                        |
| -------------------- | --------------------------------------------------------------------------------------------- |
| `spec/SPEC.md`       | Stories S1, S2 and S4 to S7, a new S8, the popup, verdicts, how it looks, screens, structure  |
| `CONSTRAINTS.md`     | The popup's size and speed, no request caused by a style, what may be kept in session storage |
| `spec/interfaces.md` | The popup page and its `popupView`, the verdicts, a `score` label, and a fuller car page note |
| `docs/adr/`          | 0007: one popup in place of two tabs                                                          |
