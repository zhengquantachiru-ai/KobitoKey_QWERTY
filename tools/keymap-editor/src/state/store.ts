import { create } from 'zustand';
import { loadModel } from '../parser';
import type { ConfigFiles } from '../model/files';
import type { KeyboardModel } from '../model/types';
import type { LabelMode } from '../model/keycodes';

export type Tab = 'keymap' | 'combos' | 'macros' | 'holdtap' | 'device' | 'presets' | 'tester';

const HISTORY_LIMIT = 200;

interface EditorState {
  files: ConfigFiles | null;
  baseModel: KeyboardModel | null;
  model: KeyboardModel | null;
  past: KeyboardModel[];
  future: KeyboardModel[];
  layer: number;
  selected: number | null;
  tab: Tab;
  labelMode: LabelMode;
  showCombos: boolean;
  toast: string | null;

  setFiles: (files: ConfigFiles) => void;
  commit: (fn: (m: KeyboardModel) => void) => void;
  replaceModel: (m: KeyboardModel) => void;
  undo: () => void;
  redo: () => void;
  setLayer: (n: number) => void;
  select: (pos: number | null) => void;
  setTab: (t: Tab) => void;
  setLabelMode: (m: LabelMode) => void;
  toggleCombos: () => void;
  notify: (msg: string | null) => void;
}

export const useEditor = create<EditorState>((set, get) => ({
  files: null,
  baseModel: null,
  model: null,
  past: [],
  future: [],
  layer: 0,
  selected: null,
  tab: (new URLSearchParams(location.search).get('tab') as Tab) || 'keymap',
  labelMode: (localStorage.getItem('labelMode') as LabelMode) || 'jis',
  showCombos: true,
  toast: null,

  setFiles: (files) => {
    const model = loadModel(files);
    set({ files, baseModel: model, model: structuredClone(model), past: [], future: [], layer: 0, selected: null });
  },
  commit: (fn) => {
    const cur = get().model;
    if (!cur) return;
    const next = structuredClone(cur);
    fn(next);
    if (JSON.stringify(next) === JSON.stringify(cur)) return;
    set((s) => ({ model: next, past: [...s.past, cur].slice(-HISTORY_LIMIT), future: [] }));
  },
  replaceModel: (m) => get().commit((d) => Object.assign(d, structuredClone(m))),
  undo: () => {
    const { past, model, future } = get();
    if (!past.length || !model) return;
    set({ model: past[past.length - 1], past: past.slice(0, -1), future: [model, ...future] });
  },
  redo: () => {
    const { past, model, future } = get();
    if (!future.length || !model) return;
    set({ model: future[0], past: [...past, model], future: future.slice(1) });
  },
  setLayer: (n) => set({ layer: n }),
  select: (pos) => set({ selected: pos }),
  setTab: (t) => set({ tab: t }),
  setLabelMode: (m) => {
    localStorage.setItem('labelMode', m);
    set({ labelMode: m });
  },
  toggleCombos: () => set((s) => ({ showCombos: !s.showCombos })),
  notify: (msg) => set({ toast: msg }),
}));

/** 編集中のモデル（読み込み後は常に非 null として扱う） */
export const useModel = () => useEditor((s) => s.model!);

export const isDirty = (s: EditorState) => !!s.model && JSON.stringify(s.model) !== JSON.stringify(s.baseModel);
