import { describe, expect, it } from 'vitest';
import { matchModel } from './models.ts';
import type { SavedModel } from './types.ts';

const saved = (make: string, model: string): SavedModel => ({
  id: `${make} ${model}`,
  make,
  model,
  mustHaves: [],
});
const bmw = (model: string) => ({ make: 'BMW', model });

describe('matchModel', () => {
  it('finds the saved model with the same make and model', () => {
    const x5 = saved('BMW', 'X5');
    expect(matchModel(bmw('X5'), [saved('BMW', 'X3'), x5])).toBe(x5);
  });

  it('ignores case in the make and the model, on both sides', () => {
    const typed = saved('bmw', 'x5 Estate');
    expect(matchModel(bmw('X5 ESTATE'), [typed])).toBe(typed);
    const upper = saved('BMW', 'X5 ESTATE');
    expect(matchModel({ make: 'Bmw', model: 'x5 estate' }, [upper])).toBe(upper);
  });

  it('matches a model that starts with the saved words, and not one that only starts alike', () => {
    const x5 = saved('BMW', 'X5');
    expect(matchModel(bmw('X5 ESTATE'), [x5])).toBe(x5);
    expect(matchModel(bmw('X50'), [x5])).toBeNull();
    expect(matchModel(bmw('X50 ESTATE'), [x5])).toBeNull();
  });

  it('needs all of the saved words, from the start of the model', () => {
    expect(matchModel(bmw('X5'), [saved('BMW', 'X5 ESTATE')])).toBeNull();
    expect(matchModel(bmw('3 SERIES'), [saved('BMW', 'SERIES')])).toBeNull();
    expect(matchModel(bmw('X5 ESTATE'), [saved('BMW', 'X5 EST')])).toBeNull();
  });

  it('is not put off by spaces around or between the words', () => {
    const typed = saved(' BMW ', '  3   series ');
    expect(matchModel(bmw('3 SERIES SALOON'), [typed])).toBe(typed);
  });

  it('gives the longest of the saved models that match, whatever their order', () => {
    const short = saved('BMW', '3 SERIES');
    const long = saved('BMW', '3 SERIES TOURING');
    const car = bmw('3 SERIES TOURING SPECIAL EDITION');
    expect(matchModel(car, [short, long])).toBe(long);
    expect(matchModel(car, [long, short])).toBe(long);
  });

  it('gives null for an empty list', () => {
    expect(matchModel(bmw('X5'), [])).toBeNull();
  });

  it('gives null when the make differs', () => {
    expect(matchModel({ make: 'AUDI', model: 'X5' }, [saved('BMW', 'X5')])).toBeNull();
    expect(matchModel({ make: 'MINI COOPER', model: 'X5' }, [saved('MINI', 'X5')])).toBeNull();
  });
});
