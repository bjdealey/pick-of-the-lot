import type { MustHave } from './types.ts';

/** The wordings that the spec fills in for common must-haves. */
const starters: readonly MustHave[] = [
  {
    name: 'Panoramic roof',
    wordings: [
      'panoramic roof',
      'panoramic sunroof',
      'panoramic glass roof',
      'panoramic glass sunroof',
    ],
  },
  { name: 'Heated seats', wordings: ['heated seats', 'seat heating', 'heated front seats'] },
  { name: '360 camera', wordings: ['360 camera', '360 degree camera', 'surround view'] },
  { name: 'Head-up display', wordings: ['head up display'] },
  {
    name: 'Adaptive cruise',
    wordings: ['adaptive cruise control', 'active cruise control', 'distronic'],
  },
  { name: 'Apple CarPlay', wordings: ['apple carplay'] },
  {
    name: 'Electric tailgate',
    wordings: ['electric tailgate', 'powered tailgate', 'power tailgate', 'easy pack tailgate'],
  },
  { name: 'Keyless entry', wordings: ['keyless entry', 'keyless go', 'comfort access'] },
  { name: 'Tow bar', wordings: ['tow bar', 'towbar', 'trailer coupling'] },
];

export const starterNames: readonly string[] = starters.map(({ name }) => name);

/** A new copy of the wordings for a starter must-have, looked up ignoring case, or null. */
export function starterWordings(name: string): string[] | null {
  const wanted = name.toLowerCase();
  const starter = starters.find((one) => one.name.toLowerCase() === wanted);
  return starter ? [...starter.wordings] : null;
}
