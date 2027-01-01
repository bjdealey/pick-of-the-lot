# Implementation Plan: a toolbar popup that looks at home on Sytner

Source spec: [spec/features/sytner-popup.md](../spec/features/sytner-popup.md), with [spec/SPEC.md](../spec/SPEC.md),
[spec/interfaces.md](../spec/interfaces.md), [CONSTRAINTS.md](../CONSTRAINTS.md) and [docs/adr](../docs/adr/). The tasks are GitHub issues, made from
[spec/cycles/sytner-popup/plan.json](../spec/cycles/sytner-popup/plan.json), which has each one's acceptance criteria, check and files.

## Overview

One toolbar popup takes the place of the shortlist and settings tabs. It lists the cars as rows that line up, compares two or three side by side,
and sets models and must-haves up with a few presses. The labels and the note on Sytner's pages get the same look, and show the score. How a car is
judged doesn't change.

## Architecture Decisions

- **The popup is built beside the old pages.** `popup.html` grows in the build while the manifest still opens the old pages. #113, the last
  issue, changes the manifest and removes them. Until then a flow opens `popup.html` by its address.
- **New modules for the popup, not changes to the old ones.** `popup-shortlist.ts`, `popup-compare.ts`, `popup-models.ts` and `popup-must-haves.ts`
  are new, so the old pages keep their code until they go. `settings-form.ts` serves both, and stays.
- **Tests move, and none is deleted.** Build's constraint check refuses a PR that deletes a test file, or leaves one with fewer tests, expects or
  `@smoke` tags. So each issue changes the tests of its behaviour in place, in the file they are in, to use the popup. The last issue then removes old code
  that no test uses, and only renames those files.
- **Words and tones are shared code.** `verdictsFor`, `toneOf`, `inOrder` and `compare` are pure, in `packages/shared`. The rows, the labels, the note and the
  comparison show what they give.
- **The view is in place first.** `popup-view.ts` reads and writes the whole `popupView`. Each later issue keeps its own fields in it, so that no screen is
  done without them.
- **One look, in two files.** `looks.ts` makes what is added to Sytner's pages, and `popup.css` styles the popup. A test keeps their tones equal.

## Task List

An ordered index of the issues. An issue starts when those it depends on are merged.

### Phase 1: What the rest stands on

- [ ] #79: Put a judgement into verdicts with a tone (low)
- [ ] #80: Put ranked cars in the order asked for (low)
- [ ] #81: Open a popup with a header, Shortlist and Setup (medium)
- [ ] #82: Give each label the look of its tone (medium)
- [ ] #83: Open the popup again where the user left it (medium)

### Checkpoint: Foundation

- [ ] A flow opens the real popup, 760 pixels wide
- [ ] The old pages still open, and no number in the tests of the judging has changed

### Phase 2: On Sytner's pages

- [ ] #84: Show the score first in each card's strip (medium)
- [ ] #85: Judge a car page's note as the shortlist does (medium)
- [ ] #86: Answer a car page that is sent again without a new sighting (high)
- [ ] #87: Give the note on Sytner's pages the new look (medium)
- [ ] #88: Show the score and verdicts on a car page's note (medium)

### Checkpoint: Labels and note

- [ ] A card and a car page both show the score and say it in words
- [ ] No flow has a request from the extension

### Phase 3: The shortlist and the comparison

- [ ] #89: Change the mileage numbers in the popup's Setup (low)
- [ ] #90: List the cars in the popup as compact rows (medium)
- [ ] #91: Line the rows' facts up in columns (low)
- [ ] #92: Open a row for the full reasons (low)
- [ ] #93: Choose the order and the model of the shortlist (low)
- [ ] #94: Hide the cars that lack a must-have in the popup (low)
- [ ] #95: Remove a car in the popup, or put it back (medium)
- [ ] #96: Say in the popup when the shortlist is empty or incomplete (low)
- [ ] #97: Work out a comparison of two or three cars (low)
- [ ] #98: Tick up to three cars to compare (low)
- [ ] #99: Compare the ticked cars side by side (medium)

### Checkpoint: Shortlist

- [ ] The same kind of fact starts at the same place in every row at 760 pixels
- [ ] The first of 1,000 cars is there within 1 second
- [ ] No test of the old shortlist is left that hasn't moved

### Phase 4: Setup

- [ ] #100: Add a model by pressing one that was seen (medium)
- [ ] #101: Type a model that was not seen (low)
- [ ] #102: Edit or remove a saved model in the popup (high)
- [ ] #103: Set the usual must-haves by pressing them (medium)
- [ ] #104: Add any other must-have by its name (low)
- [ ] #105: Change a must-have's name and wordings (low)
- [ ] #106: Undo the removal of a must-have (medium)

### Checkpoint: Setup

- [ ] A seen model and three must-haves are saved with at most 6 presses and no typing
- [ ] No test of the old settings page is left that hasn't moved

### Phase 5: The whole, and the switch

- [ ] #107: Change the open note when a model or a number changes (medium)
- [ ] #108: Bring the whole popup back as it was (medium)
- [ ] #109: Drive the label flows through the popup (low)
- [ ] #110: Drive the car page and journey flows through the popup (low)
- [ ] #111: Prove that what version 0.1.0 saved is still there (low)
- [ ] #112: Prove that the popup works by keyboard, zoomed, light and dark (low)
- [ ] #113: Open the popup from the toolbar button and remove the old pages (high)

### Checkpoint: Complete

- [ ] Each of the six points under "How it's checked" in the feature file holds, and all flows pass
- [ ] `pnpm factory:check`, `pnpm build` and `check-package.mjs` pass, with the same sites and permissions
- [ ] The owner has tried the real popup on the real site, at 100% and 200% zoom, before the release

## Where each requirement is built

| Requirement               | Issues                                                   |
| ------------------------- | -------------------------------------------------------- |
| F1, one popup             | #81, #89, #96, #113                                      |
| F2, opens as it was left  | #83, #108, and the part of each screen in its own issue  |
| F3, compact rows          | #79, #90, #91, #92, #94, #95                             |
| F4, sorting               | #80, #93                                                 |
| F5, comparing             | #97, #98, #99                                            |
| F6, models and must-haves | #100, #101, #102, #103, #104, #105, #106                 |
| F7, labels                | #79, #82, #84                                            |
| F8, the note              | #85, #86, #87, #88, #107                                 |
| F9, one look              | #81, #82, #87, #91, #112                                 |
| How it's checked, 1 to 6  | 1 #103. 2 #91. 3 #108. 4 #111. 5 #79, #110. 6 #110, #113 |

## Risks and Mitigations

| Risk                                                                          | Impact | Mitigation                                                                                                                                                  |
| ----------------------------------------------------------------------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The last issue removes a lot, and the constraint check refuses a deleted test | High   | By then every test has moved. That issue depends on all the others, and only renames test files                                                             |
| A test that moves checks less than it did                                     | High   | Each issue says that no file ends with fewer tests, expects or `@smoke` tags, and the check counts them                                                     |
| On `develop` the old pages lose their tests before they go                    | Medium | They aren't changed meanwhile, and nothing is released between. A hotfix starts from `main`, where they have their tests                                    |
| A real popup behaves unlike the page in a tab                                 | Medium | The first popup issue opens a real one in a flow. The owner tries it by hand, also at 200% zoom                                                             |
| Fast presses on must-haves undo one another                                   | Medium | They are saved one after another, and a test presses all nine before the first is saved                                                                     |
| Open tabs keep setting each other off when the note follows a change          | Medium | #86 writes nothing for a stored car, and what wrote nothing tells no tab                                                                                    |
| 1,000 rows are slow to open                                                   | Medium | The flow that times it comes with the second shortlist issue, so each later one runs against it                                                             |
| Issues change the same files at the same time                                 | Medium | Those for the shortlist wait for each other, and so do those for Setup. The two rows run side by side, each in its own part of `popup.html` and `popup.css` |

## Assumptions

- **`open-shortlist.test.ts`** tests only the tab that the spec drops, so its tests have no behaviour to move to. #83 turns them into tests of what
  the popup opens on, which is what a press now leads to. `toolbar.spec.ts` covers the old tab until the last issue turns that into flows of the real popup.
  The message on the button for a shortlist that couldn't open goes with it, as ADR 0007 says.
- **An issue that changes an exact text** in more flows than its "Likely files" can name says so in its criteria: #84 and #88 also touch
  the test of `labels.ts` and the journey.
- **"Newest" for a car with only a year** takes the middle of that year, as its age does. The current year isn't treated apart, since `inOrder` isn't given the time.
- **Files that the spec doesn't name** are `popup-screens.ts`, `popup-shortlist.ts`, `popup-compare.ts`, `popup-models.ts`, `popup-must-haves.ts`, `order.ts` and `compare.ts`.
  Entry files stay thin, as in V1. `verdictsFor` and `toneOf` are in `labels.ts`.
- **The first popup issue leaves the two screens with only a heading.** No user can reach it then.
- **Opening the real popup in a flow** works in the Chromium that Playwright has, as the spec tried. Until the manifest names the popup, the flow sets it with
  `chrome.action.setPopup()`.

## Open Questions

None. Merging the spec PR approves this plan.
