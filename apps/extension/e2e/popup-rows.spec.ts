import { expect, test, type Extension } from './factory/extension.ts';
import { address } from './site.ts';

// The popup's Shortlist: a row for each car, from what browsing has stored.

type Page = Awaited<ReturnType<Extension['open']>>;

const day = 24 * 60 * 60 * 1000;

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** A stored car that was registered two years ago, so that its miles a year are half its mileage. */
function car(n: number, facts: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: new Date(now).getUTCFullYear() - 2,
    mileage: 16_000,
    price: 40_000,
    priceExcludesVat: false,
    registeredOn: new Date(now - 730 * day).toISOString().slice(0, 10),
    dealer: 'Sytner Leicester',
    exDemo: false,
    reserved: false,
    options: null,
    firstSeenAt: now,
    lastSeenAt: now,
    readAt: null,
    goneAt: null,
    removedByUser: false,
    ...facts,
  };
}

/** A list of options that is full enough to tell what's missing. */
const fullList = (...lines: string[]) => [
  ...lines,
  ...Array.from({ length: 15 }, (_, n) => `Option ${n}`),
];

/** A car with each kind of verdict, and five removed ones, which are only there to compare prices with. */
const cars = () => [
  car(1, { price: 35_000, options: fullList('Tow bar'), readAt: Date.now() }),
  car(2, {
    price: 46_000,
    mileage: 38_000,
    dealer: 'Sytner Nottingham',
    reserved: true,
    exDemo: true,
    lastSeenAt: Date.now() - 8 * day - 1_000,
  }),
  car(3, { options: fullList(), readAt: Date.now() }),
  car(4, { price: 38_000, mileage: 26_000 }),
  ...[5, 6, 7, 8, 9].map((n) => car(n, { removedByUser: true })),
];

const save = (extension: Extension, items: Record<string, unknown>) =>
  extension.context
    .serviceWorkers()[0]!
    .evaluate((stored) => chrome.storage.local.set(stored), items);

const saveCars = (extension: Extension, stored: ReturnType<typeof car>[]) =>
  save(extension, { cars: Object.fromEntries(stored.map((each) => [each.id, each])) });

/** Opens the popup in a tab with one saved model, which has one must-have, and no car yet. */
async function openShortlist(extension: Extension): Promise<Page> {
  const mustHaves = [{ name: 'Tow bar', wordings: ['Tow bar'] }];
  await save(extension, { models: [{ id: 'x5', make: 'BMW', model: 'X5', mustHaves }] });
  return extension.open('popup.html');
}

const rows = (page: Page) => page.getByRole('list', { name: 'Cars, best first' });

const titles = (page: Page) => rows(page).getByRole('heading', { level: 3 });

const rowOf = (page: Page, n: number) =>
  rows(page).getByRole('article', { name: `BMW X5 ESTATE Car ${n}` });

/** The fills of "How it looks" in light, as the browser gives them. */
const fills = {
  good: 'rgb(227, 245, 234)',
  caution: 'rgb(255, 242, 214)',
  bad: 'rgb(253, 231, 231)',
  neutral: 'rgb(233, 238, 243)',
};

test('lists the cars of the saved models as rows, best first, with verdicts in words @smoke', async ({
  extension,
}) => {
  const page = await openShortlist(extension);
  await expect(page.getByRole('heading', { level: 2, name: 'Shortlist' })).toBeVisible();
  await expect(titles(page)).toHaveCount(0);

  // What browsing stores appears without a reload. The one that lacks the must-have is last.
  await saveCars(extension, cars());
  await expect(titles(page)).toHaveText([
    'BMW X5 ESTATE Car 1',
    'BMW X5 ESTATE Car 4',
    'BMW X5 ESTATE Car 2',
    'BMW X5 ESTATE Car 3',
  ]);

  /** Each verdict of a row: its words, and the fill and mark of its tone. */
  const expected: [number, [string, keyof typeof fills][]][] = [
    [
      1,
      [
        ['Score 100 out of 100', 'good'],
        ['Good price', 'good'],
        ['Normal miles', 'good'],
        ['Must-haves: Listed', 'good'],
      ],
    ],
    [
      4,
      [
        ['Score 73 out of 100', 'caution'],
        ['Fair price', 'neutral'],
        ['High miles', 'caution'],
        ['Must-haves: Options not read', 'caution'],
      ],
    ],
    [
      2,
      [
        ['Pricey for spec', 'bad'],
        ['Heavy miles', 'bad'],
      ],
    ],
    [
      3,
      [
        ['No score', 'neutral'],
        ['Must-haves: Missing: Tow bar', 'bad'],
      ],
    ],
  ];
  for (const [n, verdicts] of expected) {
    for (const [words, tone] of verdicts) {
      const verdict = rowOf(page, n).getByText(words, { exact: true });
      await expect(verdict).toBeVisible();
      await expect(verdict).toHaveCSS('background-color', fills[tone]);
      await expect(verdict.locator('svg[aria-hidden="true"]')).toHaveCount(
        tone === 'neutral' ? 0 : 1,
      );
    }
  }

  const first = rowOf(page, 1);
  await expect(first).toContainText(`${new Date().getUTCFullYear() - 2} · Sytner Leicester`);
  await expect(first).toContainText('£35,000');
  await expect(first).toContainText('16,000 miles');
  await expect(first).not.toContainText('Reserved');

  const noted = rowOf(page, 2);
  await expect(noted).toContainText('Sytner Nottingham');
  await expect(noted.getByText('Reserved', { exact: true })).toBeVisible();
  await expect(noted.getByText('Ex-demonstrator', { exact: true })).toBeVisible();
  await expect(noted.getByText('Not seen for 8 days, may be sold', { exact: true })).toBeVisible();

  const sideways = await page
    .locator('main')
    .evaluate((main) => main.scrollWidth - main.clientWidth);
  expect(sideways).toBe(0);
});

test('keeps the focus on a car as the list changes, and its title opens its page', async ({
  extension,
  sample,
}) => {
  const page = await openShortlist(extension);
  await saveCars(extension, [car(1), car(2, { mileage: 38_000 })]);
  const title = rows(page).getByRole('link', { name: 'BMW X5 ESTATE Car 2' });
  await title.focus();

  // It is seen again, with fewer miles, and is now the better of the two.
  await saveCars(extension, [car(1, { mileage: 38_000 }), car(2)]);
  await expect(titles(page)).toHaveText(['BMW X5 ESTATE Car 2', 'BMW X5 ESTATE Car 1']);
  await expect(title).toBeFocused();

  const carPage = `${address}vehicle-details/${idOf(2)}`;
  await sample(carPage, 'plain');
  const [tab] = await Promise.all([
    extension.context.waitForEvent('page'),
    page.keyboard.press('Enter'),
  ]);
  await expect(tab).toHaveURL(carPage);
  await expect(page).toHaveURL(/popup\.html$/);
});
