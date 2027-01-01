import { carPageHandlers } from './handle-car-page.ts';
import { carHandlers } from './handle-cars.ts';
import { modelHandlers } from './handle-models.ts';
import { settingsHandlers } from './handle-settings.ts';
import { listener } from './router.ts';

/** What the worker does with each message: each topic's map, joined. */
export const onMessage = listener({
  ...carHandlers,
  ...carPageHandlers,
  ...modelHandlers,
  ...settingsHandlers,
});
