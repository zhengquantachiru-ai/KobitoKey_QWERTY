import { useEffect, useState } from 'react';
import { useEditor, useModel } from '../state/store';
import { CATEGORY_LABELS, KEYS, MODIFIER_FNS, buildModExpr, findKey, keyLabel, parseModExpr, type KeyCategory } from '../model/keycodes';
import { BT_COMMANDS, MOUSE_BUTTONS, OUT_COMMANDS, SIMPLE_BEHAVIORS, layerName, tapKeycode } from '../model/behaviors';
import { bindingToString, type Binding } from '../model/types';
import { groupBindings, splitCells } from '../parser/dts';

const KINDS: [string, string][] = [
  ['kp', 'キー'],
  ['mt', '長押しで修飾キー (&mt)'],
  ['lt', '長押しでレイヤー (&lt)'],
  ['mo', '押している間レイヤー (&mo)'],
  ['to', 'レイヤーへ移動 (&to)'],
  ['tog', 'レイヤー ON/OFF (&tog)'],
  ['sl', 'ワンショットレイヤー (&sl)'],
  ['sk', 'ワンショット修飾 (&sk)'],
  ['mkp', 'マウスボタン'],
  ['bt', 'Bluetooth'],
  ['out', '出力先 USB/BLE'],
  ['trans', '透過 (&trans)'],
  ['none', '無効 (&none)'],
  ['sys', 'システム'],
  ['macro', 'マクロ'],
  ['raw', '直接入力'],
];

const SYS = Object.keys(SIMPLE_BEHAVIORS).filter((b) => b !== 'trans' && b !== 'none');

function kindOf(b: Binding, macroNames: string[]): string {
  if (KINDS.some(([k]) => k === b.behavior) && b.behavior !== 'sys' && b.behavior !== 'macro' && b.behavior !== 'raw') return b.behavior;
  if (SYS.includes(b.behavior)) return 'sys';
  if (macroNames.includes(b.behavior)) return 'macro';
  return 'raw';
}

export function KeySelect({ value, onChange, allowMods = false }: { value: string; onChange: (v: string) => void; allowMods?: boolean }) {
  const mode = useEditor((s) => s.labelMode);
  const { mods, key } = parseModExpr(value);
  const known = !!findKey(key);
  const cats = Object.keys(CATEGORY_LABELS) as KeyCategory[];
  return (
    <div className="key-select">
      <select value={key} onChange={(e) => onChange(buildModExpr(mods, e.target.value))}>
        {!known && <option value={key}>{key}（辞書外）</option>}
        {cats.map((c) => (
          <optgroup key={c} label={CATEGORY_LABELS[c]}>
            {KEYS.filter((k) => k.cat === c).map((k) => (
              <option key={k.code} value={k.code}>
                {keyLabel(k.code, mode)}　{k.code}
              </option>
            ))}
            {/* 別名で書かれているキー（LCMD など）は別名のまま選べるようにする */}
            {KEYS.some((k) => k.cat === c && k.aliases.includes(key)) && (
              <option key={key} value={key}>
                {keyLabel(key, mode)}　{key}
              </option>
            )}
          </optgroup>
        ))}
      </select>
      {allowMods && (
        <div className="mods">
          {MODIFIER_FNS.slice(0, 4).map((m) => (
            <label key={m.fn} title={`${m.fn}(...)`}>
              <input
                type="checkbox"
                checked={mods.includes(m.fn)}
                onChange={(e) => onChange(buildModExpr(e.target.checked ? [...mods, m.fn] : mods.filter((x) => x !== m.fn), key))}
              />
              {m.label}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

export function LayerSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const model = useModel();
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {model.keymap.layers.map((_, i) => (
        <option key={i} value={String(i)}>
          {i}: {layerName(model, i)}
        </option>
      ))}
    </select>
  );
}

function RawInput({ binding, onChange }: { binding: Binding; onChange: (b: Binding) => void }) {
  const [text, setText] = useState(bindingToString(binding));
  useEffect(() => setText(bindingToString(binding)), [binding]);
  const apply = () => {
    const b = groupBindings(splitCells(text.trim()))[0];
    if (b) onChange(b);
    else setText(bindingToString(binding));
  };
  return (
    <input
      className="mono"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => e.key === 'Enter' && apply()}
      placeholder="&kp LC(A)"
    />
  );
}

export function BindingEditor({ binding, onChange }: { binding: Binding; onChange: (b: Binding) => void }) {
  const model = useModel();
  const macroNames = model.keymap.macros.map((m) => m.name);
  const kind = kindOf(binding, macroNames);
  const p = binding.params;
  const set = (i: number, v: string) => {
    const params = [...p];
    params[i] = v;
    onChange({ ...binding, params });
  };
  const tap = tapKeycode(binding) ?? 'A';
  const defaultLayer = model.keymap.layers.length > 1 ? '1' : '0';

  const switchKind = (k: string) => {
    const next: Record<string, Binding> = {
      kp: { behavior: 'kp', params: [tap] },
      mt: { behavior: 'mt', params: ['LSHFT', parseModExpr(tap).key] },
      lt: { behavior: 'lt', params: [defaultLayer, parseModExpr(tap).key] },
      mo: { behavior: 'mo', params: [defaultLayer] },
      to: { behavior: 'to', params: ['0'] },
      tog: { behavior: 'tog', params: [defaultLayer] },
      sl: { behavior: 'sl', params: [defaultLayer] },
      sk: { behavior: 'sk', params: ['LSHFT'] },
      mkp: { behavior: 'mkp', params: ['MB1'] },
      bt: { behavior: 'bt', params: ['BT_SEL', '0'] },
      out: { behavior: 'out', params: ['OUT_TOG'] },
      trans: { behavior: 'trans', params: [] },
      none: { behavior: 'none', params: [] },
      sys: { behavior: 'bootloader', params: [] },
      macro: { behavior: macroNames[0] ?? 'none', params: [] },
      raw: binding,
    };
    onChange(next[k]);
  };

  return (
    <div className="binding-editor">
      <label className="field">
        <span>種類</span>
        <select value={kind} onChange={(e) => switchKind(e.target.value)}>
          {KINDS.filter(([k]) => k !== 'macro' || macroNames.length).map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>

      {kind === 'kp' && (
        <label className="field">
          <span>キー</span>
          <KeySelect value={p[0] ?? 'A'} onChange={(v) => set(0, v)} allowMods />
        </label>
      )}
      {kind === 'sk' && (
        <label className="field">
          <span>キー</span>
          <KeySelect value={p[0] ?? 'LSHFT'} onChange={(v) => set(0, v)} />
        </label>
      )}
      {kind === 'mt' && (
        <>
          <label className="field">
            <span>長押し</span>
            <select value={p[0]} onChange={(e) => set(0, e.target.value)}>
              {!MODIFIER_FNS.some((m) => m.code === p[0]) && <option value={p[0]}>{keyLabel(p[0] ?? '')}</option>}
              {MODIFIER_FNS.map((m) => (
                <option key={m.code} value={m.code}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>タップ</span>
            <KeySelect value={p[1] ?? 'A'} onChange={(v) => set(1, v)} />
          </label>
        </>
      )}
      {kind === 'lt' && (
        <>
          <label className="field">
            <span>長押し</span>
            <LayerSelect value={p[0]} onChange={(v) => set(0, v)} />
          </label>
          <label className="field">
            <span>タップ</span>
            <KeySelect value={p[1] ?? 'A'} onChange={(v) => set(1, v)} />
          </label>
        </>
      )}
      {['mo', 'to', 'tog', 'sl'].includes(kind) && (
        <label className="field">
          <span>レイヤー</span>
          <LayerSelect value={p[0]} onChange={(v) => set(0, v)} />
        </label>
      )}
      {kind === 'mkp' && (
        <label className="field">
          <span>ボタン</span>
          <select value={p[0]} onChange={(e) => set(0, e.target.value)}>
            {Object.entries(MOUSE_BUTTONS).map(([c, l]) => (
              <option key={c} value={c}>
                {l}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'bt' && (
        <>
          <label className="field">
            <span>操作</span>
            <select
              value={p[0]}
              onChange={(e) => onChange({ behavior: 'bt', params: ['BT_SEL', 'BT_DISC'].includes(e.target.value) ? [e.target.value, p[1] ?? '0'] : [e.target.value] })}
            >
              {Object.entries(BT_COMMANDS).map(([c, l]) => (
                <option key={c} value={c}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          {['BT_SEL', 'BT_DISC'].includes(p[0]) && (
            <label className="field">
              <span>プロファイル</span>
              <select value={p[1]} onChange={(e) => set(1, e.target.value)}>
                {[0, 1, 2, 3, 4].map((n) => (
                  <option key={n} value={String(n)}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      {kind === 'out' && (
        <label className="field">
          <span>出力</span>
          <select value={p[0]} onChange={(e) => set(0, e.target.value)}>
            {Object.entries(OUT_COMMANDS).map(([c, l]) => (
              <option key={c} value={c}>
                {l}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'sys' && (
        <label className="field">
          <span>機能</span>
          <select value={binding.behavior} onChange={(e) => onChange({ behavior: e.target.value, params: [] })}>
            {SYS.map((b) => (
              <option key={b} value={b}>
                {SIMPLE_BEHAVIORS[b]}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === 'macro' && (
        <label className="field">
          <span>マクロ</span>
          <select value={binding.behavior} onChange={(e) => onChange({ behavior: e.target.value, params: [] })}>
            {model.keymap.macros.map((m, i) => (
              <option key={`${i}:${m.name}`} value={m.name}>
                {m.displayName || m.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="field">
        <span>コード</span>
        <RawInput binding={binding} onChange={onChange} />
      </label>
    </div>
  );
}
