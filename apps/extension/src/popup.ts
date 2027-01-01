import { openPopup } from './popup-screens.ts';
import { setUp as setUpShortlist } from './popup-shortlist.ts';
import { setUp as setUpMileage } from './settings-form.ts';

const drafts = await openPopup(document);
await Promise.all([setUpShortlist(document), setUpMileage(document, drafts)]);
