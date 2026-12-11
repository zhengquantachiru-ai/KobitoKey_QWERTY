import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_FILES, type ConfigFiles, type ConfigFileKey } from '../src/model/files';
import { loadModel } from '../src/parser';
import { KEYS } from '../src/model/keycodes';
import { ZMK_KEYCODES } from '../src/model/zmkCodes';
import { behaviorIdMap, encodeBinding, encodeKeycode, STUDIO_DISPLAY_NAMES, type DeviceBehavior, type EncodeContext } from '../src/studio/encode';
import { planSync, type DeviceKeymap } from '../src/studio/sync';
import type { Binding } from '../src/model/types';

const fixtureRoot = path.resolve(__dirname, 'fixtures');
const files = {} as ConfigFiles;
for (const k of Object.keys(CONFIG_FILES) as ConfigFileKey[]) files[k] = fs.readFileSync(path.join(fixtureRoot, CONFIG_FILES[k]), 'utf8');

/** キーボードが返すビヘイビア一覧の代わり（ID は適当な連番） */
const deviceBehaviors: DeviceBehavior[] = Object.values(STUDIO_DISPLAY_NAMES).map((displayName, i) => ({ id: 100 + i, displayName }));
const idOf = (name: string) => 100 + Object.keys(STUDIO_DISPLAY_NAMES).indexOf(name);
const ctx: EncodeContext = { behaviorIds: behaviorIdMap(deviceBehaviors, loadModel(files)), layerIds: [0, 1, 2, 3] };
const enc = (behavior: string, ...params: string[]) => encodeBinding({ behavior, params } as Binding, ctx);

describe('キーコードの数値化', () => {
  it('ZMK の keys.h と同じ値', () => {
    expect(encodeKeycode('A')).toBe(0x00070004);
    expect(encodeKeycode('LANG1')).toBe(0x00070090);
    expect(encodeKeycode('C_VOL_UP')).toBe(0x000c00e9);
    expect(encodeKeycode('LCTRL')).toBe(0x000700e0);
    expect(encodeKeycode('EXCL')).toBe(0x0207001e);
  });

  it('修飾キー関数は上位 8bit に入る', () => {
    expect(encodeKeycode('LS(N1)')).toBe(0x0207001e);
    expect(encodeKeycode('LC(LS(Z))')).toBe(0x0307001d);
    expect(encodeKeycode('RG(A)')).toBe(0x80070004);
  });

  it('知らないキー名は null', () => {
    expect(encodeKeycode('NOT_A_KEY')).toBeNull();
  });

  it('エディタのキー辞書のキーはすべて数値にできる', () => {
    const missing = KEYS.map((k) => k.code).filter((c) => encodeKeycode(c) === null);
    expect(missing).toEqual([]);
    expect(Object.keys(ZMK_KEYCODES).length).toBeGreaterThan(500);
  });
});

describe('バインディングの数値化', () => {
  it('各ビヘイビア', () => {
    expect(enc('kp', 'A')).toEqual({ ok: true, value: { behaviorId: idOf('kp'), param1: 0x00070004, param2: 0 } });
    expect(enc('mt', 'LCTRL', 'T')).toMatchObject({ ok: true, value: { behaviorId: idOf('mt'), param1: 0x000700e0, param2: 0x00070017 } });
    expect(enc('lt', '1', 'SPACE')).toMatchObject({ ok: true, value: { behaviorId: idOf('lt'), param1: 1, param2: 0x0007002c } });
    expect(enc('mo', '2')).toMatchObject({ ok: true, value: { param1: 2, param2: 0 } });
    expect(enc('bt', 'BT_SEL', '2')).toMatchObject({ ok: true, value: { behaviorId: idOf('bt'), param1: 3, param2: 2 } });
    expect(enc('bt', 'BT_CLR')).toMatchObject({ ok: true, value: { param1: 0, param2: 0 } });
    expect(enc('mkp', 'LCLK')).toMatchObject({ ok: true, value: { behaviorId: idOf('mkp'), param1: 1 } });
    expect(enc('mkp', 'MB3')).toMatchObject({ ok: true, value: { param1: 4 } });
    expect(enc('out', 'OUT_BLE')).toMatchObject({ ok: true, value: { param1: 2 } });
    expect(enc('trans')).toEqual({ ok: true, value: { behaviorId: idOf('trans'), param1: 0, param2: 0 } });
  });

  it('レイヤー番号はキーボード側の ID に変換する', () => {
    const c2: EncodeContext = { ...ctx, layerIds: [0, 5, 7] };
    expect(encodeBinding({ behavior: 'lt', params: ['2', 'A'] }, c2)).toMatchObject({ ok: true, value: { param1: 7 } });
    expect(encodeBinding({ behavior: 'mo', params: ['3'] }, c2)).toMatchObject({ ok: false, reason: expect.stringContaining('レイヤー 3') });
  });

  it('送れないもの', () => {
    expect(enc('kp', 'NOT_A_KEY')).toMatchObject({ ok: false });
    expect(enc('mmv', 'MOVE_UP')).toMatchObject({ ok: false, reason: expect.stringContaining('Studio') });
    expect(enc('mc_unknown')).toMatchObject({ ok: false, reason: expect.stringContaining('書き込み') });
  });

  it('マクロは display-name で対応付ける', () => {
    const m = loadModel(files);
    m.keymap.macros.push({ name: 'mc_mail', displayName: 'Mail', bindings: [], extraProps: [] });
    const ids = behaviorIdMap([...deviceBehaviors, { id: 900, displayName: 'Mail' }], m);
    expect(encodeBinding({ behavior: 'mc_mail', params: [] }, { ...ctx, behaviorIds: ids })).toEqual({
      ok: true,
      value: { behaviorId: 900, param1: 0, param2: 0 },
    });
  });
});

describe('差分', () => {
  const model = loadModel(files);
  /** エディタのモデルと同じ内容を持つキーボード */
  const deviceFrom = (m: typeof model): DeviceKeymap => ({
    layers: m.keymap.layers.map((l, i) => ({
      id: i,
      name: l.label,
      bindings: l.bindings.map((b) => {
        const e = encodeBinding(b, ctx);
        return e.ok ? e.value : { behaviorId: 0, param1: 0, param2: 0 };
      }),
    })),
  });

  it('同じなら送るものはない', () => {
    const plan = planSync(model, deviceFrom(model), ctx);
    expect(plan.changes).toEqual([]);
  });

  it('1 キー変えたら 1 件だけ送る', () => {
    const device = deviceFrom(model);
    const edited = structuredClone(model);
    edited.keymap.layers[0].bindings[5] = { behavior: 'kp', params: ['LANG1'] };
    const plan = planSync(edited, device, ctx);
    expect(plan.changes).toEqual([{ layerIndex: 0, layerId: 0, pos: 5, binding: { behaviorId: idOf('kp'), param1: 0x00070090, param2: 0 } }]);
  });

  it('キーボードにないレイヤー・送れないキーは problems に出す', () => {
    const device = deviceFrom(model);
    device.layers.pop();
    const edited = structuredClone(model);
    edited.keymap.layers[0].bindings[0] = { behavior: 'kp', params: ['NOT_A_KEY'] };
    const plan = planSync(edited, device, ctx);
    expect(plan.problems.map((p) => [p.layer, p.pos])).toEqual([
      [0, 0],
      [3, undefined],
    ]);
  });
});
