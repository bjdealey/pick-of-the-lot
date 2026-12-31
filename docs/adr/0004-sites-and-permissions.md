# 0004: One site, storage only, handed out as a zip

Status: proposed, accepted when the spec PR merges. Date: 2026-12-31.

## Context

The owner approves the sites and permissions in `.factory/product.json`. Each one is something that the extension could misuse.

## Decision

- **`https://www.sytner.co.uk/*`:** results and car pages are both there. A narrower path would limit only the content
  script, not the worker, and the site moves between its pages without loading them.
- **`storage`:** saved models, settings and cars.
- **`alarms` and `notifications`:** approved with the intent, for automatic checks and alerts. V1 leaves those out (0005), so nothing uses them.

Versions are zips on GitHub's Releases page. There is no server and no store.

## Alternatives

- **A path narrower than the whole host.** It would look tighter, without limiting the worker.

## Consequences

The browser says at install that the extension can read and change data on `www.sytner.co.uk`. The extension can't reach another site.
