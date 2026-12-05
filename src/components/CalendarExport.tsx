import { useState } from 'preact/hooks';
import { downloadText } from '../lib/backup.ts';
import { planToIcs } from '../lib/calendar.ts';
import { toDateInput } from '../lib/history.ts';
import { planFileName } from '../lib/plan.ts';
import { DAYS, scheduleStatus } from '../lib/schedule.ts';
import type { DayKey, Plan, Session } from '../lib/types.ts';

const WEEKS = [4, 8, 12, 16, 24, 36, 52];
const LENGTHS = [30, 45, 60, 75, 90];

interface Props {
  plan: Plan;
  /** Finished sessions decide where a rotation continues from (active plan only). */
  sessions: Session[];
  isActive: boolean;
}

/** "Add to calendar": the plan's schedule as an .ics file. */
export function CalendarExport({ plan, sessions, isActive }: Props) {
  const [start, setStart] = useState(toDateInput(new Date().toISOString()));
  const [weeks, setWeeks] = useState(8);
  const [timed, setTimed] = useState(false);
  const [time, setTime] = useState('18:00');
  const [minutes, setMinutes] = useState(60);
  const [days, setDays] = useState<DayKey[]>(['mon', 'wed', 'fri']);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  if (!plan.schedule) {
    return <p class="muted">Add a schedule (weekdays or rotation) in the editor to put this plan in your calendar.</p>;
  }
  const rotation = plan.schedule.type === 'rotation';

  const download = () => {
    setMsg('');
    setError('');
    const [y, m, d] = start.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    let startWorkoutId: string | undefined;
    if (rotation && isActive) {
      const st = scheduleStatus(plan, sessions);
      startWorkoutId = st.kind === 'next' ? st.workout.id : st.kind === 'done' ? st.next?.workout.id : undefined;
    }
    const appUrl = /^https?:/.test(window.location.href) ? window.location.href.split('#')[0] : undefined;
    const r = planToIcs(plan, {
      start: y && m && d ? new Date(y, m - 1, d) : new Date(),
      weeks,
      time: timed && Number.isFinite(hh) && Number.isFinite(mm) ? { hour: hh, minute: mm, minutes } : undefined,
      days: rotation ? days : undefined,
      startWorkoutId,
      appUrl,
    });
    if (!r.ok) {
      setError(r.error);
      return;
    }
    const name = planFileName(plan.name).replace(/\.json$/, '.ics');
    downloadText(r.ics, name, 'text/calendar');
    setMsg(
      rotation
        ? `Saved ${name} with ${r.events} workouts. Open it to add them to your calendar.`
        : `Saved ${name}: ${r.events} repeating workout${r.events === 1 ? '' : 's'} for ${weeks} weeks. Open it to add to your calendar.`,
    );
  };

  return (
    <details class="calendar">
      <summary>Add to calendar</summary>
      <div class="form-grid">
        <label>
          <span class="muted">Start from</span>
          <input type="date" value={start} onInput={(e) => setStart(e.currentTarget.value)} />
        </label>
        <label>
          <span class="muted">For</span>
          <select value={String(weeks)} onChange={(e) => setWeeks(Number(e.currentTarget.value))}>
            {WEEKS.map((w) => (
              <option key={w} value={String(w)}>
                {w} weeks
              </option>
            ))}
          </select>
        </label>
      </div>

      {rotation && (
        <fieldset class="day-picks">
          <legend class="muted">Days you train (the rotation fills them in order)</legend>
          {DAYS.map((d) => (
            <label key={d.key} class={`day-pick${days.includes(d.key) ? ' on' : ''}`}>
              <input
                type="checkbox"
                checked={days.includes(d.key)}
                onChange={(e) =>
                  setDays((cur) => (e.currentTarget.checked ? [...cur, d.key] : cur.filter((k) => k !== d.key)))
                }
              />
              <span>{d.short}</span>
            </label>
          ))}
        </fieldset>
      )}

      <label class="check">
        <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.currentTarget.checked)} />
        <span>Set a time (otherwise all-day events)</span>
      </label>
      {timed && (
        <div class="form-grid">
          <label>
            <span class="muted">Time</span>
            <input type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
          </label>
          <label>
            <span class="muted">Length</span>
            <select value={String(minutes)} onChange={(e) => setMinutes(Number(e.currentTarget.value))}>
              {LENGTHS.map((n) => (
                <option key={n} value={String(n)}>
                  {n} min
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      <button type="button" class="btn" onClick={download}>
        Download calendar file
      </button>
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
      <p class="muted hint">
        iPhone: open the file and tap <strong>Add All</strong>. Google Calendar: on a computer, Settings → Import &amp;
        export → Import. Each event lists the workout's exercises. Exporting again adds a second copy in most
        calendars, so remove the old events first.
      </p>
    </details>
  );
}
