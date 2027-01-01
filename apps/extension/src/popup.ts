import { setUp as setUpModels } from './popup-models.ts';
import { openPopup } from './popup-screens.ts';
import { setUp as setUpShortlist } from './popup-shortlist.ts';
import { whileInUse } from './popup-view.ts';
import { setUp as setUpMileage } from './settings-form.ts';

// Listens from before the view is read, so that no write of another page's goes unheard.
const popup = await openPopup(document, whileInUse(document));
await Promise.all([
  setUpShortlist(document, popup),
  setUpModels(document, popup),
  setUpMileage(document, popup.drafts),
]);
