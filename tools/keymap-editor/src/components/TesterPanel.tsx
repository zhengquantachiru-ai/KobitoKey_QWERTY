import { useEffect, useMemo, useRef, useState } from 'react';
import { useEditor, useModel } from '../state/store';
import { KeyboardSvg } from './KeyboardSvg';
import { domCodeOf } from '../model/keycodes';
import { layerName, tapKeycode } from '../model/behaviors';
import type { KeyboardModel } from '../model/types';
import { isTypingTarget } from './fields';

interface Hit {
  layer: number;
  positions: number[];
  combo?: string;
}

/** KeyboardEvent.code → どのレイヤーのどのキー（またはコンボ）が送ったか */
function buildIndex(m: KeyboardModel) {
  const idx = new Map<string, Hit[]>();
  const add = (dom: string, hit: Hit) => idx.set(dom, [...(idx.get(dom) ?? []), hit]);
  m.keymap.layers.forEach((l, li) =>
    l.bindings.forEach((b, pos) => {
      const codes = [tapKeycode(b), b.behavior === 'mt' ? b.params[0] : undefined];
      for (const c of codes) {
        const d = c && domCodeOf(c);
        if (d) add(d.dom, { layer: li, positions: [pos] });
      }
    }),
  );
  for (const c of m.keymap.combos) {
    const code = tapKeycode(c.binding);
    const d = code && domCodeOf(code);
    if (d) add(d.dom, { layer: c.layers?.[0] ?? 0, positions: c.keyPositions, combo: c.node });
  }
  return idx;
}

const BUTTONS = ['左', '中', '右', '戻る', '進む'];

export function TesterPanel() {
  const model = useModel();
  const labelMode = useEditor((s) => s.labelMode);
  const index = useMemo(() => buildIndex(model), [model]);
  const [layer, setLayer] = useState(0);
  const [follow, setFollow] = useState(true);
  const [pressed, setPressed] = useState<Map<string, Hit>>(new Map());
  const [tested, setTested] = useState<Set<string>>(new Set());
  const [log, setLog] = useState<string[]>([]);
  const [mouse, setMouse] = useState({ buttons: new Set<number>(), wheelX: 0, wheelY: 0, dx: 0, dy: 0, speed: 0 });
  const padRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      e.preventDefault();
      const hits = index.get(e.code) ?? [];
      const hit = hits.find((h) => h.layer === layer && !h.combo) ?? hits.find((h) => !h.combo && h.layer === 0) ?? hits[0];
      if (hit && follow) setLayer(hit.layer);
      setPressed((p) => new Map(p).set(e.code, hit ?? { layer: -1, positions: [] }));
      if (hit) setTested((t) => new Set(t).add(`${hit.layer}:${hit.positions.join(',')}`));
      const where = hit
        ? hit.combo
          ? `コンボ ${hit.combo}（キー ${hit.positions.join('+')}）`
          : `レイヤー${hit.layer}「${layerName(model, hit.layer)}」キー ${hit.positions[0]}`
        : '対応するキーなし';
      if (!e.repeat) setLog((l) => [`${e.code}${e.shiftKey ? ' +Shift' : ''}（"${e.key}"） → ${where}`, ...l].slice(0, 30));
    };
    const up = (e: KeyboardEvent) => {
      setPressed((p) => {
        const n = new Map(p);
        n.delete(e.code);
        return n;
      });
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [index, layer, follow, model]);

  const pressedSet = new Set([...pressed.values()].filter((h) => h.layer === layer).flatMap((h) => h.positions));
  const testedSet = new Set(
    [...tested]
      .filter((k) => k.startsWith(`${layer}:`))
      .flatMap((k) => k.split(':')[1].split(',').map(Number)),
  );

  return (
    <div className="tester">
      <p className="muted">
        キーボードを打つと、対応するキーが緑に光ります（押したことのあるキーは薄緑）。判定はエディタ上の設定が基準なので、書き込み済みのファームと違う場合はずれます。
        ブラウザのショートカットはこの画面では無効化しています。
      </p>
      <div className="row">
        <label className="check">
          <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> 押したキーのレイヤーを自動表示
        </label>
        <select value={layer} onChange={(e) => setLayer(Number(e.target.value))}>
          {model.keymap.layers.map((_, i) => (
            <option key={i} value={i}>
              {i}: {layerName(model, i)}
            </option>
          ))}
        </select>
        <button onClick={() => (setTested(new Set()), setLog([]))}>リセット</button>
      </div>
      <KeyboardSvg model={model} layer={layer} labelMode={labelMode} pressed={pressedSet} tested={testedSet} showCombos />
      <div className="grid2">
        <section className="card">
          <h4>マウス / トラックボール</h4>
          <div
            ref={padRef}
            className="mouse-pad"
            onContextMenu={(e) => e.preventDefault()}
            onMouseDown={(e) => {
              e.preventDefault();
              setMouse((m) => ({ ...m, buttons: new Set(m.buttons).add(e.button) }));
              setLog((l) => [`マウス ${BUTTONS[e.button] ?? e.button} ボタン`, ...l].slice(0, 30));
            }}
            onMouseUp={(e) =>
              setMouse((m) => {
                const b = new Set(m.buttons);
                b.delete(e.button);
                return { ...m, buttons: b };
              })
            }
            onWheel={(e) => setMouse((m) => ({ ...m, wheelX: m.wheelX + e.deltaX, wheelY: m.wheelY + e.deltaY }))}
            onMouseMove={(e) => setMouse((m) => ({ ...m, dx: e.movementX, dy: e.movementY, speed: Math.round(Math.hypot(e.movementX, e.movementY)) }))}
          >
            <div className="mouse-buttons">
              {BUTTONS.map((b, i) => (
                <span key={b} className={mouse.buttons.has(i) ? 'mb on' : 'mb'}>
                  {b}
                </span>
              ))}
            </div>
            <div>
              移動: dx {mouse.dx} / dy {mouse.dy}（速さ {mouse.speed}）
            </div>
            <div>
              スクロール累計: 縦 {Math.round(mouse.wheelY)} / 横 {Math.round(mouse.wheelX)}
            </div>
            <small className="muted">この枠の中でボールを転がす・クリック・スクロールして確認</small>
          </div>
        </section>
        <section className="card">
          <h4>入力ログ</h4>
          <ol className="log">
            {log.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ol>
        </section>
      </div>
    </div>
  );
}
