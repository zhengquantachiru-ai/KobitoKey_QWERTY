import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG_FILES } from '../src/model/files.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
/** 元の QWERTY 設定（tests/fixtures）を使うので、手元の config/ を編集してもテストは変わらない */
const fixtureRoot = path.resolve(here, '../tests/fixtures');
export const SANDBOX = path.resolve(here, '../.e2e-sandbox');

/** テスト用の設定を .e2e-sandbox/ にコピーし直す（プリセットとバックアップも空にする） */
export function resetSandbox() {
  fs.rmSync(SANDBOX, { recursive: true, force: true });
  for (const rel of Object.values(CONFIG_FILES)) {
    const dest = path.join(SANDBOX, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(fixtureRoot, rel), dest);
  }
  fs.mkdirSync(path.join(SANDBOX, 'presets'), { recursive: true });
}

export function readSandbox(rel: string) {
  return fs.readFileSync(path.join(SANDBOX, rel), 'utf8');
}
