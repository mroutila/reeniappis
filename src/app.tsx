import { useEffect, useRef, useState } from 'preact/hooks';
import { BackupReminder } from './components/BackupReminder.tsx';
import { backupDue, backupFileName, backupJson, downloadText, SNOOZE_DAYS } from './lib/backup.ts';
import type { Data } from './lib/db.ts';
import { loadAll, requestPersist, saveMealLog, saveOverride, saveSession, saveSettings } from './lib/db.ts';
import { registerServiceWorker } from './lib/pwa.ts';
import { applyTheme, effectiveTheme, onSystemThemeChange } from './lib/theme.ts';
import type { MealLog, Override, Session, Settings, Theme } from './lib/types.ts';
import { Food } from './screens/Food.tsx';
import { History } from './screens/History.tsx';
import { PlanScreen } from './screens/PlanScreen.tsx';
import { SettingsScreen } from './screens/SettingsScreen.tsx';
import { Train } from './screens/Train.tsx';

type Tab = 'train' | 'food' | 'history' | 'plan' | 'settings';
const TABS: { id: Tab; label: string }[] = [
  { id: 'train', label: 'Train' },
  { id: 'food', label: 'Food' },
  { id: 'history', label: 'History' },
  { id: 'plan', label: 'Plan' },
  { id: 'settings', label: 'Settings' },
];

export function App() {
  const [data, setData] = useState<Data | null>(null);
  const [tab, setTab] = useState<Tab>('train');
  const [loadError, setLoadError] = useState('');
  const [, setSystemTick] = useState(0);
  const [applyUpdate, setApplyUpdate] = useState<(() => void) | null>(null);
  const [backupNote, setBackupNote] = useState('');
  // Opening the Plans tab straight into the editor (from the welcome screen).
  const [planIntent, setPlanIntent] = useState<'new' | null>(null);
  // Saving happens in the background; if it fails (storage full, private mode) the user must hear about it.
  const [saveError, setSaveError] = useState('');
  // Latest settings, so two quick changes in a row build on each other instead of the second overwriting the first.
  const settingsRef = useRef<Settings | null>(null);
  if (data) settingsRef.current = data.settings;
  const theme: Theme = data?.settings.theme ?? 'system';

  useEffect(() => {
    if (data) applyTheme(theme);
  }, [theme, data !== null]);

  // When following the device setting, re-render so the toggle icon matches.
  useEffect(() => onSystemThemeChange(() => {
    setSystemTick((n) => n + 1);
    if (theme === 'system') applyTheme('system');
  }), [theme]);

  const reload = async () => {
    const d = await loadAll();
    setData(d);
    return d;
  };

  useEffect(() => {
    reload()
      .catch((e: unknown) => setLoadError(e instanceof Error ? e.message : String(e)));
    void requestPersist();
    registerServiceWorker((apply) => setApplyUpdate(() => apply));
    // Any save awaited in a button handler that fails ends up here.
    const onRejection = (e: PromiseRejectionEvent) => reportSaveError(e.reason);
    window.addEventListener('unhandledrejection', onRejection);
    return () => window.removeEventListener('unhandledrejection', onRejection);
  }, []);

  function reportSaveError(e: unknown) {
    const detail = e instanceof Error ? e.message : String(e);
    setSaveError(`Your last change couldn't be saved (${detail}). The device may be out of storage, or private browsing may block saving. Export a backup if you can.`);
  }

  if (loadError) {
    return (
      <div class="app">
        <p class="errors">Couldn't open the app's storage: {loadError}. Private browsing can block it.</p>
      </div>
    );
  }
  if (!data) return <div class="app loading">Loading…</div>;

  // Draft edits update the screen at once and save in the background.
  const onDraft = (s: Session) => {
    setData((d) => d && { ...d, sessions: [...d.sessions.filter((x) => x.id !== s.id), s] });
    saveSession(s).catch(reportSaveError);
  };
  const updateSettings = (patch: Partial<Settings>) => {
    const settings: Settings = { ...(settingsRef.current ?? data.settings), ...patch };
    settingsRef.current = settings;
    setData((d) => d && { ...d, settings: { ...d.settings, ...patch } });
    saveSettings(settings).catch(reportSaveError);
  };
  const setTheme = (t: Theme) => {
    applyTheme(t);
    updateSettings({ theme: t });
  };

  const hasDraft = data.sessions.some((s) => s.status === 'draft');
  const reminder = backupDue(data.settings, data.sessions);
  const backUpNow = () => {
    const now = new Date();
    downloadText(backupJson(data, now), backupFileName(now));
    updateSettings({ lastBackupAt: now.toISOString(), backupSnoozedUntil: undefined });
    setBackupNote(`Saved ${backupFileName(now)}. Keep it somewhere safe, e.g. cloud storage or email it to yourself.`);
  };
  const backUpLater = () =>
    updateSettings({ backupSnoozedUntil: new Date(Date.now() + SNOOZE_DAYS * 864e5).toISOString() });
  const isDark = effectiveTheme(theme) === 'dark';

  const onOverride = (o: Override) => {
    setData((d) => d && { ...d, overrides: [...d.overrides.filter((x) => x.exercise !== o.exercise), o] });
    saveOverride(o).catch(reportSaveError);
  };
  const onMealLog = (log: MealLog) => {
    setData((d) => d && { ...d, mealLogs: [...d.mealLogs.filter((x) => x.id !== log.id), log] });
    saveMealLog(log).catch(reportSaveError);
  };

  return (
    <div class="app">
      <header class="top">
        <h1>Reeniäppi</h1>
        <span class="plan-name">{data.plan?.name ?? ''}</span>
        <button
          type="button"
          class="theme-btn"
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Light mode' : 'Dark mode'}
          onClick={() => setTheme(isDark ? 'light' : 'dark')}
        >
          {isDark ? <SunIcon /> : <MoonIcon />}
        </button>
      </header>
      {saveError && (
        <div class="errors dismiss" role="alert">
          <span>
            <strong>!</strong> {saveError}
          </span>
          <button type="button" class="icon-btn" aria-label="Dismiss" onClick={() => setSaveError('')}>
            ×
          </button>
        </div>
      )}
      {reminder.due && !hasDraft && tab !== 'settings' && (
        <BackupReminder message={reminder.message} onBackup={backUpNow} onLater={backUpLater} />
      )}
      {backupNote && (
        <p class="ok dismiss" role="status">
          <span>✓ {backupNote}</span>
          <button type="button" class="icon-btn" aria-label="Dismiss" onClick={() => setBackupNote('')}>
            ×
          </button>
        </p>
      )}
      {applyUpdate && (
        <div class="update" role="status">
          <span>A new version is ready.</span>
          <button type="button" class="btn" onClick={applyUpdate}>
            Reload
          </button>
        </div>
      )}
      <main>
        {tab === 'train' && (
          <Train
            data={data}
            onDraft={onDraft}
            onOverride={onOverride}
            reload={reload}
            goPlan={(intent) => {
              setPlanIntent(intent ?? null);
              setTab('plan');
            }}
          />
        )}
        {tab === 'food' && <Food data={data} reload={reload} onMealLog={onMealLog} />}
        {tab === 'history' && <History data={data} reload={reload} />}
        {tab === 'plan' && <PlanScreen data={data} reload={reload} startNew={planIntent === 'new'} onStarted={() => setPlanIntent(null)} />}
        {tab === 'settings' && <SettingsScreen data={data} reload={reload} />}
      </main>
      <nav class="tabs" aria-label="Sections">
        {TABS.map((t) => (
          <button
            type="button"
            key={t.id}
            class={tab === t.id ? 'active' : ''}
            aria-current={tab === t.id ? 'page' : undefined}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  );
}

const SunIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">
    <circle cx="12" cy="12" r="4.5" />
    <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
  </svg>
);

const MoonIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true">
    <path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" />
  </svg>
);
