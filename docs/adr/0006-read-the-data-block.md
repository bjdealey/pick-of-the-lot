# 0006: Read car pages from their data block, and results from their cards

Status: proposed, accepted when the spec PR merges. Date: 2026-12-31.

## Context

Sytner's pages hold their data as JSON in `<script id="__NEXT_DATA__">`. Their class names end in a hash that changes
with each build. A car page shows only its highlights at first. The rest of its options are in the JSON.

## Decision

- **Car pages:** the data block, and only when its own `page` and `query.id` are those of the address.
- **Results:** the cards, by their `data-vehicle-*` attributes. The block has only the first 20 cars, and "Show more" adds others.

## Alternatives

- **Car pages from their visible text.** It works after a move within the site, but shows part of the options, so a
  must-have could look missing when it isn't.

## Consequences

After a move within the site the block is for another page, and the user is asked to reload. When Sytner changes the
block, reading stops and the extension says so, rather than guessing.
