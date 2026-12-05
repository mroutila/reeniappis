import type { Plan } from './types.ts';
import { uid } from './util.ts';

const newestFirst = (a: Plan, b: Plan) => (a.importedAt < b.importedAt ? 1 : a.importedAt > b.importedAt ? -1 : 0);

/** The active plan: the chosen one, else the newest (data from before plan switching has no choice saved). */
export function activePlan(plans: Plan[], activeId: string | undefined): Plan | null {
  return plans.find((p) => p.id === activeId) ?? [...plans].sort(newestFirst)[0] ?? null;
}

/** Active plan first, then the rest newest first. */
export function sortPlans(plans: Plan[], activeId: string | undefined): Plan[] {
  const active = activePlan(plans, activeId);
  return [...plans].sort((a, b) => (a.id === active?.id ? -1 : b.id === active?.id ? 1 : newestFirst(a, b)));
}

/**
 * A copy to edit into a new block (e.g. January from December). Exercises and workouts keep
 * their ids, so history, suggested weights and the rotation carry straight on.
 */
export function duplicatePlan(p: Plan, now: Date = new Date()): Plan {
  const copy = JSON.parse(JSON.stringify(p)) as Plan;
  return { ...copy, id: uid(), name: `${p.name} (copy)`, importedAt: now.toISOString() };
}

/** Which plan becomes active after deleting one: unchanged unless the active one was deleted. */
export function activeAfterDelete(plans: Plan[], deletedId: string, activeId: string | undefined): string | undefined {
  const current = activePlan(plans, activeId);
  if (current && current.id !== deletedId) return current.id;
  return activePlan(plans.filter((p) => p.id !== deletedId), undefined)?.id;
}
