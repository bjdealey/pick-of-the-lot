import type { Answer } from '@pick-of-the-lot/shared';

// What the extension's own pages share.

export function find<Found extends Element>(page: Document, selector: string): Found {
  const found = page.querySelector<Found>(selector);
  if (!found) throw new Error(`${page.title || 'The page'} has no ${selector}`);
  return found;
}

/** Puts the reason under its field, whose id it is with `-why`, or takes it away. */
export function say(field: HTMLInputElement, why: string): void {
  field.setAttribute('aria-invalid', String(why !== ''));
  find(field.ownerDocument, `#${field.id}-why`).textContent = why;
}

/** Asks the worker to do it, and says whether it did. */
export async function send(message: { type: string } & Record<string, unknown>): Promise<boolean> {
  try {
    const answer: Answer<null> | undefined = await chrome.runtime.sendMessage(message);
    return answer?.ok === true;
  } catch {
    return false;
  }
}
