// Runs on the sites in .factory/product.json, inside the page. It makes no network call: the browser
// doesn't limit where one from here could go, so it asks the worker, with a message.
// A page without cars' cards that isn't a car's own looks as the site made it.
import { followCarPages } from './car-note.ts';
import { watchCards } from './watch-cards.ts';

const readCarAgain = followCarPages(document);
const readCardsAgain = watchCards(document);

// The worker sends this after a change to a model, a car or the mileage numbers, made in the popup or in any tab.
chrome.runtime.onMessage.addListener((message: { type?: unknown } | null) => {
  if (message?.type !== 'judgements-changed') return;
  // The car page first: its read holds more than a card does.
  readCarAgain();
  readCardsAgain();
});
