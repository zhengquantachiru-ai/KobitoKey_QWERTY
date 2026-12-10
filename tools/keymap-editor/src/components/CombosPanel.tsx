import { useState } from 'react';
import { useEditor, useModel } from '../state/store';
import { KeyboardSvg } from './KeyboardSvg';
import { BindingEditor } from './BindingEditor';
import { describeBinding, layerName } from '../model/behaviors';
import { nameError, uniqueName } from '../model/ops';
import { NameInput, NumberField } from './fields';

export function CombosPanel() {
  const model = useModel();
  const { commit, labelMode } = useEditor();
  const combos = model.keymap.combos;
  const [idx, setIdx] = useState(0);
  const [viewLayer, setViewLayer] = useState(0);
  const c = combos[Math.min(idx, combos.length - 1)];
  const ci = Math.min(idx, combos.length - 1);

  const update = (fn: (c: (typeof combos)[number]) => void) =>
    commit((m) => {
      fn(m.keymap.combos[ci]);
    });

  const add = () => {
    commit((m) => {
      m.keymap.combos.push({
        node: uniqueName('combo_new', m.keymap.combos.map((x) => x.node)),
        keyPositions: [],
        binding: { behavior: 'kp', params: ['ESC'] },
        timeoutMs: 50,
        extraProps: [],
      });
    });
    setIdx(combos.length);
  };

  return (
    <div className="split-panel">
      <div className="list">
        <div className="list-head">
          <h3>コンボ（同時押し）</h3>
          <button className="primary" onClick={add}>
            ＋ 追加
          </button>
        </div>
        {combos.map((x, i) => (
          <button key={`${i}:${x.node}`} className={i === ci ? 'list-item active' : 'list-item'} onClick={() => setIdx(i)}>
            <strong>{describeBinding(x.binding, model, labelMode).main}</strong>
            <span className="muted">
              {x.node} — キー {x.keyPositions.join(' + ') || '未設定'}
              {x.layers?.length ? ` / L${x.layers.join(',')}` : ''}
            </span>
          </button>
        ))}
        {!combos.length && <p className="muted">コンボはまだありません。</p>}
      </div>
      {c ? (
        <div className="detail">
          <div className="row">
            <label className="field">
              <span>名前</span>
              <NameInput
                label="コンボ名"
                value={c.node}
                check={(v) => nameError(v, combos.filter((_, j) => j !== ci).map((x) => x.node))}
                onCommit={(v) => update((x) => (x.node = v))}
              />
            </label>
            <span className="spacer" />
            <button
              className="danger"
              onClick={() => {
                if (!confirm(`コンボ「${c.node}」を削除しますか？`)) return;
                commit((m) => {
                  m.keymap.combos.splice(ci, 1);
                });
                setIdx(Math.max(0, ci - 1));
              }}
            >
              削除
            </button>
          </div>
          <p className="muted">
            同時に押すキーをクリックで選択（2つ以上）。表示レイヤー:
            <select value={viewLayer} onChange={(e) => setViewLayer(Number(e.target.value))}>
              {model.keymap.layers.map((_, i) => (
                <option key={i} value={i}>
                  {i}: {layerName(model, i)}
                </option>
              ))}
            </select>
          </p>
          <KeyboardSvg
            model={model}
            layer={viewLayer}
            labelMode={labelMode}
            picked={new Set(c.keyPositions)}
            onKeyClick={(pos) =>
              update((x) => {
                x.keyPositions = x.keyPositions.includes(pos) ? x.keyPositions.filter((p) => p !== pos) : [...x.keyPositions, pos].sort((a, b) => a - b);
              })
            }
            fluid
          />
          <div className="grid2">
            <section>
              <h4>出力</h4>
              <BindingEditor binding={c.binding} onChange={(b) => update((x) => (x.binding = b))} />
            </section>
            <section>
              <h4>タイミング・条件</h4>
              <NumberField label="同時押し判定 (timeout-ms)" value={c.timeoutMs} placeholder="既定 50" onChange={(v) => update((x) => (x.timeoutMs = v))} unit="ms" />
              <NumberField
                label="直前の打鍵から無効にする時間 (require-prior-idle-ms)"
                value={c.requirePriorIdleMs}
                placeholder="未設定"
                onChange={(v) => update((x) => (x.requirePriorIdleMs = v))}
                unit="ms"
              />
              <div className="field">
                <span>有効なレイヤー（未選択 = 全レイヤー）</span>
                <div className="checks">
                  {model.keymap.layers.map((_, i) => (
                    <label key={i} className="check">
                      <input
                        type="checkbox"
                        checked={!!c.layers?.includes(i)}
                        onChange={(e) =>
                          update((x) => {
                            const s = new Set(x.layers ?? []);
                            if (e.target.checked) s.add(i);
                            else s.delete(i);
                            x.layers = s.size ? [...s].sort((a, b) => a - b) : undefined;
                          })
                        }
                      />
                      {i}: {layerName(model, i)}
                    </label>
                  ))}
                </div>
              </div>
            </section>
          </div>
        </div>
      ) : (
        <div className="detail muted">「＋ 追加」でコンボを作成できます。</div>
      )}
    </div>
  );
}
