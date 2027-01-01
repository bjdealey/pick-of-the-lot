import { expect, test, type Extension } from './factory/extension.ts';

/** What a flow asks about, and does to, the toolbar button in the worker. */
function toolbar(extension: Extension) {
  const url = `chrome-extension://${extension.id}/shortlist.html`;
  // A worker that starts again is the same one to Playwright.
  const worker = extension.context.serviceWorkers()[0]!;
  return {
    shortlists: () => extension.context.pages().filter((page) => page.url() === url),
    /** A flow can't press the button, so this fires the event that a press fires. */
    press: (times = 1) =>
      worker.evaluate((count) => {
        const clicked = chrome.action.onClicked as unknown as { dispatch(): void };
        for (let i = 0; i < count; i += 1) clicked.dispatch();
      }, times),
    /** Whether the shortlist's tab is the one that its window shows. */
    inFront: () =>
      worker.evaluate(async (shortlist) => {
        const [context] = await chrome.runtime.getContexts({ documentUrls: [shortlist] });
        return context ? (await chrome.tabs.get(context.tabId)).active : false;
      }, url),
  };
}

test('opens one shortlist tab, and brings it to the front after the worker stopped @smoke', async ({
  extension,
}) => {
  const button = toolbar(extension);

  await button.press();
  await expect.poll(() => button.shortlists().length).toBe(1);
  await expect(button.shortlists()[0]!.getByRole('heading', { level: 1 })).toBeVisible();

  await extension.restart();
  // Another tab is in front now.
  await extension.open('settings.html');
  expect(await button.inFront()).toBe(false);

  await button.press();
  await expect.poll(button.inFront).toBe(true);
  expect(button.shortlists()).toHaveLength(1);
});

test('opens one shortlist tab for two presses at once', async ({ extension }) => {
  const button = toolbar(extension);

  await button.press(2);

  await expect.poll(() => button.shortlists().length).toBe(1);
  await expect(button.shortlists()[0]!.getByRole('heading', { level: 1 })).toBeVisible();
  expect(await button.inFront()).toBe(true);
  expect(button.shortlists()).toHaveLength(1);
});
