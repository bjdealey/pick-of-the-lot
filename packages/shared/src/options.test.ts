import { describe, expect, it } from 'vitest';
import { differentLines, isFullSpecList, listsMustHave, normalise } from './options.ts';
import { starterWordings } from './starter-wordings.ts';
import type { MustHave } from './types.ts';

const mustHave = (...wordings: string[]): MustHave => ({ name: wordings[0] ?? '', wordings });
const numberedLines = (count: number) => Array.from({ length: count }, (_, i) => `Option ${i + 1}`);

describe('normalise', () => {
  it('lower-cases and strips accents', () => {
    expect(normalise('Crème BRÛLÉE Citroën')).toBe('creme brulee citroen');
  });

  it('turns everything but letters and digits into spaces', () => {
    expect(normalise('  Head-up display (HUD), 12.3"/LED_+  ')).toBe(
      'head up display hud 12 3 led',
    );
  });

  it('does not turn a trade mark sign into letters', () => {
    expect(normalise('Apple CarPlay™ & Sat Nav®')).toBe('apple carplay sat nav');
  });
});

describe('listsMustHave', () => {
  it('finds a wording whose words are all in one line, in any order', () => {
    const lines = ['Sunroof - electric, panoramic glass'];
    expect(listsMustHave(lines, mustHave('panoramic sunroof'))).toBe(true);
  });

  it('ignores case, accents and punctuation in the line and in the wording', () => {
    expect(listsMustHave(['HEAD-UP DISPLAY'], mustHave('Head up display'))).toBe(true);
    expect(listsMustHave(['head up display'], mustHave('Héad-Up Display'))).toBe(true);
  });

  it('finds any one of the wordings', () => {
    const lines = ['Trailer coupling, swivelling'];
    expect(listsMustHave(lines, mustHave('tow bar', 'towbar', 'trailer coupling'))).toBe(true);
  });

  it('does not match words spread over two lines', () => {
    const lines = ['Heated steering wheel', 'Leather seats'];
    expect(listsMustHave(lines, mustHave('heated seats'))).toBe(false);
  });

  it('takes a line with a line break in it as one line', () => {
    expect(listsMustHave(['Heated\nfront seats'], mustHave('heated seats'))).toBe(true);
  });

  it('matches whole words only', () => {
    expect(listsMustHave(['Preheated seats'], mustHave('heated seats'))).toBe(false);
    expect(listsMustHave(['Heated seatbelts'], mustHave('heated seats'))).toBe(false);
  });

  it('needs every word of a wording', () => {
    expect(listsMustHave(['Heated front windscreen'], mustHave('heated front seats'))).toBe(false);
  });

  it('never matches a wording without a letter or digit', () => {
    expect(listsMustHave(['Heated seats'], mustHave('', ' - '))).toBe(false);
  });

  it('finds nothing in no lines', () => {
    expect(listsMustHave([], mustHave('heated seats'))).toBe(false);
  });
});

describe('differentLines', () => {
  it('counts lines that are equal after normalising once, keeping the first, trimmed', () => {
    const lines = [' Head-up display ', 'HEAD UP DISPLAY', 'head  up   display.', 'Tow bar'];
    expect(differentLines(lines)).toEqual(['Head-up display', 'Tow bar']);
  });

  it('drops a line without a letter or digit', () => {
    expect(differentLines(['', '   ', '---', 'Tow bar'])).toEqual(['Tow bar']);
  });
});

describe('isFullSpecList', () => {
  it('is true from 15 different lines', () => {
    expect(isFullSpecList(numberedLines(15))).toBe(true);
  });

  it('is false with 14', () => {
    expect(isFullSpecList(numberedLines(14))).toBe(false);
  });

  it('counts equal lines once', () => {
    expect(isFullSpecList([...numberedLines(14), 'OPTION 1', 'option-2'])).toBe(false);
  });
});

describe('starterWordings', () => {
  it.each([
    [
      'Panoramic roof',
      ['panoramic roof', 'panoramic sunroof', 'panoramic glass roof', 'panoramic glass sunroof'],
    ],
    ['Heated seats', ['heated seats', 'seat heating', 'heated front seats']],
    ['360 camera', ['360 camera', '360 degree camera', 'surround view']],
    ['Head-up display', ['head up display']],
    ['Adaptive cruise', ['adaptive cruise control', 'active cruise control', 'distronic']],
    ['Apple CarPlay', ['apple carplay']],
    [
      'Electric tailgate',
      ['electric tailgate', 'powered tailgate', 'power tailgate', 'easy pack tailgate'],
    ],
    ['Keyless entry', ['keyless entry', 'keyless go', 'comfort access']],
    ['Tow bar', ['tow bar', 'towbar', 'trailer coupling']],
  ])('gives the wordings listed for %s', (name, wordings) => {
    expect(starterWordings(name)).toEqual(wordings);
  });

  it('looks the name up ignoring case', () => {
    expect(starterWordings('APPLE carplay')).toEqual(['apple carplay']);
    expect(starterWordings('head-up DISPLAY')).toEqual(['head up display']);
  });

  it('gives null for any other name', () => {
    expect(starterWordings('Massage seats')).toBeNull();
    expect(starterWordings('toString')).toBeNull();
    expect(starterWordings('')).toBeNull();
  });

  it('gives a copy, so that changing it changes nothing here', () => {
    starterWordings('Apple CarPlay')?.push('android auto');
    expect(starterWordings('Apple CarPlay')).toEqual(['apple carplay']);
  });
});
