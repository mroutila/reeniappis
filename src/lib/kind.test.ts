import { describe, expect, it } from 'vitest';
import { inferKind, rangeLabel, setLabel, weightLabel } from './kind.ts';

describe('exercise kinds', () => {
  it('infers the type of older exercises', () => {
    expect(inferKind({ name: 'Plank (seconds)', increment: 0, start: 0 })).toBe('time');
    expect(inferKind({ name: 'Side plank, per side (sec)', increment: 0, start: 0 })).toBe('time');
    expect(inferKind({ name: 'Dead bug', increment: 0, start: 0 })).toBe('bodyweight');
    expect(inferKind({ name: 'Bench press', increment: 2.5, start: 40 })).toBe('weight');
    expect(inferKind({ name: 'Weighted dips', increment: 0, start: 10 })).toBe('weight');
  });

  it('labels ranges, weights and sets by type', () => {
    expect(rangeLabel({ kind: 'time', repMin: 30, repMax: 45 })).toBe('30–45 s');
    expect(rangeLabel({ kind: 'weight', repMin: 8, repMax: 8 })).toBe('8');
    expect(weightLabel(0, 'bodyweight', 'kg')).toBe('Bodyweight');
    expect(weightLabel(5, 'bodyweight', 'kg')).toBe('BW + 5 kg');
    expect(weightLabel(62.5, 'weight', 'kg')).toBe('62.5 kg');
    expect(setLabel({ weight: 60, reps: 10, done: true }, 'weight')).toBe('60×10');
    expect(setLabel({ weight: 0, reps: 10, done: true }, 'bodyweight')).toBe('10');
    expect(setLabel({ weight: 0, reps: 45, done: true }, 'time')).toBe('45 s');
    expect(setLabel({ weight: 5, reps: 30, done: true }, 'time')).toBe('+5 · 30 s');
  });
});
