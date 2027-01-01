# 0002: Keep everything in `chrome.storage.local`, with one writer

Status: proposed, accepted when the spec PR merges. Date: 2026-12-31.

## Context

Cars come from several tabs at once, and later from the worker's own checks. The worker stops after half a minute
without work. The user installs versions by hand and may go back to an earlier one.

## Decision

All data is in `chrome.storage.local`. Only the worker writes, one write after another. Fields are only ever added.
At most 1,000 cars are kept, and each for 30 days after it was last seen.

## Alternatives

- **IndexedDB.** Better for many thousands of cars. There are at most 1,000, and it needs more code.
- **`storage.sync`.** It follows the user to other computers, but allows about 100 KB, and sends the data to the browser's maker.
- **Every part writes for itself.** Simpler messages, but two tabs could undo each other's writes.

## Consequences

Nothing leaves the computer. Removing the extension deletes everything. The `cars` value is written whole each time, which is fine at this size.

## 2027-01-01: one exception, in `chrome.storage.session`

The ids of the cars whose own pages said that they aren't used ones are kept under `notUsed` in
`chrome.storage.session`, not in `chrome.storage.local`. Only the worker writes them, one write after another like the
rest.

**Why it is needed.** A card can't say whether a car is used; only the car's page can. Such a car is deleted, but an
open tab may send its cards again, for example after a model is saved, and that would add it back. The worker stops
after half a minute without work, so it can't remember the ids itself.

**Why not `local`.** The list is for tabs that are already open, so it doesn't need to outlast the browser session. The
limits of 30 days and 1,000 cars don't cover it, so in `local` it would grow with no end.

**What follows.** The consequences above still hold. Chrome keeps session storage in memory and clears it when the
extension is disabled, reloaded or updated, and when the browser restarts, so removing the extension leaves none of it
([Chrome's storage reference](https://developer.chrome.com/docs/extensions/reference/api/storage#storage_areas)).
The list only stops cards that a tab sends again: a card on a newly loaded page is stored as any other, until the car's
page is next opened.

## 2027-01-01: the popup writes `popupView`

Where the user was in the popup is under `popupView` in `chrome.storage.session`, and the popup writes it, not the worker.
[0007](0007-toolbar-popup.md) has the reason.
