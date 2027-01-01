import { find, say, send } from './page.ts';
import type { Drafts } from './popup-view.ts';
import { isMiles, readSettings } from './stored.ts';

/** Why this number of miles can't be saved, or nothing when it can. */
function whyNot(miles: number): string {
  if (!Number.isInteger(miles)) return 'Enter a whole number.';
  return isMiles(miles) ? '' : 'Enter a number from 1,000 to 50,000.';
}

/** For the settings page, which keeps nothing of what is typed. */
const noDrafts: Drafts = {
  names: () => [],
  get: () => undefined,
  keep: () => {},
  drop: () => {},
};

/** Fills the mileage form in, and saves what is submitted. In the popup, what isn't saved is kept as drafts. */
export async function setUp(page: Document, drafts: Drafts = noDrafts): Promise<void> {
  const form = find<HTMLFormElement>(page, '#mileage');
  const normal = find<HTMLInputElement>(page, '#normal-miles');
  const heavy = find<HTMLInputElement>(page, '#heavy-miles');
  const button = find<HTMLButtonElement>(page, '#mileage button');
  const status = find(page, '#mileage [role="status"]');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    status.textContent = '';
    const normalMiles = normal.valueAsNumber;
    const heavyMiles = heavy.valueAsNumber;
    let normalWhy = whyNot(normalMiles);
    let heavyWhy = whyNot(heavyMiles);
    if (!normalWhy && !heavyWhy && normalMiles >= heavyMiles) {
      normalWhy = 'Normal miles must be below heavy miles.';
      heavyWhy = 'Heavy miles must be above normal miles.';
    }
    say(normal, normalWhy);
    say(heavy, heavyWhy);
    if (normalWhy || heavyWhy) {
      (normalWhy ? normal : heavy).focus();
      status.textContent = 'Not saved.';
      return;
    }
    const sent = [normal, heavy].map((field) => ({ field, text: field.value }));
    const saved = await send({ type: 'save-settings', settings: { normalMiles, heavyMiles } });
    if (saved) {
      // What was typed since then isn't saved.
      for (const { field, text } of sent) if (field.value === text) drafts.drop(field.id);
    }
    status.textContent = saved ? 'Saved.' : "Couldn't save. Nothing was changed.";
  });
  // "Saved." is no longer true of what is being typed.
  form.addEventListener('input', () => {
    status.textContent = '';
  });
  for (const field of [normal, heavy]) {
    field.addEventListener('input', () => drafts.keep(field.id, field.value));
  }

  try {
    const { normalMiles, heavyMiles } = await readSettings();
    normal.value = drafts.get(normal.id) ?? String(normalMiles);
    heavy.value = drafts.get(heavy.id) ?? String(heavyMiles);
  } catch {
    // A popup can't be reloaded, only closed and opened.
    status.textContent = "Your settings couldn't be read. Close this and open it again.";
    return;
  }
  normal.disabled = false;
  heavy.disabled = false;
  button.disabled = false;
}
