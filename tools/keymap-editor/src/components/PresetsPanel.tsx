import { useEffect, useRef, useState } from 'react';
import { api, listPresetsWhenReady, type PresetMeta } from '../api';
import { useEditor, useModel } from '../state/store';
import { ALPHA_PRESETS } from '../model/builtinPresets';
import { applyAlphaPreset } from '../model/ops';
import { downloadJson } from './imageExport';
import type { KeyboardModel } from '../model/types';

function isModel(x: unknown): x is KeyboardModel {
  const m = x as KeyboardModel;
  return !!m && Array.isArray(m.keymap?.layers) && !!m.device?.autoMouse;
}

export function PresetsPanel() {
  const model = useModel();
  const { replaceModel, commit, notify } = useEditor();
  const [list, setList] = useState<PresetMeta[]>([]);
  const [name, setName] = useState('');
  const [memo, setMemo] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string; memo: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => listPresetsWhenReady().then(setList).catch((e) => notify(`プリセット一覧の取得に失敗: ${e.message}`));
  useEffect(() => {
    void refresh();
  }, []);

  const save = async () => {
    if (!name.trim()) return;
    await api.createPreset(name.trim(), memo, model);
    setName('');
    setMemo('');
    notify(`プリセット「${name.trim()}」を登録しました`);
    void refresh();
  };

  const load = async (p: PresetMeta) => {
    const full = await api.getPreset(p.id);
    if (!isModel(full.model)) return notify('プリセットの形式が正しくありません');
    replaceModel(full.model);
    notify(`プリセット「${p.name}」を読み出しました。ファイルへの反映は「保存」から行います（Ctrl+Z で取り消し可）`);
  };

  const importFile = async (f: File) => {
    try {
      const data = JSON.parse(await f.text());
      const m = data.model ?? data;
      if (!isModel(m)) throw new Error('形式が正しくありません');
      await api.createPreset(data.name ?? f.name.replace(/\.json$/, ''), data.memo ?? 'インポート', m);
      notify('インポートしました');
      void refresh();
    } catch (e) {
      notify(`インポートに失敗: ${e instanceof Error ? e.message : e}`);
    }
  };

  return (
    <div className="cards">
      <section className="card wide">
        <h3>現在の状態をプリセットとして登録</h3>
        <p className="muted">キーマップ・コンボ・マクロ・ホールドタップ・デバイス設定をまとめて保存します（tools/keymap-editor/presets/ に JSON で保存）。</p>
        <div className="row">
          <input placeholder="プリセット名（例: 大西 + 横スクロール有効）" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1 }} />
          <input placeholder="メモ（任意）" value={memo} onChange={(e) => setMemo(e.target.value)} style={{ flex: 1 }} />
          <button className="primary" disabled={!name.trim()} onClick={save}>
            登録
          </button>
        </div>
      </section>

      <section className="card wide">
        <div className="row">
          <h3>登録済みプリセット</h3>
          <span className="spacer" />
          <button onClick={() => fileRef.current?.click()}>JSON をインポート</button>
          <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])} />
        </div>
        {!list.length && <p className="muted">まだありません。</p>}
        <table className="presets">
          <tbody>
            {list.map((p) => (
              <tr key={p.id}>
                <td>
                  {editing?.id === p.id ? (
                    <div className="row">
                      <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
                      <input value={editing.memo} onChange={(e) => setEditing({ ...editing, memo: e.target.value })} placeholder="メモ" />
                      <button
                        onClick={async () => {
                          await api.updatePreset(p.id, { name: editing.name, memo: editing.memo });
                          setEditing(null);
                          void refresh();
                        }}
                      >
                        確定
                      </button>
                    </div>
                  ) : (
                    <>
                      <strong>{p.name}</strong>
                      {p.memo && <div className="muted">{p.memo}</div>}
                    </>
                  )}
                </td>
                <td className="muted nowrap">{new Date(p.createdAt).toLocaleString('ja-JP')}</td>
                <td className="nowrap">
                  <button className="primary" onClick={() => load(p)}>
                    読み出し
                  </button>
                  <button onClick={() => setEditing({ id: p.id, name: p.name, memo: p.memo })}>名前変更</button>
                  <button onClick={async () => downloadJson(await api.getPreset(p.id), `${p.name}.json`)}>エクスポート</button>
                  <button
                    className="danger"
                    onClick={async () => {
                      if (!confirm(`プリセット「${p.name}」を削除しますか？`)) return;
                      await api.deletePreset(p.id);
                      void refresh();
                    }}
                  >
                    削除
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card wide">
        <h3>組み込みのベース配列</h3>
        <p className="muted">レイヤー0 の英字 30 キー（ポジション 0〜29）だけを置き換えます。親指列・他のレイヤー・コンボの位置はそのままです。</p>
        {ALPHA_PRESETS.map((p) => (
          <div key={p.id} className="row preset-alpha">
            <button
              className={p.id === 'onishi' ? 'primary' : ''}
              onClick={() => {
                commit((m) => applyAlphaPreset(m, p, 0));
                notify(`${p.name}をレイヤー0に適用しました`);
              }}
            >
              {p.name}を適用
            </button>
            <code className="alpha-preview">
              {[0, 1, 2].map((r) => (
                <div key={r}>
                  {p.codes
                    .slice(r * 10, r * 10 + 10)
                    .map((c) => ({ COMMA: ',', DOT: '.', MINUS: '-', SEMI: ';', APOS: "'" })[c] ?? c)
                    .map((c, i) => (i === 5 ? `  ${c}` : c))
                    .join(' ')}
                </div>
              ))}
            </code>
            <span className="muted">{p.description}</span>
          </div>
        ))}
      </section>
    </div>
  );
}
