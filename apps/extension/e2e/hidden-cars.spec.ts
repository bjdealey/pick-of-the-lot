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
  let popup = await extension.open('popup.html');
  const titles = (list: string) =>
    popup.getByRole('list', { name: list }).getByRole('heading', { level: 3 });
  const listed = titles('Cars, best first');
  const hidden = titles('Hidden cars');
  const article = (title: string) => popup.getByRole('article', { name: title });
  const button = () => popup.getByRole('button', { name: /hidden: missing a must-have$/ });
  const details = (title: string) => popup.getByRole('button', { name: `Details of ${title}` });

  const cars = [
    car(1, fullList('Panoramic roof', 'Tow bar')),
    car(2, fullList('Tow bar')),
    car(3, fullList(), { mileage: 5_000 }),
    car(4, ['Tow bar']),
    car(5, null),
    car(6, fullList(), { make: 'Audi', model: 'A4 SALOON' }),
  ];
  await popup.evaluate((items) => chrome.storage.local.set(items), {
    models: [
      { id: 'x5', make: 'BMW', model: 'X5', mustHaves },
      { id: 'a4', make: 'Audi', model: 'A4', mustHaves },
    ],
    cars: Object.fromEntries(cars.map((each) => [each.id, each])),
  });
  // With no saved model the popup opened on Setup.
  await popup.getByRole('button', { name: 'Shortlist', exact: true }).click();

  await expect(button()).toHaveText('3 cars hidden: missing a must-have');
  await expect(button()).toHaveAccessibleName('3 cars hidden: missing a must-have');
  await expect(listed).toHaveText([
    'BMW X5 ESTATE Car 1',
    'BMW X5 ESTATE Car 4',
    'BMW X5 ESTATE Car 5',
  ]);
  await expect(hidden).toHaveCount(0);
  // A thin list and an unread car are never hidden: they say what to check.
  await details('BMW X5 ESTATE Car 4').click();
  await details('BMW X5 ESTATE Car 5').click();
  await expect(article('BMW X5 ESTATE Car 4')).toContainText(
    'Not listed, worth checking: Panoramic roof',
  );
  await expect(article('BMW X5 ESTATE Car 5')).toContainText(
    'Options not read yet. Open the car to check.',
  );

  // From the keyboard, and the button says whether the cars are shown.
  await expect(button()).toHaveAttribute('aria-expanded', 'false');
  await button().press('Enter');
  await expect(button()).toHaveAttribute('aria-expanded', 'true');
  await expect(hidden).toHaveText([
    'BMW X5 ESTATE Car 3',
    'BMW X5 ESTATE Car 2',
    'Audi A4 SALOON Car 6',
  ]);
  for (const title of ['Car 2', 'Car 3']) {
    const row = article(`BMW X5 ESTATE ${title}`);
    await expect(row.getByText('No score', { exact: true })).toBeVisible();
  }
  await expect(article('BMW X5 ESTATE Car 2')).toContainText('Missing: Panoramic roof');
  await expect(article('BMW X5 ESTATE Car 3')).toContainText('Missing: Panoramic roof +1');
  await details('BMW X5 ESTATE Car 3').click();
  await expect(
    article('BMW X5 ESTATE Car 3').getByRole('list', { name: 'Must-haves' }).getByRole('listitem'),
  ).toHaveText(['Missing: Panoramic roof', 'Missing: Tow bar']);

  // They are in the chosen order, as the others are.
  const order = popup.getByRole('combobox', { name: 'Sort by' });
  await order.selectOption({ label: 'Lowest price' });
  await expect(hidden).toHaveText([
    'BMW X5 ESTATE Car 2',
    'BMW X5 ESTATE Car 3',
    'Audi A4 SALOON Car 6',
  ]);
  await order.selectOption({ label: 'Best first' });

  await button().press('Space');
  await expect(button()).toHaveAttribute('aria-expanded', 'false');
  await expect(hidden).toHaveCount(0);

  // Whether they are shown is kept, and comes back when the popup opens again.
  await button().click();
  await expect(hidden).toHaveCount(3);
  await popup.close();
  popup = await extension.open('popup.html');
  await expect(button()).toHaveAttribute('aria-expanded', 'true');
  await expect(titles('Hidden cars')).toHaveCount(3);
  await button().click();
  await popup.close();
  popup = await extension.open('popup.html');
  await expect(button()).toHaveAttribute('aria-expanded', 'false');
  await expect(titles('Hidden cars')).toHaveCount(0);

  // The count follows the chosen model.
  const model = popup.getByRole('combobox', { name: 'Model' });
  await model.selectOption({ label: 'Audi A4' });
  await expect(button()).toHaveText('1 car hidden: missing a must-have');
  await button().click();
  await expect(titles('Hidden cars')).toHaveText(['Audi A4 SALOON Car 6']);

  // With none hidden there's no button.
  await popup.evaluate((items) => chrome.storage.local.set(items), {
    models: [
      { id: 'x5', make: 'BMW', model: 'X5', mustHaves },
      { id: 'a4', make: 'Audi', model: 'A4', mustHaves: [] },
    ],
  });
  await expect(button()).toHaveCount(0);
  await expect(titles('Cars, best first')).toHaveText(['Audi A4 SALOON Car 6']);
});
