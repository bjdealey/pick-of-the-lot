/** What a judgement says: the short labels that it gets on a card, and its verdicts. */
import { priceRules, scoreRules } from './constants.ts';
import type { Judgement, Label, Tone, Verdict, Verdicts } from './types.ts';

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

/** The score as it's shown, or null for a car that lacks a must-have, which has none. */
function shownScore({ mustHaves, score }: Judgement): number | null {
  return mustHaves.some(({ state }) => state === 'missing') ? null : Math.round(score);
}

/**
 * The score first, if the car has one. Then up to three labels: for must-haves, miles and price, in
 * that order. A car that isn't read and has must-haves to check says so too.
 */
export function labelsFor(judgement: Judgement): Label[] {
  const labels: Label[] = [
    ...mustHaveLabel(judgement),
    ...mileageLabel(judgement),
    ...priceLabel(judgement),
  ];
  const { read, mustHaves } = judgement;
  if (!read && mustHaves.length > 0) labels.push({ kind: 'unread' });
  const allListed = mustHaves.every(({ state }) => state === 'listed');
  if (read && allListed && labels.length === 0) labels.push({ kind: 'looks-good' });
  const score = shownScore(judgement);
  return score === null ? labels : [{ kind: 'score', score }, ...labels];
}

const fixedWords: Record<Exclude<Label['kind'], 'score' | 'missing' | 'not-listed'>, string> = {
  'heavy-miles': 'Heavy miles',
  'high-miles': 'High miles',
  pricey: 'Pricey for spec',
  'good-price': 'Good price',
  unread: 'Open to check options',
  'looks-good': 'Looks good',
};

/** The words that a label shows. */
export function labelText(label: Label): string {
  if (label.kind === 'score') return `Score ${label.score}`;
  if (label.kind !== 'missing' && label.kind !== 'not-listed') return fixedWords[label.kind];
  const start = label.kind === 'missing' ? 'Missing' : 'Not listed';
  return `${start}: ${label.name}${label.more > 0 ? ` +${label.more}` : ''}`;
}

const tones: Record<Exclude<Label['kind'], 'score'>, Tone> = {
  missing: 'bad',
  'not-listed': 'caution',
  'heavy-miles': 'bad',
  'high-miles': 'caution',
  pricey: 'bad',
  'good-price': 'good',
  unread: 'caution',
  'looks-good': 'good',
};

/** The tone of a score as it's shown, so already rounded. */
function scoreTone(shown: number): Tone {
  if (shown >= scoreRules.goodFrom) return 'good';
  return shown >= scoreRules.cautionFrom ? 'caution' : 'bad';
}

/** The tone that a label's look has. */
export function toneOf(label: Label): Tone {
  return label.kind === 'score' ? scoreTone(label.score) : tones[label.kind];
}

const asVerdict = (label: Label): Verdict => ({ words: labelText(label), tone: toneOf(label) });

const neutral = (words: string): Verdict => ({ words, tone: 'neutral' });

function priceVerdict(judgement: Judgement): Verdict {
  const [label] = priceLabel(judgement);
  if (label) return asVerdict(label);
  return neutral(judgement.price.kind === 'compared' ? 'Fair price' : 'Not compared');
}

function mileageVerdict(judgement: Judgement): Verdict {
  const [label] = mileageLabel(judgement);
  if (label) return asVerdict(label);
  if (judgement.mileage.kind !== 'judged') return neutral('Not judged');
  return { words: 'Normal miles', tone: 'good' };
}

function mustHavesVerdict(judgement: Judgement): Verdict {
  const { read, mustHaves } = judgement;
  if (mustHaves.length === 0) return neutral('None set');
  const [label] = mustHaveLabel(judgement);
  if (label?.kind === 'missing') return asVerdict(label);
  if (!read) return { words: 'Options not read', tone: 'caution' };
  if (label) return asVerdict(label);
  const words = mustHaves.length === 1 ? 'Listed' : `All ${mustHaves.length} listed`;
  return { words, tone: 'good' };
}

/** The score, price, mileage and must-have verdicts, each in words and with a tone. */
export function verdictsFor(judgement: Judgement): Verdicts {
  const shown = shownScore(judgement);
  return {
    score: shown === null ? null : { shown, tone: scoreTone(shown) },
    price: priceVerdict(judgement),
    mileage: mileageVerdict(judgement),
    mustHaves: mustHavesVerdict(judgement),
  };
}
