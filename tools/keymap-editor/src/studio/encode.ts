/**
 * エディタのバインディング（&kp LC(Z) など）を、ZMK Studio が受け取る数値の形
 * { behaviorId, param1, param2 } に変換する。
 * 値の作り方は ZMK v0.3 の dt-bindings（keys.h / modifiers.h / bt.h / outputs.h / pointing.h）と同じ。
 */
import { ZMK_KEYCODES } from '../model/zmkCodes';
import { parseModExpr, type ModFn } from '../model/keycodes';
import { LAYER_BEHAVIORS } from '../model/behaviors';
import type { Binding, KeyboardModel } from '../model/types';

export interface DeviceBinding {
  behaviorId: number;
  param1: number;
  param2: number;
}

export interface DeviceBehavior {
  id: number;
  displayName: string;
}

export interface EncodeContext {
  /** エディタのビヘイビア名（kp, mt, マクロ名など）→ キーボード側の ID */
  behaviorIds: ReadonlyMap<string, number>;
  /** エディタのレイヤー番号 → キーボード側のレイヤー ID */
  layerIds: readonly number[];
}

export type Encoded = { ok: true; value: DeviceBinding } | { ok: false; reason: string };

/** ZMK の各ビヘイビアの display-name（ZMK v0.3 app/dts/behaviors/*.dtsi） */
export const STUDIO_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  kp: 'Key Press',
  mt: 'Mod-Tap',
  lt: 'Layer-Tap',
  mo: 'Momentary Layer',
  to: 'To Layer',
  tog: 'Toggle Layer',
  sl: 'Sticky Layer',
  sk: 'Sticky Key',
  kt: 'Key Toggle',
  trans: 'Transparent',
  none: 'None',
  bt: 'Bluetooth',
  mkp: 'Mouse Key Press',
  out: 'Output Selection',
  caps_word: 'Caps Word',
  key_repeat: 'Key Repeat',
  sys_reset: 'Reset',
  bootloader: 'Bootloader',
  gresc: 'Grave/Escape',
  studio_unlock: 'Studio Unlock',
};

const MOD_BITS: Record<ModFn, number> = { LC: 0x01, LS: 0x02, LA: 0x04, LG: 0x08, RC: 0x10, RS: 0x20, RA: 0x40, RG: 0x80 };

const BT_CMDS: Record<string, number> = { BT_CLR: 0, BT_NXT: 1, BT_PRV: 2, BT_SEL: 3, BT_CLR_ALL: 4, BT_DISC: 5 };
const OUT_CMDS: Record<string, number> = { OUT_TOG: 0, OUT_USB: 1, OUT_BLE: 2 };
const MOUSE_BUTTONS: Record<string, number> = { MB1: 1, MB2: 2, MB3: 4, MB4: 8, MB5: 16, LCLK: 1, RCLK: 2, MCLK: 4 };

/** 引数なしのビヘイビア */
const NO_PARAMS = new Set(['trans', 'none', 'caps_word', 'key_repeat', 'sys_reset', 'bootloader', 'gresc', 'studio_unlock']);
/** 引数がキーコード1つのビヘイビア */
const KEYCODE_PARAM = new Set(['kp', 'sk', 'kt']);

function parseNumber(s: string | undefined): number | null {
  if (s === undefined) return null;
  const t = s.trim();
  if (/^0x[0-9a-f]+$/i.test(t)) return parseInt(t, 16);
  if (/^\d+$/.test(t)) return Number(t);
  return null;
}

/** キーコード式（A, LS(N1), LC(LS(Z)), 0x70004 など）→ 32bit 値。分からなければ null */
export function encodeKeycode(param: string | undefined): number | null {
  if (param === undefined) return null;
  const { mods, key } = parseModExpr(param);
  const base = ZMK_KEYCODES[key] ?? parseNumber(key);
  if (base == null) return null;
  const bits = mods.reduce((acc, m) => acc | MOD_BITS[m], 0);
  return (base | (bits << 24)) >>> 0;
}

/** キーボード側のビヘイビア一覧から、エディタの名前 → ID の表を作る */
export function behaviorIdMap(device: readonly DeviceBehavior[], model: KeyboardModel): Map<string, number> {
  const byName = new Map(device.map((b) => [b.displayName, b.id]));
  const out = new Map<string, number>();
  for (const [name, display] of Object.entries(STUDIO_DISPLAY_NAMES)) {
    const id = byName.get(display);
    if (id !== undefined) out.set(name, id);
  }
  // マクロは display-name（なければノード名）で探す。書き込み済みのファームにあるものだけ送れる
  for (const mc of model.keymap.macros) {
    const id = byName.get(mc.displayName ?? '') ?? byName.get(mc.name);
    if (id !== undefined) out.set(mc.name, id);
  }
  return out;
}

export function encodeBinding(b: Binding, ctx: EncodeContext): Encoded {
  const fail = (reason: string): Encoded => ({ ok: false, reason });
  const behaviorId = ctx.behaviorIds.get(b.behavior);
  if (behaviorId === undefined) {
    return fail(
      ['mmv', 'msc', 'rgb_ug', 'ext_power', 'bl', 'soft_off'].includes(b.behavior)
        ? `&${b.behavior} は ZMK Studio では送れません`
        : `&${b.behavior} はキーボードのファームにありません（書き込みが必要）`,
    );
  }
  const ok = (param1 = 0, param2 = 0): Encoded => ({ ok: true, value: { behaviorId, param1, param2 } });
  const layer = (p: string | undefined) => {
    const n = parseNumber(p);
    return n === null ? undefined : ctx.layerIds[n];
  };

  if (NO_PARAMS.has(b.behavior)) return ok();
  if (KEYCODE_PARAM.has(b.behavior)) {
    const code = encodeKeycode(b.params[0]);
    return code === null ? fail(`キーコード ${b.params[0] ?? '(なし)'} を数値にできません`) : ok(code);
  }
  if (b.behavior === 'mt') {
    const mod = encodeKeycode(b.params[0]);
    const tap = encodeKeycode(b.params[1]);
    if (mod === null || tap === null) return fail(`&mt ${b.params.join(' ')} を数値にできません`);
    return ok(mod, tap);
  }
  if ((LAYER_BEHAVIORS as readonly string[]).includes(b.behavior)) {
    const id = layer(b.params[0]);
    if (id === undefined) return fail(`レイヤー ${b.params[0]} はキーボードにありません（書き込みが必要）`);
    if (b.behavior !== 'lt') return ok(id);
    const tap = encodeKeycode(b.params[1]);
    return tap === null ? fail(`キーコード ${b.params[1]} を数値にできません`) : ok(id, tap);
  }
  if (b.behavior === 'bt') {
    const cmd = BT_CMDS[b.params[0] ?? ''] ?? parseNumber(b.params[0]);
    if (cmd == null) return fail(`&bt ${b.params[0]} が分かりません`);
    return ok(cmd, parseNumber(b.params[1]) ?? 0);
  }
  if (b.behavior === 'out') {
    const cmd = OUT_CMDS[b.params[0] ?? ''] ?? parseNumber(b.params[0]);
    return cmd == null ? fail(`&out ${b.params[0]} が分かりません`) : ok(cmd);
  }
  if (b.behavior === 'mkp') {
    const btn = (b.params[0] ?? '').split('|').reduce<number | null>((acc, part) => {
      const v = MOUSE_BUTTONS[part.trim()] ?? parseNumber(part);
      return acc === null || v == null ? null : acc | v;
    }, 0);
    return btn === null ? fail(`&mkp ${b.params[0]} が分かりません`) : ok(btn);
  }
  // マクロ（引数なし）
  if (!b.params.length) return ok();
  return fail(`&${b.behavior} の引数は送れません`);
}

export const sameDeviceBinding = (a: DeviceBinding, b: DeviceBinding) =>
  a.behaviorId === b.behaviorId && a.param1 >>> 0 === b.param1 >>> 0 && a.param2 >>> 0 === b.param2 >>> 0;
