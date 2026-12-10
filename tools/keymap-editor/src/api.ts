import type { ConfigFiles } from './model/files';
import type { KeyboardModel } from './model/types';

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
};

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
