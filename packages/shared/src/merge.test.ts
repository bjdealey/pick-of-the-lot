import { describe, expect, it } from 'vitest';
import { mergeCar } from './merge.ts';
import type { Car, SeenCar } from './types.ts';

const id = '3f2b8c1e-9a4d-4e6f-8b21-5c7d9e0a1b2c';
const before = 1_000_000;
const now = 2_000_000;

const stored: Car = {
  id,
  make: 'Mapleford',
  model: 'Estate',
  variant: '2.0 S Exclusive 5dr Auto',
  year: 2025,
  mileage: 12_000,
  price: 30_000,
  priceExcludesVat: true,
  registeredOn: '2025-03-14',
  dealer: 'Mapleford Leicester',
  exDemo: true,
  reserved: true,
  options: ['Panoramic roof', 'Heated seats'],
  firstSeenAt: before,
  lastSeenAt: before,
  readAt: before,
  goneAt: null,
  removedByUser: false,
};

/** What a card says, at the least. */
const card: SeenCar = { id, make: 'Mapleford', model: 'Estate', price: 29_000 };

/** What a good read of a car page says. */
const page: SeenCar = { ...card, options: ['Tow bar'] };

describe('mergeCar with a new car', () => {
  it('takes what a card says, and leaves the rest unknown', () => {
    expect(mergeCar(undefined, card, now)).toEqual({
      id,
      make: 'Mapleford',
      model: 'Estate',
      variant: '',
      year: null,
      mileage: null,
      price: 29_000,
      priceExcludesVat: false,
      registeredOn: null,
      dealer: '',
      exDemo: false,
      reserved: false,
      options: null,
      firstSeenAt: now,
      lastSeenAt: now,
      readAt: null,
      goneAt: null,
      removedByUser: false,
    });
  });

  it('marks it as read when it comes with options', () => {
    const car = mergeCar(undefined, page, now);
    expect(car.options).toEqual(['Tow bar']);
    expect(car.readAt).toBe(now);
  });
});

describe('mergeCar with a stored car', () => {
  it('keeps each field that the page leaves out', () => {
    expect(mergeCar(stored, card, now)).toEqual({ ...stored, price: 29_000, lastSeenAt: now });
  });

  it('keeps a stored field that the page has as undefined', () => {
    const seen = { ...card, registeredOn: undefined, options: undefined };
    expect(mergeCar(stored, seen, now)).toEqual({ ...stored, price: 29_000, lastSeenAt: now });
  });

  it('takes each field that the page has, also when it is false, zero or empty', () => {
    const seen: SeenCar = {
      id,
      make: 'Mapleford',
      model: 'Estate Tourer',
      price: 28_000,
      variant: '',
      year: 2024,
      mileage: 0,
      priceExcludesVat: false,
      registeredOn: '2024-09-30',
      dealer: 'Mapleford Derby',
      exDemo: false,
      reserved: false,
      options: [],
    };
    expect(mergeCar(stored, seen, now)).toEqual({
      ...stored,
      ...seen,
      lastSeenAt: now,
      readAt: now,
    });
  });

  it('keeps when it was first seen, and moves when it was last seen', () => {
    const car = mergeCar(stored, card, now);
    expect(car.firstSeenAt).toBe(before);
    expect(car.lastSeenAt).toBe(now);
  });

  it('keeps that the user removed it', () => {
    const removed = { ...stored, removedByUser: true };
    expect(mergeCar(removed, card, now).removedByUser).toBe(true);
    expect(mergeCar(removed, page, now).removedByUser).toBe(true);
  });

  it('keeps the fields that a later version added', () => {
    const later = { ...stored, note: 'from a later version' };
    expect(mergeCar(later, card, now)).toHaveProperty('note', 'from a later version');
  });

  it('does not change the car it was given', () => {
    const given = { ...stored, goneAt: before };
    mergeCar(given, page, now);
    expect(given).toEqual({ ...stored, goneAt: before });
  });
});

describe('mergeCar with a gone car', () => {
  const gone = { ...stored, goneAt: before };

  it('is not brought back by a card', () => {
    const car = mergeCar(gone, card, now);
    expect(car.goneAt).toBe(before);
    expect(car.lastSeenAt).toBe(now);
  });

  it('is brought back by a good read of its car page', () => {
    const car = mergeCar(gone, page, now);
    expect(car.goneAt).toBeNull();
    expect(car.readAt).toBe(now);
  });
});
