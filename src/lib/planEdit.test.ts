import { describe, expect, it } from 'vitest';
import {
  addExercise, addWorkout, blankExercise, knownExercises, linkFreshExercises, move, moveExercise,
  moveWorkout, newPlan, removeExercise, renameExercise, updateExercise, validatePlan,
} from './planEdit.ts';
import type { Plan, Session } from './types.ts';

const plan = (): Plan => ({
  id: 'p', name: 'Test', unit: 'kg', importedAt: '2026-12-01T00:00:00.000Z',
  workouts: [
    { id: 'wa', name: 'Day A', exercises: [
      { id: 'bench', name: 'Bench press', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 },
      { id: 'leg', name: 'Leg press', sets: 3, repMin: 10, repMax: 12, increment: 5, start: 80 },
    ] },
    { id: 'wb', name: 'Day B', exercises: [{ id: 'leg', name: 'Leg press', sets: 3, repMin: 10, repMax: 12, increment: 5, start: 80 }] },
  ],
});

describe('plan editing', () => {
  it('moves items and ignores moves past the ends', () => {
    expect(move([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(move([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveWorkout(plan(), 'wb', -1).workouts.map((w) => w.id)).toEqual(['wb', 'wa']);
    expect(moveExercise(plan(), 'wa', 1, -1).workouts[0].exercises.map((x) => x.id)).toEqual(['leg', 'bench']);
  });

  it('adds workouts with the next free letter', () => {
    const { plan: p } = addWorkout(plan());
    expect(p.workouts.at(-1)?.name).toBe('Day C');
  });

  it('adds, updates and removes exercises without touching the original', () => {
    const base = plan();
    const { plan: p, index } = addExercise(base, 'wb');
    expect(index).toBe(1);
    const q = updateExercise(p, 'wb', 1, { sets: 4, repMax: 12 });
    expect(q.workouts[1].exercises[1].sets).toBe(4);
    expect(removeExercise(q, 'wb', 0).workouts[1].exercises).toHaveLength(1);
    expect(base.workouts[1].exercises).toHaveLength(1);
  });

  it('renaming an existing exercise renames it in every workout and keeps the id', () => {
    const p = renameExercise(plan(), 'wa', 1, 'Leg press machine', true);
    expect(p.workouts[1].exercises[0].name).toBe('Leg press machine');
    expect(p.workouts[1].exercises[0].id).toBe('leg');
  });

  it('a new exercise named like an existing one joins its history', () => {
    const ex = blankExercise();
    const { plan: p0 } = addExercise(plan(), 'wb', ex);
    const p1 = renameExercise(p0, 'wb', 1, 'bench press', false);
    const linked = linkFreshExercises(p1, new Set([ex.id]), new Map());
    expect(linked.workouts[1].exercises[1].id).toBe('bench');

    const fromHistory = linkFreshExercises(
      renameExercise(p0, 'wb', 1, 'Dips', false),
      new Set([ex.id]),
      new Map([['dips', { id: 'dips-id', name: 'Dips' }]]),
    );
    expect(fromHistory.workouts[1].exercises[1].id).toBe('dips-id');
  });
});

describe('knownExercises', () => {
  it('collects names from history and the plan, plan names winning', () => {
    const sessions: Session[] = [{
      id: 's', date: '2026-12-02T10:00:00.000Z', workoutName: 'Day A', status: 'done',
      entries: [{ exerciseId: 'dips-id', exercise: 'Dips', sets: [] }, { exerciseId: 'bench', exercise: 'Bench', sets: [] }],
    }];
    const k = knownExercises(plan(), sessions);
    expect(k.get('dips')?.id).toBe('dips-id');
    expect(k.get('bench press')?.id).toBe('bench');
  });
});

describe('validatePlan', () => {
  it('accepts a valid plan', () => {
    expect(validatePlan(plan())).toEqual([]);
  });

  it('explains what is missing in plain language', () => {
    const p = newPlan('kg');
    expect(validatePlan(p)).toContain('Day A: add at least one exercise.');
    const { plan: q } = addExercise(p, p.workouts[0].id);
    expect(validatePlan(q)).toContain('Day A, exercise 1: give it a name.');
  });

  it('catches bad numbers, duplicate names and reversed ranges', () => {
    const p = updateExercise(plan(), 'wa', 0, { repMin: 10, repMax: 8, sets: 0 });
    const errors = validatePlan(p);
    expect(errors).toContain('Day A, Bench press: the top of the rep range is below the bottom.');
    expect(errors).toContain('Day A, Bench press: sets must be a whole number of 1 or more.');
    const dup = renameExercise(plan(), 'wa', 0, 'Leg press', false);
    expect(validatePlan(dup).some((e) => e.startsWith('Two different exercises are called "Leg press"'))).toBe(true);
    const dupW = { ...plan(), workouts: plan().workouts.map((w) => ({ ...w, name: 'Day A' })) };
    expect(validatePlan(dupW)).toContain('Two workouts are called "Day A". Give each a different name.');
  });
});
