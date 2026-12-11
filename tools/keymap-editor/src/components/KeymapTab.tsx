import { useEffect, useMemo, useState } from 'react';
import { useEditor, useModel } from '../state/store';
import { KeyboardSvg } from './KeyboardSvg';
import { BindingEditor } from './BindingEditor';
import { buildPalette, type PaletteItem } from './palette';
import { usePaletteDrag } from './usePaletteDrag';
import { addLayer, applyAlphaPreset, deleteLayer, duplicateLayer, moveLayer } from '../model/ops';
import { ALPHA_PRESETS } from '../model/builtinPresets';
import { trans, type Binding } from '../model/types';
import { exportAllLayersPng, exportLayerPng } from './imageExport';
import { groupBindings, splitCells } from '../parser/dts';
import { isTypingTarget } from './fields';
import { availability, isUnassigned } from '../model/usage';

function LayerTabs() {
  const model = useModel();
  const { layer, setLayer, commit } = useEditor();
  const [renaming, setRenaming] = useState<string | null>(null);
  const layers = model.keymap.layers;
  const cur = layers[layer];

  const rename = () => {
    if (renaming === null) return;
    commit((m) => {
      m.keymap.layers[layer].label = renaming.trim();
    });
    setRenaming(null);
  };

  return (
    <div className="layer-tabs">
      {layers.map((l, i) => (
        <button key={l.node + i} className={i === layer ? 'tab active' : 'tab'} onClick={() => setLayer(i)}>
          <span className="tab-num">{i}</span> {l.label || l.node}
          {model.device.autoMouse.enabled && model.device.autoMouse.layer === i && <span className="badge">AML</span>}
        </button>
      ))}
      <button
        className="tab add"
        title="レイヤーを追加"
        onClick={() => {
          const name = prompt('新しいレイヤーの名前', `LAYER${layers.length}`);
          if (name === null) return;
          let idx = 0;
          commit((m) => {
            idx = addLayer(m, name.trim());
          });
          setLayer(idx);
        }}
      >
        ＋
      </button>
      <span className="spacer" />
      {cur && (
        <div className="layer-actions">
          {renaming === null ? (
            <button onClick={() => setRenaming(cur.label)}>名前変更</button>
          ) : (
            <>
              <input autoFocus value={renaming} onChange={(e) => setRenaming(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && rename()} />
              <button onClick={rename}>確定</button>
            </>
          )}
          <button
            onClick={() => {
              let idx = 0;
              commit((m) => {
                idx = duplicateLayer(m, layer);
              });
              setLayer(idx);
            }}
          >
            複製
          </button>
          <button disabled={layer === 0} onClick={() => (commit((m) => moveLayer(m, layer, layer - 1)), setLayer(layer - 1))} title="左へ移動（参照番号は自動で付け替え）">
            ◀
          </button>
          <button disabled={layer === layers.length - 1} onClick={() => (commit((m) => moveLayer(m, layer, layer + 1)), setLayer(layer + 1))} title="右へ移動">
            ▶
          </button>
          <button
            className="danger"
            disabled={layers.length <= 1}
            onClick={() => {
              if (!confirm(`レイヤー ${layer}「${cur.label || cur.node}」を削除します。このレイヤーへの参照は &kp / &none に置き換わります。`)) return;
              commit((m) => deleteLayer(m, layer));
              setLayer(Math.max(0, layer - 1));
            }}
          >
            削除
          </button>
        </div>
      )}
    </div>
  );
}

function Palette({ onPick, bind }: { onPick: (item: PaletteItem) => void; bind: ReturnType<typeof usePaletteDrag>['bind'] }) {
  const model = useModel();
  const mode = useEditor((s) => s.labelMode);
  const groups = useMemo(() => buildPalette(model, mode), [model, mode]);
  const av = useMemo(() => availability(model, mode), [model, mode]);
  const unassigned = (it: PaletteItem) => !!it.code && isUnassigned(it.code, av, mode);
  const [group, setGroup] = useState('basic');
  const [q, setQ] = useState('');
  const [raw, setRaw] = useState('');
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);
  const base = q.trim()
    ? groups.flatMap((g) => g.items).filter((i) => i.search.includes(q.trim().toLowerCase()))
    : (groups.find((g) => g.id === group)?.items ?? []);
  const items = onlyUnassigned ? base.filter(unassigned) : base;

  return (
    <div className="palette">
      <div className="palette-head">
        {groups.map((g) => {
          const missing = g.items.filter(unassigned).length;
          return (
            <button key={g.id} className={!q && g.id === group ? 'chip active' : 'chip'} onClick={() => (setGroup(g.id), setQ(''))}>
              {g.name}
              {missing > 0 && (
                <span className="chip-count" title={`どのレイヤーにもないキーが ${missing} 個`}>
                  {missing}
                </span>
              )}
            </button>
          );
        })}
        <label className="only-unassigned" title="英数字・記号・修飾・編集・移動・日本語のうち、どのレイヤーにもコンボにもないキー。数字・記号は、テンキーや Shift で同じ文字を打てれば割り当て済みとみなします">
          <input type="checkbox" checked={onlyUnassigned} onChange={(e) => setOnlyUnassigned(e.target.checked)} />
          <span className="unassigned-swatch" />
          未割り当てだけ表示
        </label>
        <input className="search" placeholder="検索（例: enter, かな, LANG1）" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="palette-grid">
        {items.map((it, i) => (
          <button
            key={`${i}:${it.id}`}
            className={unassigned(it) ? 'pkey unassigned' : 'pkey'}
            title={it.title}
            {...bind(it)}
          >
            <span className="pkey-main">{it.label}</span>
            {it.sub && <span className="pkey-sub">{it.sub}</span>}
          </button>
        ))}
        {!items.length && <div className="muted">{onlyUnassigned ? 'このグループの未割り当てのキーはありません' : '該当なし'}</div>}
      </div>
      <div className="palette-raw">
        <span className="muted">直接入力:</span>
        <input
          className="mono"
          placeholder="&kp LC(Z) など"
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== 'Enter') return;
            const b = groupBindings(splitCells(raw.trim()))[0];
            if (b) onPick({ id: 'raw', label: raw, title: raw, search: '', apply: () => b });
          }}
        />
        <span className="muted">Enter で選択中のキーに適用</span>
      </div>
    </div>
  );
}

export function KeymapTab() {
  const model = useModel();
  const { layer, selected, select, labelMode, showCombos, toggleCombos, commit, setTab, notify } = useEditor();
  const [clipboard, setClipboard] = useState<Binding | null>(null);
  const layerData = model.keymap.layers[layer];
  const cur = selected !== null ? layerData?.bindings[selected] : undefined;

  const setBinding = (pos: number, b: Binding) =>
    commit((m) => {
      m.keymap.layers[layer].bindings[pos] = b;
    });

  const pick = (item: PaletteItem) => {
    if (selected === null) return notify('先にキーボード上のキーをクリックして選択してください');
    setBinding(selected, item.apply(layerData.bindings[selected]));
    if (selected < 39) select(selected + 1);
  };

  const drop = (pos: number, item: PaletteItem) => {
    setBinding(pos, item.apply(layerData.bindings[pos]));
    select(pos);
  };
  const drag = usePaletteDrag(pick, drop);

  // 選択中キーのショートカット: Delete=透過, Ctrl+C / Ctrl+V, 矢印で移動
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (selected === null || isTypingTarget(e.target)) return;
      if (e.key === 'Delete' || e.key === 'Backspace') {
        setBinding(selected, trans());
        e.preventDefault();
      } else if (e.ctrlKey && e.key === 'c') setClipboard(layerData.bindings[selected]);
      else if (e.ctrlKey && e.key === 'v' && clipboard) setBinding(selected, clipboard);
      else if (e.key === 'ArrowRight') select(Math.min(39, selected + 1));
      else if (e.key === 'ArrowLeft') select(Math.max(0, selected - 1));
      else if (e.key === 'ArrowDown') select(Math.min(39, selected + 10));
      else if (e.key === 'ArrowUp') select(Math.max(0, selected - 10));
      else if (e.key === 'Escape') select(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!layerData) return null;
  return (
    <div className="keymap-tab">
      <LayerTabs />
      <div className="toolbar">
        <span className="muted">ベース配列（レイヤー0 の英字 30 キー）:</span>
        {ALPHA_PRESETS.map((p) => (
          <button
            key={p.id}
            className={p.id === 'onishi' ? 'primary' : ''}
            title={p.description}
            onClick={() => {
              commit((m) => applyAlphaPreset(m, p, 0));
              notify(`${p.name}をレイヤー0に適用しました（Ctrl+Z で元に戻せます）`);
            }}
          >
            {p.name}を適用
          </button>
        ))}
        <span className="spacer" />
        <label className="check">
          <input type="checkbox" checked={showCombos} onChange={toggleCombos} /> コンボを表示
        </label>
        <button onClick={() => exportLayerPng(model, layer, labelMode)}>このレイヤーを PNG</button>
        <button onClick={() => exportAllLayersPng(model, labelMode)}>全レイヤーを PNG</button>
      </div>
      <div className="keymap-main">
        <div className="board">
          <KeyboardSvg
            model={model}
            layer={layer}
            labelMode={labelMode}
            selected={selected}
            showCombos={showCombos}
            showTrackballs
            fluid
            onKeyClick={(pos) => select(pos === selected ? null : pos)}
            dropTarget={drag.view?.target ?? null}
            onTrackballClick={() => setTab('device')}
          />
          <div className="hint muted">
            キーをクリックして選択 → 下のパレットをクリック（次のキーへ自動で進みます）、またはパレットからキーへドラッグ。
            Delete=透過 / Ctrl+C・Ctrl+V=コピー・貼り付け / 矢印=選択移動
          </div>
        </div>
        <aside className="side">
          <h3>{selected === null ? 'キー未選択' : `キー ${selected}（レイヤー ${layer}）`}</h3>
          {cur && selected !== null ? (
            <>
              <BindingEditor binding={cur} onChange={(b) => setBinding(selected, b)} />
              <div className="row">
                <button onClick={() => setBinding(selected, trans())}>透過にする</button>
                <button onClick={() => setClipboard(cur)}>コピー</button>
                <button disabled={!clipboard} onClick={() => clipboard && setBinding(selected, clipboard)}>
                  貼り付け
                </button>
              </div>
            </>
          ) : (
            <p className="muted">キーボード上のキーをクリックすると、ここで詳細を編集できます。</p>
          )}
        </aside>
      </div>
      <Palette onPick={pick} bind={drag.bind} />
      {drag.view && (
        <div className="drag-ghost" style={{ left: drag.view.x + 14, top: drag.view.y + 14 }}>
          {drag.view.item.label}
          <small>{drag.view.target !== null ? `→ キー ${drag.view.target}` : 'キーの上で離す'}</small>
        </div>
      )}
    </div>
  );
}
