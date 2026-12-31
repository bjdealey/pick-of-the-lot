# 0004: One site and three permissions, handed out as a zip

Status: proposed, accepted when the spec PR merges. Date: 2026-12-31.

## Context

The owner approves the sites and permissions in `.factory/product.json`. Each one is something that the extension could misuse.

## Decision

- **`https://www.sytner.co.uk/*`:** results and car pages are both there. A narrower path would limit only the content
  script, not the worker, and the site moves between its pages without loading them.
- **`storage`:** saved models, settings and cars.
- **`alarms`:** the automatic checks. The worker stops when idle, so a timer in it wouldn't last.
- **`notifications`:** the alerts.

Versions are zips on GitHub's Releases page. There is no server and no store.

## Alternatives

- **Leaving out `alarms` and `notifications` until permission is there.** Fewer permissions now, but a new version,
  installed by hand, on the day it comes. The owner chose to build the checks now, and keep them off.

## Consequences

The browser says at install that the extension can read and change data on `www.sytner.co.uk`. The extension can't reach another site.
