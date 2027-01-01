import { expect, test, type Extension } from './factory/extension.ts';
import { follow, mustHavesOf } from './setup.ts';
import { address } from './site.ts';

type Locator = ReturnType<Awaited<ReturnType<Extension['open']>>['getByRole']>;

// The spec's first success criterion: a saved model, one search and three car pages give a ranked shortlist, with a
// reason for each point taken or given. Its second and third are checked on the way: nothing is requested of the site,
// and only a car with a full spec list is hidden for lacking a must-have.
//
// The numbers, by hand. The shortlist is judged at noon on 31 December 2026, and every car was registered, or is taken
// to have been, on 1 July 2024: 913.5 days before, so 2.501 years. A score starts at 90.
//
// The search has eight cars of one version, so each is compared with the seven others, and the expected price is the
// middle one of their prices. As all are of one age, a price only moves for miles: 0.5% for each 1,000.
//
//   Car        Miles   Price    Miles a year, points   Similar, points          Must-have, points  Score
//   Ashby      20,000  £36,800  7,997 normal, 0        £40,000: 8% under, +8    listed, 0          98
//   Beechby    20,000  £40,000  7,997 normal, 0        £40,000: the same, 0     missing, 0         none, hidden
//   Cedarby    20,000  £40,000  7,997 normal, 0        £40,000: the same, 0     not listed, -5     85
//   Firby      20,000  £40,000  7,997 normal, 0        £40,000: the same, 0     unread, -5         85
//   Hazelby    20,000  £40,000  7,997 normal, 0        £40,000: the same, 0     unread, -5         85
//   Dogwoodby  30,000  £38,000  11,995 high, -7.98     £38,000: the same, 0     unread, -5         77
//   Elmby      20,000  £44,000  7,997 normal, 0        £40,000: 10% over, -20   unread, -5         65
//   Gorseby    40,000  £36,000  15,993 heavy, -23.97   £36,000: the same, 0     unread, -5         61
//
// High miles take 20 × (11,995 − 10,000) / 5,000 = 7.98. Heavy ones take 20 + 4 × (15,993 − 15,000) / 1,000 = 23.97.
// Cedarby, Firby and Hazelby have the same score and price, so their ids order them: those go by the town's initial.
// A car that is known to lack a must-have shows no score, since its score doesn't count that.

const judgedAt = '2026-12-31T12:00:00Z';

const search = new URL('used-cars', address).href;
const carPage = (n: number) =>
  new URL(`vehicle-details/a0000000-0000-4000-8000-00000000000${n}`, address).href;

const normal = 'About 8,000 miles a year: normal';
const alike = 'Priced like 7 similar cars';
const unread = 'Options not read yet. Open the car to check.';

const listed = 'Listed: Panoramic roof';
const notListed = 'Not listed, worth checking: Panoramic roof';
const notRead = 'Not read yet: Panoramic roof';

// The reasons for the mileage and the price, and what is said of the must-have.
const ranked = [
  {
    town: 'Ashby',
    score: 98,
    reasons: [normal, 'About £3,200 less than 7 similar cars'],
    mustHave: listed,
  },
  { town: 'Cedarby', score: 85, reasons: [normal, alike], mustHave: notListed },
  { town: 'Firby', score: 85, reasons: [normal, alike], mustHave: notRead },
  { town: 'Hazelby', score: 85, reasons: [normal, alike], mustHave: notRead },
  {
    town: 'Dogwoodby',
    score: 77,
    reasons: ['About 12,000 miles a year: high', alike],
    mustHave: notRead,
  },
  {
    town: 'Elmby',
    score: 65,
    reasons: [normal, 'About £4,000 more than 7 similar cars'],
    mustHave: notRead,
  },
  {
    town: 'Gorseby',
    score: 61,
    reasons: ['About 16,000 miles a year: heavy', alike],
    mustHave: notRead,
  },
];

test('ranks the cars of one search and three car pages, with reasons @smoke', async ({
  extension,
  page,
  sample,
}) => {
  // Everything that any page, content script or the worker asks of the web. A sample would answer the extension
  // too, so the fixture alone wouldn't notice it asking for one of these.
  const requests: string[] = [];
  extension.context.on('request', (request) => {
    if (request.url().startsWith('chrome-extension:')) return;
    const kind = request.isNavigationRequest() ? 'navigation' : request.resourceType();
    requests.push(`${kind} ${request.url()}`);
  });

  const setup = await follow(extension, 'BMW', 'X5', ['Panoramic roof']);
  await expect(mustHavesOf(setup, 'BMW X5')).toHaveText(['Panoramic roof']);
  await setup.close();

  await sample(search, 'journey-search');
  await page.goto(search);
  // A card has its labels once it is stored.
  await expect(page.getByRole('list', { name: 'Pick of the Lot' })).toHaveCount(8);

  // The note of each scores its car as the shortlist below does.
  const pages = [
    {
      url: carPage(1),
      file: 'journey-car-full',
      verdicts: ['Score 98 out of 100', 'Good price', 'Normal miles', 'Listed'],
      read: '17 options read.',
    },
    {
      url: carPage(2),
      file: 'journey-car-lacking',
      verdicts: ['No score', 'Fair price', 'Normal miles', 'Missing: Panoramic roof'],
      read: '16 options read. Missing: Panoramic roof.',
    },
    {
      url: carPage(3),
      file: 'journey-car-thin',
      verdicts: ['Score 85 out of 100', 'Fair price', 'Normal miles', 'Not listed: Panoramic roof'],
      read: '6 options read. Not listed, worth checking: Panoramic roof.',
    },
  ];
  for (const { url, file, verdicts, read } of pages) {
    await sample(url, file);
    await page.goto(url);
    // The note comes once the car is stored.
    const note = page.getByRole('region', { name: 'Pick of the Lot' }).getByRole('status');
    await expect(note.getByRole('paragraph')).toHaveText(read);
    await expect(note.getByRole('listitem')).toHaveText(verdicts);
  }

  // A fixed clock, since a car's miles a year fall as it ages. The cars were seen after that time, by the real clock,
  // which counts as seen lately.
  const popup = await extension.context.newPage();
  await popup.clock.setFixedTime(judgedAt);
  await popup.setViewportSize({ width: 760, height: 560 });
  await popup.goto(`chrome-extension://${extension.id}/popup.html`);
  // It opens again on Setup, where it was left.
  await popup.getByRole('button', { name: 'Shortlist', exact: true }).click();

  const list = popup.getByRole('list', { name: 'Cars, best first' });
  const hidden = popup.getByRole('list', { name: 'Hidden cars' });
  /** One car of a list, by its dealer: they all have the same title. */
  const carIn = (cars: Locator, town: string) =>
    cars.getByRole('article').filter({ has: popup.getByText(town, { exact: true }) });
  /** Opens a car's row, which has its reasons and what is known of its must-haves. */
  const open = (car: Locator) => car.getByRole('button', { name: /^Details of / }).click();
  const reasonsOf = (car: Locator) =>
    car.getByRole('list', { name: 'Reasons' }).getByRole('listitem');
  const mustHavesIn = (car: Locator) =>
    car.getByRole('list', { name: 'Must-haves' }).getByRole('listitem');

  await expect(list.getByRole('article')).toHaveText(
    ranked.map(({ town }) => new RegExp(`· ${town}`)),
  );
  for (const { town, score, reasons, mustHave } of ranked) {
    const car = carIn(list, town);
    await expect(car).toContainText(`Score ${score} out of 100`);
    await open(car);
    await expect(reasonsOf(car)).toHaveText(reasons);
    await expect(mustHavesIn(car)).toHaveText([mustHave]);
    await expect(car.getByText(unread, { exact: true })).toHaveCount(mustHave === notRead ? 1 : 0);
  }

  // The car with a full list and no panoramic roof is counted, and shown only when asked for.
  await expect(hidden).toBeHidden();
  await popup.getByRole('button', { name: '1 car hidden: missing a must-have' }).click();
  await expect(hidden.getByRole('article')).toHaveCount(1);
  const lacking = carIn(hidden, 'Beechby');
  await expect(lacking).toContainText('No score');
  await expect(lacking).not.toContainText('out of 100');
  await expect(lacking).toContainText('Missing: Panoramic roof');
  await open(lacking);
  await expect(reasonsOf(lacking)).toHaveText([normal, alike]);
  await expect(mustHavesIn(lacking)).toHaveText(['Missing: Panoramic roof']);

  // Time for a late request to start. The only ones are the four pages that this flow opened.
  await popup.waitForTimeout(1_000);
  expect(requests).toEqual(
    [search, ...pages.map(({ url }) => url)].map((url) => `navigation ${url}`),
  );
});
