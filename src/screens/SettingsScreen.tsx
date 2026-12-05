import { useEffect, useState } from 'preact/hooks';
import { Confirm } from '../components/Confirm.tsx';
import { type Backup, backupFileName, backupJson, downloadText, parseBackup, REMINDER_OPTIONS } from '../lib/backup.ts';
import type { Data } from '../lib/db.ts';
import { resetAll, restoreBackup, saveSettings } from '../lib/db.ts';
import { canPromptInstall, isIOS, isStandalone, onInstallChange, promptInstall } from '../lib/pwa.ts';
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

      <InstallCard />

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

function InstallCard() {
  const [, rerender] = useState(0);
  const [msg, setMsg] = useState('');
  useEffect(() => onInstallChange(() => rerender((n) => n + 1)), []);

  if (isStandalone()) {
    return (
      <article class="card">
        <h3>App</h3>
        <p>✓ Installed on this device. It opens from your home screen and works offline.</p>
      </article>
    );
  }

  return (
    <article class="card">
      <h3>Install the app</h3>
      <p class="muted">Installed, it opens full screen from your home screen and works without a connection.</p>
      {canPromptInstall() ? (
        <button
          type="button"
          class="btn"
          onClick={async () => {
            const ok = await promptInstall();
            setMsg(ok ? 'Installing… open it from your home screen.' : '');
          }}
        >
          Install Reeniäppi
        </button>
      ) : isIOS() ? (
        <ol class="steps">
          <li>
            Tap the <strong>Share</strong> button: in Safari it's at the bottom, in Firefox it's in the address bar.
          </li>
          <li>
            Choose <strong>Add to Home Screen</strong>, then <strong>Add</strong>.
          </li>
        </ol>
      ) : (
        <p>Open your browser's menu and choose <strong>Install app</strong> or <strong>Add to Home Screen</strong>.</p>
      )}
      {msg && <p class="muted" role="status">{msg}</p>}
      <p class="muted">
        Already logged workouts in the browser? The installed app may keep its own storage, so export a backup here and
        import it in the app.
      </p>
    </article>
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
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Backup | null>(null);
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
    const n = pending.sessions.filter((s) => s.status === 'done').length;
    setPending(null);
    const k = pending.plans.length;
    setMsg(`Backup restored: ${n} workout${n === 1 ? '' : 's'} and ${k} plan${k === 1 ? '' : 's'}.`);
    await reload();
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
        <label class="btn ghost file">
          Import backup…
          <input type="file" accept=".json,application/json,text/plain" onChange={onFile} />
        </label>
      </div>

      {pending && (
        <div class="confirm" role="alertdialog" aria-label="Replace data with this backup?">
          <p>
            <strong>Replace everything on this device with this backup?</strong>
          </p>
          <p class="muted">
            Backup from {pending.exportedAt ? dateTime(pending.exportedAt) : 'an unknown date'}:{' '}
            {pending.sessions.filter((s) => s.status === 'done').length} workouts
            , {pending.plans.length} plan{pending.plans.length === 1 ? '' : 's'}. Your current {done} workouts and{' '}
            {data.plans.length} plan{data.plans.length === 1 ? '' : 's'} will be replaced.
          </p>
          <div class="row">
            <button type="button" class="btn" onClick={restore}>
              Replace with backup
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
    </article>
  );
}
