import { useEffect, useRef, useState } from 'react';
import { api, type FlashState, type Half, type Pending } from '../api';

const HALF_LABEL: Record<Half, string> = { left: '左手側', right: '右手側' };
const ACTIVE = ['preparing', 'pushing', 'building', 'downloading'];
const ORDER = ['idle', 'preparing', 'pushing', 'building', 'downloading', 'ready', 'done'];

type StepStatus = 'todo' | 'active' | 'done' | 'error';

function Step({ status, title, children }: { status: StepStatus; title: string; children?: React.ReactNode }) {
  return (
    <li className={`flash-step ${status}`}>
      <span className="flash-mark" aria-hidden>
        {status === 'done' ? '✓' : status === 'error' ? '!' : ''}
      </span>
      <div>
        <strong>{title}</strong>
        {children && <div className="flash-detail">{children}</div>}
      </div>
    </li>
  );
}

const mmss = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * 保存済みの config/ をキーボードへ書き込む: commit・push → ビルド待ち → ダウンロード → USB ドライブへコピー。
 * 開くと自動で始まる（途中のジョブがあれば続きを表示する）。
 */
export function FlashModal({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<FlashState | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const copyRequested = useRef<Half | null>(null);
  const started = useRef(false);

  const refresh = async () => {
    try {
      const r = await api.flashState();
      setState(r.state);
      setPending(r.pending);
      return r.state;
    } catch (e) {
      setRequestError(e instanceof Error ? e.message : String(e));
      return null;
    }
  };

  const start = async () => {
    copyRequested.current = null;
    setRequestError(null);
    try {
      await api.flashStart();
    } catch (e) {
      setRequestError(e instanceof Error ? e.message : String(e));
    }
    await refresh();
  };

  // 開いたとき: 途中のジョブがあれば続き、なければ開始（StrictMode の二重実行でも1回だけ）
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      const s = await refresh();
      if (!s) return;
      const unfinished = s.phase === 'ready' && s.halves.some((h) => !s.flashed.includes(h));
      if (!ACTIVE.includes(s.phase) && !unfinished && !s.copying) await start();
    })();
  }, []);

  useEffect(() => {
    const t = setInterval(() => {
      setNow(Date.now());
      void refresh();
    }, 1000);
    return () => clearInterval(t);
  }, []);

  // 準備ができたら、まだの側の USB ドライブ待ちを自動で始める
  const nextHalf = state?.halves.find((h) => !state.flashed.includes(h)) ?? null;
  useEffect(() => {
    if (!state || state.phase !== 'ready' || state.copying || state.copyError || !nextHalf) return;
    if (copyRequested.current === nextHalf) return;
    copyRequested.current = nextHalf;
    void api.flashCopy(nextHalf).then(refresh, (e) => setRequestError(e.message));
  }, [state, nextHalf]);

  const copy = (half: Half) => {
    copyRequested.current = half;
    void api.flashCopy(half).then(refresh, (e) => setRequestError(e.message));
  };

  const isError = state?.phase === 'error';
  const phaseIdx = ORDER.indexOf((isError ? state?.failedPhase : state?.phase) ?? 'idle');
  const stepStatus = (from: number, to: number): StepStatus => {
    if (isError && phaseIdx >= from && phaseIdx <= to) return 'error';
    if (phaseIdx > to) return 'done';
    if (!isError && phaseIdx >= from) return 'active';
    return 'todo';
  };
  /** どの段階でもないエラー（書き込み中の中止など） */
  const looseError = isError && (phaseIdx < 1 || phaseIdx > 4);
  const busy = !!state && (ACTIVE.includes(state.phase) || !!state.copying);

  return (
    <div className="modal-back">
      <div className="modal flash-modal" role="dialog" aria-label="キーボードに書き込む">
        <div className="modal-head">
          <h2>キーボードに書き込む</h2>
          <button onClick={onClose} title={busy ? '閉じても裏で続きます' : undefined}>
            閉じる
          </button>
        </div>
        <div className="modal-body">
          {!state ? (
            <p>確認しています…</p>
          ) : (
            <ol className="flash-steps">
              <Step status={stepStatus(1, 2)} title={`変更を commit して GitHub に push${state.branch ? `（${state.branch}）` : ''}`}>
                {stepStatus(1, 2) === 'error' && <p className="error">{state.error}</p>}
                {phaseIdx > 2 && !state.committed && !state.pushed && <span className="muted">新しい変更はありません（最後に push した内容を書き込みます）</span>}
                {pending && pending.files.length > 0 && phaseIdx <= 2 && <span className="muted mono">{pending.files.join(', ')}</span>}
              </Step>
              <Step status={stepStatus(3, 3)} title="GitHub でビルド">
                {state.phase === 'building' && state.buildStartedAt && <span>{state.message}（経過 {mmss(now - state.buildStartedAt)}）</span>}
                {state.runUrl && (
                  <>
                    {' '}
                    <a href={state.runUrl} target="_blank" rel="noreferrer">
                      実行ページ
                    </a>
                  </>
                )}
                {stepStatus(3, 3) === 'error' && <p className="error">{state.error}</p>}
              </Step>
              <Step status={stepStatus(4, 4)} title="ファームウェアをダウンロード">
                {stepStatus(4, 4) === 'error' && <p className="error">{state.error}</p>}
              </Step>
              {(state.halves.length ? state.halves : (['left'] as Half[])).map((h) => {
                const done = state.flashed.includes(h);
                const waiting = state.copying === h || (state.phase === 'ready' && nextHalf === h);
                return (
                  <Step key={h} status={done ? 'done' : state.copyError && nextHalf === h ? 'error' : waiting ? 'active' : 'todo'} title={`${HALF_LABEL[h]}に書き込む`}>
                    {done && <span className="muted">書き込みました。キーボードが再起動したら使えます</span>}
                    {!done && waiting && !state.copyError && (
                      <span>
                        <strong>{HALF_LABEL[h]}</strong>を USB でつなぎ、<strong>リセットボタンを素早く2回</strong>押してください。ドライブが出たら自動でコピーします。
                      </span>
                    )}
                    {!done && state.copyError && nextHalf === h && (
                      <>
                        <p className="error">{state.copyError}</p>
                        <button onClick={() => copy(h)}>もう一度待つ</button>
                      </>
                    )}
                  </Step>
                );
              })}
            </ol>
          )}
          {state?.phase === 'done' && (
            <div className="flash-done">
              <p>
                <strong>書き込みが終わりました。</strong>
              </p>
              {!state.halves.includes('right') && state.uf2.right && (
                <p className="muted">
                  今回は右手側（トラックボールの設定）の変更がないので、右手側の書き込みは不要です。{' '}
                  {state.flashed.includes('right') ? (
                    '右手側も書き込みました。'
                  ) : state.copying === 'right' ? (
                    '右手側を USB でつなぎ、リセットボタンを素早く2回押してください。'
                  ) : (
                    <button onClick={() => copy('right')}>右手側も書き込む</button>
                  )}
                </p>
              )}
            </div>
          )}
          {looseError && <p className="error">{state?.error}</p>}
          {requestError && <p className="error">{requestError}</p>}
          <p className="muted small">
            commit するのは config/ の設定ファイルだけで、push 先は自分のリポジトリ（origin）です。push すると GitHub Actions でファームウェアがビルドされます。
          </p>
        </div>
        <div className="modal-foot">
          {busy && <button onClick={() => void api.flashCancel().then(refresh)}>中止</button>}
          {state?.phase === 'error' && (
            <button className="primary" onClick={() => void start()}>
              もう一度
            </button>
          )}
          <button className={state?.phase === 'done' ? 'primary' : ''} onClick={onClose}>
            {busy ? '閉じる（裏で続行）' : '閉じる'}
          </button>
        </div>
      </div>
    </div>
  );
}
