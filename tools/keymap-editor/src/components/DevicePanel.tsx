import { useEditor, useModel } from '../state/store';
import { KeyboardSvg } from './KeyboardSvg';
import { NumberField, Toggle } from './fields';
import { layerName } from '../model/behaviors';
import { suggestExcludedPositions } from '../model/ops';
import type { DeviceModel } from '../model/types';

const RGB_COLORS = ['消灯', '赤', '緑', '黄', '青', 'マゼンタ', 'シアン', '白'];
const RGB_HEX = ['#1f2937', '#ef4444', '#22c55e', '#eab308', '#3b82f6', '#d946ef', '#06b6d4', '#f9fafb'];

export function DevicePanel() {
  const model = useModel();
  const { commit, labelMode } = useEditor();
  const d = model.device;
  const am = d.autoMouse;
  const set = (fn: (d: DeviceModel) => void) => commit((m) => fn(m.device));

  return (
    <div className="cards">
      <section className="card wide">
        <h3>オートマウスレイヤー（右トラックボール）</h3>
        <p className="muted">右ボールを動かすと指定レイヤーに自動で切り替わり、一定時間操作がなければ元に戻ります。</p>
        {!am.available && <p className="error">overlay に zip_temp_layer の定義が見つからないため、オートマウスは設定できません。</p>}
        <Toggle label="オートマウスを使う" checked={am.enabled} onChange={(v) => set((x) => (x.autoMouse.enabled = v))} />
        <div className={am.enabled ? 'grid3' : 'grid3 disabled'}>
          <label className="field">
            <span>切り替え先レイヤー</span>
            <select value={am.layer} onChange={(e) => set((x) => (x.autoMouse.layer = Number(e.target.value)))}>
              {model.keymap.layers.map((_, i) => (
                <option key={i} value={i}>
                  {i}: {layerName(model, i)}
                </option>
              ))}
            </select>
          </label>
          <NumberField
            label="レイヤーを維持する時間"
            value={am.timeoutMs}
            unit="ms"
            min={100}
            max={60000}
            required
            help="ボール操作・マウスボタン押下からこの時間で元に戻る"
            onChange={(v) => v !== undefined && set((x) => (x.autoMouse.timeoutMs = v))}
          />
          <NumberField
            label="キー入力直後は切り替えない時間"
            value={am.requirePriorIdleMs}
            unit="ms"
            min={0}
            max={5000}
            required
            help="タイピング中にボールに触れたときの誤爆防止"
            onChange={(v) => v !== undefined && set((x) => (x.autoMouse.requirePriorIdleMs = v))}
          />
        </div>
        <div className="row">
          <h4>押してもマウスレイヤーを抜けないキー（excluded-positions）</h4>
          <span className="spacer" />
          <button
            onClick={() => set((x) => void (x.autoMouse.excludedPositions = suggestExcludedPositions(model)))}
            title="マウスレイヤーで透過・レイヤー切替以外が割り当てられているキーを選びます"
          >
            マウスレイヤーから自動設定
          </button>
        </div>
        <p className="muted">クリックで切り替え（緑の点のキー）。マウスボタンや修飾キーを入れておくと、ドラッグや Shift+クリックの途中でレイヤーが解除されません。</p>
        <KeyboardSvg
          model={model}
          layer={am.layer}
          labelMode={labelMode}
          picked={new Set(am.excludedPositions)}
          onKeyClick={(pos) =>
            set((x) => {
              const s = new Set(x.autoMouse.excludedPositions);
              if (s.has(pos)) s.delete(pos);
              else s.add(pos);
              x.autoMouse.excludedPositions = [...s].sort((a, b) => a - b);
            })
          }
          fluid
        />
      </section>

      <section className="card">
        <h3>右トラックボール（カーソル）</h3>
        <NumberField label="感度 (CPI)" value={d.tbRight.cpi} min={200} max={3200} step={200} required help="PMW3610: 200〜3200（200刻み）" onChange={(v) => v && set((x) => (x.tbRight.cpi = v))} />
        <NumberField label="取り付け角度の補正" value={d.tbRight.rotation} unit="°" min={-180} max={180} required onChange={(v) => v !== undefined && set((x) => (x.tbRight.rotation = v))} />
        <Toggle label="左右を反転" checked={d.tbRight.invertX} onChange={(v) => set((x) => (x.tbRight.invertX = v))} />
        <Toggle label="上下を反転" checked={d.tbRight.invertY} onChange={(v) => set((x) => (x.tbRight.invertY = v))} />
      </section>

      <section className="card">
        <h3>左トラックボール（スクロール）</h3>
        <NumberField label="感度 (CPI)" value={d.tbLeft.cpi} min={200} max={3200} step={200} required onChange={(v) => v && set((x) => (x.tbLeft.cpi = v))} />
        <NumberField label="取り付け角度の補正" value={d.tbLeft.rotation} unit="°" min={-180} max={180} required onChange={(v) => v !== undefined && set((x) => (x.tbLeft.rotation = v))} />
        <div className="field">
          <span>縦スクロール量 = 移動量 × {d.tbLeft.scaleY[0]} ÷ {d.tbLeft.scaleY[1]}</span>
          <div className="row">
            <NumberField label="×" value={d.tbLeft.scaleY[0]} min={0} max={100} required onChange={(v) => v !== undefined && set((x) => (x.tbLeft.scaleY = [v, x.tbLeft.scaleY[1]]))} />
            <NumberField label="÷" value={d.tbLeft.scaleY[1]} min={1} max={100} required onChange={(v) => v && set((x) => (x.tbLeft.scaleY = [x.tbLeft.scaleY[0], v]))} />
          </div>
          <small className="muted">÷ を大きくするとゆっくりスクロール</small>
        </div>
        <div className="field">
          <span>
            横スクロール量 = 移動量 × {d.tbLeft.scaleX[0]} ÷ {d.tbLeft.scaleX[1]}
            {d.tbLeft.scaleX[0] === 0 && '（横スクロール無効）'}
          </span>
          <div className="row">
            <NumberField label="×" value={d.tbLeft.scaleX[0]} min={0} max={100} required onChange={(v) => v !== undefined && set((x) => (x.tbLeft.scaleX = [v, x.tbLeft.scaleX[1]]))} />
            <NumberField label="÷" value={d.tbLeft.scaleX[1]} min={1} max={100} required onChange={(v) => v && set((x) => (x.tbLeft.scaleX = [x.tbLeft.scaleX[0], v]))} />
          </div>
          <small className="muted">× を 0 にすると横スクロールしない</small>
        </div>
        <Toggle label="縦スクロールを反転" checked={d.tbLeft.invertY} onChange={(v) => set((x) => (x.tbLeft.invertY = v))} />
        <Toggle label="横スクロールを反転" checked={d.tbLeft.invertX} onChange={(v) => set((x) => (x.tbLeft.invertX = v))} />
      </section>

      <section className="card">
        <h3>RGB LED（左手側）</h3>
        <Toggle label="レイヤー切り替え時に色で表示" checked={d.rgb.showLayerColors} onChange={(v) => set((x) => (x.rgb.showLayerColors = v))} />
        {model.keymap.layers.map((_, i) => {
          const c = d.rgb.layerColors[i] ?? 0;
          return (
            <label key={i} className="field inline">
              <span>
                <i className="swatch" style={{ background: RGB_HEX[c] }} /> レイヤー {i}: {layerName(model, i)}
              </span>
              <select
                value={c}
                onChange={(e) =>
                  set((x) => {
                    for (let n = x.rgb.layerColors.length; n < i; n++) x.rgb.layerColors[n] = 0;
                    x.rgb.layerColors[i] = Number(e.target.value);
                  })
                }
              >
                {RGB_COLORS.map((name, n) => (
                  <option key={n} value={n}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          );
        })}
        <h4>バッテリー残量の色分け</h4>
        <NumberField label="これ以上で緑" value={d.rgb.batteryHigh} unit="%" min={0} max={100} required onChange={(v) => v !== undefined && set((x) => (x.rgb.batteryHigh = v))} />
        <NumberField label="これ以上で黄（未満は赤）" value={d.rgb.batteryLow} unit="%" min={0} max={100} required onChange={(v) => v !== undefined && set((x) => (x.rgb.batteryLow = v))} />
        <NumberField label="危険レベル (CRITICAL)" value={d.rgb.batteryCritical} unit="%" min={0} max={100} required onChange={(v) => v !== undefined && set((x) => (x.rgb.batteryCritical = v))} />
      </section>
    </div>
  );
}
