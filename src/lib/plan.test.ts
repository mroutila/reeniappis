import { describe, expect, it } from 'vitest';
import { parsePlan, parseReps, planFileName, planToJson } from './plan.ts';
import { samplePlan } from './samplePlan.ts';

const valid = {
  name: 'Test plan',
  workouts: [
    {
      name: 'Day A',
      exercises: [
        { name: 'Bench press', sets: 3, reps: [8, 10], increment: 2.5, start: 40 },
        { name: 'Leg press', sets: 3, reps: '10-12', increment: 5, start: 80 },
      ],
    },
  ],
};

describe('parseReps', () => {
  it('accepts arrays and strings', () => {
    expect(parseReps([8, 10])).toEqual([8, 10]);
    expect(parseReps('8-10')).toEqual([8, 10]);
    expect(parseReps(' 8 – 10 ')).toEqual([8, 10]);
    expect(parseReps([10, 10])).toEqual([10, 10]);
  });
  it('rejects bad ranges', () => {
    expect(parseReps([10, 8])).toBeNull();
    expect(parseReps([0, 5])).toBeNull();
    expect(parseReps([8.5, 10])).toBeNull();
    expect(parseReps('eight')).toBeNull();
    expect(parseReps(10)).toBeNull();
  });
});

describe('parsePlan', () => {
  it('parses a valid plan from text and defaults the unit to kg', () => {
    const r = parsePlan(JSON.stringify(valid));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.unit).toBe('kg');
    const { id, ...rest } = r.plan.workouts[0].exercises[1];
    expect(typeof id).toBe('string');
    expect(rest).toEqual({ name: 'Leg press', kind: 'weight', sets: 3, repMin: 10, repMax: 12, increment: 5, start: 80 });
  });

  it('gives the same exercise in two workouts one id, and reuses known ids', () => {
    const twoDays = {
      name: 'T',
      workouts: [
        { name: 'A', exercises: [{ name: 'Leg press', sets: 3, reps: [10, 12], increment: 5, start: 80 }] },
        { name: 'B', exercises: [{ name: 'leg press', sets: 3, reps: [10, 12], increment: 5, start: 80 }] },
      ],
    };
    const r = parsePlan(twoDays, new Date(), new Map([['leg press', 'known-leg']]));
    if (!r.ok) throw new Error('expected ok');
    expect(r.plan.workouts[0].exercises[0].id).toBe('known-leg');
    expect(r.plan.workouts[1].exercises[0].id).toBe('known-leg');
    const fromFile = parsePlan({ name: 'T', workouts: [{ id: 'w1', name: 'A', exercises: [{ id: 'x1', name: 'Row', sets: 3, reps: [8, 10], increment: 2, start: 20 }] }] });
    if (!fromFile.ok) throw new Error('expected ok');
    expect(fromFile.plan.workouts[0].id).toBe('w1');
    expect(fromFile.plan.workouts[0].exercises[0].id).toBe('x1');
  });

  it('reads exercise types and notes, inferring the type when missing', () => {
    const r = parsePlan({
      name: 'T',
      workouts: [{ name: 'A', notes: '  Keep it light  ', exercises: [
        { name: 'Plank', kind: 'time', sets: 3, reps: [30, 45], increment: 5, start: 0, notes: 'Brace' },
        { name: 'Dead bug', sets: 2, reps: [8, 10], increment: 0, start: 0 },
        { name: 'Row', sets: 3, reps: [8, 10], increment: 2, start: 20 },
      ] }],
    });
    if (!r.ok) throw new Error(r.errors.join(', '));
    const [plank, bug, row] = r.plan.workouts[0].exercises;
    expect(r.plan.workouts[0].notes).toBe('Keep it light');
    expect(plank.kind).toBe('time');
    expect(plank.increment).toBe(0);
    expect(plank.notes).toBe('Brace');
    expect(bug.kind).toBe('bodyweight');
    expect(row.kind).toBe('weight');
    expect(row.notes).toBe(undefined);
    const bad = parsePlan({ name: 'T', workouts: [{ name: 'A', exercises: [{ name: 'X', kind: 'cardio', sets: 1, reps: [1, 2], increment: 0, start: 0 }] }] });
    expect(bad.ok).toBe(false);
  });

  it('rejects absurd sizes that would freeze the app', () => {
    const r = parsePlan({ name: 'T', workouts: [{ name: 'A', exercises: [
      { name: 'X', sets: 300000, reps: [8, 10], increment: 0, start: 0 },
      { name: 'Y', sets: 3, reps: [8, 5000], increment: 0, start: 0 },
    ] }] });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toContain('A, exercise 1 (X): "sets" must be a whole number from 1 to 20.');
    expect(r.errors).toContain('A, exercise 2 (Y): "reps" can be at most 1000.');
  });

  it('parses the sample plan', () => {
    const r = parsePlan(samplePlan);
    expect(r.ok).toBe(true);
  });

  it('names the place and the problem', () => {
    const bad = JSON.parse(JSON.stringify(valid));
    bad.workouts[0].exercises.push({ name: 'Rows', sets: 3, increment: 2.5, start: 40 });
    const r = parsePlan(bad);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toContain('Day A, exercise 3 (Rows): missing rep range.');
  });

  it('collects several errors at once', () => {
    const r = parsePlan({ unit: 'stone', workouts: [] });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toHaveLength(3);
  });

  it('reports invalid JSON', () => {
    const r = parsePlan('{ name: ');
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0]).toMatch(/valid JSON/);
  });

  it('rejects negative increments and zero sets', () => {
    const r = parsePlan({
      name: 'X',
      workouts: [{ name: 'A', exercises: [{ name: 'Squat', sets: 0, reps: [5, 5], increment: -1, start: 60 }] }],
    });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toHaveLength(2);
  });
});

describe('planToJson', () => {
  it('round-trips through the importer', () => {
    const first = parsePlan(valid);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const again = parsePlan(planToJson(first.plan));
    expect(again.ok).toBe(true);
    if (!again.ok) return;
    expect(again.plan.workouts).toEqual(first.plan.workouts);
    expect(again.plan.name).toBe(first.plan.name);
    expect(again.plan.unit).toBe(first.plan.unit);
  });

  it('writes reps as [min, max] and leaves out internal fields', () => {
    const r = parsePlan(valid);
    if (!r.ok) return;
    const out = JSON.parse(planToJson(r.plan));
    expect(out.workouts[0].exercises[1].reps).toEqual([10, 12]);
    expect(out.id).toBe(undefined);
    expect(out.importedAt).toBe(undefined);
  });

  it('makes a safe file name', () => {
    expect(planFileName('Marathon prep: strength')).toBe('marathon-prep-strength.json');
    expect(planFileName('Reeniäppi')).toBe('reeniappi.json');
    expect(planFileName('!!!')).toBe('plan.json');
  });
});
