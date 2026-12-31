# Constraints: Pick of the Lot

Every change must respect these. A change that can't is blocked and explained, not worked around.
Last reviewed: 2026-12-31.

## Floor

- No new suppressions: `@ts-ignore`, `@ts-expect-error`, `eslint-disable`. The template's own stay.
- No stubs, no empty `catch`, and no skipped or deleted tests without a reason in the commit message.
- This file isn't weakened to make a change pass.

## Platform

- Node.js 22 or later, TypeScript strict, pnpm workspaces.
- Chrome and Edge 120 or later, Manifest V3.
- No runtime dependency. A development one needs a reason in its PR.

## Access to Sytner

- Only `https://www.sytner.co.uk/*`, and only `storage`, `alarms` and `notifications`.
- With automatic checks off, the extension makes no request at all. They're off until the user confirms permission.
- With them on: one request at a time, at least 60 seconds between two starts, at most 60 in any 24 hours, 30 seconds
  for each, `GET` only, `credentials: 'omit'`. Never `/api/*`, and never another host.
- A 401, 403, 429 or a security check turns them off. No retry, no disguise.
- Only the worker makes a request. No code in a content script can.

## Security and privacy

- No secrets in the repo; only `.env.example` is committed. The extension needs none.
- Nothing leaves the browser. No analytics, no error reporting service, no remote code.
- Never stored or logged: registration, VIN, dealer contacts, keys or tokens from a page, anything of an account.
- Text from a page or storage is untrusted: parsed as `unknown`, shown with `textContent`, never as HTML. A link is
  built from a checked UUID, never taken from a page.
- No page saved from Sytner is in the repo. Sample pages are made up by hand.

## Numbers

| What           | Limit                                                                          | Why                                   | Checked by                 |
| -------------- | ------------------------------------------------------------------------------ | ------------------------------------- | -------------------------- |
| Types and lint | 0 errors                                                                       | The template's bar                    | `pnpm factory:check`       |
| Package        | 0 problems                                                                     | What the owner approved               | `check-package.mjs`, in CI |
| Judging a list | 1,000 cars in under 200 ms in Node                                             | The shortlist opens without a wait    | a unit test, `pnpm test`   |
| Reading cards  | Changes are gathered for 300 ms, and only new or changed cards are read        | Sytner's page must stay smooth        | a unit test, `pnpm test`   |
| Stored cars    | 1,000 at most and `cars` under 8 MB as JSON, least recently seen deleted first | Under the 10 MB that `storage` allows | a unit test, `pnpm test`   |
| Option lines   | 300 for each car, 300 characters for each                                      | One odd page can't fill the storage   | a unit test, `pnpm test`   |

## Tests

- Every function in `packages/shared` that judges, matches or parses has tests for each boundary that the spec names.
- Every story in the spec has a flow. A flow makes no real request.

## Accessibility

- WCAG 2.2 AA for the extension's own pages, labels and note: keyboard, visible focus, names, 4.5:1 contrast, 200%
  zoom without sideways scrolling, and no meaning by colour alone. Reviewed in each PR that changes a screen, and
  tested in the flows by role and name.

## Stored data

- A later version reads what an earlier one stored, and an earlier one still works with what a later one stored, since
  the user can go back by hand. Fields are added, never renamed, removed or given a new meaning.

## Cost

- Nothing to run: no server, no paid service. The build's agent calls are limited by the approved budget.
