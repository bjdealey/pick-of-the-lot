# 0003: No accounts, and no use of the user's sign-in at Sytner

Status: proposed, accepted when the spec PR merges. Date: 2026-12-31.

## Context

One person uses this, in one browser. They may be signed in at Sytner.

## Decision

The extension has no account. It never reads account pages or cookies, and its own requests are sent without cookies.

## Consequences

An automatic check sees what any visitor sees. Nothing it does is tied to the user's account.
