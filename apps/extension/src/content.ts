// Runs on the sites in .factory/product.json, inside the page. It makes no network call: the browser
// doesn't limit where one from here could go, so it asks the worker, with a message.
// A page without cars' cards looks as the site made it.
import { labelCards } from './card-labels.ts';

void labelCards(document);
