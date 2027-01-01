import { expect, type Extension } from './factory/extension.ts';

// What the flows set up and look at in the popup, by what the user sees there.

type Page = Awaited<ReturnType<Extension['open']>>;

/**
 * Resizes the page, and waits until the page has the new size. It can get there after `setViewportSize` returns,
 * and what is measured or scrolled before then goes by the old size.
 */
export async function resize(page: Page, size: { width: number; height: number }): Promise<void> {
  await page.setViewportSize(size);
  await page.waitForFunction(
    ({ width, height }) => innerWidth === width && innerHeight === height,
    size,
  );
}

/** Opens the popup in a tab, at its size, and goes to this screen. */
export async function openPopup(extension: Extension, screen: 'Shortlist' | 'Setup') {
  const popup = await extension.open('popup.html');
  await resize(popup, { width: 760, height: 560 });
  await popup.getByRole('button', { name: screen, exact: true }).click();
  return popup;
}

/** The names of the saved models, in Setup. */
export const savedModels = (popup: Page) =>
  popup.getByRole('list', { name: 'Models', exact: true }).locator(':scope > li > button');

/** The names of the must-haves of the open model, such as `BMW X5`. */
export const mustHavesOf = (popup: Page, model: string) =>
  popup.getByRole('list', { name: `Must-haves of ${model}` }).locator(':scope > li > span');

/** Presses one of the usual must-haves of the open model, and waits until it's saved. */
export async function addMustHave(popup: Page, model: string, name: string): Promise<void> {
  const usual = popup.getByRole('group', { name: 'Usual must-haves' });
  await usual.getByRole('button', { name, exact: true }).click();
  // The button is pressed at once, and the list has it only when it's stored.
  await expect(mustHavesOf(popup, model).getByText(name, { exact: true })).toBeVisible();
}

/**
 * Follows a model in Setup, with these of the usual must-haves, as a user does. All of it is saved when this
 * returns the popup, with the model open, for the flow to look at and to close.
 */
export async function follow(
  extension: Extension,
  make: string,
  model: string,
  mustHaves: string[] = [],
): Promise<Page> {
  const popup = await openPopup(extension, 'Setup');
  const instead = popup.getByRole('button', { name: 'Type a model instead' });
  // Enabled once the models are read. The fields are open by then if no model was seen on the site.
  await expect(instead).toBeEnabled();
  if ((await instead.getAttribute('aria-expanded')) === 'false') await instead.click();
  const form = popup.getByRole('form', { name: 'Type a model' });
  await form.getByRole('textbox', { name: 'Make' }).fill(make);
  await form.getByRole('textbox', { name: 'Model' }).fill(model);
  await form.getByRole('button', { name: 'Add model' }).click();
  const name = `${make} ${model}`;
  // A saved model opens.
  await expect(popup.getByRole('button', { name, exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  for (const mustHave of mustHaves) await addMustHave(popup, name, mustHave);
  return popup;
}
