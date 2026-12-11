import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_FILES, type ConfigFiles, type ConfigFileKey } from '../src/model/files';
import { loadModel, generateFiles, changedFiles } from '../src/parser';
import { parseKeymap, generateKeymap } from '../src/parser/keymap';
import { applyAlphaPreset, deleteLayer, moveLayer, nameError, suggestExcludedPositions, validate } from '../src/model/ops';
import { ONISHI } from '../src/model/builtinPresets';
import { keyLabel, charToKeycode, domCodeOf } from '../src/model/keycodes';

const repoRoot = path.resolve(__dirname, '../../..');
/** 値を検証するテストは、元の QWERTY 設定（コミット 1c81c9b）を固定データとして使う */
const fixtureRoot = path.resolve(__dirname, 'fixtures');
function readFiles(root: string): ConfigFiles {
  const out = {} as ConfigFiles;
  for (const k of Object.keys(CONFIG_FILES) as ConfigFileKey[]) out[k] = fs.readFileSync(path.join(root, CONFIG_FILES[k]), 'utf8');
  return out;
}
const files = readFiles(fixtureRoot);
const lf = (s: string) => s.replace(/\r\n/g, '\n');
const clone = <T,>(x: T): T => structuredClone(x);

describe('リポジトリの現在の config/', () => {
  const live = readFiles(repoRoot);
  const m = loadModel(live);

  it('無変更なら全ファイルが原文のまま', () => {
    expect(changedFiles(m, live)).toEqual([]);
  });

  it('keymap を再生成しても原文と一致する', () => {
    expect(generateKeymap(parseKeymap(lf(live.keymap)))).toBe(lf(live.keymap));
  });

  it('検証エラーがない', () => {
    expect(validate(m).filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe('設定の読み取り（固定データ）', () => {
  const m = loadModel(files);

  it('レイヤー・コンボを読み取れる', () => {
    expect(m.keymap.layers.map((l) => l.label || l.node)).toEqual(['default_layer', 'NUMBER', 'FUNCTION', 'MOUSE']);
    expect(m.keymap.layers.every((l) => l.bindings.length === 40)).toBe(true);
    expect(m.keymap.layers[0].bindings[33]).toEqual({ behavior: 'lt', params: ['2', 'SPACE'] });
    expect(m.keymap.layers[0].bindings[39]).toEqual({ behavior: 'mt', params: ['LALT', 'SLASH'] });
    expect(m.keymap.combos.map((c) => [c.node, c.keyPositions, c.binding.params[0], c.timeoutMs])).toEqual([
      ['combo_eisu', [12, 13], 'LANG2', 50],
      ['combo_kana', [16, 17], 'LANG1', 50],
      ['combo_esc', [0, 1], 'ESC', 50],
      ['combo_tab', [10, 11], 'TAB', 50],
    ]);
  });

  it('デバイス設定を読み取れる', () => {
    expect(m.device.autoMouse).toEqual({
      available: true,
      enabled: true,
      layer: 3,
      timeoutMs: 5000,
      requirePriorIdleMs: 350,
      excludedPositions: [6, 7, 8, 30, 32, 33, 39],
    });
    expect(m.device.tbLeft).toEqual({ cpi: 200, rotation: -24, scaleX: [0, 1], scaleY: [1, 15], invertX: true, invertY: true });
    expect(m.device.tbRight).toEqual({ cpi: 600, rotation: 24, invertX: false, invertY: true });
    expect(m.device.rgb.layerColors).toEqual([0, 4, 4, 6, 4]);
    expect(m.device.rgb.showLayerColors).toBe(true);
  });

  it('無変更なら全ファイルが原文のまま', () => {
    expect(changedFiles(m, files)).toEqual([]);
  });

  it('keymap を再生成しても原文と一致する（書式の往復）', () => {
    expect(generateKeymap(parseKeymap(lf(files.keymap)))).toBe(lf(files.keymap));
  });

  it('現在の設定に検証エラーがない', () => {
    expect(validate(m).filter((i) => i.level === 'error')).toEqual([]);
  });

  it('オートマウス維持キーの自動算出が現在の設定と一致する', () => {
    expect(suggestExcludedPositions(m)).toEqual([6, 7, 8, 30, 32, 33, 39]);
  });
});

describe('編集', () => {
  it('大西配列の適用は default_layer の 0〜29 だけを変える', () => {
    const m = clone(loadModel(files));
    applyAlphaPreset(m, ONISHI);
    const gen = generateFiles(m, files);
    expect(changedFiles(m, files)).toEqual(['keymap']);
    expect(gen.keymap.includes('\r\n')).toBe(true);
    const after = parseKeymap(lf(gen.keymap));
    const before = parseKeymap(lf(files.keymap));
    expect(after.layers[0].bindings.slice(0, 30).map((b) => b.params[0])).toEqual(ONISHI.codes);
    expect(after.layers[0].bindings.slice(30)).toEqual(before.layers[0].bindings.slice(30));
    expect(after.layers.slice(1)).toEqual(before.layers.slice(1));
    expect(after.combos).toEqual(before.combos);
  });

  it('オートマウス OFF で right listener から zip_temp_layer だけ消える', () => {
    const m = clone(loadModel(files));
    m.device.autoMouse.enabled = false;
    const gen = generateFiles(m, files);
    expect(changedFiles(m, files)).toEqual(['leftOverlay']);
    expect(gen.leftOverlay).not.toContain('<&zip_temp_layer 3 5000>');
    expect(gen.leftOverlay).toContain('<&sensor_rotation_right>;');
    expect(loadModel(gen).device.autoMouse.enabled).toBe(false);
    // 再度 ON に戻せる
    const m2 = loadModel(gen);
    m2.device.autoMouse.enabled = true;
    m2.device.autoMouse.timeoutMs = 3000;
    const gen2 = generateFiles(m2, gen);
    expect(loadModel(gen2).device.autoMouse).toMatchObject({ enabled: true, layer: 3, timeoutMs: 3000 });
  });

  it('トラックボール・RGB 設定の変更が overlay / conf に反映される', () => {
    const m = clone(loadModel(files));
    m.device.tbRight.cpi = 800;
    m.device.tbRight.rotation = -10;
    m.device.tbRight.invertX = true;
    m.device.tbLeft.cpi = 400;
    m.device.tbLeft.scaleX = [1, 15];
    m.device.tbLeft.invertX = false;
    m.device.autoMouse.requirePriorIdleMs = 200;
    m.device.autoMouse.excludedPositions = [6, 7, 8];
    m.device.rgb.layerColors[1] = 2;
    m.device.rgb.batteryLow = 25;
    const gen = generateFiles(m, files);
    const back = loadModel(gen).device;
    expect(back.tbRight).toEqual({ cpi: 800, rotation: -10, invertX: true, invertY: true });
    expect(back.tbLeft).toEqual({ cpi: 400, rotation: -24, scaleX: [1, 15], scaleY: [1, 15], invertX: false, invertY: true });
    expect(back.autoMouse.requirePriorIdleMs).toBe(200);
    expect(back.autoMouse.excludedPositions).toEqual([6, 7, 8]);
    expect(back.rgb.layerColors).toEqual([0, 2, 4, 6, 4]);
    expect(back.rgb.batteryLow).toBe(25);
    expect(gen.leftOverlay).toContain('rotation-angle = <(-10)>;');
    expect(gen.rightOverlay).toContain('(INPUT_TRANSFORM_Y_INVERT | INPUT_TRANSFORM_X_INVERT)');
    // コメントは残る
    expect(gen.leftOverlay).toContain('/* センサー感度 */');
  });

  it('レイヤー削除で参照が付け替えられる', () => {
    const m = clone(loadModel(files));
    deleteLayer(m, 1);
    const L0 = m.keymap.layers[0].bindings;
    expect(L0[36]).toEqual({ behavior: 'kp', params: ['ENTER'] }); // &lt 1 ENTER → &kp ENTER
    expect(L0[33]).toEqual({ behavior: 'lt', params: ['1', 'SPACE'] }); // &lt 2 → &lt 1
    expect(m.device.autoMouse.layer).toBe(2);
    expect(m.device.rgb.layerColors).toEqual([0, 4, 6, 4]);
    expect(validate(m).filter((i) => i.level === 'error')).toEqual([]);
  });

  it('レイヤー移動で参照が付け替えられる', () => {
    const m = clone(loadModel(files));
    moveLayer(m, 3, 1); // MOUSE を 1 番目へ
    expect(m.keymap.layers.map((l) => l.label)).toEqual(['', 'MOUSE', 'NUMBER', 'FUNCTION']);
    expect(m.keymap.layers[0].bindings[36]).toEqual({ behavior: 'lt', params: ['2', 'ENTER'] });
    expect(m.keymap.layers[0].bindings[33]).toEqual({ behavior: 'lt', params: ['3', 'SPACE'] });
    expect(m.device.autoMouse.layer).toBe(1);
  });

  it('マクロ・ホールドタップ・コンボ追加の生成結果を再解析できる', () => {
    const m = clone(loadModel(files));
    m.keymap.macros.push({
      name: 'mc_hello',
      displayName: 'hello',
      waitMs: 10,
      bindings: [
        { behavior: 'macro_tap', params: [] },
        { behavior: 'kp', params: ['H'] },
        { behavior: 'kp', params: ['I'] },
        { behavior: 'macro_press', params: [] },
        { behavior: 'kp', params: ['LSHFT'] },
      ],
      extraProps: [],
    });
    m.keymap.holdTaps.lt = { flavor: 'balanced', tappingTermMs: 180, extraProps: [] };
    m.keymap.combos.push({ node: 'combo_hello', keyPositions: [20, 21, 22], binding: { behavior: 'mc_hello', params: [] }, layers: [0, 1], extraProps: [] });
    m.keymap.layers[1].bindings[4] = { behavior: 'mc_hello', params: [] };
    const gen = generateFiles(m, files);
    const back = loadModel(gen).keymap;
    expect(back.macros).toEqual(m.keymap.macros);
    expect(back.holdTaps.lt).toEqual(m.keymap.holdTaps.lt);
    expect(back.combos).toEqual(m.keymap.combos);
    expect(back.layers).toEqual(m.keymap.layers);
    expect(validate(m).filter((i) => i.level === 'error')).toEqual([]);
  });
});

describe('名前の検証', () => {
  it('nameError', () => {
    expect(nameError('combo_x', ['combo_esc'])).toBeNull();
    expect(nameError('', [])).toMatch('入力');
    expect(nameError('1abc', [])).toMatch('先頭');
    expect(nameError('a-b', [])).toMatch('英小文字');
    expect(nameError('combo_esc', ['combo_esc'])).toMatch('同じ');
  });

  it('重複・空のコンボ名、組み込みと同じマクロ名はエラー', () => {
    const m = loadModel(files);
    m.keymap.combos[1].node = m.keymap.combos[0].node;
    m.keymap.combos[2].node = '';
    m.keymap.macros.push({ name: 'kp', bindings: [], extraProps: [] });
    const errors = validate(m).filter((i) => i.level === 'error').map((i) => i.message);
    expect(errors.filter((e) => e.includes('同じ名前'))).toHaveLength(3);
    expect(errors.some((e) => e.includes('名前を入力'))).toBe(true);
  });
});

describe('レイヤーの到達性', () => {
  it('切り替えるキーがないレイヤーは警告', () => {
    const m = loadModel(files);
    const warns = () => validate(m).filter((i) => i.message.includes('切り替えるキーがありません'));
    expect(warns()).toEqual([]);
    // FUNCTION（2）への &lt 2 を消す
    m.keymap.layers.forEach((l) => (l.bindings = l.bindings.map((b) => (b.behavior === 'lt' && b.params[0] === '2' ? { behavior: 'kp', params: [b.params[1]] } : b))));
    expect(warns().map((i) => i.message)).toEqual([expect.stringContaining('レイヤー2')]);
  });
});

describe('キーコード', () => {
  it('JIS 表示', () => {
    expect(keyLabel('LBKT', 'jis')).toBe('@');
    expect(keyLabel('PLUS', 'jis')).toBe('~');
    expect(keyLabel('PLUS', 'us')).toBe('+');
    expect(keyLabel('LC(C)', 'us')).toBe('Ctrl+C');
    expect(keyLabel('LCMD', 'us')).toBe('Cmd');
  });
  it('文字 → キーコード', () => {
    expect(charToKeycode('@', 'us')).toBe('LS(N2)');
    expect(charToKeycode('@', 'jis')).toBe('LBKT');
    expect(charToKeycode('A', 'us')).toBe('LS(A)');
  });
  it('DOM コード', () => {
    expect(domCodeOf('ASTRK')).toEqual({ dom: 'Digit8', shift: true });
    expect(domCodeOf('LANG1')).toEqual({ dom: 'Lang1', shift: false });
  });
});
