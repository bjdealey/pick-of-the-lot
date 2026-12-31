import { settingsHandlers } from './handle-settings.ts';
import { listener } from './router.ts';

/** What the worker does with each message: each topic's map, joined. */
export const onMessage = listener({
  ...settingsHandlers,
});
