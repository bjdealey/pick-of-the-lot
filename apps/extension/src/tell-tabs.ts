// Tells the open tabs on Sytner that their cards' labels may no longer hold, so that they ask again.
import { site, type Handlers } from './router.ts';

/** When a car was seen or read. No label depends on it. */
const times = new Set(['firstSeenAt', 'lastSeenAt', 'readAt']);

/** What the labels are worked out from, as it's stored, without the times. */
async function judgedFrom(): Promise<string> {
  const stored = await chrome.storage.local.get(['models', 'settings', 'cars']);
  return JSON.stringify(stored, (key, value: unknown) => (times.has(key) ? undefined : value));
}

/** Sends to each tab on the site. One that has gone, or doesn't answer, is left as it is. */
async function tellTabs(): Promise<void> {
  // The site's host permission is enough to look for its tabs by address.
  // https://developer.chrome.com/docs/extensions/reference/api/tabs#method-query
  const tabs = await chrome.tabs.query({ url: `${site}*` });
  await Promise.allSettled(
    tabs.map(async ({ id }) => chrome.tabs.sendMessage(id!, { type: 'judgements-changed' })),
  );
}

/** These handlers, each of which tells the tabs when its message changed what cars are judged from. */
export function tellingTabs(handlers: Handlers): Handlers {
  return Object.fromEntries(
    Object.entries(handlers).map(([type, { from, handle }]) => [
      type,
      {
        from,
        async handle(message: Record<string, unknown>) {
          const before = await judgedFrom();
          const answer = await handle(message);
          // What can't be read back may have changed. The save worked, so that is still the answer.
          const after = await judgedFrom().catch(() => null);
          // Not waited for: a tab may be slow, and what is saved stays saved whatever comes of the telling.
          if (after !== before) void Promise.allSettled([tellTabs()]);
          return answer;
        },
      },
    ]),
  );
}
