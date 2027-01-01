import { expect, test, type Extension } from './factory/extension.ts';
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
//   Beechby    20,000  £40,000  7,997 normal, 0        £40,000: the same, 0     missing, 0         90, hidden
//   Cedarby    20,000  £40,000  7,997 normal, 0        £40,000: the same, 0     not listed, -5     85
//   Firby      20,000  £40,000  7,997 normal, 0        £40,000: the same, 0     unread, -5         85
//   Hazelby    20,000  £40,000  7,997 normal, 0        £40,000: the same, 0     unread, -5         85
//   Dogwoodby  30,000  £38,000  11,995 high, -7.98     £38,000: the same, 0     unread, -5         77
//   Elmby      20,000  £44,000  7,997 normal, 0        £40,000: 10% over, -20   unread, -5         65
//   Gorseby    40,000  £36,000  15,993 heavy, -23.97   £36,000: the same, 0     unread, -5         61
//
// High miles take 20 × (11,995 − 10,000) / 5,000 = 7.98. Heavy ones take 20 + 4 × (15,993 − 15,000) / 1,000 = 23.97.
// Cedarby, Firby and Hazelby have the same score and price, so their ids order them: those go by the town's initial.

const judgedAt = '2026-12-31T12:00:00Z';

const search = new URL('used-cars', address).href;
const carPage = (n: number) =>
  new URL(`vehicle-details/a0000000-0000-4000-8000-00000000000${n}`, address).href;

const normal = 'About 8,000 miles a year: normal';
const alike = 'Priced like 7 similar cars';
const unread = 'Options not read yet. Open the car to check.';

const ranked = [
  {
    town: 'Ashby',
    score: 98,
    reasons: [normal, 'About £3,200 less than 7 similar cars'],
  },
  {
    town: 'Cedarby',
    score: 85,
    reasons: [normal, alike, 'Not listed, worth checking: Panoramic roof'],
  },
  { town: 'Firby', score: 85, reasons: [normal, alike, unread] },
  { town: 'Hazelby', score: 85, reasons: [normal, alike, unread] },
  { town: 'Dogwoodby', score: 77, reasons: ['About 12,000 miles a year: high', alike, unread] },
  { town: 'Elmby', score: 65, reasons: [normal, 'About £4,000 more than 7 similar cars', unread] },
  { town: 'Gorseby', score: 61, reasons: ['About 16,000 miles a year: heavy', alike, unread] },
];

/** Follows the BMW X5 in Settings, with a panoramic roof as its must-have. */
async function follow(extension: Extension): Promise<void> {
  const settings = await extension.open('settings.html');
  const form = settings.getByRole('form', { name: 'Add a model' });
  await form.getByRole('combobox', { name: 'Make' }).fill('BMW');
  await form.getByRole('combobox', { name: 'Model' }).fill('X5');
  await form.getByRole('button', { name: 'Add model' }).click();
  await settings.getByRole('button', { name: 'Must-haves of BMW X5' }).click();
  const region = settings.getByRole('region', { name: 'Must-haves of BMW X5' });
  const name = region.getByRole('combobox', { name: 'Name' });
  await name.fill('Panoramic roof');
  await name.press('Enter');
  await expect(region.getByRole('status')).toHaveText('Added Panoramic roof.');
  await settings.close();
}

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

  await follow(extension);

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
  const shortlist = await extension.context.newPage();
  await shortlist.clock.setFixedTime(judgedAt);
  await shortlist.goto(`chrome-extension://${extension.id}/shortlist.html`);

  const list = shortlist.getByRole('list', { name: 'Cars, best first' });
  const hidden = shortlist.getByRole('list', { name: 'Hidden cars' });
  /** One car of a list, by its dealer: they all have the same title. */
  const carIn = (cars: Locator, town: string) =>
    cars.getByRole('article').filter({ hasText: `Dealer: ${town}` });
  const reasonsOf = (car: Locator) =>
    car.getByRole('list', { name: 'Reasons' }).getByRole('listitem');

  await expect(list.getByRole('article')).toHaveText(
    ranked.map(({ town }) => new RegExp(`Dealer: ${town}`)),
  );
  for (const { town, score, reasons } of ranked) {
    await expect(carIn(list, town)).toContainText(`Score: ${score} out of 100`);
    await expect(reasonsOf(carIn(list, town))).toHaveText(reasons);
  }

  // The car with a full list and no panoramic roof is counted, and shown only when asked for.
  await expect(hidden).toBeHidden();
  await shortlist.getByRole('button', { name: '1 car hidden: missing a must-have' }).click();
  await expect(hidden.getByRole('article')).toHaveCount(1);
  const lacking = carIn(hidden, 'Beechby');
  await expect(lacking).toContainText('Score: 90 out of 100');
  await expect(lacking).toContainText('Missing: Panoramic roof');
  await expect(reasonsOf(lacking)).toHaveText([normal, alike]);

  // Time for a late request to start. The only ones are the four pages that this flow opened.
  await shortlist.waitForTimeout(1_000);
  expect(requests).toEqual(
    [search, ...pages.map(({ url }) => url)].map((url) => `navigation ${url}`),
  );
});
