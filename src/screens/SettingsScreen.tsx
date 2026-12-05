import { useEffect, useState } from 'preact/hooks';
import { Confirm } from '../components/Confirm.tsx';
import { HowTo } from '../components/HowTo.tsx';
import { InstallCard } from '../components/InstallCard.tsx';
import { RestoreBackup } from '../components/RestoreBackup.tsx';
import { backupFileName, backupJson, downloadText, REMINDER_OPTIONS } from '../lib/backup.ts';
import type { Data } from '../lib/db.ts';
import { resetAll, saveSettings } from '../lib/db.ts';
import type { ProgressionMode, Settings, Theme, Unit } from '../lib/types.ts';

const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'Follow device setting' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

const dateTime = (iso: string) =>
  new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export function SettingsScreen({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const { settings } = data;

  const update = async (patch: Partial<Omit<Settings, 'id'>> & { unit?: Unit; progressionMode?: ProgressionMode; theme?: Theme }) => {
    await saveSettings({ ...settings, ...patch });
    await reload();
  };

  return (
    <section>
      <h2 class="h">Settings</h2>

      <InstallCard variant="settings" />

      <article class="card">
        <details>
          <summary>
            <strong>How to use</strong>
          </summary>
          <HowTo />
        </details>
      </article>

      <article class="card">
        <h3>Weight increases</h3>
        <fieldset class="radios">
          <legend class="muted">Go up when…</legend>
          <label>
            <input type="radio" name="mode" checked={settings.progressionMode === 'any'} onChange={() => update({ progressionMode: 'any' })} />
            <span>
              <strong>Any set</strong> at the top weight reaches the top of the rep range (default)
            </span>
          </label>
          <label>
            <input type="radio" name="mode" checked={settings.progressionMode === 'all'} onChange={() => update({ progressionMode: 'all' })} />
            <span>
              <strong>All sets</strong> reach the top of the rep range
            </span>
          </label>
        </fieldset>
        <p class="muted">Increases always apply from your next session, never mid-workout.</p>
      </article>

      <article class="card">
        <h3>Appearance</h3>
        <fieldset class="radios">
          <legend class="sr-only">Theme</legend>
          {THEMES.map((t) => (
            <label key={t.id}>
              <input type="radio" name="theme" checked={(settings.theme ?? 'system') === t.id} onChange={() => update({ theme: t.id })} />
              <span>{t.label}</span>
            </label>
          ))}
        </fieldset>
        <p class="muted">The button at the top switches between light and dark.</p>
      </article>

      <article class="card">
        <h3>Unit</h3>
        <div class="row">
          <select aria-label="Weight unit" value={settings.unit} onChange={(e) => update({ unit: e.currentTarget.value as Unit })}>
            <option value="kg">kg</option>
            <option value="lb">lb</option>
          </select>
          <span class="muted">Label only: logged weights aren't converted.</span>
        </div>
      </article>

      <BackupCard
        data={data}
        reload={reload}
        onExported={(at) => update({ lastBackupAt: at, backupSnoozedUntil: undefined })}
        onReminder={(days) => update({ backupReminderDays: days })}
      />

      <article class="card">
        <h3>Reset</h3>
        <p class="muted">Removes your plan, workouts and settings from this device. Export a backup first if you might want them back.</p>
        <Confirm
          label="Reset all data"
          question="Delete your plan, all workouts and settings from this device? This can't be undone."
          confirmLabel="Delete everything"
          onConfirm={async () => {
            await resetAll();
            await reload();
          }}
        />
      </article>
    </section>
  );
}


interface BackupProps {
  data: Data;
  reload: () => Promise<unknown>;
  onExported: (at: string) => void | Promise<void>;
  onReminder: (days: number) => void | Promise<void>;
}

function BackupCard({ data, reload, onExported, onReminder }: BackupProps) {
  const [msg, setMsg] = useState('');
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const done = data.sessions.filter((s) => s.status === 'done').length;

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(false));
  }, []);

  const backupText = () => {
    const at = new Date();
    return { at: at.toISOString(), text: backupJson(data, at) };
  };

  const exportFile = async () => {
    const { at, text } = backupText();
    downloadText(text, backupFileName(new Date(at)));
    setMsg(`Saved ${backupFileName(new Date(at))} to your downloads.`);
    await onExported(at);
  };

  const copy = async () => {
    const { at, text } = backupText();
    try {
      await navigator.clipboard.writeText(text);
      setMsg('Backup copied. Paste it into a note or message to keep it safe.');
      await onExported(at);
    } catch {
      setMsg("Couldn't copy here. Use Export backup instead.");
    }
  };

  return (
    <article class="card">
      <h3>Backup</h3>
      <p>
        Your data is stored only on this device ({done} workout{done === 1 ? '' : 's'}).{' '}
        {persisted === true && 'The browser has agreed to keep it.'}
        {persisted === false && 'The browser may clear it if storage runs low, so keep a backup.'}
      </p>
      <p class="muted">
        Last backup: {data.settings.lastBackupAt ? dateTime(data.settings.lastBackupAt) : 'never'}
      </p>
      <label class="field inline">
        <span class="muted">Remind me to back up</span>
        <select
          value={String(data.settings.backupReminderDays ?? 7)}
          onChange={(e) => onReminder(Number(e.currentTarget.value))}
        >
          {REMINDER_OPTIONS.map((o) => (
            <option key={o.days} value={String(o.days)}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <div class="row">
        <button type="button" class="btn" onClick={exportFile}>
          Export backup
        </button>
        <button type="button" class="btn ghost" onClick={copy}>
          Copy
        </button>
      </div>
      <RestoreBackup currentWorkouts={done} currentPlans={data.plans.length} onRestored={reload} />

      {msg && (
        <p class="ok" role="status">
          ✓ {msg}
        </p>
      )}
    </article>
  );
}
