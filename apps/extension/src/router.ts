import type { Answer } from '@pick-of-the-lot/shared';
import { fieldsOf, WriteError } from './stored.ts';

/** Who sends a message: the content script in a tab on Sytner, or one of the extension's own pages. */
export type Source = 'content' | 'page';

export interface Handler {
  from: Source;
  /** The message is unchecked: check what is taken from it. A throw is answered 'storage' or 'failed'. */
  handle(message: Record<string, unknown>): Promise<Answer<unknown>>;
}

/** Each message type's handler. */
export type Handlers = Readonly<Record<string, Handler>>;

/** Where the content script runs. */
export const site = 'https://www.sytner.co.uk/';

function isFrom(source: Source, sender: chrome.runtime.MessageSender): boolean {
  if (sender.id !== chrome.runtime.id) return false;
  if (source === 'page') return sender.url?.startsWith(chrome.runtime.getURL('')) === true;
  return sender.tab !== undefined && sender.url?.startsWith(site) === true;
}

/** A listener for `chrome.runtime.onMessage` that answers every message with an `Answer`. */
export function listener(handlers: Handlers) {
  // One message after another, so that no write lands between another's read and its write. The worker is the
  // only writer, so nothing is lost.
  let last: Promise<unknown> = Promise.resolve();

  return (
    message: unknown,
    sender: chrome.runtime.MessageSender,
    sendResponse: (answer: Answer<unknown>) => void,
  ): boolean => {
    const fields = fieldsOf(message);
    const { type } = fields;
    const handler =
      typeof type === 'string' && Object.hasOwn(handlers, type) ? handlers[type] : undefined;
    if (!handler || !isFrom(handler.from, sender)) {
      sendResponse({ ok: false, error: 'invalid' });
      return false;
    }
    const answer = last
      .then(() => handler.handle(fields))
      .catch((thrown: unknown): Answer<never> => {
        const error = thrown instanceof WriteError ? 'storage' : 'failed';
        return { ok: false, error };
      });
    last = answer;
    void answer.then(sendResponse);
    // Keeps the channel open until then. Before Chrome 148 a listener can't return a promise instead:
    // https://developer.chrome.com/docs/extensions/develop/concepts/messaging
    return true;
  };
}
