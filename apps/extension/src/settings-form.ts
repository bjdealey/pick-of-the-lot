import { fieldsOf } from './stored.ts';

// The template's box. It goes, with its stored setting, when the mileage numbers get their fields (#5).
async function readShowTitle(): Promise<boolean> {
  const { settings } = await chrome.storage.local.get('settings');
  const { showTitle } = fieldsOf(settings);
  return typeof showTitle === 'boolean' ? showTitle : true;
}

async function saveShowTitle(showTitle: boolean): Promise<void> {
  const { settings } = await chrome.storage.local.get('settings');
  await chrome.storage.local.set({ settings: { ...fieldsOf(settings), showTitle } });
}

/** Fills the settings page in, and saves each change. */
export async function setUp(page: Document): Promise<void> {
  const box = page.querySelector<HTMLInputElement>('#show-title');
  const status = page.querySelector('#status');
  if (!box || !status) throw new Error('settings.html has no #show-title or no #status');

  try {
    box.checked = await readShowTitle();
  } catch {
    box.disabled = true;
    status.textContent = "Your settings couldn't be read. Reload this page to try again.";
    return;
  }
  box.addEventListener('change', async () => {
    const showTitle = box.checked;
    status.textContent = '';
    try {
      await saveShowTitle(showTitle);
      status.textContent = 'Saved.';
    } catch {
      // Nothing reports errors for the user, so the page says it.
      box.checked = !showTitle;
      status.textContent = "That couldn't be saved. Try again.";
    }
  });
}
