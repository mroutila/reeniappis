import { useState } from 'preact/hooks';
import { type Backup, parseBackup } from '../lib/backup.ts';
import { restoreBackup } from '../lib/db.ts';

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

interface Props {
  /** What's on this device now; with nothing here, restoring needs no warning about replacing. */
  currentWorkouts: number;
  currentPlans: number;
  onRestored: () => Promise<unknown>;
  label?: string;
  primary?: boolean;
}

/** Pick a backup file, see what it contains, confirm, restore. */
export function RestoreBackup({ currentWorkouts, currentPlans, onRestored, label = 'Import backup…', primary = false }: Props) {
  const [pending, setPending] = useState<Backup | null>(null);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState('');
  const hasData = currentWorkouts > 0 || currentPlans > 0;

  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    setMsg('');
    setError('');
    setPending(null);
    if (!file) return;
    const r = parseBackup(await file.text());
    if (r.ok) setPending(r.backup);
    else setError(r.error);
  };

  const restore = async () => {
    if (!pending) return;
    await restoreBackup(pending);
    const workouts = pending.sessions.filter((s) => s.status === 'done').length;
    setPending(null);
    setMsg(`Backup restored: ${count(workouts, 'workout')} and ${count(pending.plans.length, 'plan')}.`);
    await onRestored();
  };

  return (
    <div class="restore">
      <label class={`btn file${primary ? '' : ' ghost'}`}>
        {label}
        <input type="file" accept=".json,application/json,text/plain" onChange={onFile} />
      </label>

      {pending && (
        <div class="confirm" role="alertdialog" aria-label="Restore this backup?">
          <p>
            <strong>{hasData ? 'Replace everything on this device with this backup?' : 'Restore this backup?'}</strong>
          </p>
          <p class="muted">
            Backup from {pending.exportedAt ? dateTime(pending.exportedAt) : 'an unknown date'}:{' '}
            {count(pending.sessions.filter((s) => s.status === 'done').length, 'workout')},{' '}
            {count(pending.plans.length, 'plan')}.
            {hasData && ` Your current ${count(currentWorkouts, 'workout')} and ${count(currentPlans, 'plan')} will be replaced.`}
          </p>
          <div class="row">
            <button type="button" class="btn" onClick={restore}>
              {hasData ? 'Replace with backup' : 'Restore'}
            </button>
            <button type="button" class="btn ghost" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
      {error && (
        <p class="errors" role="alert">
          <strong>!</strong> {error}
        </p>
      )}
      {msg && (
        <p class="ok" role="status">
          ✓ {msg}
        </p>
      )}
    </div>
  );
}
