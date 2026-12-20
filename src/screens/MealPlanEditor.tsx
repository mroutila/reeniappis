import { useState } from 'preact/hooks';
import { Confirm } from '../components/Confirm.tsx';
import { NumInput } from '../components/NumInput.tsx';
import {
  addFood, addOption, checkMealPlan, type FoodFields, moveFood, moveOption, type OptionFields, removeFood, removeOption,
  renameMealPlan, setMealEnabled, setMealNotes, setTarget, updateFood, updateOption,
} from '../lib/mealPlanEdit.ts';
import { MAX_FOOD_NAME, MAX_ITEMS, MAX_MEAL_NOTE, MAX_OPTION_NAME, MAX_OPTION_NOTE, MAX_OPTIONS, optionLabel, optionMacroLine, SLOTS } from '../lib/meals.ts';
import type { FoodItem, MealOption, MealPlan, MealSlot } from '../lib/types.ts';

const MACRO_FIELDS = [
  { key: 'kcal', label: 'kcal', short: 'kcal' },
  { key: 'protein', label: 'Protein (g)', short: 'P' },
  { key: 'carbs', label: 'Carbs (g)', short: 'C' },
  { key: 'fat', label: 'Fat (g)', short: 'F' },
] as const;

interface Props {
  initial: MealPlan;
  isNew: boolean;
  /** New plans only: show "Use this meal plan", starting ticked or not. */
  activateDefault?: boolean;
  onSave: (plan: MealPlan, activate: boolean) => Promise<void>;
  onCancel: () => void;
}

export function MealPlanEditor({ initial, isNew, activateDefault, onSave, onCancel }: Props) {
  const [plan, setPlan] = useState<MealPlan>(initial);
  const [activate, setActivate] = useState(activateDefault ?? false);
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const dirty = plan !== initial;

  const change = (f: (p: MealPlan) => MealPlan) => {
    setPlan(f);
    setErrors([]);
  };

  const save = async () => {
    const r = checkMealPlan(plan);
    if (!r.ok) {
      setErrors(r.errors);
      return;
    }
    setSaving(true);
    try {
      await onSave(r.plan, activate);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section>
      <h2 class="h">{isNew ? 'New meal plan' : 'Edit meal plan'}</h2>

      <article class="card">
        <label class="field">
          <span class="muted">Meal plan name</span>
          <input type="text" value={plan.name} onInput={(e) => change((p) => renameMealPlan(p, e.currentTarget.value))} />
        </label>
        <p class="muted">Daily targets (optional)</p>
        <div class="macro-grid">
          {MACRO_FIELDS.map((m) => (
            <label class="field" key={m.key}>
              <span class="muted">{m.label}</span>
              <NumInput
                label={`Daily ${m.label} target`}
                value={plan.targets?.[m.key] ?? null}
                onCommit={(v) => change((p) => setTarget(p, m.key, v ?? undefined))}
              />
            </label>
          ))}
        </div>
      </article>

      {SLOTS.map(({ key, label }) => {
        const meal = plan.meals[key];
        return (
          <article class={`card${meal ? '' : ' card-off'}`} key={key}>
            <div class="card-head">
              <h3>{label}</h3>
              <label class="check">
                <input
                  type="checkbox"
                  checked={!!meal}
                  onChange={(e) => change((p) => setMealEnabled(p, key, e.currentTarget.checked))}
                />
                <span>In the plan</span>
              </label>
            </div>
            {meal && (
              <>
                <textarea
                  class="notes-in"
                  rows={1}
                  maxLength={MAX_MEAL_NOTE}
                  aria-label={`Notes for ${label}`}
                  placeholder="Meal notes (optional), e.g. Before training"
                  value={meal.notes ?? ''}
                  onInput={(e) => change((p) => setMealNotes(p, key, e.currentTarget.value))}
                />
                {meal.options.map((o, oi) => (
                  <OptionEditor
                    key={oi}
                    slot={key}
                    slotLabel={label}
                    option={o}
                    index={oi}
                    count={meal.options.length}
                    change={change}
                  />
                ))}
                <button
                  type="button"
                  class="btn ghost"
                  disabled={meal.options.length >= MAX_OPTIONS}
                  onClick={() => change((p) => addOption(p, key))}
                >
                  + Add alternative
                </button>
              </>
            )}
          </article>
        );
      })}

      {errors.length > 0 && (
        <div class="errors" role="alert">
          <p>
            <strong>! The meal plan can't be saved yet:</strong>
          </p>
          <ul>
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}

      <div class="finish">
        {activateDefault !== undefined && (
          <label class="check">
            <input type="checkbox" checked={activate} onChange={(e) => setActivate(e.currentTarget.checked)} />
            <span>Use this meal plan on the Food tab</span>
          </label>
        )}
        <button type="button" class="btn big" disabled={saving} onClick={save}>
          {isNew && activate ? 'Save and use this meal plan' : 'Save meal plan'}
        </button>
        {dirty ? (
          <Confirm label="Discard changes" question="Discard your changes to this meal plan?" confirmLabel="Discard" onConfirm={onCancel} />
        ) : (
          <button type="button" class="btn ghost" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </section>
  );
}

interface OptionProps {
  slot: MealSlot;
  slotLabel: string;
  option: MealOption;
  index: number;
  count: number;
  change: (f: (p: MealPlan) => MealPlan) => void;
}

function OptionEditor({ slot, slotLabel, option: o, index: oi, count, change }: OptionProps) {
  const name = `${slotLabel}, ${optionLabel(o, oi)}`;
  const upd = (patch: OptionFields) => change((p) => updateOption(p, slot, oi, patch));
  const updItem = (fi: number, patch: FoodFields) => change((p) => updateFood(p, slot, oi, fi, patch));
  const macros = optionMacroLine(o);
  return (
    <div class="option-edit">
      <div class="card-head">
        {count > 1 ? (
          <input
            class="title-in"
            type="text"
            maxLength={MAX_OPTION_NAME}
            aria-label={`Name of alternative ${oi + 1} for ${slotLabel}`}
            placeholder={`Option ${oi + 1} name`}
            value={o.name ?? ''}
            onInput={(e) => upd({ name: e.currentTarget.value })}
          />
        ) : (
          <span class="muted">Foods</span>
        )}
        {count > 1 && (
          <div class="icon-row">
            <button type="button" class="icon-btn" disabled={oi === 0} aria-label={`Move ${name} up`} onClick={() => change((p) => moveOption(p, slot, oi, -1))}>
              ↑
            </button>
            <button type="button" class="icon-btn" disabled={oi === count - 1} aria-label={`Move ${name} down`} onClick={() => change((p) => moveOption(p, slot, oi, 1))}>
              ↓
            </button>
            <button type="button" class="icon-btn" aria-label={`Remove ${name}`} onClick={() => change((p) => removeOption(p, slot, oi))}>
              ✕
            </button>
          </div>
        )}
      </div>

      {o.items.length === 0 && <p class="muted">No foods yet.</p>}
      <ul class="food-edit-list">
        {o.items.map((it, fi) => (
          <FoodRow
            key={fi}
            item={it}
            label={`${name}, food ${fi + 1}`}
            first={fi === 0}
            last={fi === o.items.length - 1}
            onChange={(patch) => updItem(fi, patch)}
            onMove={(dir) => change((p) => moveFood(p, slot, oi, fi, dir))}
            onRemove={() => change((p) => removeFood(p, slot, oi, fi))}
          />
        ))}
      </ul>
      <button type="button" class="btn ghost" disabled={o.items.length >= MAX_ITEMS} onClick={() => change((p) => addFood(p, slot, oi))}>
        + Add food
      </button>
      {macros && <p class="muted macro-line">{macros}</p>}

      <details class="option-extra" open={!!o.notes || MACRO_FIELDS.some((m) => o[m.key] !== undefined)}>
        <summary>Instructions and macros for the whole meal</summary>
        <textarea
          class="notes-in"
          rows={3}
          maxLength={MAX_OPTION_NOTE}
          aria-label={`Instructions for ${name}`}
          placeholder="How to make it, swaps… (optional)"
          value={o.notes ?? ''}
          onInput={(e) => upd({ notes: e.currentTarget.value })}
        />
        <p class="muted">If your plan gives macros for the meal rather than per food, enter them here. They're used when the foods have none.</p>
        <div class="macro-grid">
          {MACRO_FIELDS.map((m) => (
            <label class="field" key={m.key}>
              <span class="muted">{m.label}</span>
              <NumInput label={`${m.label} for ${name}`} value={o[m.key] ?? null} onCommit={(v) => upd({ [m.key]: v ?? undefined })} />
            </label>
          ))}
        </div>
      </details>
    </div>
  );
}

interface FoodRowProps {
  item: FoodItem;
  label: string;
  first: boolean;
  last: boolean;
  onChange: (patch: FoodFields) => void;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
}

function FoodRow({ item, label, first, last, onChange, onMove, onRemove }: FoodRowProps) {
  return (
    <li class="food-edit">
      <div class="food-edit-top">
        <input
          type="text"
          maxLength={MAX_FOOD_NAME}
          aria-label={`${label} name`}
          placeholder="Food, e.g. Oats"
          value={item.name}
          onInput={(e) => onChange({ name: e.currentTarget.value })}
        />
        <NumInput label={`${label} amount`} placeholder="Amount" value={item.amount ?? null} onCommit={(v) => onChange({ amount: v ?? undefined })} />
        <input
          type="text"
          class="unit-in"
          maxLength={12}
          aria-label={`${label} unit`}
          placeholder="g"
          value={item.unit ?? ''}
          onInput={(e) => onChange({ unit: e.currentTarget.value.trim() ? e.currentTarget.value : undefined })}
        />
      </div>
      <div class="food-edit-bottom">
        {MACRO_FIELDS.map((m) => (
          <NumInput
            key={m.key}
            label={`${label} ${m.label}`}
            placeholder={m.short}
            value={item[m.key] ?? null}
            onCommit={(v) => onChange({ [m.key]: v ?? undefined })}
          />
        ))}
        <div class="icon-row">
          <button type="button" class="icon-btn" disabled={first} aria-label={`Move ${label} up`} onClick={() => onMove(-1)}>
            ↑
          </button>
          <button type="button" class="icon-btn" disabled={last} aria-label={`Move ${label} down`} onClick={() => onMove(1)}>
            ↓
          </button>
          <button type="button" class="icon-btn" aria-label={`Remove ${label}`} onClick={onRemove}>
            ✕
          </button>
        </div>
      </div>
    </li>
  );
}
