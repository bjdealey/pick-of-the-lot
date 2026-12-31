import type { Answer, Settings } from '@pick-of-the-lot/shared';
import { isMiles, readSettings } from './stored.ts';

/** Why this number of miles can't be saved, or nothing when it can. */
function whyNot(miles: number): string {
  if (!Number.isInteger(miles)) return 'Enter a whole number.';
  return isMiles(miles) ? '' : 'Enter a number from 1,000 to 50,000.';
}

/** Asks the worker to save them, and says whether it did. */
async function save(settings: Settings): Promise<boolean> {
  try {
    const answer: Answer<null> | undefined = await chrome.runtime.sendMessage({
      type: 'save-settings',
      settings,
    });
    return answer?.ok === true;
  } catch {
    return false;
  }
}

function find<Found extends Element>(page: Document, selector: string): Found {
  const found = page.querySelector<Found>(selector);
  if (!found) throw new Error(`settings.html has no ${selector}`);
  return found;
}

/** Fills the settings page in, and saves what is submitted. */
export async function setUp(page: Document): Promise<void> {
  const form = find<HTMLFormElement>(page, '#mileage');
  const normal = find<HTMLInputElement>(page, '#normal-miles');
  const heavy = find<HTMLInputElement>(page, '#heavy-miles');
  const button = find<HTMLButtonElement>(page, '#mileage button');
  const status = find(page, '#status');

  /** Puts the reason under its field, or takes it away. */
  const say = (field: HTMLInputElement, why: string) => {
    field.setAttribute('aria-invalid', String(why !== ''));
    find(page, `#${field.id}-why`).textContent = why;
  };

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
    status.textContent = (await save({ normalMiles, heavyMiles }))
      ? 'Saved.'
      : "Couldn't save. Nothing was changed.";
  });
  // "Saved." is no longer true of what is being typed.
  form.addEventListener('input', () => {
    status.textContent = '';
  });

  try {
    const { normalMiles, heavyMiles } = await readSettings();
    normal.value = String(normalMiles);
    heavy.value = String(heavyMiles);
  } catch {
    normal.disabled = true;
    heavy.disabled = true;
    status.textContent = "Your settings couldn't be read. Reload this page to try again.";
    return;
  }
  button.disabled = false;
}
