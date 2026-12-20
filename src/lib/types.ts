export type Unit = 'kg' | 'lb';
export type ProgressionMode = 'any' | 'all';
export type Theme = 'system' | 'light' | 'dark';
/** weight: weight × reps. bodyweight: reps, weight = added weight. time: seconds held (stored in `reps`), never auto-increases. */
export type ExerciseKind = 'weight' | 'bodyweight' | 'time';

export interface Exercise {
  /** Identity of the exercise. History follows it, so renaming keeps the charts. The same exercise in two workouts shares one id. */
  id: string;
  name: string;
  kind: ExerciseKind;
  /** Short cue shown while logging, e.g. "2–3 reps in reserve". */
  notes?: string;
  sets: number;
  repMin: number;
  repMax: number;
  /** Weight added when progression triggers. 0 = never increase automatically. */
  increment: number;
  /** First-session weight (added weight for bodyweight moves). */
  start: number;
}

export interface Workout {
  id: string;
  name: string;
  notes?: string;
  exercises: Exercise[];
}

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

/** When workouts happen. Workouts are referenced by id. No schedule = pick freely. */
export type Schedule =
  | { type: 'weekdays'; days: Partial<Record<DayKey, string>> }
  | { type: 'rotation'; order: string[] };

export interface Plan {
  id: string;
  name: string;
  unit: Unit;
  importedAt: string;
  workouts: Workout[];
  schedule?: Schedule;
}

export interface SetLog {
  /** Weight lifted; for bodyweight and timed exercises, added weight (usually 0). */
  weight: number;
  /** Reps, or seconds for timed exercises. */
  reps: number | null;
  done: boolean;
}

export interface Entry {
  /** Links the entry to Exercise.id. Optional only for data from before ids existed; migration fills it. */
  exerciseId?: string;
  /** Exercise name at the time of logging. */
  exercise: string;
  sets: SetLog[];
}

export interface Session {
  id: string;
  /** ISO timestamp. Start time while a draft; finish time once done. */
  date: string;
  /** Links to Workout.id (missing in older sessions; they match by name). */
  workoutId?: string;
  workoutName: string;
  /** Unit the weights were logged in (missing in older sessions: use the settings unit). */
  unit?: Unit;
  status: 'draft' | 'done';
  entries: Entry[];
}

/** One body weight reading per local day. */
export interface WeightEntry {
  /** Local calendar day, "YYYY-MM-DD". */
  date: string;
  weight: number;
  unit: Unit;
}

export interface Override {
  /** The exercise id (an exercise name in data from before ids existed). Kept as `exercise` so the stored key doesn't change. */
  exercise: string;
  weight: number;
  setAt: string;
}

export interface Settings {
  id: 'settings';
  unit: Unit;
  progressionMode: ProgressionMode;
  /** Optional so settings saved before this field existed still load. */
  theme?: Theme;
  /** When the last backup was exported (ISO). */
  lastBackupAt?: string;
  /** Remind to back up after this many days; 0 = never. Default 7. */
  backupReminderDays?: number;
  /** "Later" on the reminder hides it until this time (ISO). */
  backupSnoozedUntil?: string;
  /** The plan Train uses. Missing = the newest plan. */
  activePlanId?: string;
}
