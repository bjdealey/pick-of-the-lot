import { modelLimits, type MustHave, type SavedModel } from '@pick-of-the-lot/shared';
import type { Handlers } from './router.ts';
import { fieldsOf, isText, isWording, removeModel, saveModel } from './stored.ts';

type Refusal = 'invalid' | 'limit';

/** The must-have that was sent, trimmed, or why it isn't taken. */
function checkMustHave(sent: unknown): MustHave | Refusal {
  const { name, wordings } = fieldsOf(sent);
  if (!Array.isArray(wordings)) return 'invalid';
  if (wordings.length > modelLimits.wordings) return 'limit';
  if (typeof name !== 'string' || !wordings.every(isWording)) return 'invalid';
  const trimmed = wordings.map((wording) => wording.trim());
  // The name is the first wording, so there's at least one.
  const [first] = trimmed;
  return first !== undefined && first === name.trim()
    ? { name: first, wordings: trimmed }
    : 'invalid';
}

/** The model that was sent, trimmed and with only what a model has, or why it isn't taken. */
function checkModel(sent: unknown): SavedModel | Refusal {
  const { id, make, model, mustHaves } = fieldsOf(sent);
  if (!isText(id) || !isText(make) || !isText(model) || !Array.isArray(mustHaves)) return 'invalid';
  if (mustHaves.length > modelLimits.mustHaves) return 'limit';
  const checked: MustHave[] = [];
  for (const one of mustHaves) {
    const mustHave = checkMustHave(one);
    if (typeof mustHave === 'string') return mustHave;
    checked.push(mustHave);
  }
  return { id, make: make.trim(), model: model.trim(), mustHaves: checked };
}

export const modelHandlers: Handlers = {
  'save-model': {
    from: 'page',
    async handle(message) {
      const model = checkModel(message.model);
      if (typeof model === 'string') return { ok: false, error: model };
      return (await saveModel(model)) ? { ok: true, value: null } : { ok: false, error: 'limit' };
    },
  },
  'remove-model': {
    from: 'page',
    async handle({ id }) {
      if (!isText(id)) return { ok: false, error: 'invalid' };
      await removeModel(id);
      return { ok: true, value: null };
    },
  },
};
