import { describe, expect, it } from 'vitest';
import { defaultSettings } from './constants.ts';
import { ageInYears, judgeMileage, mileagePoints } from './mileage.ts';
import type { Car } from './types.ts';

type Facts = Pick<Car, 'mileage' | 'year' | 'registeredOn'>;

const today = Date.UTC(2026, 11, 31);
const daysOld = (days: number) => days / 365.25;

const car = (facts: Partial<Facts>): Facts => ({
  mileage: null,
  year: null,
  registeredOn: null,
  ...facts,
});

/** A car registered 1,461 days before today, which is 4 years to the day. */
const fourYearsOld = (mileage: number) => car({ mileage, registeredOn: '2022-12-31' });
const judged = (mileage: number) => judgeMileage(fourYearsOld(mileage), defaultSettings, today);

describe('ageInYears', () => {
  it('counts from the registration date, whatever the year says', () => {
    expect(ageInYears(car({ registeredOn: '2022-12-31', year: 2020 }), today)).toBe(4);
  });

  it('counts from 1 July of a past year without a date', () => {
    const days = (today - Date.UTC(2024, 6, 1)) / 86_400_000;
    expect(ageInYears(car({ year: 2024 }), today)).toBeCloseTo(daysOld(days), 10);
  });

  it('counts from halfway between 1 January and today for this year', () => {
    // Half a year or less is under the floor, so only the end of a leap year shows it. At 18:00
    // on 31 December 2028, 365.75 days of the year have passed.
    const now = Date.UTC(2028, 11, 31, 18);
    expect(ageInYears(car({ year: 2028 }), now)).toBeCloseTo(daysOld(365.75 / 2), 10);
  });

  it('is never under 0.5 years', () => {
    expect(ageInYears(car({ registeredOn: '2026-12-01' }), today)).toBe(0.5);
    expect(ageInYears(car({ year: 2026 }), Date.UTC(2026, 1, 1))).toBe(0.5);
    expect(ageInYears(car({ year: 2027 }), today)).toBe(0.5);
  });

  it('falls back to the year when the date cannot be read', () => {
    const facts = car({ year: 2024, registeredOn: 'soon' });
    expect(ageInYears(facts, today)).toBe(ageInYears(car({ year: 2024 }), today));
  });

  it('is null without a year or a date', () => {
    expect(ageInYears(car({}), today)).toBeNull();
  });
});

describe('judgeMileage', () => {
  it('takes nothing off up to normal', () => {
    expect(judged(40_000)).toEqual({ kind: 'judged', perYear: 10_000, band: 'normal', points: 0 });
  });

  it('is high just above normal', () => {
    expect(judged(40_004)).toEqual({
      kind: 'judged',
      perYear: 10_001,
      band: 'high',
      points: expect.closeTo(0.004, 6),
    });
  });

  it('is still high at heavy, with 20 points off', () => {
    expect(judged(60_000)).toEqual({ kind: 'judged', perYear: 15_000, band: 'high', points: 20 });
  });

  it('is heavy just above heavy', () => {
    expect(judged(60_004)).toEqual({
      kind: 'judged',
      perYear: 15_001,
      band: 'heavy',
      points: expect.closeTo(20.004, 6),
    });
  });

  it('takes 40 off at 5,000 miles a year over heavy, and never more', () => {
    expect(judged(79_996)).toMatchObject({ points: expect.closeTo(39.996, 6) });
    expect(judged(80_000)).toMatchObject({ band: 'heavy', points: 40 });
    expect(judged(200_000)).toMatchObject({ band: 'heavy', points: 40 });
  });

  it('judges by the mileage numbers passed in', () => {
    const settings = { normalMiles: 6_000, heavyMiles: 8_000 };
    expect(judgeMileage(fourYearsOld(28_000), settings, today)).toMatchObject({
      band: 'high',
      points: 10,
    });
  });

  it("agrees with the spec's worked example", () => {
    const facts = car({ mileage: 42_909, registeredOn: '2024-09-30', year: 2024 });
    expect(ageInYears(facts, today)).toBeCloseTo(2.25, 2);
    const result = judgeMileage(facts, defaultSettings, today);
    expect(result).toMatchObject({ kind: 'judged', band: 'heavy' });
    expect(result.kind === 'judged' && Math.round(result.perYear / 1000)).toBe(19);
    expect(Math.round(mileagePoints(result))).toBe(36);
  });

  it("gives 'no-mileage' and no points without a mileage", () => {
    const result = judgeMileage(car({ year: 2024 }), defaultSettings, today);
    expect(result).toEqual({ kind: 'no-mileage' });
    expect(mileagePoints(result)).toBe(0);
  });

  it("gives 'no-age' and no points without a year or a date", () => {
    const result = judgeMileage(car({ mileage: 42_909 }), defaultSettings, today);
    expect(result).toEqual({ kind: 'no-age' });
    expect(mileagePoints(result)).toBe(0);
  });

  it('names the mileage first when neither is known', () => {
    expect(judgeMileage(car({}), defaultSettings, today)).toEqual({ kind: 'no-mileage' });
  });
});
