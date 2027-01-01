# 0007: One toolbar popup in place of two tabs

Status: proposed, accepted when the spec PR merges. Date: 2027-01-01.

## Context

Version 0.1.0 opens the shortlist and Settings as tabs of their own. The user finds that they feel bolted on, and wants something like a
popup that looks at home beside Sytner's site. The package check allows a popup, a settings page and a content script. It allows no
side panel, and no page of the extension inside a site's page.

## Decision

- The toolbar button opens `popup.html`, which holds the shortlist, the comparison and setup. The two old pages go.
- `options_ui` names the same page, so the browser's "Extension options" opens it in a tab.
- The popup keeps where the user was, and what is half typed, under `popupView` in `chrome.storage.session`. **The popup writes that one key
  itself**, which is a second exception to one writer (0002).

**Why the popup writes it.** The browser closes a popup without a warning as soon as the user clicks elsewhere. What was typed has to be on
its way at each change, and no other part needs it. Two open copies can overwrite each other's view, which loses a position on a screen and
never a saved model or car.

**Why `session`.** It is a place on a screen, not data. It goes when the browser closes, and an earlier version never sees it.

## Alternatives

- **A panel inside Sytner's pages.** It would blend in best and have more room. The user was shown it and chose the popup. The site's own
  scripts could also read and press what is in it.
- **Better looking tabs.** The least work, and not what the user asked for.
- **Sending `popupView` through the worker.** It would keep one writer, but a worker that is asleep has to start first, and the popup may be
  gone by then.

## Consequences

- At most about 800 by 600 pixels, so a car is a compact row, and at most three are compared.
- Opening a car closes the popup. It comes back where it was.
- A flow can't press the toolbar button. Most open `popup.html` in a tab at the popup's size, one opens the real popup from the worker, and the
  owner tries it at 200% zoom before a release.
- The page has to ask for its width in fixed pixels. Tried in Chromium 161 on 2027-01-01: 760 pixels gave 760, `max-width: 100vw` gave 25, and at 200%
  zoom the page got 400 by 300.
- The code that opened the shortlist's tab, and the message for when it couldn't, are removed.
