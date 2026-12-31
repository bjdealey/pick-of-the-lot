// @vitest-environment jsdom
import { productName } from '@pick-of-the-lot/shared';
import { expect, test } from 'vitest';
import { showBadge } from './badge.ts';

const badges = () => document.querySelectorAll('#pick-of-the-lot-title');

test('shows the title once, and takes it away', () => {
  showBadge(document, true);
  showBadge(document, true);
  expect(badges()).toHaveLength(1);
  expect(badges()[0]?.shadowRoot?.textContent).toBe(productName);
  showBadge(document, false);
  expect(badges()).toHaveLength(0);
});
