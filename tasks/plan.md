# Implementation Plan: Pick of the Lot, V1

Source spec: [spec/SPEC.md](../spec/SPEC.md), with [spec/interfaces.md](../spec/interfaces.md),
[CONSTRAINTS.md](../CONSTRAINTS.md) and [docs/adr](../docs/adr/). The tasks are GitHub issues, made from
[spec/cycles/v1/plan.json](../spec/cycles/v1/plan.json), which has each one's acceptance criteria, check and files.

## Overview

A browser extension that ranks the used cars of a few chosen models on sytner.co.uk by must-haves, mileage for age and
price for spec. It reads the pages that the user opens, labels the cards there, and keeps a shortlist page of its own.
It sends no request. Automatic checks and alerts are out of scope.

## Architecture Decisions

- **Judging first, as pure code.** Everything that parses, matches or judges is in `packages/shared`, with the time
  passed in. It has no browser in it, so its issues can be built beside those of the extension.
- **One writer.** Every change to storage is a message to the worker. The first message, `save-settings`, sets the
  path, and the others follow it.
- **A file for each topic.** `handle-models.ts`, `handle-cars.ts` and `handle-car-page.ts` each
  export a map of their messages, and `messages.ts` joins the maps. Issues then seldom change the same file.
- **One way to save cars.** It holds the limits on stored cars, so they can't be forgotten.
- **Entry files stay thin.** `content.ts`, `worker.ts`, `shortlist.ts` and `settings.ts` start things. What they start is
  in files that a unit test can load.

## Task List

An ordered index of the issues. An issue starts when those it depends on are merged.

### Phase 1: Judging, and a safe way to save

- [ ] #2: Take the template's title badge off the site (low)
- [ ] #3: Match a must-have's wordings against option lines (low)
- [ ] #4: Save the mileage numbers through the worker, the only writer (high)
- [ ] #5: Change the mileage numbers in Settings (high)
- [ ] #6: Read a car from its page's data block (medium)
- [ ] #7: Find the saved model that a car belongs to (low)
- [ ] #8: Judge a car's mileage for its age (low)
- [ ] #9: Compare a car's price with similar cars (low)
- [ ] #10: Judge a car as a whole (low)
- [ ] #11: Put a judgement into words (low)
- [ ] #12: Merge a seen car into the stored cars, within the limits (high)

### Checkpoint: Judging

- [ ] `pnpm test` covers every boundary in "How a car is judged", and the worked example
- [ ] The mileage numbers can be changed in Settings, and survive a reload
- [ ] `check-package.mjs` passes on the build

### Phase 2: Follow a model, and see labels

- [ ] #13: Store saved models through the worker (high)
- [ ] #14: Add, edit and remove models in Settings (medium)
- [ ] #15: Set a model's must-haves in Settings (low)
- [ ] #16: Read the cards on a Sytner results page (medium)
- [ ] #17: Store the cars seen on cards, and answer with their labels (high)
- [ ] #18: Show labels on the cards in Sytner's results (medium)
- [ ] #19: Read and label cards that appear later (medium)

### Checkpoint: Labels

- [ ] The flow adds a model and sees labels on a sample search, also on cards that come later
- [ ] No flow has a request from the extension

### Phase 3: Car pages and the shortlist

- [ ] #20: Store what a car page says (high)
- [ ] #21: Show a note on a car page with what was read (medium)
- [ ] #22: Ask for a reload after a move within the site (medium)
- [ ] #23: Refresh labels when a model, a setting or a car changes (medium)
- [ ] #24: List the cars of all saved models, best first (medium)
- [ ] #25: Open the shortlist from the toolbar button (low)
- [ ] #26: Hide cars that lack a must-have, behind a count (low)
- [ ] #27: Say on the shortlist when it's empty, old or incomplete (low)
- [ ] #28: Remove a car from the shortlist (high)

### Checkpoint: Browse mode is complete

- [ ] Stories S1 to S7 each have a flow that passes
- [ ] A car with a thin list is never hidden, and one with a full list that lacks a must-have is hidden and counted

### Phase 4: The whole

- [ ] #29: Prove the whole journey from a search to the shortlist (low)
- [ ] #30: Prove that every screen works by keyboard, zoomed, light and dark (low)

### Checkpoint: Complete

- [ ] Each success criterion in the spec is met, and all flows pass
- [ ] `pnpm factory:check`, `pnpm build` and `check-package.mjs` pass
- [ ] The owner has tried it on the real site, before the release

## Risks and Mitigations

| Risk                                                                             | Impact | Mitigation                                                                                                                               |
| -------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Sample pages differ from the real site, which Build can't open                   | High   | The names and places come from two real pages, written down in the spec. Unreadable pages are said on screen. The owner tries it by hand |
| One car's options are stored for another after a move within the site            | High   | `parseCarPage` checks whose block it is first, and #22 proves it in a flow                                                               |
| Judging 1,000 cars against each other is slow                                    | Medium | The 200 ms test is in #10, before any screen uses it. Normalised texts and groups of similar cars are worked out once                    |
| Labels break Sytner's layout or slow its page                                    | Medium | Shadow roots, changes gathered for 300 ms, only new or changed cards read, and a flow that clicks the card's own link                    |
| Issues change the same files at the same time                                    | Medium | Those that share a file wait for each other, except for lines added to lists in `packages/shared/src/index.ts` and `messages.ts`         |
| A flow can't press the toolbar button                                            | Medium | It fires that event in the worker with `dispatch`. If Chromium doesn't allow that, a unit test covers the listener and the PR says so    |
| The word `fetch` in a content script, even in a comment, fails the package check | Low    | Nothing in the extension makes a request, so no file needs the word                                                                      |

## Assumptions

- **Removing or changing a model** deletes the cars that then match no saved model. A car that another saved model also
  matches stays, under that one.
- **A gone car** gets no labels on its card, since its card doesn't bring it back. Its page's note says "This car is no
  longer for sale."
- **A car that the user removed** keeps its labels on Sytner.
- **Old cars** are deleted when cars are next saved. Until then the shortlist leaves out those unseen for over 30 days.
- **The setting of the template** (`showTitle`) can go without a migration, since no version has been released.
- **The manifest names Chrome 120** as its lowest version, which the spec asks for and the package check allows.
- **More files than the spec names** are used in `apps/extension/src`, one for each topic. Those it names keep their roles.
- **Finding the open shortlist** uses `chrome.runtime.getContexts`, which needs no permission.

## Open Questions

None. Merging the spec PR approves this plan.
