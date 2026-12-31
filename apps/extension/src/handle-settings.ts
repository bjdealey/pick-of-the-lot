import type { Handlers } from './router.ts';
import { fieldsOf, isMiles, saveSettings } from './stored.ts';

export const settingsHandlers: Handlers = {
  'save-settings': {
    from: 'page',
    async handle(message) {
      const { normalMiles, heavyMiles } = fieldsOf(message.settings);
      if (!isMiles(normalMiles) || !isMiles(heavyMiles) || normalMiles >= heavyMiles)
        return { ok: false, error: 'invalid' };
      await saveSettings({ normalMiles, heavyMiles });
      return { ok: true, value: null };
    },
  },
};
