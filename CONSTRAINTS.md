# Constraints: Pick of the Lot

Every change must respect these. A change that can't is blocked and explained, not worked around.
Last reviewed: 2027-01-01.

## Floor

- No new suppressions: `@ts-ignore`, `@ts-expect-error`, `eslint-disable`. The template's own stay.
- No stubs, no empty `catch`, and no skipped or deleted tests without a reason in the commit message.
- This file isn't weakened to make a change pass.

## Platform

- Node.js 22 or later, TypeScript strict, pnpm workspaces.
- Chrome and Edge 120 or later, Manifest V3.
- No runtime dependency. A development one needs a reason in its PR.

## Access to Sytner

- Only `https://www.sytner.co.uk/*`, and no permission beyond those in `.factory/product.json`. V1 uses only `storage`.
- The extension makes no request at all: not from the worker, a page or a content script, and not through a style, a picture or a font that it adds to a page.

## Security and privacy

- No secrets in the repo; only `.env.example` is committed. The extension needs none.
- Nothing leaves the browser. No analytics, no error reporting service, no remote code.
- Never stored or logged: registration, VIN, dealer contacts, keys or tokens from a page, anything of an account.
- Text from a page or storage is untrusted: parsed as `unknown`, shown with `textContent`, never as HTML. A link is
  built from a checked UUID, never taken from a page.
- No page saved from Sytner is in the repo. Sample pages are made up by hand.

## Numbers

| What           | Limit                                                                          | Why                                                        | Checked by                                                               |
| -------------- | ------------------------------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| Types and lint | 0 errors                                                                       | The template's bar                                         | `pnpm factory:check`                                                     |
| Package        | 0 problems                                                                     | What the owner approved                                    | `check-package.mjs`, in CI                                               |
| Judging a list | 1,000 cars in under 200 ms in Node                                             | The shortlist opens without a wait                         | a unit test, `pnpm test`                                                 |
| Reading cards  | Changes are gathered for 300 ms, and only new or changed cards are read        | Sytner's page must stay smooth                             | a unit test, `pnpm test`                                                 |
| Stored cars    | 1,000 at most and `cars` under 8 MB as JSON, least recently seen deleted first | Under the 10 MB that `storage` allows                      | a unit test, `pnpm test`                                                 |
| Option lines   | 300 for each car, 300 characters for each                                      | One odd page can't fill the storage                        | a unit test, `pnpm test`                                                 |
| Popup          | 760 by 560 pixels, and no sideways scrolling from 380 pixels wide              | A browser allows 800 by 600, and half of that at 200% zoom | flows, `pnpm e2e`; the real popup at 200% zoom by hand, before a release |
| Opening        | The first row is there within 1 second with 1,000 stored cars                  | It opens many times in a visit                             | a flow, `pnpm e2e`                                                       |

## Tests

- Every function in `packages/shared` that judges, matches or parses has tests for each boundary that the spec names.
- Every story in the spec has a flow. A flow makes no real request.

## Accessibility

- WCAG 2.2 AA for the extension's popup, labels and note: keyboard, visible focus, names, 4.5:1 contrast for text and 3:1 for the edge of a control, targets of 24 by 24 pixels, 200%
  zoom without sideways scrolling, and no meaning by colour alone. Reviewed in each PR that changes a screen, and
  tested in the flows by role and name.

## Stored data

- A later version reads what an earlier one stored, and an earlier one still works with what a later one stored, since
  the user can go back by hand. Fields are added, never renamed, removed or given a new meaning.
- `chrome.storage.session` holds only what may be lost: where the user was in the popup, and the ids in ADR 0002. A saved model, a car or a setting is never only there.

## Cost

- Nothing to run: no server, no paid service. The build's agent calls are limited by the approved budget.
