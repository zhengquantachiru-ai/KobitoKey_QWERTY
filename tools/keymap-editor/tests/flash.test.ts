import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createFlasher, findUf2, halvesFor, isXiaoInfo, mockRunner, parseGithubRepo, pickRun, type Runner } from '../server/flash';
import { CONFIG_FILES } from '../src/model/files';

describe('書き込み: 純関数', () => {
  it('origin の URL から owner/repo', () => {
    expect(parseGithubRepo('https://github.com/me/KobitoKey_QWERTY.git')).toBe('me/KobitoKey_QWERTY');
    expect(parseGithubRepo('git@github.com:me/KobitoKey_QWERTY.git')).toBe('me/KobitoKey_QWERTY');
    expect(parseGithubRepo('https://github.com/me/repo')).toBe('me/repo');
    expect(parseGithubRepo('https://gitlab.com/me/repo')).toBeNull();
  });

  it('gh run list の JSON', () => {
    expect(pickRun('[]')).toBeNull();
    expect(pickRun('[{"databaseId":5,"status":"completed","conclusion":"success","url":"u"}]')).toEqual({ id: 5, status: 'completed', conclusion: 'success', url: 'u' });
  });

  it('右 overlay が変わったときだけ右手側も', () => {
    expect(halvesFor([CONFIG_FILES.keymap, CONFIG_FILES.leftConf])).toEqual(['left']);
    expect(halvesFor([CONFIG_FILES.rightOverlay])).toEqual(['left', 'right']);
    expect(halvesFor([])).toEqual(['left']);
  });

  it('.uf2 の振り分け', () => {
    expect(
      findUf2(['/d/firmware/KobitoKey_left rgbled_adapter-seeeduino_xiao_ble-zmk.uf2', '/d/firmware/KobitoKey_right rgbled_adapter-seeeduino_xiao_ble-zmk.uf2', '/d/firmware/settings_reset-seeeduino_xiao_ble-zmk.uf2']),
    ).toEqual({
      left: '/d/firmware/KobitoKey_left rgbled_adapter-seeeduino_xiao_ble-zmk.uf2',
      right: '/d/firmware/KobitoKey_right rgbled_adapter-seeeduino_xiao_ble-zmk.uf2',
    });
  });

  it('XIAO の INFO_UF2.TXT だけを対象にする', () => {
    expect(isXiaoInfo('UF2 Bootloader 0.6.1\nModel: Seeed XIAO nRF52840\nBoard-ID: Seeed_XIAO_nRF52840_Sense')).toBe(true);
    expect(isXiaoInfo('Model: Raspberry Pi RP2\nBoard-ID: RPI-RP2')).toBe(false);
  });
});

describe('書き込み: 一連の流れ（模擬）', () => {
  let dir = '';
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

  const waitFor = async (cond: () => boolean | Promise<boolean>, ms = 5000) => {
    const end = Date.now() + ms;
    while (!(await cond())) {
      if (Date.now() > end) throw new Error('timeout');
      await new Promise((r) => setTimeout(r, 20));
    }
  };

  it('commit・push → ビルド → ダウンロード → USB ドライブへコピー', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kke-flash-'));
    const runner = mockRunner(dir);
    const calls: string[] = [];
    const git = runner.git;
    runner.git = (args) => (calls.push(args.join(' ')), git(args));
    const f = createFlasher(runner);

    expect(f.start()).toBe(true);
    expect(f.start()).toBe(false); // 実行中は二重に始めない
    await waitFor(async () => (await f.getState()).state.phase === 'ready');
    const { state } = await f.getState();
    expect(state).toMatchObject({ branch: 'keymap-editor', repo: 'example/KobitoKey_QWERTY', committed: true, pushed: true, halves: ['left'] });
    expect(calls).toContain(`commit -m Update keymap from editor -- ${CONFIG_FILES.keymap}`);
    expect(calls).toContain('push origin keymap-editor');

    // ドライブが出るまで待ち、出たらコピーする
    expect(f.copy('left')).toBeNull();
    const drive = path.join(dir, 'drives', 'XIAO-SENSE');
    fs.mkdirSync(drive, { recursive: true });
    fs.writeFileSync(path.join(drive, 'INFO_UF2.TXT'), 'Model: Seeed XIAO nRF52840\n');
    await waitFor(async () => (await f.getState()).state.phase === 'done');
    expect(fs.readdirSync(drive)).toContain('KobitoKey_left rgbled_adapter-seeeduino_xiao_ble-zmk.uf2');
  });

  it('main ブランチや upstream では中止する', async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kke-flash-'));
    for (const [branch, origin, msg] of [
      ['main', 'https://github.com/me/repo.git', 'main ブランチ'],
      ['work', 'https://github.com/juichi50iii/KobitoKey_QWERTY.git', '元の作者'],
    ]) {
      const base = mockRunner(dir);
      const pushed: string[] = [];
      const runner: Runner = {
        ...base,
        git: async (args) => {
          const a = args.join(' ');
          if (a === 'rev-parse --abbrev-ref HEAD') return branch;
          if (a === 'remote get-url origin') return origin;
          if (a.startsWith('push') || a.startsWith('commit')) pushed.push(a);
          return base.git(args);
        },
      };
      const f = createFlasher(runner);
      f.start();
      await waitFor(async () => (await f.getState()).state.phase === 'error');
      expect((await f.getState()).state.error).toContain(msg);
      expect(pushed).toEqual([]);
    }
  });
});
