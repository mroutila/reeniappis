import { useState } from 'preact/hooks';
import { downloadText } from '../lib/backup.ts';
import type { Data } from '../lib/db.ts';
import { Confirm } from '../components/Confirm.tsx';
import { deleteMealPlan, saveMealPlan, setActiveMealPlan } from '../lib/db.ts';
import { duplicateMealPlan, newMealPlan } from '../lib/mealPlanEdit.ts';
import {
  chosenOption, isEaten, itemLabel, mealLogFor, mealLogId, mealPlanToJson, optionLabel, optionMacroLine, parseMealPlan, plannedSlots, SLOTS,
} from '../lib/meals.ts';
import { planFileName } from '../lib/plan.ts';
import { sampleMealPlan } from '../lib/sampleMealPlan.ts';
import type { MealLog, MealOption, MealPlan } from '../lib/types.ts';
import { dayKeyOf } from '../lib/weight.ts';
import { MealPlanEditor } from './MealPlanEditor.tsx';
import { NumInput } from '../components/NumInput.tsx';
import { dayItems, dayTotals, eatenMacro, hasChanges, MACRO_LABELS, macroUnit, resetDay, withAmount, withExtras } from '../lib/mealDay.ts';
import { MACROS, MAX_FOOD_NAME, MAX_ITEMS } from '../lib/meals.ts';
import type { FoodItem, Meal, MealSlot } from '../lib/types.ts';

interface Editing {
  plan: MealPlan;
  isNew: boolean;
}

const SAMPLE_JSON = `${JSON.stringify(sampleMealPlan, null, 2)}\n`;

interface Props {
  data: Data;
  reload: () => Promise<unknown>;
  onMealLog: (log: MealLog) => void;
}

/** Today's meals from the active meal plan, ticked off as they are eaten. */
export function Food({ data, reload, onMealLog }: Props) {
  const plan = data.mealPlan;
  const today = dayKeyOf(new Date());
  const [editing, setEditing] = useState<Editing | null>(null);
  const [msg, setMsg] = useState('');

  if (editing) {
    return (
      <MealPlanEditor
        initial={editing.plan}
        isNew={editing.isNew}
        activateDefault={editing.isNew ? !plan : undefined}
        onCancel={() => setEditing(null)}
        onSave={async (p, activate) => {
          await saveMealPlan(p, editing.isNew ? activate || !plan : false);
          await reload();
          setEditing(null);
          setMsg(editing.isNew ? `Created "${p.name}".` : `Saved "${p.name}".`);
          window.scrollTo(0, 0);
        }}
      />
    );
  }

  if (!plan) {
    return (
      <section>
        <h2 class="h">Food</h2>
        <p class="lead-text">Follow your meal plan: the same five meals every day, ticked off as you eat them.</p>
        <MealPlanImport data={data} reload={reload} first />
        <article class="card">
          <h3>Or build one here</h3>
          <p class="muted">Add your meals, alternatives and foods in the app. Macros are optional.</p>
          <button type="button" class="btn" onClick={() => setEditing({ plan: newMealPlan(), isNew: true })}>
            Create a meal plan
          </button>
        </article>
      </section>
    );
  }

  const others = data.mealPlans.filter((m) => m.id !== plan.id).sort((a, b) => a.name.localeCompare(b.name));

  const slots = plannedSlots(plan);
  const eatenCount = slots.filter((s) => isEaten(data.mealLogs, today, s)).length;
  const totals = dayTotals(plan, data.mealLogs, today);
  const dayLine = totals.macros
    .map((m) => `${m.macro === 'kcal' ? '' : `${MACRO_LABELS[m.macro]} `}${Math.round(m.eaten)} / ${Math.round(m.planned)} ${macroUnit(m.macro)}`)
    .join(' · ');

  return (
    <section>
      <div class="session-head">
        <h2 class="h">Food</h2>
        <span class="muted">{plan.name}</span>
      </div>
      {msg && (
        <p class="ok" role="status">
          ✓ {msg}
        </p>
      )}
      <p class="food-progress">
        <strong>
          {eatenCount} of {slots.length}
        </strong>{' '}
        meals eaten today
      </p>
      {dayLine && <p class="day-total muted">{dayLine}</p>}

      {slots.map((slot) => {
        const meal = plan.meals[slot];
        if (!meal) return null;
        return <MealCard key={slot} meal={meal} slot={slot} today={today} logs={data.mealLogs} onMealLog={onMealLog} />;
      })}

      <h3 class="section-title">Meal plans</h3>
      <article class="card featured">
        <p class="eyebrow">In use</p>
        <h3>{plan.name}</h3>
        <p class="muted">{planSummary(plan)}</p>
        <div class="row">
          <button type="button" class="btn" onClick={() => setEditing({ plan, isNew: false })}>
            Edit
          </button>
          <button type="button" class="btn ghost" onClick={() => setEditing({ plan: duplicateMealPlan(plan), isNew: true })}>
            Duplicate
          </button>
        </div>
        <ExportMealPlan plan={plan} />
        <Confirm
          label="Delete meal plan"
          question={`Delete "${plan.name}"?${others.length ? ' Your newest other meal plan takes over.' : ''} Meals you've ticked off are kept.`}
          confirmLabel="Delete meal plan"
          onConfirm={async () => {
            await deleteMealPlan(plan.id);
            await reload();
            setMsg(`Deleted "${plan.name}".`);
          }}
        />
      </article>

      {others.map((m) => (
        <article class="card" key={m.id}>
          <h3>{m.name}</h3>
          <p class="muted">{planSummary(m)}</p>
          <div class="row">
            <button
              type="button"
              class="btn"
              onClick={async () => {
                await setActiveMealPlan(m.id);
                await reload();
                setMsg(`"${m.name}" is now your meal plan.`);
                window.scrollTo(0, 0);
              }}
            >
              Use this meal plan
            </button>
            <button type="button" class="btn ghost" onClick={() => setEditing({ plan: m, isNew: false })}>
              Edit
            </button>
            <button type="button" class="btn ghost" onClick={() => setEditing({ plan: duplicateMealPlan(m), isNew: true })}>
              Duplicate
            </button>
          </div>
          <ExportMealPlan plan={m} />
          <Confirm
            label="Delete meal plan"
            question={`Delete "${m.name}"? Meals you've ticked off are kept.`}
            confirmLabel="Delete meal plan"
            onConfirm={async () => {
              await deleteMealPlan(m.id);
              await reload();
              setMsg(`Deleted "${m.name}".`);
            }}
          />
        </article>
      ))}

      <article class="card">
        <h3>Add a meal plan</h3>
        <p class="muted">Keep several, e.g. one for training days or a cut, and switch between them. Your ticked-off meals stay.</p>
        <button type="button" class="btn" onClick={() => setEditing({ plan: newMealPlan(), isNew: true })}>
          Create a meal plan
        </button>
        <details>
          <summary>Import a meal plan</summary>
          <MealPlanImport data={data} reload={reload} first={false} />
        </details>
      </article>
    </section>
  );
}

interface MealCardProps {
  meal: Meal;
  slot: MealSlot;
  today: string;
  logs: MealLog[];
  onMealLog: (log: MealLog) => void;
}

/** One of today's meals: pick the alternative, tick it eaten, and change amounts for today. */
function MealCard({ meal, slot, today, logs, onMealLog }: MealCardProps) {
  const [editing, setEditing] = useState(false);
  const current = mealLogFor(logs, today, slot);
  const eaten = !!current?.eaten;
  const label = SLOTS.find((s) => s.key === slot)?.label ?? slot;
  const option = chosenOption(logs, today, slot, meal);
  const chosen = meal.options[option] ?? meal.options[0];
  const base: MealLog = current ?? { id: mealLogId(today, slot), date: today, slot, eaten: false };
  const save = (next: MealLog) => onMealLog({ ...next, option: next.option ?? option });
  const items = chosen ? dayItems(chosen, current) : [];
  const changed = hasChanges(current);
  const macros = !chosen ? '' : changed ? dayMacroLine(chosen, current) : optionMacroLine(chosen);

  return (
    <article class={`card meal${eaten ? ' card-done' : ''}`}>
      <div class="card-head">
        <h3>{label}</h3>
        <button
          type="button"
          class={`tick wide-tick${eaten ? ' on' : ''}`}
          aria-pressed={eaten}
          aria-label={`${label} eaten`}
          onClick={() => save({ ...base, eaten: !eaten })}
        >
          {eaten ? '✓ Eaten' : 'Mark eaten'}
        </button>
      </div>
      {meal.notes && <p class="note">{meal.notes}</p>}
      {meal.options.length > 1 && (
        <div class="options" role="group" aria-label={`${label} options`}>
          {meal.options.map((o, i) => (
            <button
              type="button"
              key={i}
              class={`option-chip${i === option ? ' on' : ''}`}
              aria-pressed={i === option}
              onClick={() => {
                if (i === option) return;
                // Changed amounts belong to the alternative they were made for; extras stay.
                const { changes: _c, ...rest } = base;
                save({ ...rest, option: i });
              }}
            >
              {optionLabel(o, i)}
            </button>
          ))}
        </div>
      )}
      {items.length > 0 ? (
        <ul class="food-list">
          {items.map((d, i) => (
            <li key={i} class={d.extra ? 'extra' : d.plannedAmount !== undefined ? 'changed' : undefined}>
              {itemLabel(d.item)}
              {d.plannedAmount !== undefined && (
                <span class="was">
                  {' '}
                  (plan {Math.round(d.plannedAmount * 10) / 10}
                  {d.item.unit ? ` ${d.item.unit}` : ''})
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p class="muted">No foods listed.</p>
      )}
      {macros && (
        <p class="muted macro-line">
          {changed ? 'Today: ' : ''}
          {macros}
        </p>
      )}
      {chosen?.notes && (
        <details class="option-notes">
          <summary>Instructions</summary>
          <p>{chosen.notes}</p>
        </details>
      )}
      {chosen && !editing && (
        <div class="row">
          <button type="button" class="btn ghost" onClick={() => setEditing(true)}>
            {changed ? 'Edit today’s changes' : 'Change for today'}
          </button>
        </div>
      )}
      {chosen && editing && (
        <DayEditor
          option={chosen}
          log={{ ...base, option }}
          label={label}
          onChange={save}
          onDone={() => setEditing(false)}
        />
      )}
    </article>
  );
}

function dayMacroLine(o: MealOption, log: MealLog | undefined): string {
  return MACROS.map((m) => {
    const v = eatenMacro(o, log, m);
    if (v === undefined) return '';
    return m === 'kcal' ? `${v} kcal` : `${m === 'protein' ? 'P' : m === 'carbs' ? 'C' : 'F'} ${v} g`;
  })
    .filter(Boolean)
    .join(' · ');
}

interface DayEditorProps {
  option: MealOption;
  log: MealLog;
  label: string;
  onChange: (log: MealLog) => void;
  onDone: () => void;
}

const EMPTY_EXTRA: FoodItem = { name: '', unit: 'g' };

/** Today only: change how much of each food, or add foods. The plan itself doesn't change. */
function DayEditor({ option, log, label, onChange, onDone }: DayEditorProps) {
  const [extra, setExtra] = useState<FoodItem>(EMPTY_EXTRA);
  const extras = log.extras ?? [];
  const perMealOnly = option.items.every((it) => MACROS.every((m) => it[m] === undefined)) && MACROS.some((m) => option[m] !== undefined);
  const setField = (patch: Partial<FoodItem>) =>
    setExtra((e) => {
      const next: FoodItem = { ...e };
      for (const [k, v] of Object.entries(patch)) {
        if (v === undefined) delete (next as unknown as Record<string, unknown>)[k];
        else (next as unknown as Record<string, unknown>)[k] = v;
      }
      return next;
    });

  return (
    <div class="day-edit">
      <p class="muted">Changes apply to today only. The meal plan stays as it is.</p>
      {option.items.map((it, i) =>
        it.amount === undefined ? null : (
          <div class="day-edit-row" key={i}>
            <span>{it.name}</span>
            <NumInput
              label={`${label}, ${it.name}, amount today`}
              placeholder={String(it.amount)}
              value={log.changes?.[String(i)] ?? it.amount}
              onCommit={(v) => v != null && onChange(withAmount(log, option, i, v))}
            />
            <span class="unit">{it.unit ?? ''}</span>
          </div>
        ),
      )}
      {perMealOnly && (
        <p class="muted">This meal's macros are given for the whole meal, so changed amounts don't change its totals. Extra foods with macros do add.</p>
      )}

      {extras.length > 0 && (
        <>
          <h4 class="sub">Added today</h4>
          {extras.map((x, i) => (
            <div class="day-edit-row" key={i}>
              <span>{itemLabel(x)}</span>
              <span class="muted">{x.kcal !== undefined ? `${x.kcal} kcal` : ''}</span>
              <button
                type="button"
                class="icon-btn"
                aria-label={`Remove ${x.name}`}
                onClick={() => onChange(withExtras(log, extras.filter((_, j) => j !== i)))}
              >
                ✕
              </button>
            </div>
          ))}
        </>
      )}

      {extras.length < MAX_ITEMS && (
        <div class="extra-form">
          <h4 class="sub">Add a food</h4>
          <div class="food-edit-top">
            <input
              type="text"
              maxLength={MAX_FOOD_NAME}
              aria-label="Food name"
              placeholder="Food, e.g. Banana"
              value={extra.name}
              onInput={(e) => setField({ name: e.currentTarget.value })}
            />
            <NumInput label="Amount" placeholder="Amount" value={extra.amount ?? null} onCommit={(v) => setField({ amount: v ?? undefined })} />
            <input
              type="text"
              class="unit-in"
              maxLength={12}
              aria-label="Unit"
              placeholder="g"
              value={extra.unit ?? ''}
              onInput={(e) => setField({ unit: e.currentTarget.value.trim() ? e.currentTarget.value.trim() : undefined })}
            />
          </div>
          <div class="macro-grid">
            {MACROS.map((m) => (
              <NumInput
                key={m}
                label={`${MACRO_LABELS[m]} (${macroUnit(m)})`}
                placeholder={m === 'kcal' ? 'kcal' : `${m[0].toUpperCase()} g`}
                value={extra[m] ?? null}
                onCommit={(v) => setField({ [m]: v ?? undefined })}
              />
            ))}
          </div>
          <button
            type="button"
            class="btn ghost"
            disabled={!extra.name.trim()}
            onClick={() => {
              onChange(withExtras(log, [...extras, { ...extra, name: extra.name.trim() }]));
              setExtra(EMPTY_EXTRA);
            }}
          >
            + Add to today
          </button>
        </div>
      )}

      <div class="row">
        <button type="button" class="btn" onClick={onDone}>
          Done
        </button>
        {hasChanges(log) && (
          <button
            type="button"
            class="btn ghost"
            onClick={() => {
              onChange(resetDay(log));
              setExtra(EMPTY_EXTRA);
            }}
          >
            Back to plan
          </button>
        )}
      </div>
    </div>
  );
}

/** "5 meals · 13 alternatives · 2800 kcal target" */
function planSummary(p: MealPlan): string {
  const slots = plannedSlots(p);
  const options = slots.reduce((n, s) => n + (p.meals[s]?.options.length ?? 0), 0);
  const parts = [`${slots.length} meal${slots.length === 1 ? '' : 's'}`];
  if (options > slots.length) parts.push(`${options} alternatives`);
  if (p.targets?.kcal) parts.push(`${p.targets.kcal} kcal target`);
  return parts.join(' · ');
}

function ExportMealPlan({ plan }: { plan: MealPlan }) {
  const [msg, setMsg] = useState('');
  const fileName = planFileName(plan.name);
  return (
    <div class="export">
      <div class="row">
        <button
          type="button"
          class="btn ghost"
          onClick={() => {
            downloadText(mealPlanToJson(plan), fileName);
            setMsg(`Saved ${fileName} to your downloads.`);
          }}
        >
          Export
        </button>
        <button
          type="button"
          class="btn ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(mealPlanToJson(plan));
              setMsg('Meal plan copied.');
            } catch {
              setMsg("Couldn't copy here. Use Export instead.");
            }
          }}
        >
          Copy JSON
        </button>
      </div>
      {msg && (
        <p class="muted" role="status">
          {msg}
        </p>
      )}
    </div>
  );
}

/** Import a meal plan from a file or pasted JSON, or start from the sample. */
function MealPlanImport({ data, reload, first }: { data: Data; reload: () => Promise<unknown>; first: boolean }) {
  const [text, setText] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [msg, setMsg] = useState('');

  const doImport = async (input: unknown) => {
    setMsg('');
    const r = parseMealPlan(input);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setErrors([]);
    await saveMealPlan(r.plan, true);
    await reload();
    setText('');
    setMsg(`Imported "${r.plan.name}". It's now your meal plan.`);
  };

  const onFile = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    const content = await file.text();
    input.value = '';
    setText(content);
    await doImport(content);
  };

  return (
    <div class={first ? 'card' : 'import-inline'}>
      {first && <h3>Get started</h3>}
      <p class="muted">
        Import a meal plan as JSON, for example one written with an AI{data.mealPlans.length > 0 ? '' : ', or try the sample'}. Macros (kcal,
        protein, carbs, fat) are optional.
      </p>
      <label class="btn file">
        Choose file…
        <input type="file" accept=".json,application/json,text/plain" onChange={onFile} />
      </label>
      <textarea
        aria-label="Meal plan JSON"
        placeholder='{ "name": "My meals", "meals": { "breakfast": { "items": [ … ] } } }'
        rows={5}
        value={text}
        onInput={(e) => setText(e.currentTarget.value)}
      />
      <div class="row">
        <button type="button" class="btn ghost" disabled={!text.trim()} onClick={() => doImport(text)}>
          Import pasted JSON
        </button>
        <button type="button" class="btn ghost" onClick={() => doImport(sampleMealPlan)}>
          Load sample meal plan
        </button>
        <button
          type="button"
          class="btn ghost"
          onClick={() => {
            downloadText(SAMPLE_JSON, 'sample-meal-plan.json');
            setMsg('Saved sample-meal-plan.json. Edit it, or give it to an AI as an example, then import it here.');
          }}
        >
          Download sample JSON
        </button>
      </div>
      {errors.length > 0 && (
        <div class="errors" role="alert">
          <p>
            <strong>! The meal plan wasn't imported.</strong> Fix these and try again:
          </p>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {msg && (
        <p class="ok" role="status">
          ✓ {msg}
        </p>
      )}
      <details>
        <summary>See the meal plan format</summary>
        <p class="muted">
          A meal has either <code>items</code> (one choice) or <code>options</code>: alternatives, each with an optional{' '}
          <code>name</code>, <code>notes</code> and its own <code>items</code>; you pick each day which one you had. If your plan gives
          macros per meal rather than per food, put <code>kcal</code>, <code>protein</code>, <code>carbs</code> and <code>fat</code> on the
          option. Daily <code>targets</code> on the plan are optional. Meals: <code>breakfast</code>, <code>snack</code>, <code>lunch</code>, <code>dinner</code>, <code>evening</code> (or{' '}
          <code>aamupala</code>, <code>välipala</code>, <code>lounas</code>, <code>illallinen</code>, <code>iltapala</code>). Leave out
          any you don't eat. Each food has <code>food</code> (its name) and optional <code>amount</code>, <code>unit</code>,{' '}
          <code>kcal</code>, <code>protein</code>, <code>carbs</code> and <code>fat</code> for that amount. A meal can have{' '}
          <code>notes</code>.
        </p>
        <pre>{SAMPLE_JSON}</pre>
      </details>
    </div>
  );
}
