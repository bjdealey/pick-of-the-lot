# 0001: Plain TypeScript, with the judging in a package of its own

Status: proposed, accepted when the spec PR merges. Date: 2026-12-31.

## Context

The extension has two small pages, some labels and a worker. The part that matters, and will change most, is how a car
is judged.

## Decision

TypeScript, Vite and Playwright from the template, with no UI framework and no runtime dependency. Everything that
parses, matches or judges is pure code in `packages/shared`, with the time passed in.

## Alternatives

- **React for the pages.** Easier for large screens. These are two, and it would be most of the package's size.
- **A schema library such as zod.** Its usual build uses code that the package check refuses, and the parsers are few.

## Consequences

The judging is tested without a browser. The pages build their elements by hand.
