# 0005: Read what the user opens, and request nothing without Sytner's permission

Status: proposed, accepted when the spec PR merges. Date: 2026-12-31.

## Context

A shortlist that fills itself needs pages that `robots.txt` disallows: `/vehicle-details/*`, `/api/*`, and searches with
`refinementList` or `query`. Sytner's security service also blocked a plain request on 2026-12-31. No permission is confirmed.

## Decision

The extension reads the pages that the user opens, and makes no request of its own. Automatic checks are built, but
stay off until the user confirms in Settings that Sytner has given permission. A refusal turns them off again.

## Alternatives

- **Request the pages gently, without asking.** It would be useful from the first day, against the site's stated wishes. Rejected.
- **Browse mode only.** Less to build. The owner wants the alerts ready for when permission comes.
- **The search service behind the site.** Fast and complete, with the key that each page holds. That key is for Sytner's own site. Rejected.

## Consequences

- The shortlist is only as complete as the user's browsing. A car's options are known once its page has been opened.
- The extension can't check that permission was given. It can only ask, and record the date.
- Someone who may not turn the checks on still has a useful extension.
