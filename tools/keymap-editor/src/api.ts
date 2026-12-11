import type { ConfigFiles } from './model/files';
import type { KeyboardModel } from './model/types';
import type { FlashState, Half, Pending } from '../server/flash.ts';

export type { FlashState, Half, Pending };

async function json<T>(res: Response): Promise<T> {
  const body = await res.json();
  if (!res.ok) throw Object.assign(new Error(body.error ?? res.statusText), { status: res.status, body });
  return body as T;
}

export const api = {
  loadConfig: () => fetch('/api/config').then((r) => json<{ files: ConfigFiles; paths: Record<string, string> }>(r)),
  saveConfig: (files: Partial<ConfigFiles>, expected: Partial<ConfigFiles>) =>
    fetch('/api/config', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ files, expected }) }).then((r) =>
      json<{ ok: true; written: string[]; backup?: string }>(r),
    ),
  listPresets: () => fetch('/api/presets').then((r) => json<PresetMeta[]>(r)),
  getPreset: (id: string) => fetch(`/api/presets/${id}`).then((r) => json<PresetFile>(r)),
  createPreset: (name: string, memo: string, model: KeyboardModel) =>
    fetch('/api/presets', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, memo, model }) }).then((r) =>
      json<{ id: string }>(r),
    ),
  updatePreset: (id: string, patch: { name?: string; memo?: string }) =>
    fetch(`/api/presets/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }).then((r) => json(r)),
  deletePreset: (id: string) => fetch(`/api/presets/${id}`, { method: 'DELETE' }).then((r) => json(r)),
  flashState: () => fetch('/api/flash').then((r) => json<{ state: FlashState; pending: Pending | null }>(r)),
  flashStart: () => fetch('/api/flash/start', { method: 'POST' }).then((r) => json(r)),
  flashCopy: (half: Half) =>
    fetch('/api/flash/copy', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ half }) }).then((r) => json(r)),
  flashCancel: () => fetch('/api/flash/cancel', { method: 'POST' }).then((r) => json(r)),
};

let initialPreset: Promise<void> | null = null;
let markPresetsReady: () => void;
const presetsReady = new Promise<void>((r) => (markPresetsReady = r));

/**
 * 初回起動時（プリセットが1件もないとき）に、読み込んだ設定を「初期設定」として登録する。
 * React の StrictMode で effect が2回走っても1回だけ実行する。
 */
export function ensureInitialPreset(model: KeyboardModel): Promise<void> {
  initialPreset ??= api
    .listPresets()
    .then(async (list) => {
      if (!list.length) await api.createPreset('初期設定（エディタ初回起動時）', '最初に読み込んだ config/ の内容', model);
    })
    .catch(() => undefined)
    .finally(() => markPresetsReady());
  return initialPreset;
}

/** 初回の自動登録が終わってから一覧を取る（終わる前に取ると 0 件に見える） */
export const listPresetsWhenReady = () => presetsReady.then(api.listPresets);

export interface PresetMeta {
  id: string;
  name: string;
  memo: string;
  createdAt: string;
  updatedAt: string;
}

export interface PresetFile extends PresetMeta {
  model: KeyboardModel;
}
