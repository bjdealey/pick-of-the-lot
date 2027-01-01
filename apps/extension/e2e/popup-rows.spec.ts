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

/** A car's row, whether it is in the list or among the hidden cars. */
const rowOf = (page: Page, n: number) =>
  page.getByRole('article', { name: `BMW X5 ESTATE Car ${n}` });

const hiddenTitles = (page: Page) =>
  page.getByRole('list', { name: 'Hidden cars' }).getByRole('heading', { level: 3 });

/** Shows the car that lacks a must-have, which is behind its button. */
const showHidden = (page: Page) =>
  page.getByRole('button', { name: '1 car hidden: missing a must-have' }).click();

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

  // What browsing stores appears without a reload. The one that lacks the must-have is hidden.
  await saveCars(extension, cars());
  await expect(titles(page)).toHaveText([
    'BMW X5 ESTATE Car 1',
    'BMW X5 ESTATE Car 4',
    'BMW X5 ESTATE Car 2',
  ]);
  await showHidden(page);
  await expect(hiddenTitles(page)).toHaveText(['BMW X5 ESTATE Car 3']);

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

/** Where each fact of a row is, from the row's top left corner, in whole pixels. */
const places = (page: Page) =>
  page
    .locator('#shortlist')
    .getByRole('article')
    .evaluateAll((articles) =>
      articles.map((article) => {
        const row = article.getBoundingClientRect();
        const at = (selector: string) => {
          const found = article.querySelector(selector)!.getBoundingClientRect();
          return { left: Math.round(found.left - row.left), top: Math.round(found.top - row.top) };
        };
        return {
          score: at('.score'),
          name: at('h3'),
          under: at('.under'),
          price: at('.price'),
          priceVerdict: at('.price-verdict'),
          mileage: at('.mileage'),
          mileageVerdict: at('.mileage-verdict'),
          mustHaves: at('.must-haves'),
        };
      }),
    );

/** Cars with different verdicts, and names and facts of different lengths. */
const unlikeCars = () => [
  ...cars(),
  car(10, {
    variant: 'xDrive40i M Sport Pro Edition 5dr Auto with a very long name that takes lines',
    mileage: null,
    price: 123_456,
    dealer: 'Sytner High Wycombe',
    reserved: true,
  }),
];

/** What is first in each column of the wide layout, from the left. */
const columns = ['score', 'name', 'price', 'mileage', 'mustHaves'] as const;

test('lines the same kind of fact up in every row, with each verdict in words', async ({
  extension,
}) => {
  const page = await openShortlist(extension);
  await page.setViewportSize({ width: 760, height: 560 });
  await saveCars(extension, unlikeCars());
  await showHidden(page);
  await expect(page.locator('#shortlist').getByRole('article')).toHaveCount(5);

  // No row is opened: the words are on the row as it comes.
  const verdicts = [
    ['.score', /^(Score \d+ out of 100|No score)$/],
    ['.price-verdict', /^(Good price|Fair price|Pricey for spec|Not compared)$/],
    ['.mileage-verdict', /^(Normal miles|High miles|Heavy miles|Not judged)$/],
    ['.must-haves', /^Must-haves: (Listed|Options not read|Missing: Tow bar)$/],
  ] as const;
  for (const article of await page.locator('#shortlist').getByRole('article').all()) {
    for (const [selector, words] of verdicts) {
      await expect(article.locator(selector)).toBeVisible();
      await expect(article.locator(selector)).toHaveText(words);
    }
  }

  const [first, ...others] = await places(page);
  for (const row of others) {
    // The year and dealer are under the name, which can take more lines in one row than in another.
    expect({ ...row, under: row.under.left }).toEqual({ ...first, under: first!.under.left });
  }
  // What else holds of a car starts under its name, in each row that has something.
  const long = rows(page).getByRole('article', { name: /very long name/ });
  for (const article of [rowOf(page, 2), long]) {
    const notes = (await article.locator('.notes').boundingBox())!;
    const name = (await article.getByRole('heading', { level: 3 }).boundingBox())!;
    expect(notes.x).toBe(name.x);
  }
  // Side by side, each in its column.
  const lefts = columns.map((fact) => first![fact].left);
  expect(lefts).toEqual([...lefts].sort((a, b) => a - b));
  expect(new Set(lefts).size).toBe(columns.length);
  expect(new Set(columns.map((fact) => first![fact].top)).size).toBe(1);
});

/** The facts of a row, in the order in which they stack. */
const stacked = [
  'score',
  'name',
  'under',
  'price',
  'priceVerdict',
  'mileage',
  'mileageVerdict',
  'mustHaves',
] as const;

test('stacks the facts of a row from 300 to 700 wide, and not outside that', async ({
  extension,
}) => {
  const page = await openShortlist(extension);
  await saveCars(extension, unlikeCars());
  await showHidden(page);
  await expect(page.locator('#shortlist').getByRole('article')).toHaveCount(5);

  for (const width of [700, 500, 380, 300]) {
    await page.setViewportSize({ width, height: 560 });
    for (const row of await places(page)) {
      expect(new Set(stacked.map((fact) => row[fact].left)), `at ${width}`).toEqual(new Set([0]));
      const tops = stacked.map((fact) => row[fact].top);
      expect(tops, `at ${width}`).toEqual([...tops].sort((a, b) => a - b));
      expect(new Set(tops).size, `at ${width}`).toBe(stacked.length);
    }
    // What else holds of a car stacks under the rest.
    const noted = rowOf(page, 2);
    const row = (await noted.boundingBox())!;
    let above = (await noted.locator('.must-haves').boundingBox())!;
    for (const words of ['Ex-demonstrator', 'Reserved', 'Not seen for 8 days, may be sold']) {
      const note = (await noted.getByText(words, { exact: true }).boundingBox())!;
      expect(note.x, `${words} at ${width}`).toBe(row.x);
      expect(note.y, `${words} at ${width}`).toBeGreaterThanOrEqual(above.y + above.height);
      above = note;
    }
  }

  // A popup that is just opening can be under 300 for a moment.
  for (const width of [701, 299]) {
    await page.setViewportSize({ width, height: 560 });
    for (const row of await places(page)) {
      expect(new Set(columns.map((fact) => row[fact].top)).size, `at ${width}`).toBe(1);
      expect(new Set(columns.map((fact) => row[fact].left)).size, `at ${width}`).toBe(
        columns.length,
      );
    }
  }
});

test('scrolls nothing sideways from 380 wide, also with long names without a space', async ({
  extension,
}) => {
  const word = (letter: string) => letter.repeat(80);
  const names = { make: word('M'), model: word('W') };
  await save(extension, {
    models: [{ id: 'long', ...names, mustHaves: [{ name: word('T'), wordings: [word('T')] }] }],
  });
  const page = await extension.open('popup.html');
  await saveCars(extension, [
    car(1, {
      ...names,
      variant: word('V'),
      dealer: word('D'),
      reserved: true,
      exDemo: true,
      lastSeenAt: Date.now() - 8 * day - 1_000,
      options: fullList(),
      readAt: Date.now(),
    }),
  ]);
  await showHidden(page);
  await expect(hiddenTitles(page)).toHaveText([`${names.make} ${names.model} ${word('V')}`]);
  const hidden = page.getByRole('list', { name: 'Hidden cars' });
  await expect(hidden.getByText(`Missing: ${word('T')}`).first()).toBeVisible();
  // Open, so that what it opens for is measured too.
  await hidden.getByRole('button', { name: /^Details of/ }).click();
  await expect(hidden.getByRole('list', { name: 'Must-haves' })).toBeVisible();

  for (const width of [380, 500, 700, 701, 760, 1200]) {
    await page.setViewportSize({ width, height: 560 });
    const sideways = await page.evaluate(() => {
      const beyond = (element: Element) => element.scrollWidth - element.clientWidth;
      const right = [...document.querySelectorAll('body *:not([hidden] *)')].map(
        (element) => element.getBoundingClientRect().right,
      );
      // Above 700 the page itself is 760 wide whatever the window is, and hides what is over: it never scrolls.
      return {
        body: beyond(document.body),
        main: beyond(document.querySelector('main')!),
        pastTheEdge: Math.max(0, Math.round(Math.max(...right) - innerWidth)),
      };
    });
    expect(sideways, `at ${width}`).toEqual({ body: 0, main: 0, pastTheEdge: 0 });
  }
});

// A row that is out of sight isn't drawn until it comes near, and nothing of a row is then painted outside it.
test('puts off drawing rows that are out of sight, and cuts off no focus ring', async ({
  extension,
}) => {
  const page = await openShortlist(extension);
  await saveCars(extension, cars());
  await page.getByRole('button', { name: 'Details of BMW X5 ESTATE Car 1' }).click();
  for (const width of [760, 380]) {
    await page.setViewportSize({ width, height: 560 });
    const drawn = await rows(page)
      .getByRole('article')
      .evaluateAll((articles) =>
        articles.map((article) => {
          const edges = article.getBoundingClientRect();
          // How far past its edges the article still paints.
          const past = parseFloat(getComputedStyle(article).overflowClipMargin) || 0;
          const controls = [...article.querySelectorAll('a, button, input')].map((control) => {
            const box = control.getBoundingClientRect();
            return (
              past +
              Math.min(
                box.left - edges.left,
                box.top - edges.top,
                edges.right - box.right,
                edges.bottom - box.bottom,
              )
            );
          });
          return {
            when: getComputedStyle(article).contentVisibility,
            // A ring is 2 wide, and 2 away from its control.
            ringFits: controls.every((room) => room >= 4),
          };
        }),
      );
    expect(drawn, `at ${width}`).toEqual(
      Array.from({ length: 3 }, () => ({ when: 'auto', ringFits: true })),
    );
  }
});

test('shows the first row within 1 second of opening with 1,000 stored cars', async ({
  extension,
}) => {
  const many = Array.from({ length: 1_000 }, (_, n) =>
    car(n + 1, {
      price: 30_000 + n * 20,
      mileage: 5_000 + (n % 40) * 1_000,
      // Read, with a list of the length that a car page gives, and with the must-haves, so that it's listed.
      options: fullList(
        'Tow bar',
        'Heated seats',
        'Panoramic roof',
        ...Array.from({ length: 42 }, (_, line) => `Extra number ${line}`),
      ),
      readAt: Date.now(),
    }),
  );
  await save(extension, {
    models: [
      {
        id: 'x5',
        make: 'BMW',
        model: 'X5',
        mustHaves: ['Tow bar', 'Heated seats', 'Panoramic roof'].map((name) => ({
          name,
          wordings: [name],
        })),
      },
    ],
  });
  await saveCars(extension, many);
  // Timed in the popup, from the start of opening it to the frame after the first row is there.
  await extension.context.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.querySelector('#cars > li')) return;
      observer.disconnect();
      requestAnimationFrame(() =>
        setTimeout(() => {
          (globalThis as { firstRowAfter?: number }).firstRowAfter = performance.now();
        }),
      );
    }).observe(document, { childList: true, subtree: true });
  });

  const page = await extension.open('popup.html');
  const after = await page.waitForFunction(
    () => (globalThis as { firstRowAfter?: number }).firstRowAfter,
  );
  const milliseconds = (await after.jsonValue())!;
  console.log(`The first of 1,000 rows was there after ${Math.round(milliseconds)} ms`);
  expect(milliseconds).toBeLessThan(1_000);
  // All of them are listed, and not only the first.
  await expect(page.locator('#cars > li')).toHaveCount(1_000);
});

const detailsOf = (page: Page, n: number) =>
  page.getByRole('button', { name: `Details of BMW X5 ESTATE Car ${n}` });

test('opens rows for the full reasons, and brings them back when the popup opens again @smoke', async ({
  extension,
}) => {
  const page = await openShortlist(extension);
  await saveCars(extension, cars());
  await expect(titles(page)).toHaveCount(3);
  await showHidden(page);
  await expect(hiddenTitles(page)).toHaveCount(1);

  for (const n of [1, 2, 3, 4]) {
    const button = detailsOf(page, n);
    await expect(button).toHaveText('Details');
    await expect(button).toHaveAttribute('aria-expanded', 'false');
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(32);
  }
  await expect(rowOf(page, 1)).not.toContainText('Last seen');

  // By keyboard, and more than one at a time.
  await detailsOf(page, 2).press('Enter');
  await detailsOf(page, 3).press('Space');
  await detailsOf(page, 4).click();
  await expect(detailsOf(page, 1)).toHaveAttribute('aria-expanded', 'false');

  const opened = rowOf(page, 2);
  await expect(detailsOf(page, 2)).toHaveAttribute('aria-expanded', 'true');
  await expect(opened.getByRole('list', { name: 'Reasons' }).getByRole('listitem')).toHaveText([
    'About 19,000 miles a year: heavy',
    /^About £[\d,]+ more than \d+ similar cars( of any version)?$/,
  ]);
  const seen = new Date(Date.now() - 8 * day - 1_000).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  await expect(opened.getByText(`Last seen: ${seen}`)).toBeVisible();

  const mustHaves = (n: number) =>
    rowOf(page, n).getByRole('list', { name: 'Must-haves' }).getByRole('listitem');
  await expect(mustHaves(3)).toHaveText(['Missing: Tow bar']);
  await expect(mustHaves(4)).toHaveText(['Not read yet: Tow bar']);
  await expect(
    rowOf(page, 4).getByText('Options not read yet. Open the car to check.'),
  ).toBeVisible();

  // Nothing of an open row is past the side of the popup, wide or stacked.
  for (const width of [760, 380]) {
    await page.setViewportSize({ width, height: 560 });
    const sideways = await page
      .locator('main')
      .evaluate((main) => main.scrollWidth - main.clientWidth);
    expect(sideways, `at ${width}`).toBe(0);
  }

  // Closed as the popup is, one car has gone by the time that it opens again.
  await page.close();
  await saveCars(extension, [
    ...cars().filter((each) => each.id !== idOf(3)),
    car(3, { goneAt: Date.now() }),
  ]);
  const again = await extension.open('popup.html');
  await expect(titles(again)).toHaveCount(3);
  await expect(detailsOf(again, 1)).toHaveAttribute('aria-expanded', 'false');
  for (const n of [2, 4]) {
    await expect(detailsOf(again, n)).toHaveAttribute('aria-expanded', 'true');
    await expect(rowOf(again, n)).toContainText('Last seen:');
  }

  await detailsOf(again, 2).click();
  await expect(detailsOf(again, 2)).toHaveAttribute('aria-expanded', 'false');
  await expect(rowOf(again, 2)).not.toContainText('Last seen');
});
