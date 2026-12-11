import { useEffect, useState } from 'react';
import { api, ensureInitialPreset } from './api';
import { isDirty, useEditor, type Tab } from './state/store';
import { changedFiles } from './parser';
import { KeymapTab } from './components/KeymapTab';
import { CombosPanel } from './components/CombosPanel';
import { MacrosPanel } from './components/MacrosPanel';
import { HoldTapPanel } from './components/HoldTapPanel';
import { DevicePanel } from './components/DevicePanel';
import { PresetsPanel } from './components/PresetsPanel';
import { TesterPanel } from './components/TesterPanel';
import { DiffModal } from './components/DiffModal';
import { isTypingTarget } from './components/fields';
import { LiveButton } from './components/LiveButton';
import { FlashModal } from './components/FlashModal';

const TABS: [Tab, string][] = [
  ['keymap', 'キーマップ'],
  ['combos', 'コンボ'],
  ['macros', 'マクロ'],
  ['holdtap', 'ホールドタップ'],
  ['device', 'トラックボール・LED'],
  ['presets', 'プリセット'],
  ['tester', 'キーテスター'],
];

export function App() {
  const s = useEditor();
  const dirty = useEditor(isDirty);
  const [error, setError] = useState<string | null>(null);
  const [showDiff, setShowDiff] = useState(false);
  const [showFlash, setShowFlash] = useState(false);
  /** 保存済みで、まだ commit / push していない config の変更があるか */
  const [unflashed, setUnflashed] = useState(false);
  const checkUnflashed = () =>
    api
      .flashState()
      .then((r) => setUnflashed(!!r.pending && (r.pending.files.length > 0 || r.pending.unpushed > 0)))
      .catch(() => setUnflashed(false));

  const reload = async (confirmDiscard: boolean) => {
    if (confirmDiscard && dirty && !confirm('未保存の変更を破棄して、ファイルから読み込み直しますか？')) return;
    try {
      const { files } = await api.loadConfig();
      s.setFiles(files);
      setError(null);
      return files;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const boot = async () => {
    await reload(false);
    // 初回起動時は、読み込んだ設定を「初期設定」として自動登録しておく
    const model = useEditor.getState().model;
    if (model) await ensureInitialPreset(model);
  };

  useEffect(() => {
    void boot();
    void checkUnflashed();
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!e.ctrlKey || isTypingTarget(e.target, 'input, textarea')) return;
      if (useEditor.getState().tab === 'tester') return;
      if (e.key === 'z' && !e.shiftKey) s.undo();
      else if (e.key === 'y' || (e.key === 'Z' && e.shiftKey)) s.redo();
      else if (e.key === 's') setShowDiff(true);
      else return;
      e.preventDefault();
    };
    const onUnload = (e: BeforeUnloadEvent) => {
      if (isDirty(useEditor.getState())) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onUnload);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onUnload);
    };
  }, [s]);

  useEffect(() => {
    if (!s.toast) return;
    const t = setTimeout(() => s.notify(null), 4000);
    return () => clearTimeout(t);
  }, [s.toast]);

  if (error)
    return (
      <div className="fatal">
        <h2>設定ファイルを読み込めませんでした</h2>
        <pre>{error}</pre>
        <button onClick={() => void boot()}>再試行</button>
      </div>
    );
  if (!s.model || !s.files) return <div className="fatal">読み込み中…</div>;

  const pending = dirty ? changedFiles(s.model, s.files).length : 0;

  return (
    <div className="app">
      <header>
        <h1>
          KobitoKey <span>Keymap Editor</span>
        </h1>
        <nav>
          {TABS.map(([t, label]) => (
            <button key={t} className={s.tab === t ? 'nav active' : 'nav'} onClick={() => s.setTab(t)}>
              {label}
            </button>
          ))}
        </nav>
        <div className="actions">
          <div className="seg" title="キーの表示を、PC 側のキーボード配列設定に合わせます">
            <button className={s.labelMode === 'jis' ? 'on' : ''} onClick={() => s.setLabelMode('jis')}>
              JIS
            </button>
            <button className={s.labelMode === 'us' ? 'on' : ''} onClick={() => s.setLabelMode('us')}>
              US
            </button>
          </div>
          <button disabled={!s.past.length} onClick={s.undo} title="元に戻す (Ctrl+Z)">
            ↶
          </button>
          <button disabled={!s.future.length} onClick={s.redo} title="やり直す (Ctrl+Y)">
            ↷
          </button>
          <LiveButton />
          <button onClick={() => reload(true)} title="config/ から読み込み直す">
            再読込
          </button>
          <button className="primary" onClick={() => setShowDiff(true)} title="差分を確認して config/ に保存 (Ctrl+S)">
            保存{pending ? `（${pending}）` : ''}
          </button>
          <button
            className={unflashed && !dirty ? 'flash-btn attention' : 'flash-btn'}
            onClick={() => (dirty ? setShowDiff(true) : setShowFlash(true))}
            title="保存した設定を GitHub でビルドして、キーボードに書き込みます"
          >
            書き込み
          </button>
        </div>
      </header>
      <main>
        {s.tab === 'keymap' && <KeymapTab />}
        {s.tab === 'combos' && <CombosPanel />}
        {s.tab === 'macros' && <MacrosPanel />}
        {s.tab === 'holdtap' && <HoldTapPanel />}
        {s.tab === 'device' && <DevicePanel />}
        {s.tab === 'presets' && <PresetsPanel />}
        {s.tab === 'tester' && <TesterPanel />}
      </main>
      {showDiff && (
        <DiffModal
          onClose={() => {
            setShowDiff(false);
            void checkUnflashed();
          }}
          onFlash={() => {
            setShowDiff(false);
            setShowFlash(true);
          }}
        />
      )}
      {showFlash && (
        <FlashModal
          onClose={() => {
            setShowFlash(false);
            void checkUnflashed();
          }}
        />
      )}
      {s.toast && (
        <div className="toast" role="status">
          {s.toast}
        </div>
      )}
    </div>
  );
}
