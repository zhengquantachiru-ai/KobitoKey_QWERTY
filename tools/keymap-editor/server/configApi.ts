import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { CONFIG_FILES, type ConfigFileKey } from '../src/model/files.ts';
import { readBody, send } from './http.ts';
import { createFlasher, mockRunner, realRunner, type Half } from './flash.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const editorRoot = path.resolve(here, '..');
/**
 * KEYMAP_EDITOR_SANDBOX を指定すると、config/・presets/・.backup/ をすべてそのフォルダ配下で扱う。
 * E2E テストが本物の config/ を書き換えないようにするため。
 */
const sandbox = process.env.KEYMAP_EDITOR_SANDBOX;
const repoRoot = sandbox ?? path.resolve(editorRoot, '../..');
const presetDir = path.join(sandbox ?? editorRoot, 'presets');
const backupDir = path.join(sandbox ?? editorRoot, '.backup');

const ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

/** キーボードへの書き込み（KEYMAP_EDITOR_FLASH_MOCK は E2E テスト用の模擬モード。sandbox と一緒にだけ使える） */
const flasher = createFlasher(
  sandbox && process.env.KEYMAP_EDITOR_FLASH_MOCK ? mockRunner(sandbox) : realRunner(repoRoot, path.join(editorRoot, '.firmware')),
);

function absPath(key: ConfigFileKey) {
  return path.join(repoRoot, CONFIG_FILES[key]);
}

function timestamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function readConfig() {
  const files = {} as Record<ConfigFileKey, string>;
  for (const key of Object.keys(CONFIG_FILES) as ConfigFileKey[]) {
    files[key] = fs.readFileSync(absPath(key), 'utf8');
  }
  return files;
}

type WriteRequest = {
  files: Partial<Record<ConfigFileKey, string>>;
  expected: Partial<Record<ConfigFileKey, string>>;
};

function writeConfig(body: WriteRequest) {
  const keys = Object.keys(body.files ?? {}).filter((k): k is ConfigFileKey => k in CONFIG_FILES);
  const current = readConfig();
  // 読み込み時の内容（expected）と現在のディスク内容が違えば、外部で変更されたとみなして拒否
  const conflicts = keys.filter((k) => body.expected?.[k] !== current[k]);
  if (conflicts.length) return { status: 409, body: { error: 'conflict', files: conflicts } };
  if (!keys.length) return { status: 200, body: { ok: true, written: [] } };

  let dir = path.join(backupDir, timestamp());
  for (let n = 2; fs.existsSync(dir); n++) dir = path.join(backupDir, `${timestamp()}-${n}`);
  for (const k of keys) {
    const dest = path.join(dir, CONFIG_FILES[k]);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, current[k], 'utf8');
  }
  for (const k of keys) fs.writeFileSync(absPath(k), body.files[k] as string, 'utf8');
  return { status: 200, body: { ok: true, written: keys, backup: path.relative(repoRoot, dir) } };
}

type PresetFile = { id: string; name: string; memo: string; createdAt: string; updatedAt: string; model: unknown };

function presetPath(id: string) {
  if (!ID_RE.test(id)) throw new Error('invalid preset id');
  return path.join(presetDir, `${id}.json`);
}

function listPresets() {
  if (!fs.existsSync(presetDir)) return [];
  return fs
    .readdirSync(presetDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(presetDir, f), 'utf8')) as PresetFile;
        return { id: f.slice(0, -5), name: p.name, memo: p.memo ?? '', createdAt: p.createdAt, updatedAt: p.updatedAt };
      } catch {
        return null;
      }
    })
    .filter((p) => p !== null)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const parts = url.pathname.replace(/^\/+|\/+$/g, '').split('/');
  const method = req.method ?? 'GET';
  try {
    if (parts[0] === 'config') {
      if (method === 'GET') return send(res, 200, { files: readConfig(), paths: CONFIG_FILES });
      if (method === 'POST') {
        const r = writeConfig((await readBody(req)) as WriteRequest);
        return send(res, r.status, r.body);
      }
    }
    if (parts[0] === 'flash') {
      if (!parts[1] && method === 'GET') return send(res, 200, await flasher.getState());
      if (parts[1] === 'start' && method === 'POST') return flasher.start() ? send(res, 200, { ok: true }) : send(res, 409, { error: '書き込み中です' });
      if (parts[1] === 'copy' && method === 'POST') {
        const { half } = (await readBody(req)) as { half?: Half };
        if (half !== 'left' && half !== 'right') return send(res, 400, { error: 'half must be left or right' });
        const err = flasher.copy(half);
        return err ? send(res, 409, { error: err }) : send(res, 200, { ok: true });
      }
      if (parts[1] === 'cancel' && method === 'POST') {
        flasher.cancel();
        return send(res, 200, { ok: true });
      }
    }
    if (parts[0] === 'presets') {
      const id = parts[1];
      fs.mkdirSync(presetDir, { recursive: true });
      if (!id && method === 'GET') return send(res, 200, listPresets());
      if (!id && method === 'POST') {
        const b = (await readBody(req)) as { name?: string; memo?: string; model?: unknown };
        if (!b.name || !b.model) return send(res, 400, { error: 'name and model are required' });
        const now = new Date().toISOString();
        const newId = `${timestamp()}-${Math.random().toString(36).slice(2, 6)}`;
        const preset: PresetFile = { id: newId, name: b.name, memo: b.memo ?? '', createdAt: now, updatedAt: now, model: b.model };
        fs.writeFileSync(presetPath(newId), JSON.stringify(preset, null, 2), 'utf8');
        return send(res, 200, { id: newId });
      }
      if (id) {
        const file = presetPath(id);
        if (!fs.existsSync(file)) return send(res, 404, { error: 'not found' });
        if (method === 'GET') return send(res, 200, JSON.parse(fs.readFileSync(file, 'utf8')));
        if (method === 'PUT') {
          const b = (await readBody(req)) as { name?: string; memo?: string };
          const p = JSON.parse(fs.readFileSync(file, 'utf8')) as PresetFile;
          if (b.name) p.name = b.name;
          if (b.memo !== undefined) p.memo = b.memo;
          p.updatedAt = new Date().toISOString();
          fs.writeFileSync(file, JSON.stringify(p, null, 2), 'utf8');
          return send(res, 200, { ok: true });
        }
        if (method === 'DELETE') {
          fs.unlinkSync(file);
          return send(res, 200, { ok: true });
        }
      }
    }
    send(res, 404, { error: 'unknown endpoint' });
  } catch (e) {
    send(res, 500, { error: e instanceof Error ? e.message : String(e) });
  }
}

export function configApi(): Plugin {
  return {
    name: 'kobitokey-config-api',
    configureServer(server) {
      server.middlewares.use('/api', (req, res) => {
        void handle(req, res);
      });
    },
  };
}
