# Implementation Plan: Pick of the Lot, V1

Source spec: [spec/SPEC.md](../spec/SPEC.md), with [spec/interfaces.md](../spec/interfaces.md),
[CONSTRAINTS.md](../CONSTRAINTS.md) and [docs/adr](../docs/adr/). The tasks are GitHub issues, made from
[spec/cycles/v1/plan.json](../spec/cycles/v1/plan.json), which has each one's acceptance criteria, check and files.

## Overview

A browser extension that ranks the used cars of a few chosen models on sytner.co.uk by must-haves, mileage for age and
price for spec. It reads the pages that the user opens, labels the cards there, and keeps a shortlist page of its own.
Automatic checks and alerts are built too, and stay off until the user confirms Sytner's permission.

## Architecture Decisions

- **Judging first, as pure code.** Everything that parses, matches or judges is in `packages/shared`, with the time
  passed in. It has no browser in it, so its issues can be built beside those of the extension.
- **One writer.** Every change to storage is a message to the worker. The first message, `save-settings`, sets the
  path, and the others follow it.
- **A file for each topic.** `handle-models.ts`, `handle-cars.ts`, `handle-car-page.ts` and `handle-automatic.ts` each
  export a map of their messages, and `messages.ts` joins the maps. Issues then seldom change the same file.
- **One way to save cars, and one way to end a check.** The limits on stored cars are in the first, and sending or
  dropping alerts in the second, so neither can be forgotten.
- **Entry files stay thin.** `content.ts`, `worker.ts`, `shortlist.ts` and `settings.ts` start things. What they start is
  in files that a unit test can load.
- **The gate before the requests.** Permission and the switch are stored and tested before any code that can send a
  request exists.
- **Flows from stored state.** Flows for alerts and checks put state in storage and fire the worker's events, since the
  60 seconds between requests can't be changed.

## Task List

An ordered index of the plan's keys. An issue starts when those it depends on are merged.

### Phase 1: Judging, and a safe way to save

- [ ] `remove-badge`: Take the template's title badge off the site (low)
- [ ] `option-wordings`: Match a must-have's wordings against option lines (low)
- [ ] `worker-messages`: Save the mileage numbers through the worker, the only writer (high)
- [ ] `mileage-settings`: Change the mileage numbers in Settings (high)
- [ ] `car-page-block`: Read a car from its page's data block (medium)
- [ ] `model-match`: Find the saved model that a car belongs to (low)
- [ ] `mileage-judgement`: Judge a car's mileage for its age (low)
- [ ] `price-comparison`: Compare a car's price with similar cars (low)
- [ ] `car-judgement`: Judge a car as a whole (low)
- [ ] `judgement-words`: Put a judgement into words (low)
- [ ] `merge-car`: Merge a seen car into the stored cars, within the limits (high)
- [ ] `search-address`: Check the address of a Sytner search (high)

### Checkpoint: Judging

- [ ] `pnpm test` covers every boundary in "How a car is judged", and the worked example
- [ ] The mileage numbers can be changed in Settings, and survive a reload
- [ ] `check-package.mjs` passes on the build

### Phase 2: Follow a model, and see labels

- [ ] `save-models`: Store saved models through the worker (high)
- [ ] `model-form`: Add, edit and remove models in Settings (medium)
- [ ] `must-have-form`: Set a model's must-haves in Settings (low)
- [ ] `read-cards`: Read the cards on a Sytner results page (medium)
- [ ] `store-cards`: Store the cars seen on cards, and answer with their labels (high)
- [ ] `card-labels`: Show labels on the cards in Sytner's results (medium)
- [ ] `later-cards`: Read and label cards that appear later (medium)

### Checkpoint: Labels

- [ ] The flow adds a model and sees labels on a sample search, also on cards that come later
- [ ] No flow has a request from the extension

### Phase 3: Car pages and the shortlist

- [ ] `store-car-page`: Store what a car page says (high)
- [ ] `car-page-note`: Show a note on a car page with what was read (medium)
- [ ] `note-after-move`: Ask for a reload after a move within the site (medium)
- [ ] `labels-refresh`: Refresh labels when a model, a setting or a car changes (medium)
- [ ] `shortlist-page`: List the cars of all saved models, best first (medium)
- [ ] `open-shortlist`: Open the shortlist from the toolbar button (low)
- [ ] `hidden-cars`: Hide cars that lack a must-have, behind a count (low)
- [ ] `shortlist-notices`: Say on the shortlist when it's empty, old or incomplete (low)
- [ ] `remove-car`: Remove a car from the shortlist (high)

### Checkpoint: Browse mode is complete

- [ ] Stories S1 to S7 each have a flow that passes
- [ ] A car with a thin list is never hidden, and one with a full list that lacks a must-have is hidden and counted

### Phase 4: Automatic checks, off by default

- [ ] `search-page-block`: Read cars from a search page's data block (medium)
- [ ] `automatic-switch`: Keep automatic checks off without confirmed permission (high)
- [ ] `automatic-form`: Turn automatic checks on in Settings, after confirming permission (high)
- [ ] `search-address-field`: Give a saved model its search address (medium)
- [ ] `request-once`: Make one request to Sytner within the limits (high)
- [ ] `check-queue`: Run an automatic check from start to end (high)
- [ ] `check-searches`: Store the cars of a checked search, and queue the best (high)
- [ ] `check-car-pages`: Read queued car pages, and note strong new matches (high)
- [ ] `alerts`: Alert the user to strong new matches (high)
- [ ] `automatic-status`: Show in Settings how the last automatic check went (low)
- [ ] `check-now`: Start a check with 'Check now' (high)

### Checkpoint: Automatic checks

- [ ] Without the tick they stay off, also after a restart, and nothing is requested
- [ ] A refusal turns them off, and they stay off after a restart
- [ ] The alert flow opens the car

### Phase 5: The whole

- [ ] `journey`: Prove the whole journey from a search to the shortlist (low)
- [ ] `accessible-screens`: Prove that every screen works by keyboard, zoomed, light and dark (low)

### Checkpoint: Complete

- [ ] Each success criterion in the spec is met, and all flows pass
- [ ] `pnpm factory:check`, `pnpm build` and `check-package.mjs` pass
- [ ] The owner has tried it on the real site, before the release

## Risks and Mitigations

| Risk                                                                             | Impact | Mitigation                                                                                                                               |
| -------------------------------------------------------------------------------- | ------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Sample pages differ from the real site, which Build can't open                   | High   | The names and places come from two real pages, written down in the spec. Unreadable pages are said on screen. The owner tries it by hand |
| A request is sent without permission, or too soon                                | High   | Off in any doubt, the time stored before sending, limits that nothing can change, and flows that fail on any unexpected request          |
| One car's options are stored for another after a move within the site            | High   | `parseCarPage` checks whose block it is first, and `note-after-move` proves it in a flow                                                 |
| Judging 1,000 cars against each other is slow                                    | Medium | The 200 ms test is in `car-judgement`, before any screen uses it. Normalised texts and groups of similar cars are worked out once        |
| Labels break Sytner's layout or slow its page                                    | Medium | Shadow roots, changes gathered for 300 ms, only new or changed cards read, and a flow that clicks the card's own link                    |
| Issues change the same files at the same time                                    | Medium | Those that share a file wait for each other, except for lines added to lists in `packages/shared/src/index.ts` and `messages.ts`         |
| A flow can't press the toolbar button or a desktop alert                         | Medium | It fires that event in the worker with `dispatch`. If Chromium doesn't allow that, a unit test covers the listener and the PR says so    |
| The word `fetch` in a content script, even in a comment, fails the package check | Low    | Only `request.ts` has it, and no file that `content.ts` imports may import that one                                                      |

## Assumptions

- **Removing or changing a model** deletes the cars that then match no saved model. A car that another saved model also
  matches stays, under that one.
- **A gone car** gets no labels on its card, since its card doesn't bring it back. Its page's note says "This car is no
  longer for sale."
- **A car that the user removed** keeps its labels on Sytner. It isn't queued by automatic checks, and isn't alerted.
- **Old cars** are deleted when cars are next saved. Until then the shortlist leaves out those unseen for over 30 days.
- **A page with a `__NEXT_DATA__` script that isn't JSON** counts as a refusal in an automatic check, like one without
  the script. That's the careful reading.
- **Turning automatic checks on** starts one at once only if the last was over 6 hours ago, by the same rule as opening
  the browser. "Check now" is there for the rest.
- **"Up to 10 cars"** in a check is for each search.
- **The setting of the template** (`showTitle`) can go without a migration, since no version has been released.
- **The manifest names Chrome 120** as its lowest version, which the spec asks for and the package check allows.
- **More files than the spec names** are used in `apps/extension/src`, one for each topic. Those it names keep their roles.
- **Finding the open shortlist** uses `chrome.runtime.getContexts`, which needs no permission.

## Open Questions

None. Merging the spec PR approves this plan.
