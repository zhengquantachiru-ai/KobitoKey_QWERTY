import { useMemo, useState } from 'react';
import { createTwoFilesPatch } from 'diff';
import { useEditor, useModel } from '../state/store';
import { generateFiles } from '../parser';
import { validate } from '../model/ops';
import { CONFIG_FILES, type ConfigFileKey, type ConfigFiles } from '../model/files';
import { api } from '../api';

const lf = (s: string) => s.replace(/\r\n/g, '\n');

function Patch({ path, before, after }: { path: string; before: string; after: string }) {
  const lines = createTwoFilesPatch(path, path, lf(before), lf(after), '', '', { context: 3 }).split('\n').slice(4);
  return (
    <pre className="diff">
      {lines.map((l, i) => (
        <div key={i} className={l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : l.startsWith('@@') ? 'hunk' : ''}>
          {l || ' '}
        </div>
      ))}
    </pre>
  );
}

export function DiffModal({ onClose, onFlash }: { onClose: () => void; onFlash: () => void }) {
  const model = useModel();
  const { files, setFiles } = useEditor();
  const [state, setState] = useState<'review' | 'saving' | 'done' | 'error'>('review');
  const [message, setMessage] = useState('');
  const generated = useMemo(() => generateFiles(model, files!), [model, files]);
  const issues = useMemo(() => validate(model), [model]);
  const changed = (Object.keys(generated) as ConfigFileKey[]).filter((k) => generated[k] !== files![k]);
  const errors = issues.filter((i) => i.level === 'error');

  const save = async (thenFlash: boolean) => {
    setState('saving');
    try {
      const out: Partial<ConfigFiles> = {};
      const expected: Partial<ConfigFiles> = {};
      for (const k of changed) {
        out[k] = generated[k];
        expected[k] = files![k];
      }
      const r = await api.saveConfig(out, expected);
      const fresh = await api.loadConfig();
      setFiles(fresh.files);
      setMessage(r.backup ? `元のファイルは ${r.backup} にバックアップしました。` : '');
      setState('done');
      if (thenFlash) onFlash();
    } catch (e) {
      const err = e as Error & { status?: number };
      setMessage(
        err.status === 409
          ? 'エディタで読み込んだ後に、設定ファイルが外部で変更されています。上部の「再読込」で最新の内容を読み込み直してください（編集内容は失われるので、必要なら先にプリセット登録してください）。'
          : `保存に失敗しました: ${err.message}`,
      );
      setState('error');
    }
  };

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h2>{state === 'done' ? '保存しました' : '変更内容の確認'}</h2>
          <button onClick={onClose}>閉じる</button>
        </div>
        {state === 'done' ? (
          <div className="modal-body">
            <p>{message}</p>
            <p>キーボードに反映するには「キーボードに書き込む」を押してください（GitHub でビルドして、USB で書き込みます。3 分ほどかかります）。</p>
            <div className="row">
              <button className="primary" onClick={onFlash}>
                キーボードに書き込む
              </button>
              <button onClick={onClose}>あとで</button>
            </div>
            <p className="muted">
              動作がおかしくなったときは settings_reset を両側に書き込んでから再度書き込み、Bluetooth を再ペアリングしてください。ZMK Studio（zmk.studio）でキーマップを保存したことがある場合は、そちらが優先されます。Studio の「Restore Stock Settings」で戻せます。
            </p>
          </div>
        ) : (
          <div className="modal-body">
            {errors.length > 0 && (
              <div className="issues error">
                <strong>エラー（保存できません）</strong>
                <ul>
                  {errors.map((i, n) => (
                    <li key={n}>{i.message}</li>
                  ))}
                </ul>
              </div>
            )}
            {issues.some((i) => i.level === 'warn') && (
              <details className="issues warn">
                <summary>警告 {issues.filter((i) => i.level === 'warn').length} 件（保存はできます）</summary>
                <ul>
                  {issues
                    .filter((i) => i.level === 'warn')
                    .map((i, n) => (
                      <li key={n}>{i.message}</li>
                    ))}
                </ul>
              </details>
            )}
            {!changed.length && <p>ファイルに反映される変更はありません。</p>}
            {changed.map((k) => (
              <section key={k}>
                <h3 className="mono">{CONFIG_FILES[k]}</h3>
                <Patch path={CONFIG_FILES[k]} before={files![k]} after={generated[k]} />
              </section>
            ))}
            {state === 'error' && <p className="error">{message}</p>}
          </div>
        )}
        {state !== 'done' && (
          <div className="modal-foot">
            <button onClick={onClose}>キャンセル</button>
            <button disabled={!changed.length || errors.length > 0 || state === 'saving'} onClick={() => void save(false)}>
              {state === 'saving' ? '保存中…' : `保存のみ（${changed.length} ファイル）`}
            </button>
            <button className="primary" disabled={!changed.length || errors.length > 0 || state === 'saving'} onClick={() => void save(true)}>
              保存してキーボードに書き込む
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
