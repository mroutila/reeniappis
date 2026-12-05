import { describe, expect, it } from 'vitest';
import { backupFileName, makeBackup, parseBackup } from './backup.ts';
import type { Plan, Session, Settings } from './types.ts';

const plan: Plan = {
  id: 'p1', name: 'Test', unit: 'kg', importedAt: '2026-12-01T00:00:00.000Z',
  workouts: [{ id: 'wa', name: 'Day A', exercises: [{ id: 'bench', name: 'Bench press', kind: 'weight', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 }] }],
};
const sessions: Session[] = [{
  id: 's1', date: '2026-12-02T10:00:00.000Z', workoutName: 'Day A', status: 'done',
  entries: [{ exerciseId: 'bench', exercise: 'Bench press', sets: [{ weight: 40, reps: 10, done: true }, { weight: 40, reps: null, done: false }] }],
}];
const settings: Settings = { id: 'settings', unit: 'kg', progressionMode: 'any', theme: 'dark' };

describe('backup', () => {
  it('round-trips everything', () => {
    const b = makeBackup({ plan, sessions, overrides: [{ exercise: 'bench', weight: 35, setAt: '2026-12-03T00:00:00.000Z' }], settings });
    const r = parseBackup(JSON.stringify(b));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.backup.plan).toEqual(plan);
    expect(r.backup.sessions).toEqual(sessions);
    expect(r.backup.overrides).toHaveLength(1);
    expect(r.backup.settings).toEqual(settings);
  });

  it('accepts a backup with no plan', () => {
    const r = parseBackup(JSON.stringify(makeBackup({ plan: null, sessions: [], overrides: [], settings })));
    expect(r.ok).toBe(true);
  });

  it('rejects a training plan file with a helpful message', () => {
    const r = parseBackup(JSON.stringify({ name: 'My plan', workouts: [] }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toMatch(/Plan tab/);
  });

  it('rejects damaged workouts and invalid JSON', () => {
    const bad = makeBackup({ plan, sessions, overrides: [], settings }) as unknown as { sessions: unknown[] };
    bad.sessions = [{ id: 'x', date: 'not a date', workoutName: 'A', status: 'done', entries: [] }];
    const r = parseBackup(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    expect(parseBackup('{').ok).toBe(false);
  });

  it('upgrades a format-1 backup (no exercise ids)', () => {
    const v1 = {
      app: 'reeniappi', version: 1, exportedAt: '2026-12-04T00:00:00.000Z',
      plan: { id: 'p1', name: 'Old', unit: 'kg', importedAt: '2026-12-01T00:00:00.000Z',
        workouts: [{ name: 'Day A', exercises: [{ name: 'Bench press', sets: 3, repMin: 8, repMax: 10, increment: 2.5, start: 40 }] }] },
      sessions: [{ id: 's1', date: '2026-12-02T10:00:00.000Z', workoutName: 'Day A', status: 'done',
        entries: [{ exercise: 'Bench press', sets: [{ weight: 40, reps: 10, done: true }] }] }],
      overrides: [{ exercise: 'Bench press', weight: 35, setAt: '2026-12-03T00:00:00.000Z' }],
      settings: { id: 'settings', unit: 'kg', progressionMode: 'any' },
    };
    const r = parseBackup(JSON.stringify(v1));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const id = r.backup.plan?.workouts[0].exercises[0].id;
    expect(typeof id).toBe('string');
    expect(r.backup.sessions[0].entries[0].exerciseId).toBe(id);
    expect(r.backup.overrides[0].exercise).toBe(id);
    expect(r.backup.version).toBe(2);
  });

  it('rejects a newer format version', () => {
    const r = parseBackup(JSON.stringify({ ...makeBackup({ plan, sessions, overrides: [], settings }), version: 3 }));
    expect(r.ok).toBe(false);
  });

  it('names the file with the local date', () => {
    expect(backupFileName(new Date(2026, 11, 5, 9, 0))).toBe('reeniappi-backup-2026-12-05.json');
  });
});
