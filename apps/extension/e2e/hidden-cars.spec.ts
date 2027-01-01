import { expect, test } from './factory/extension.ts';

const idOf = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** Enough different option lines for a full spec list, with these among them. */
const fullList = (...lines: string[]) => [
  ...lines,
  ...Array.from({ length: 15 - lines.length }, (_, i) => `Made-up option ${i + 1}`),
];

/** A stored car whose options are these, or whose car page hasn't been read. */
function car(n: number, options: string[] | null, facts: Record<string, unknown> = {}) {
  const now = Date.now();
  return {
    id: idOf(n),
    make: 'BMW',
    model: 'X5 ESTATE',
    variant: `Car ${n}`,
    year: new Date(now).getUTCFullYear() - 2,
    mileage: 16_000,
    price: 40_000 + n,
    priceExcludesVat: false,
    registeredOn: null,
    dealer: 'Sytner Leicester',
    exDemo: false,
    reserved: false,
    options,
    firstSeenAt: now,
    lastSeenAt: now,
    readAt: options ? now : null,
    goneAt: null,
    removedByUser: false,
    ...facts,
  };
}

const mustHaves = ['Panoramic roof', 'Tow bar'].map((name) => ({ name, wordings: [name] }));

test('counts the cars that lack a must-have, shows them and hides them again @smoke', async ({
  extension,
}) => {
  const shortlist = await extension.open('shortlist.html');
  const titles = (list: string) =>
    shortlist.getByRole('list', { name: list }).getByRole('heading', { level: 2 });
  const listed = titles('Cars, best first');
  const hidden = titles('Hidden cars');
  const article = (title: string) => shortlist.getByRole('article', { name: title });
  const button = shortlist.getByRole('button', { name: /hidden: missing a must-have$/ });

  const cars = [
    car(1, fullList('Panoramic roof', 'Tow bar')),
    car(2, fullList('Tow bar')),
    car(3, fullList()),
    car(4, ['Tow bar']),
    car(5, null),
    car(6, fullList(), { make: 'Audi', model: 'A4 SALOON' }),
  ];
  await shortlist.evaluate((items) => chrome.storage.local.set(items), {
    models: [
      { id: 'x5', make: 'BMW', model: 'X5', mustHaves },
      { id: 'a4', make: 'Audi', model: 'A4', mustHaves },
    ],
    cars: Object.fromEntries(cars.map((each) => [each.id, each])),
  });

  await expect(button).toHaveText('3 cars hidden: missing a must-have');
  await expect(button).toHaveAccessibleName('3 cars hidden: missing a must-have');
  await expect(listed).toHaveText([
    'BMW X5 ESTATE Car 1',
    'BMW X5 ESTATE Car 4',
    'BMW X5 ESTATE Car 5',
  ]);
  await expect(hidden).toHaveCount(0);
  // A thin list and an unread car are never hidden: they say what to check.
  await expect(article('BMW X5 ESTATE Car 4')).toContainText(
    'Not listed, worth checking: Panoramic roof',
  );
  await expect(article('BMW X5 ESTATE Car 5')).toContainText(
    'Options not read yet. Open the car to check.',
  );

  // From the keyboard, and the button says whether the cars are shown.
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.press('Enter');
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await expect(hidden).toHaveText([
    'BMW X5 ESTATE Car 2',
    'BMW X5 ESTATE Car 3',
    'Audi A4 SALOON Car 6',
  ]);
  await expect(article('BMW X5 ESTATE Car 2')).toContainText('Missing: Panoramic roof');
  await expect(article('BMW X5 ESTATE Car 3')).toContainText('Missing: Panoramic roof, Tow bar');

  await button.press('Space');
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await expect(hidden).toHaveCount(0);

  // The count follows the chosen model.
  const model = shortlist.getByRole('combobox', { name: 'Model' });
  await model.selectOption({ label: 'Audi A4' });
  await expect(button).toHaveText('1 car hidden: missing a must-have');
  await button.click();
  await expect(hidden).toHaveText(['Audi A4 SALOON Car 6']);

  // With none hidden there's no button.
  await shortlist.evaluate((items) => chrome.storage.local.set(items), {
    models: [
      { id: 'x5', make: 'BMW', model: 'X5', mustHaves },
      { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [] },
    ],
  });
  await expect(button).toHaveCount(0);
  await expect(listed).toHaveText(['Audi A4 SALOON Car 6']);
});
