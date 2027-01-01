import { labelText, type Tone } from '@pick-of-the-lot/shared';

// The look of what is added to Sytner's pages, from "How it looks" in the spec. Those pages are always light, so
// there are only the light colours here. popup.css styles the popup, which takes only the marks of the tones from
// here. Nothing here is loaded from an address.

export const colours = {
  header: '#001a33',
  page: '#ffffff',
  surface: '#f2f5f8',
  ink: '#000d19',
  muted: '#4a5a6a',
  line: '#bfccd9',
  control: '#6b7b8c',
  action: '#006b99',
  link: '#006b99',
} as const;

export const toneColours: Record<Tone, { fill: string; ink: string }> = {
  good: { fill: '#e3f5ea', ink: '#0b5a2f' },
  caution: { fill: '#fff2d6', ink: '#7a4a00' },
  bad: { fill: '#fde7e7', ink: '#9c1c1c' },
  neutral: { fill: '#e9eef3', ink: '#33414f' },
};

/** Corners, the full rounding of a score or a verdict, the width of a line and the step of each space. */
export const shapes = { corner: '4px', round: '999px', line: '1px', step: 4 } as const;

/** Not Inter: Sytner's pages have a font of their own with that name, which asking for it could make them fetch. */
export const font = 'Arial, sans-serif';

/** The marks, drawn in a square of 12. A neutral label has none. */
const marks: Record<Tone, string | null> = {
  good: 'M2 6.5 4.75 9 10 3.5',
  caution: 'M6 2v5M6 9.5v.5',
  bad: 'M3 3l6 6M9 3 3 9',
  neutral: null,
};

const { round, step } = shapes;

const toneRules = Object.entries(toneColours).map(
  ([tone, { fill, ink }]) => `[data-tone='${tone}'] { background: ${fill}; color: ${ink}; }`,
);

/** The styles of the labels that `toneLabel` and `scoreLabel` make, for the shadow root that they are in. */
export const labelStyles = `
  [data-tone] {
    display: inline-flex; align-items: center; gap: ${step}px; padding: ${step}px ${2 * step}px;
    border-radius: ${round}; font-weight: 700; overflow-wrap: anywhere;
  }
  [data-tone] svg { flex: none; width: 12px; height: 12px; }
  .heard { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  ${toneRules.join('\n  ')}
`;

/** The mark of a tone, which says nothing that the words don't, so a screen reader passes over it. */
function markOf(page: Document, drawn: string): SVGSVGElement {
  const namespace = 'http://www.w3.org/2000/svg';
  const mark = page.createElementNS(namespace, 'svg');
  const attributes = {
    viewBox: '0 0 12 12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  };
  for (const [name, value] of Object.entries(attributes)) mark.setAttribute(name, value);
  const line = page.createElementNS(namespace, 'path');
  line.setAttribute('d', drawn);
  mark.append(line);
  return mark;
}

/** Gives the element the look of this tone, and puts these in it after the tone's mark. Text is put in as text. */
export function giveTone(element: HTMLElement, tone: Tone, ...content: (Node | string)[]): void {
  element.dataset.tone = tone;
  const drawn = marks[tone];
  if (drawn) element.append(markOf(element.ownerDocument, drawn));
  element.append(...content);
}

/** A list item with these words in the look of this tone, its mark before them. */
export function toneLabel(page: Document, words: string, tone: Tone): HTMLLIElement {
  const label = page.createElement('li');
  giveTone(label, tone, words);
  return label;
}

/** A score in the look of its tone. It also says what it's out of, to a screen reader only. */
export function scoreLabel(page: Document, score: number, tone: Tone): HTMLLIElement {
  const label = toneLabel(page, labelText({ kind: 'score', score }), tone);
  const heard = page.createElement('span');
  heard.className = 'heard';
  heard.textContent = ' out of 100';
  label.append(heard);
  return label;
}
