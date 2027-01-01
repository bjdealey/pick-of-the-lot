// @vitest-environment jsdom
import { expect, test } from 'vitest';
import type { Tone } from '@pick-of-the-lot/shared';
import { colours, font, labelStyles, scoreLabel, shapes, toneColours, toneLabel } from './looks.ts';

const tones: Tone[] = ['good', 'caution', 'bad', 'neutral'];
const markOf = (label: Element) => label.querySelector('svg');

test('has the light colours of "How it looks"', () => {
  expect(colours).toEqual({
    header: '#001a33',
    page: '#ffffff',
    surface: '#f2f5f8',
    ink: '#000d19',
    muted: '#4a5a6a',
    line: '#bfccd9',
    control: '#6b7b8c',
    action: '#006b99',
    link: '#006b99',
  });
  expect(toneColours).toEqual({
    good: { fill: '#e3f5ea', ink: '#0b5a2f' },
    caution: { fill: '#fff2d6', ink: '#7a4a00' },
    bad: { fill: '#fde7e7', ink: '#9c1c1c' },
    neutral: { fill: '#e9eef3', ink: '#33414f' },
  });
});

test('has the shapes of "How it looks", and a font that needs nothing fetched', () => {
  expect(shapes).toEqual({ corner: '4px', round: '999px', line: '1px', step: 4 });
  expect(font).toBe('Arial, sans-serif');
});

test.each(tones)('makes a %s label with its words, as text', (tone) => {
  const label = toneLabel(document, '<b>Made up</b>', tone);
  expect(label.localName).toBe('li');
  expect(label.textContent).toBe('<b>Made up</b>');
  expect(label.querySelector('b')).toBeNull();
  expect(label.dataset.tone).toBe(tone);
});

test.each<Tone>(['good', 'caution', 'bad'])(
  'draws a mark before the words of a %s label, hidden from a screen reader',
  (tone) => {
    const label = toneLabel(document, 'Made up', tone);
    const mark = markOf(label)!;
    expect(mark.namespaceURI).toBe('http://www.w3.org/2000/svg');
    expect(label.firstChild).toBe(mark);
    expect(mark.getAttribute('aria-hidden')).toBe('true');
    // Drawn, not typed, and in the ink of the words.
    expect(mark.textContent).toBe('');
    expect(mark.getAttribute('stroke')).toBe('currentColor');
    expect(mark.querySelector('path')?.getAttribute('d')).toBeTruthy();
  },
);

test('gives each tone with a mark a mark of its own, and neutral none', () => {
  const drawn = (tone: Tone) =>
    markOf(toneLabel(document, 'Made up', tone))
      ?.querySelector('path')
      ?.getAttribute('d');
  expect(new Set([drawn('good'), drawn('caution'), drawn('bad')]).size).toBe(3);
  expect(markOf(toneLabel(document, 'Made up', 'neutral'))).toBeNull();
});

test('says what a score is out of to a screen reader only', () => {
  const label = scoreLabel(document, 92, 'good');
  expect(label.dataset.tone).toBe('good');
  expect(label.textContent).toBe('Score 92 out of 100');
  const heard = label.querySelector('.heard')!;
  expect(heard.textContent).toBe(' out of 100');
  expect(heard.getAttribute('aria-hidden')).toBeNull();
  expect(labelStyles).toMatch(/\.heard \{[^}]*position: absolute;[^}]*clip-path: inset\(50%\);/);
});

test.each(tones)('styles a %s label with its fill and ink', (tone) => {
  const { fill, ink } = toneColours[tone];
  expect(labelStyles).toContain(`[data-tone='${tone}'] { background: ${fill}; color: ${ink}; }`);
});

test('has styles that name nothing to load, and no look for dark', () => {
  expect(labelStyles).not.toMatch(/url\(|@import|@font-face|\bInter\b|prefers-color-scheme/);
});
