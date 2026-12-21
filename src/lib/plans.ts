import type { Plan, Settings } from './types.ts';
import { uid } from './util.ts';

const newestFirst = (a: Plan, b: Plan) => (a.importedAt < b.importedAt ? 1 : a.importedAt > b.importedAt ? -1 : 0);

/** At most this many plans are active at once. */
export const MAX_ACTIVE = 2;

/** The active plan ids stored in settings, reading the older single `activePlanId` too. */
export function storedActiveIds(s: Settings): string[] {
  if (Array.isArray(s.activePlanIds)) return s.activePlanIds;
  return s.activePlanId ? [s.activePlanId] : [];
}

/** Settings in the current shape: `activePlanIds` instead of the older `activePlanId`. */
export function migrateSettings(s: Settings): Settings {
  if (s.activePlanId === undefined) return s;
  const { activePlanId: _old, ...rest } = s;
  return { ...rest, activePlanIds: storedActiveIds(s) };
}

/**
 * The active plans: the chosen ones that still exist (at most two), else the newest plan.
 * Ordered as on the Plan tab (newest first), so Train always shows them in the same order.
 */
export function activePlans(plans: Plan[], ids: string[]): Plan[] {
  const chosen = [...plans].sort(newestFirst).filter((p) => ids.includes(p.id)).slice(0, MAX_ACTIVE);
  if (chosen.length) return chosen;
  const newest = [...plans].sort(newestFirst)[0];
  return newest ? [newest] : [];
}

/** The first active plan (the one Train shows until it shows them all). */
export function activePlan(plans: Plan[], ids: string[]): Plan | null {
  return activePlans(plans, ids)[0] ?? null;
}

/** Active plans first, then the rest; newest first within each. */
export function sortPlans(plans: Plan[], ids: string[]): Plan[] {
  const active = new Set(activePlans(plans, ids).map((p) => p.id));
  return [...plans].sort((a, b) => Number(active.has(b.id)) - Number(active.has(a.id)) || newestFirst(a, b));
}

/**
 * A copy to edit into a new block (e.g. January from December). Exercises and workouts keep
 * their ids, so history, suggested weights and the rotation carry straight on.
 */
export function duplicatePlan(p: Plan, now: Date = new Date()): Plan {
  const copy = JSON.parse(JSON.stringify(p)) as Plan;
  return { ...copy, id: uid(), name: `${p.name} (copy)`, importedAt: now.toISOString() };
}

/** The active plans after deleting one: the others stay; if none is left, the newest remaining plan. */
export function activeAfterDelete(plans: Plan[], deletedId: string, ids: string[]): string[] {
  const left = plans.filter((p) => p.id !== deletedId);
  return activePlans(left, activePlans(plans, ids).map((p) => p.id).filter((id) => id !== deletedId)).map((p) => p.id);
}

/**
 * Make a plan active next to the current ones. With two already active, `replaceId` says which
 * one it takes the place of; without it, nothing changes.
 */
export function withActivePlan(plans: Plan[], ids: string[], id: string, replaceId?: string): string[] {
  const current = activePlans(plans, ids).map((p) => p.id);
  if (current.includes(id)) return current;
  const kept = replaceId ? current.filter((x) => x !== replaceId) : current;
  if (kept.length >= MAX_ACTIVE) return current;
  return activePlans(plans, [...kept, id]).map((p) => p.id);
}

/** Stop using a plan; the last active plan stays active. */
export function withoutActivePlan(plans: Plan[], ids: string[], id: string): string[] {
  const current = activePlans(plans, ids).map((p) => p.id);
  const left = current.filter((x) => x !== id);
  return left.length ? left : current;
}
