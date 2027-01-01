import { openPopup } from './popup-screens.ts';
import { setUp as setUpMileage } from './settings-form.ts';

await setUpMileage(document, await openPopup(document));
