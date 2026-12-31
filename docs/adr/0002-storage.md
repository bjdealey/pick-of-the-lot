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
