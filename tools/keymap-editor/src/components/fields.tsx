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

/**
 * ノード名・識別名の入力欄。入力中はモデルを変えず、Enter かフォーカスを外したときに確定する
 * （1文字ごとに確定すると、途中の名前が他と重なったときに参照の付け替えが混ざるため）。
 * 使えない名前のまま離れたら元に戻す。
 */
export function NameInput(p: { value: string; onCommit: (v: string) => void; check: (v: string) => string | null; label?: string }) {
  const [draft, setDraft] = useState(p.value);
  useEffect(() => setDraft(p.value), [p.value]);
  const error = draft === p.value ? null : p.check(draft);
  const commit = () => {
    if (draft !== p.value && !error) p.onCommit(draft);
    else setDraft(p.value);
  };
  return (
    <span className="name-input">
      <input
        className={error ? 'mono invalid' : 'mono'}
        aria-label={p.label}
        aria-invalid={!!error}
        value={draft}
        onChange={(e) => setDraft(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, '_'))}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          else if (e.key === 'Escape') setDraft(p.value);
        }}
      />
      {error && <small className="field-error">{error}（確定すると元に戻ります）</small>}
    </span>
  );
}

/** キー入力が入力欄に向いているか（ショートカットを無効にするため） */
export function isTypingTarget(t: EventTarget | null, selector = 'input, select, textarea'): boolean {
  return t instanceof Element && !!t.closest(selector);
}
