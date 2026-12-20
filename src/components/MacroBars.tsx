import { type DayTotals, MACRO_LABELS, macroUnit } from '../lib/mealDay.ts';

/** The bar scale runs to 150% so overshooting shows; the plan sits at the 100% mark. */
const SCALE = 150;
const pos = (pct: number) => `${(Math.min(pct, SCALE) / SCALE) * 100}%`;
const fmtN = (n: number) => (Math.round(n * 10) / 10).toLocaleString();

/** One horizontal bar per macro: eaten against planned, with the plan marked at 100%. */
export function MacroBars({ totals }: { totals: DayTotals }) {
  const rows =
    totals.macros.length > 0
      ? totals.macros.map((m) => ({
          key: m.macro,
          label: MACRO_LABELS[m.macro],
          value: `${fmtN(m.eaten)} of ${fmtN(m.planned)} ${macroUnit(m.macro)}`,
          percent: m.percent,
        }))
      : [
          {
            key: 'meals',
            label: 'Meals',
            value: `${totals.mealsEaten} of ${totals.mealsPlanned}`,
            percent: totals.mealsPlanned ? Math.round((totals.mealsEaten / totals.mealsPlanned) * 100) : 0,
          },
        ];
  return (
    <div class="macro-bars">
      {rows.map((r) => (
        <div class="mbar" key={r.key} role="img" aria-label={`${r.label}: ${r.value}, ${r.percent}% of plan`}>
          <div class="mbar-head">
            <span class="mbar-label">{r.label}</span>
            <span class="mbar-value">
              {r.value} <strong>{r.percent}%</strong>
            </span>
          </div>
          <div class="mbar-track" title={`${r.percent}% of plan`}>
            <div class="mbar-fill" style={{ width: pos(r.percent) }} />
            <div class="mbar-plan" style={{ left: pos(100) }} />
          </div>
        </div>
      ))}
      <div class="mbar-axis" aria-hidden="true">
        <span style={{ left: '0%' }}>0%</span>
        <span style={{ left: pos(100) }}>Plan</span>
      </div>
    </div>
  );
}
