import { useEffect, useState } from 'preact/hooks';

type Parsed = number | null | 'invalid';

/** Accepts "62,5" as well as "62.5" (Finnish keyboards). Empty → null. */
function parse(text: string, integer: boolean): Parsed {
  const t = text.trim().replace(',', '.');
  if (t === '') return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n < 0) return 'invalid';
  if (integer && !Number.isInteger(n)) return 'invalid';
  return n;
}

interface Props {
  value: number | null;
  onCommit: (v: number | null) => void;
  label: string;
  integer?: boolean;
  placeholder?: string;
}

/** Text input for numbers that keeps what the user is typing ("62.") and commits valid values. */
export function NumInput({ value, onCommit, label, integer = false, placeholder }: Props) {
  const [text, setText] = useState(value == null ? '' : String(value));
  const invalid = parse(text, integer) === 'invalid';

  // Follow outside changes (e.g. a manual override) without clobbering what is being typed.
  useEffect(() => {
    if (parse(text, integer) !== value) setText(value == null ? '' : String(value));
  }, [value]);

  return (
    <input
      class={`num-in${invalid ? ' invalid' : ''}`}
      type="text"
      inputMode={integer ? 'numeric' : 'decimal'}
      autoComplete="off"
      aria-label={label}
      aria-invalid={invalid}
      placeholder={placeholder}
      value={text}
      onInput={(e) => {
        const t = e.currentTarget.value;
        setText(t);
        const p = parse(t, integer);
        if (p !== 'invalid') onCommit(p);
      }}
    />
  );
}
