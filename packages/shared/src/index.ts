/** Code shared by the apps in this repo. */
export const productName = 'Pick of the Lot';

/** Turns a display name into a URL-safe slug. */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export * from './car-page.ts';
export * from './compare.ts';
export * from './constants.ts';
export * from './judge.ts';
export * from './labels.ts';
export * from './limits.ts';
export * from './merge.ts';
export * from './mileage.ts';
export * from './models.ts';
export * from './options.ts';
export * from './order.ts';
export * from './price.ts';
export * from './reasons.ts';
export * from './starter-wordings.ts';
export * from './types.ts';
