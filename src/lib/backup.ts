import { migrateData } from './migrate.ts';
import type { Override, Plan, Session, Settings } from './types.ts';

/** Everything the app stores, in one file. Version bumps when the shape changes. */
export interface Backup {
  app: 'reeniappi';
  /** 1 = before exercise ids (upgraded on import), 2 = current. */
  version: 2;
  exportedAt: string;
  plan: Plan | null;
  sessions: Session[];
  overrides: Override[];
  settings: Settings;
}

export type BackupResult = { ok: true; backup: Backup } | { ok: false; error: string };

export function makeBackup(
  data: { plan: Plan | null; sessions: Session[]; overrides: Override[]; settings: Settings },
  now: Date = new Date(),
): Backup {
  return {
    app: 'reeniappi',
    version: 2,
    exportedAt: now.toISOString(),
    plan: data.plan,
    sessions: data.sessions,
    overrides: data.overrides,
    settings: data.settings,
  };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

function validSet(v: unknown): boolean {
  return isObj(v) && isNum(v.weight) && (v.reps === null || isNum(v.reps)) && typeof v.done === 'boolean';
}

function validSession(v: unknown): boolean {
  return (
    isObj(v) &&
    typeof v.id === 'string' &&
    typeof v.date === 'string' &&
    !Number.isNaN(Date.parse(v.date)) &&
    typeof v.workoutName === 'string' &&
    (v.status === 'done' || v.status === 'draft') &&
    Array.isArray(v.entries) &&
    v.entries.every((e) => isObj(e) && typeof e.exercise === 'string' && Array.isArray(e.sets) && e.sets.every(validSet))
  );
}

function validPlan(v: unknown): boolean {
  return (
    isObj(v) &&
    typeof v.id === 'string' &&
    typeof v.name === 'string' &&
    (v.unit === 'kg' || v.unit === 'lb') &&
    Array.isArray(v.workouts) &&
    v.workouts.every(
      (w) =>
        isObj(w) &&
        typeof w.name === 'string' &&
        Array.isArray(w.exercises) &&
        w.exercises.every(
          (x) =>
            isObj(x) &&
            typeof x.name === 'string' &&
            isNum(x.sets) &&
            isNum(x.repMin) &&
            isNum(x.repMax) &&
            isNum(x.increment) &&
            isNum(x.start),
        ),
    )
  );
}

function validSchedule(v: unknown): boolean {
  if (!isObj(v)) return false;
  if (v.type === 'rotation') return Array.isArray(v.order) && v.order.every((x) => typeof x === 'string');
  if (v.type === 'weekdays') return isObj(v.days) && Object.values(v.days).every((x) => typeof x === 'string');
  return false;
}

/** Check a backup file before anything is replaced. Never trusts the file's shape. */
export function parseBackup(text: string): BackupResult {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return { ok: false, error: "This file isn't valid JSON." };
  }
  if (!isObj(v) || v.app !== 'reeniappi') {
    return { ok: false, error: "This isn't a Reeniäppi backup. To load a training plan, use the Plan tab." };
  }
  if (v.version !== 1 && v.version !== 2) {
    return { ok: false, error: `This backup is from a newer version of the app (format ${String(v.version)}).` };
  }
  if (v.plan !== null && !validPlan(v.plan)) return { ok: false, error: 'The plan in this backup is damaged.' };
  if (!Array.isArray(v.sessions) || !v.sessions.every(validSession)) return { ok: false, error: 'The workouts in this backup are damaged.' };
  const overrides = Array.isArray(v.overrides)
    ? v.overrides.filter((o): o is Override => isObj(o) && typeof o.exercise === 'string' && isNum(o.weight) && typeof o.setAt === 'string')
    : [];
  const s = isObj(v.settings) ? v.settings : {};
  const settings: Settings = {
    id: 'settings',
    unit: s.unit === 'lb' ? 'lb' : 'kg',
    progressionMode: s.progressionMode === 'all' ? 'all' : 'any',
    theme: s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system',
    ...(typeof s.lastBackupAt === 'string' ? { lastBackupAt: s.lastBackupAt } : {}),
  };
  // Format 1 has no exercise ids: upgrade it. Format 2 passes through unchanged.
  const plan = (v.plan as Plan | null) ?? null;
  // A damaged schedule is dropped rather than rejecting the whole backup.
  if (plan?.schedule !== undefined && !validSchedule(plan.schedule)) delete plan.schedule;
  const m = migrateData({ plans: plan ? [plan] : [], sessions: v.sessions as Session[], overrides });
  return {
    ok: true,
    backup: {
      app: 'reeniappi',
      version: 2,
      exportedAt: typeof v.exportedAt === 'string' ? v.exportedAt : '',
      plan: m.plans[0] ?? null,
      sessions: m.sessions,
      overrides: m.overrides,
      settings,
    },
  };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** "reeniappi-backup-2026-12-05.json", using the local date. */
export function backupFileName(now: Date = new Date()): string {
  return `reeniappi-backup-${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}.json`;
}

/** Start a browser download of text as a file. Shared by plan and backup export. */
export function downloadText(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
