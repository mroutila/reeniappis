import { useState } from 'preact/hooks';
import { downloadText } from '../lib/backup.ts';
import { plansToIcs } from '../lib/calendar.ts';
import { toDateInput } from '../lib/history.ts';
import { planFileName } from '../lib/plan.ts';
import { DAYS, scheduleStatus } from '../lib/schedule.ts';
import type { DayKey, Plan, Session } from '../lib/types.ts';

const WEEKS = [4, 8, 12, 16, 24, 36, 52];
const LENGTHS = [30, 45, 60, 75, 90];

interface Props {
  /** One plan, or all active plans in one file. */
  plans: Plan[];
  /** Finished sessions decide where a rotation continues from (active plans only). */
  sessions: Session[];
  isActive: boolean;
  /** The summary line; default "Add to calendar". */
  title?: string;
}

/** "Add to calendar": the schedule of one plan, or of all active plans, as an .ics file. */
export function CalendarExport({ plans, sessions, isActive, title = 'Add to calendar' }: Props) {
  const [start, setStart] = useState(toDateInput(new Date().toISOString()));
  const [weeks, setWeeks] = useState(8);
  const [timed, setTimed] = useState(false);
  const [time, setTime] = useState('18:00');
  const [minutes, setMinutes] = useState(60);
  // Training days per rotation plan.
  const [daysOf, setDaysOf] = useState<Record<string, DayKey[]>>({});
  const daysFor = (id: string): DayKey[] => daysOf[id] ?? ['mon', 'wed', 'fri'];
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  const several = plans.length > 1;
  const unscheduled = plans.filter((p) => !p.schedule);
  if (unscheduled.length > 0) {
    return (
      <p class="muted">
        {several
          ? `Add a schedule to ${unscheduled.map((p) => p.name).join(' and ')} in the editor to put your active plans in your calendar.`
          : 'Add a schedule (weekdays or rotation) in the editor to put this plan in your calendar.'}
      </p>
    );
  }
  const rotations = plans.filter((p) => p.schedule?.type === 'rotation');

  const download = () => {
    setMsg('');
    setError('');
    const [y, m, d] = start.split('-').map(Number);
    const [hh, mm] = time.split(':').map(Number);
    const startOf = (plan: Plan): string | undefined => {
      if (plan.schedule?.type !== 'rotation' || !isActive) return undefined;
      const st = scheduleStatus(plan, sessions);
      return st.kind === 'next' ? st.workout.id : st.kind === 'done' ? st.next?.workout.id : undefined;
    };
    const appUrl = /^https?:/.test(window.location.href) ? window.location.href.split('#')[0] : undefined;
    const r = plansToIcs(
      plans.map((plan) => ({ plan, days: plan.schedule?.type === 'rotation' ? daysFor(plan.id) : undefined, startWorkoutId: startOf(plan) })),
      {
        start: y && m && d ? new Date(y, m - 1, d) : new Date(),
        weeks,
        time: timed && Number.isFinite(hh) && Number.isFinite(mm) ? { hour: hh, minute: mm, minutes } : undefined,
        appUrl,
      },
      several ? 'Reeniäppi' : plans[0].name,
    );
    if (!r.ok) {
      setError(r.error);
      return;
    }
    const name = several ? 'reeniappi-active-plans.ics' : planFileName(plans[0].name).replace(/\.json$/, '.ics');
    downloadText(r.ics, name, 'text/calendar');
    setMsg(`Saved ${name} with ${r.events} ${rotations.length ? 'events' : `repeating event${r.events === 1 ? '' : 's'}`} for ${weeks} weeks. Open it to add them to your calendar.`);
  };

  return (
    <details class="calendar">
      <summary>{title}</summary>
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

      {rotations.map((plan) => {
        const days = daysFor(plan.id);
        return (
          <fieldset class="day-picks" key={plan.id}>
            <legend class="muted">
              {several ? `Days you train ${plan.name}` : 'Days you train'} (the rotation fills them in order)
            </legend>
            {DAYS.map((d) => (
              <label key={d.key} class={`day-pick${days.includes(d.key) ? ' on' : ''}`}>
                <input
                  type="checkbox"
                  checked={days.includes(d.key)}
                  onChange={(e) => {
                    const on = e.currentTarget.checked;
                    setDaysOf((cur) => {
                      const was = cur[plan.id] ?? ['mon', 'wed', 'fri'];
                      return { ...cur, [plan.id]: on ? [...was, d.key] : was.filter((k) => k !== d.key) };
                    });
                  }}
                />
                <span>{d.short}</span>
              </label>
            ))}
          </fieldset>
        );
      })}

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
