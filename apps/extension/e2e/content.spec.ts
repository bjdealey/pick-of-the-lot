import { readFileSync } from 'node:fs';
import { expect, test } from './factory/extension.ts';
import { address } from './site.ts';

const served = readFileSync(new URL('./pages/plain.html', import.meta.url), 'utf8');

test('leaves a page on the site as it was @smoke', async ({ page, sample }) => {
  await sample(address, 'plain');
  await page.goto(address);
  // The content script runs on its own time, up to just after the page has loaded, and there is
  // nothing to wait for when it adds nothing.
  await page.waitForTimeout(1_000);

  const { now, before } = await page.evaluate(
    (html) => ({
      now: document.documentElement.outerHTML,
      before: new DOMParser().parseFromString(html, 'text/html').documentElement.outerHTML,
    }),
    served,
  );
  expect(now).toBe(before);
});
