// Runs on the sites in .factory/product.json, inside the page. It makes no network call: the browser
// doesn't limit where one from here could go, so it asks the worker, with a message.
// A page without cars' cards that isn't a car's own looks as the site made it.
import { noteCarPage } from './car-note.ts';
import { watchCards } from './watch-cards.ts';

void noteCarPage(document, location.pathname);
watchCards(document);
