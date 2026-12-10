import { useEffect, useState, type ReactNode } from 'react';

/** 空欄 = undefined を許す数値入力（required の場合は空欄にできない） */
export function NumberField(p: {
  label: ReactNode;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  placeholder?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
  help?: ReactNode;
}) {
  const [text, setText] = useState(p.value === undefined ? '' : String(p.value));
  useEffect(() => setText(p.value === undefined ? '' : String(p.value)), [p.value]);
  const commit = (t: string) => {
    if (t.trim() === '') {
      if (p.required) setText(p.value === undefined ? '' : String(p.value));
      else p.onChange(undefined);
      return;
    }
    let n = Number(t);
    if (!Number.isFinite(n)) return setText(p.value === undefined ? '' : String(p.value));
    n = Math.round(n);
    if (p.min !== undefined) n = Math.max(p.min, n);
    if (p.max !== undefined) n = Math.min(p.max, n);
    setText(String(n));
    if (n !== p.value) p.onChange(n);
  };
  return (
    <label className="field">
      <span>{p.label}</span>
      <span className="num-input">
        <input
          type="number"
          value={text}
          placeholder={p.placeholder}
          min={p.min}
          max={p.max}
          step={p.step}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commit(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && commit((e.target as HTMLInputElement).value)}
        />
        {p.unit && <span className="unit">{p.unit}</span>}
      </span>
      {p.help && <small className="muted">{p.help}</small>}
    </label>
  );
}

export function Toggle(p: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; help?: ReactNode }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={p.checked} onChange={(e) => p.onChange(e.target.checked)} />
      <span className="switch" />
      <span>
        {p.label}
        {p.help && <small className="muted"> {p.help}</small>}
      </span>
    </label>
  );
}

/** キー入力が入力欄に向いているか（ショートカットを無効にするため） */
export function isTypingTarget(t: EventTarget | null, selector = 'input, select, textarea'): boolean {
  return t instanceof Element && !!t.closest(selector);
}
