import { useState } from 'react';
import { useEditor, useModel } from '../state/store';
import { KeySelect } from './BindingEditor';
import { NameInput, NumberField } from './fields';
import { charToKeycode, keyLabel } from '../model/keycodes';
import { nameError, takenMacroNames, uniqueName } from '../model/ops';
import { bindingToString, type Binding, type KeyboardModel, type Macro } from '../model/types';
import { groupBindings, splitCells } from '../parser/dts';

const CONTROLS: Record<string, string> = {
  macro_tap: '以降をタップ',
  macro_press: '以降を押したままにする',
  macro_release: '以降を離す',
  macro_pause_for_release: 'キーを離すまで待つ',
  macro_wait_time: '待ち時間を変更',
  macro_tap_time: 'タップ時間を変更',
};

function renameRefs(m: KeyboardModel, from: string, to: string) {
  const fix = (b: Binding) => (b.behavior === from ? { ...b, behavior: to } : b);
  for (const l of m.keymap.layers) l.bindings = l.bindings.map(fix);
  for (const c of m.keymap.combos) c.binding = fix(c.binding);
  for (const mc of m.keymap.macros) mc.bindings = mc.bindings.map(fix);
}

function countRefs(m: KeyboardModel, name: string) {
  let n = 0;
  for (const l of m.keymap.layers) n += l.bindings.filter((b) => b.behavior === name).length;
  n += m.keymap.combos.filter((c) => c.binding.behavior === name).length;
  return n;
}

function StepRow({ b, onChange, onMove, onDelete }: { b: Binding; onChange: (b: Binding) => void; onMove: (d: -1 | 1) => void; onDelete: () => void }) {
  const isCtrl = b.behavior.startsWith('macro_');
  return (
    <div className={isCtrl ? 'step ctrl' : 'step'}>
      {isCtrl ? (
        <>
          <select value={b.behavior} onChange={(e) => onChange({ behavior: e.target.value, params: e.target.value.endsWith('_time') ? [b.params[0] ?? '100'] : [] })}>
            {Object.entries(CONTROLS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {b.behavior.endsWith('_time') && (
            <span className="num-input">
              <input type="number" value={b.params[0] ?? ''} onChange={(e) => onChange({ ...b, params: [e.target.value] })} />
              <span className="unit">ms</span>
            </span>
          )}
        </>
      ) : b.behavior === 'kp' ? (
        <KeySelect value={b.params[0] ?? 'A'} onChange={(v) => onChange({ behavior: 'kp', params: [v] })} allowMods />
      ) : (
        <input
          className="mono"
          key={bindingToString(b)}
          defaultValue={bindingToString(b)}
          onBlur={(e) => {
            const nb = groupBindings(splitCells(e.target.value))[0];
            if (nb) onChange(nb);
          }}
        />
      )}
      <span className="spacer" />
      <button onClick={() => onMove(-1)}>↑</button>
      <button onClick={() => onMove(1)}>↓</button>
      <button className="danger" onClick={onDelete}>
        ✕
      </button>
    </div>
  );
}

export function MacrosPanel() {
  const model = useModel();
  const { commit, labelMode, notify } = useEditor();
  const macros = model.keymap.macros;
  const [idx, setIdx] = useState(0);
  const [text, setText] = useState('');
  const mi = Math.min(idx, macros.length - 1);
  const mc: Macro | undefined = macros[mi];

  const update = (fn: (x: Macro, m: KeyboardModel) => void) =>
    commit((m) => {
      fn(m.keymap.macros[mi], m);
    });

  const addMacro = () => {
    commit((m) => {
      m.keymap.macros.push({
        name: uniqueName('mc_new', [...m.keymap.macros.map((x) => x.name), ...m.keymap.combos.map((c) => c.node)]),
        displayName: '新しいマクロ',
        bindings: [{ behavior: 'macro_tap', params: [] }],
        extraProps: [],
      });
    });
    setIdx(macros.length);
  };

  const appendText = () => {
    const missing: string[] = [];
    const keys: Binding[] = [];
    for (const ch of text) {
      const code = charToKeycode(ch, labelMode);
      if (code) keys.push({ behavior: 'kp', params: [code] });
      else missing.push(ch);
    }
    update((x) => {
      const lastCtrl = [...x.bindings].reverse().find((b) => b.behavior.startsWith('macro_'));
      if (lastCtrl?.behavior !== 'macro_tap') x.bindings.push({ behavior: 'macro_tap', params: [] });
      x.bindings.push(...keys);
    });
    setText('');
    if (missing.length) notify(`変換できない文字がありました: ${[...new Set(missing)].join(' ')}（日本語の直接入力はできません）`);
  };

  return (
    <div className="split-panel">
      <div className="list">
        <div className="list-head">
          <h3>マクロ</h3>
          <button className="primary" onClick={addMacro}>
            ＋ 追加
          </button>
        </div>
        {macros.map((x, i) => (
          <button key={`${i}:${x.name}`} className={i === mi ? 'list-item active' : 'list-item'} onClick={() => setIdx(i)}>
            <strong>{x.displayName || x.name}</strong>
            <span className="muted">
              &amp;{x.name} — 使用 {countRefs(model, x.name)} 箇所
            </span>
          </button>
        ))}
        {!macros.length && <p className="muted">マクロはまだありません。作成するとキーパレットの「マクロ・特殊」に表示されます。</p>}
      </div>
      {mc ? (
        <div className="detail">
          <div className="row">
            <label className="field">
              <span>表示名</span>
              <input value={mc.displayName ?? ''} onChange={(e) => update((x) => (x.displayName = e.target.value || undefined))} />
            </label>
            <label className="field">
              <span>識別名（&amp;名前 で参照）</span>
              <NameInput
                label="マクロの識別名"
                value={mc.name}
                check={(v) => nameError(v, takenMacroNames(model, mc.name))}
                onCommit={(v) =>
                  update((x, m) => {
                    renameRefs(m, x.name, v);
                    x.name = v;
                  })
                }
              />
            </label>
            <span className="spacer" />
            <button
              className="danger"
              onClick={() => {
                const refs = countRefs(model, mc.name);
                if (!confirm(`マクロ「${mc.displayName || mc.name}」を削除しますか？${refs ? `\n使用中の ${refs} 箇所は &none になります。` : ''}`)) return;
                commit((m) => {
                  const name = m.keymap.macros[mi].name;
                  m.keymap.macros.splice(mi, 1);
                  renameRefs(m, name, 'none');
                });
                setIdx(Math.max(0, mi - 1));
              }}
            >
              削除
            </button>
          </div>
          <div className="row">
            <NumberField label="キー間の待ち (wait-ms)" value={mc.waitMs} placeholder="既定 15" unit="ms" min={0} onChange={(v) => update((x) => (x.waitMs = v))} />
            <NumberField label="タップの長さ (tap-ms)" value={mc.tapMs} placeholder="既定 30" unit="ms" min={0} onChange={(v) => update((x) => (x.tapMs = v))} />
          </div>

          <h4>ステップ</h4>
          <p className="muted">
            プレビュー:{' '}
            {mc.bindings
              .filter((b) => !b.behavior.startsWith('macro_'))
              .map((b) => (b.behavior === 'kp' ? keyLabel(b.params[0], labelMode) : bindingToString(b)))
              .join(' ')}
          </p>
          <div className="steps">
            {mc.bindings.map((b, i) => (
              <StepRow
                key={i}
                b={b}
                onChange={(nb) => update((x) => (x.bindings[i] = nb))}
                onMove={(d) =>
                  update((x) => {
                    const j = i + d;
                    if (j < 0 || j >= x.bindings.length) return;
                    [x.bindings[i], x.bindings[j]] = [x.bindings[j], x.bindings[i]];
                  })
                }
                onDelete={() => update((x) => void x.bindings.splice(i, 1))}
              />
            ))}
          </div>
          <div className="row">
            <button onClick={() => update((x) => void x.bindings.push({ behavior: 'kp', params: ['A'] }))}>＋ キー</button>
            <button onClick={() => update((x) => void x.bindings.push({ behavior: 'macro_tap', params: [] }))}>＋ タップ</button>
            <button onClick={() => update((x) => void x.bindings.push({ behavior: 'macro_press', params: [] }))}>＋ 押したまま</button>
            <button onClick={() => update((x) => void x.bindings.push({ behavior: 'macro_release', params: [] }))}>＋ 離す</button>
            <button onClick={() => update((x) => void x.bindings.push({ behavior: 'macro_pause_for_release', params: [] }))}>＋ 離すまで待つ</button>
            <button onClick={() => update((x) => void x.bindings.push({ behavior: 'macro_wait_time', params: ['100'] }))}>＋ 待機</button>
          </div>
          <div className="field">
            <span>文字列から追加（{labelMode === 'jis' ? '日本語配列 OS 向け' : 'US 配列 OS 向け'}。画面上部の表示切替に従います）</span>
            <div className="row">
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="例: example@mail.com" />
              <button disabled={!text} onClick={appendText}>
                末尾に追加
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="detail muted">「＋ 追加」でマクロを作成できます。</div>
      )}
    </div>
  );
}
