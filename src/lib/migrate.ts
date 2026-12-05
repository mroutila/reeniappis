import type { Exercise, Override, Plan, Session, Workout } from './types.ts';
import { uid } from './util.ts';

/** A plan as stored before ids existed: workouts and exercises may lack `id`. */
export type LegacyPlan = Omit<Plan, 'workouts'> & {
  workouts: (Omit<Workout, 'id' | 'exercises'> & { id?: string; exercises: (Omit<Exercise, 'id'> & { id?: string })[] })[];
};

export interface StoredData {
  plans: (Plan | LegacyPlan)[];
  sessions: Session[];
  overrides: Override[];
}

/**
 * Bring stored data up to the id-based format (database version 2, backup format 2).
 * Exercises with the same name get the same id, across plans, sessions and overrides.
 * Anything that already has an id keeps it, so running this twice changes nothing.
 */
export function migrateToV2(data: StoredData): { plans: Plan[]; sessions: Session[]; overrides: Override[] } {
  const idByName = new Map<string, string>();
  const knownIds = new Set<string>();
  const key = (name: string) => name.trim().toLowerCase();
  const idFor = (name: string): string => {
    const k = key(name);
    let id = idByName.get(k);
    if (!id) {
      id = uid();
      idByName.set(k, id);
      knownIds.add(id);
    }
    return id;
  };

  // Ids already present win, so register them first.
  for (const p of data.plans) {
    for (const w of p.workouts) {
      for (const x of w.exercises) {
        if (x.id) {
          knownIds.add(x.id);
          if (!idByName.has(key(x.name))) idByName.set(key(x.name), x.id);
        }
      }
    }
  }
  for (const s of data.sessions) {
    for (const e of s.entries) {
      if (e.exerciseId) {
        knownIds.add(e.exerciseId);
        if (!idByName.has(key(e.exercise))) idByName.set(key(e.exercise), e.exerciseId);
      }
    }
  }

  const plans: Plan[] = data.plans.map((p) => ({
    ...p,
    workouts: p.workouts.map((w) => ({
      ...w,
      id: w.id ?? uid(),
      exercises: w.exercises.map((x) => ({ ...x, id: x.id ?? idFor(x.name) })),
    })),
  }));

  const sessions: Session[] = data.sessions.map((s) => ({
    ...s,
    entries: s.entries.map((e) => (e.exerciseId ? e : { ...e, exerciseId: idFor(e.exercise) })),
  }));

  const overrides: Override[] = data.overrides.map((o) => (knownIds.has(o.exercise) ? o : { ...o, exercise: idFor(o.exercise) }));

  return { plans, sessions, overrides };
}
