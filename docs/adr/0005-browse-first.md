# 0005: Read what the user opens, and request nothing

Status: proposed, accepted when the spec PR merges. Date: 2026-12-31.

## Context

A shortlist that fills itself needs pages that `robots.txt` disallows: `/vehicle-details/*`, `/api/*`, and searches with
`refinementList` or `query`. Sytner's security service also blocked a plain request on 2026-12-31. No permission is confirmed.

## Decision

The extension reads the pages that the user opens, and makes no request of its own. Automatic checks and alerts wait
until Sytner has given permission, and are then a feature of their own.

## Alternatives

- **Request the pages gently, without asking.** It would be useful from the first day, against the site's stated wishes. Rejected.
- **Build the checks now, and keep them off.** Ready on the day that permission comes. It would be about a third of the build, for something
  that can't be used yet, and it took the plan over its budget. The owner left it out.
- **The search service behind the site.** Fast and complete, with the key that each page holds. That key is for Sytner's own site. Rejected.

## Consequences

- The shortlist is only as complete as the user's browsing. A car's options are known once its page has been opened.
- There are no alerts in V1.
