import { setUp as setUpModels } from './popup-models.ts';
import { openPopup } from './popup-screens.ts';
import { setUp as setUpShortlist } from './popup-shortlist.ts';
import { setUp as setUpMileage } from './settings-form.ts';

const popup = await openPopup(document);
await Promise.all([
  setUpShortlist(document, popup),
  setUpModels(document, popup),
  setUpMileage(document, popup.drafts),
]);
