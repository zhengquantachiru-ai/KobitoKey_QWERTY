import { useEffect, useRef, useState } from 'react';
import { useLive } from '../studio/live';
import { hasWebSerial } from '../studio/rpc';
import { useEditor } from '../state/store';

/** ヘッダーの「キーボードで試す」ボタンと、試用中のパネル */
export function LiveButton() {
  const live = useLive();
  const model = useEditor((s) => s.model);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (ref.current && e.target instanceof Node && !ref.current.contains(e.target)) setOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [open]);

  useEffect(() => {
    if (live.status === 'off') setOpen(false);
  }, [live.status]);

  if (live.status !== 'live')
    return (
      <button
        className="live-btn"
        disabled={live.status === 'connecting' || !hasWebSerial()}
        onClick={() => void live.connect()}
        title={
          hasWebSerial()
            ? '左手側を USB でつなぐと、編集をその場でキーボードに反映して試せます（キーボードの中だけ。抜く・リセットで元に戻ります）'
            : 'Edge か Chrome で開くと使えます'
        }
      >
        {live.status === 'connecting' ? '接続中…' : 'キーボードで試す'}
      </button>
    );

  const layerLabel = (n: number) => model?.keymap.layers[n]?.label || model?.keymap.layers[n]?.node || `?${n}`;

  return (
    <div className="live" ref={ref}>
      <button className={live.problems.length ? 'live-btn on warn' : 'live-btn on'} onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <span className="live-dot" />
        {live.busy ? '送信中…' : '試用中'}
        {live.problems.length > 0 && <span className="live-count">{live.problems.length}</span>}
      </button>
      {open && (
        <div className="live-panel" role="dialog" aria-label="キーボードで試す">
          <h3>{live.deviceName} で試用中</h3>
          <p>
            キー割り当ての編集は、すぐにキーボードへ反映されます。キーボードには保存しないので、
            <strong>抜く・リセット・スリープで書き込み済みの配列に戻ります</strong>。
          </p>
          <p className="muted">
            コンボ・マクロの中身・ホールドタップの時間・トラックボール・LED は試せません。保存して「書き込み」で反映してください。
          </p>
          {live.problems.length > 0 && (
            <>
              <h4>送れなかったキー（{live.problems.length}）</h4>
              <ul className="live-problems">
                {live.problems.map((p, i) => (
                  <li key={i}>
                    <span className="mono">
                      L{p.layer} {layerLabel(p.layer)}
                      {p.pos !== undefined && ` / キー${p.pos}`}
                      {p.text && ` ${p.text}`}
                    </span>
                    <br />
                    <small className="muted">{p.reason}</small>
                  </li>
                ))}
              </ul>
            </>
          )}
          <div className="row">
            <button className="primary" onClick={() => void live.revertAndDisconnect()}>
              元に戻して終了
            </button>
            <button onClick={() => void live.disconnect()} title="キーボードは試した配列のまま（抜く・リセットで戻ります）">
              接続だけ切る
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
