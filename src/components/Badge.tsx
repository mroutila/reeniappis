import type { Suggestion } from '../lib/progression.ts';
import { fmt } from '../lib/util.ts';

/** "↑ +2.5 kg" marker for a suggestion that went up. Arrow + amount, so colour isn't the only signal. */
export function Badge({ s, unit }: { s: Suggestion; unit: string }) {
  if (!s.increased) return null;
  return (
    <span class="badge" title={s.reason}>
      ↑ +{fmt(s.amount)} {unit}
    </span>
  );
}
