/** The numbers that the spec judges cars by. Those for price are our estimates, not market data. */
import type { Settings } from './types.ts';

/** The mileage numbers until the user changes them in Settings. */
export const defaultSettings: Readonly<Settings> = { normalMiles: 10_000, heavyMiles: 15_000 };

export const mileageRules = {
  minAgeYears: 0.5,
  pointsAtHeavy: 20,
  pointsPer1000OverHeavy: 4,
  maxPoints: 40,
} as const;

export const priceRules = {
  seenWithinDays: 30,
  minSimilar: 5,
  dropPer1000Miles: 0.005,
  keptPerYear: 0.92,
  minFactor: 0.5,
  maxFactor: 1.5,
  allowancePerOptionLine: 0.005,
  maxAllowance: 0.05,
  /** How many of the similar cars need a full spec list before there's an allowance. */
  minSimilarForAllowance: 5,
  /** A price this far either side of the expected one is pricey, or good. */
  likeBand: 0.05,
  pointsPerDiffAbove: 200,
  pointsPerDiffBelow: 100,
  maxDeduction: 40,
  maxBonus: 10,
  poundsRoundedTo: 100,
} as const;

export const scoreRules = {
  start: 90,
  min: 0,
  max: 100,
  pointsPerUnjudged: 5,
  maxUnjudgedPoints: 15,
  /** From these scores, as shown, the tone is good, or caution. Under both it's bad. */
  goodFrom: 80,
  cautionFrom: 60,
} as const;

/** How many different option lines make a list full enough to tell what's missing. */
export const fullSpecLines = 15;

/** The most option lines stored for a car, and characters of each, so that one odd page can't fill the storage. */
export const optionLimits = { lines: 300, length: 300 } as const;

/** The most models the user can follow, must-haves a model can have, and wordings a must-have can have. */
export const modelLimits = { models: 10, mustHaves: 20, wordings: 10 } as const;
