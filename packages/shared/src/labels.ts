/** The short labels that a judgement gets on a card. */
import { priceRules } from './constants.ts';
import type { Judgement, Label } from './types.ts';

/** The label for the must-haves that are missing, or else for those that aren't listed. */
function mustHaveLabel({ mustHaves }: Judgement): Label[] {
  for (const kind of ['missing', 'not-listed'] as const) {
    const [first, ...others] = mustHaves.filter(({ state }) => state === kind);
    if (first) return [{ kind, name: first.name, more: others.length }];
  }
  return [];
}

function mileageLabel({ mileage }: Judgement): Label[] {
  if (mileage.kind !== 'judged' || mileage.band === 'normal') return [];
  return [{ kind: mileage.band === 'heavy' ? 'heavy-miles' : 'high-miles' }];
}

function priceLabel({ price }: Judgement): Label[] {
  if (price.kind !== 'compared') return [];
  if (price.diff > priceRules.likeBand) return [{ kind: 'pricey' }];
  if (price.diff < -priceRules.likeBand) return [{ kind: 'good-price' }];
  return [];
}

/**
 * Up to three labels: for must-haves, miles and price, in that order. A car that isn't read and
 * has must-haves to check says so too.
 */
export function labelsFor(judgement: Judgement): Label[] {
  const labels = [
    ...mustHaveLabel(judgement),
    ...mileageLabel(judgement),
    ...priceLabel(judgement),
  ];
  const { read, mustHaves } = judgement;
  if (!read && mustHaves.length > 0) labels.push({ kind: 'unread' });
  const allListed = mustHaves.every(({ state }) => state === 'listed');
  if (read && allListed && labels.length === 0) labels.push({ kind: 'looks-good' });
  return labels;
}

const fixedWords: Record<Exclude<Label['kind'], 'missing' | 'not-listed'>, string> = {
  'heavy-miles': 'Heavy miles',
  'high-miles': 'High miles',
  pricey: 'Pricey for spec',
  'good-price': 'Good price',
  unread: 'Open to check options',
  'looks-good': 'Looks good',
};

/** The words that a label shows. */
export function labelText(label: Label): string {
  if (label.kind !== 'missing' && label.kind !== 'not-listed') return fixedWords[label.kind];
  const start = label.kind === 'missing' ? 'Missing' : 'Not listed';
  return `${start}: ${label.name}${label.more > 0 ? ` +${label.more}` : ''}`;
}
