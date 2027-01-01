import { carPageHandlers } from './handle-car-page.ts';
import { carHandlers } from './handle-cars.ts';
import { modelHandlers } from './handle-models.ts';
import { settingsHandlers } from './handle-settings.ts';
import { listener } from './router.ts';
import { tellingTabs } from './tell-tabs.ts';

/** What the worker does with each message: each topic's map, joined. */
export const onMessage = listener({
  // What a tab sends from its cards tells no tab, or each would be asked to send them again, forever.
  ...carHandlers,
  ...tellingTabs({ ...carPageHandlers, ...modelHandlers, ...settingsHandlers }),
});
