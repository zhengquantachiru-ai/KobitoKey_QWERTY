import { useEditor, useModel } from '../state/store';
import { NumberField, Toggle } from './fields';
import type { HoldTapFlavor, HoldTapOverride } from '../model/types';

const FLAVORS: [HoldTapFlavor, string][] = [
  ['hold-preferred', 'hold-preferred — 長押し判定の時間を過ぎるか、他のキーが押されたら長押し'],
  ['balanced', 'balanced — 他のキーを押して離すまでが範囲内なら長押し'],
  ['tap-preferred', 'tap-preferred — 時間を過ぎない限りタップ'],
  ['tap-unless-interrupted', 'tap-unless-interrupted — 他のキーが押されたら長押し、それ以外はタップ'],
];

const INFO = {
  lt: { title: '&lt（長押しでレイヤー）', defaults: 'ZMK 既定: tap-preferred / 200ms', usage: '親指の Space / Enter など' },
  mt: { title: '&mt（長押しで修飾キー）', defaults: 'ZMK 既定: hold-preferred / 200ms', usage: '右下の / (Alt) など' },
};

function Card({ which }: { which: 'lt' | 'mt' }) {
  const model = useModel();
  const commit = useEditor((s) => s.commit);
  const ht = model.keymap.holdTaps[which];
  const info = INFO[which];
  const used = model.keymap.layers.reduce((n, l) => n + l.bindings.filter((b) => b.behavior === which).length, 0);
  const update = (fn: (h: HoldTapOverride) => void) =>
    commit((m) => {
      const h = m.keymap.holdTaps[which] ?? { extraProps: [] };
      fn(h);
      m.keymap.holdTaps[which] = h;
    });

  return (
    <section className="card">
      <h3>{info.title}</h3>
      <p className="muted">
        使用中 {used} キー（{info.usage}）。{info.defaults}
      </p>
      <Toggle
        label="既定値を上書きする"
        checked={!!ht}
        onChange={(v) =>
          commit((m) => {
            m.keymap.holdTaps[which] = v ? { flavor: which === 'lt' ? 'balanced' : 'hold-preferred', tappingTermMs: 200, extraProps: [] } : null;
          })
        }
      />
      {ht && (
        <>
          <label className="field">
            <span>判定方式 (flavor)</span>
            <select value={ht.flavor ?? ''} onChange={(e) => update((h) => (h.flavor = (e.target.value || undefined) as HoldTapFlavor | undefined))}>
              <option value="">（指定しない）</option>
              {FLAVORS.map(([f, l]) => (
                <option key={f} value={f}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <NumberField
            label="長押し判定時間 (tapping-term-ms)"
            value={ht.tappingTermMs}
            unit="ms"
            min={50}
            max={1000}
            placeholder="200"
            help="これより長く押すと長押し扱い"
            onChange={(v) => update((h) => (h.tappingTermMs = v))}
          />
          <NumberField
            label="連打でタップを繰り返す時間 (quick-tap-ms)"
            value={ht.quickTapMs}
            unit="ms"
            min={0}
            placeholder="未設定"
            help="タップ直後にもう一度押して長押しすると、キーリピートになる"
            onChange={(v) => update((h) => (h.quickTapMs = v))}
          />
          <NumberField
            label="タイピング中は常にタップ (require-prior-idle-ms)"
            value={ht.requirePriorIdleMs}
            unit="ms"
            min={0}
            placeholder="未設定"
            help="直前の打鍵からこの時間内なら長押し判定をしない（誤爆防止）"
            onChange={(v) => update((h) => (h.requirePriorIdleMs = v))}
          />
        </>
      )}
    </section>
  );
}

export function HoldTapPanel() {
  return (
    <div className="cards">
      <Card which="lt" />
      <Card which="mt" />
    </div>
  );
}
