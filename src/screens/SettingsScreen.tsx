import { useEffect, useState } from 'preact/hooks';
import { Confirm } from '../components/Confirm.tsx';
import type { Data } from '../lib/db.ts';
import { resetAll, saveSettings } from '../lib/db.ts';
import type { ProgressionMode, Theme, Unit } from '../lib/types.ts';

const THEMES: { id: Theme; label: string }[] = [
  { id: 'system', label: 'Follow device setting' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

export function SettingsScreen({ data, reload }: { data: Data; reload: () => Promise<unknown> }) {
  const { settings } = data;
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted, () => setPersisted(false));
  }, []);

  const update = async (patch: { unit?: Unit; progressionMode?: ProgressionMode; theme?: Theme }) => {
    await saveSettings({ ...settings, ...patch });
    await reload();
  };

  return (
    <section>
      <h2 class="h">Settings</h2>

      <article class="card">
        <h3>Weight increases</h3>
        <fieldset class="radios">
          <legend class="muted">Go up when…</legend>
          <label>
            <input
              type="radio"
              name="mode"
              checked={settings.progressionMode === 'any'}
              onChange={() => update({ progressionMode: 'any' })}
            />
            <span>
              <strong>Any set</strong> at the top weight reaches the top of the rep range (default)
            </span>
          </label>
          <label>
            <input
              type="radio"
              name="mode"
              checked={settings.progressionMode === 'all'}
              onChange={() => update({ progressionMode: 'all' })}
            />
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
              <input
                type="radio"
                name="theme"
                checked={(settings.theme ?? 'system') === t.id}
                onChange={() => update({ theme: t.id })}
              />
              <span>{t.label}</span>
            </label>
          ))}
        </fieldset>
        <p class="muted">The button at the top switches between light and dark.</p>
      </article>

      <article class="card">
        <h3>Unit</h3>
        <div class="row">
          <select
            aria-label="Weight unit"
            value={settings.unit}
            onChange={(e) => update({ unit: e.currentTarget.value as Unit })}
          >
            <option value="kg">kg</option>
            <option value="lb">lb</option>
          </select>
          <span class="muted">Label only: logged weights aren't converted.</span>
        </div>
      </article>

      <article class="card">
        <h3>Your data</h3>
        <p>
          Everything is stored only on this device.{' '}
          {persisted === true && 'The browser has agreed to keep it.'}
          {persisted === false &&
            'The browser may clear it if storage runs low. Installing the app to your home screen helps.'}
        </p>
        <p class="muted">Backup export and import are coming in a later version.</p>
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
