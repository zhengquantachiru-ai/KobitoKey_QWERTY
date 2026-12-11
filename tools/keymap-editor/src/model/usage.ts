/**
 * どのキーコードがキーボード上のどこかに割り当てられているか（＝打てるか）を調べる。
 * パレットで「どのレイヤーにもないキー」を色分けするために使う。
 */
import { encodeKeycode } from '../studio/encode';
import { findKey, keyLabel, parseModExpr, type KeyCategory, type LabelMode } from './keycodes';
import type { Binding, KeyboardModel } from './types';

/** 割り当て漏れを気にするカテゴリ（F13〜F24・メディア・テンキーなどは対象外） */
export const USAGE_CATEGORIES: readonly KeyCategory[] = ['alpha', 'num', 'symbol', 'shifted', 'mod', 'edit', 'nav', 'jp'];

const MODS_MASK = 0xff000000;
const SHIFT_ONLY = [0x02, 0x20];

/** バインディングが出すキーコード（数値）。&kp / &sk / &kt と、&mt / &lt のタップ側・&mt の修飾キー */
function keycodesOf(b: Binding): string[] {
  switch (b.behavior) {
    case 'kp':
    case 'sk':
    case 'kt':
      return b.params.slice(0, 1);
    case 'mt':
      return b.params.slice(0, 2);
    case 'lt':
      return b.params.slice(1, 2);
    default:
      return [];
  }
}

export interface Availability {
  /** 割り当てられているキーコードの数値（修飾付きはそのままの値） */
  codes: Set<number>;
  /** 打てる文字（表示ラベル）。テンキーの 1 と数字の 1 のように、別のキーでも同じ文字なら打てる扱いにするため */
  chars: Set<string>;
}

/** テンキーのラベル（KP1, KP+ など）→ 実際に入力される文字 */
const typedChar = (label: string) => (/^KP.$/.test(label) ? label.slice(2) : label);

/** 全レイヤーとコンボで、何が打てるか */
export function availability(m: KeyboardModel, mode: LabelMode): Availability {
  const codes = new Set<number>();
  const chars = new Set<string>();
  const add = (b: Binding) => {
    for (const p of keycodesOf(b)) {
      const v = encodeKeycode(p);
      if (v !== null) codes.add(v);
      chars.add(typedChar(keyLabel(p, mode)));
      if (!parseModExpr(p).mods.length) chars.add(typedChar(keyLabel(`LS(${p})`, mode)));
    }
  };
  m.keymap.layers.forEach((l) => l.bindings.forEach(add));
  m.keymap.combos.forEach((c) => add(c.binding));
  return { codes, chars };
}

/**
 * そのキーコードが打てるか。完全に同じ割り当てがあるか、
 * Shift 付きの記号（! など）なら元のキー（1）が割り当てられていれば打てるとみなす。
 */
export function isKeycodeAvailable(code: string, assigned: ReadonlySet<number>): boolean {
  const v = encodeKeycode(code);
  if (v === null) return true;
  if (assigned.has(v)) return true;
  const mods = (v & MODS_MASK) >>> 24;
  return SHIFT_ONLY.includes(mods) && assigned.has(v & ~MODS_MASK);
}

/** パレットで「未割り当て」として色分けする対象か */
export function isUnassigned(code: string, av: Availability, mode: LabelMode): boolean {
  const def = findKey(code);
  if (!def || !USAGE_CATEGORIES.includes(def.cat)) return false;
  if (isKeycodeAvailable(code, av.codes)) return false;
  // 数字・記号は、同じ文字を打てるキーがあれば OK（例: テンキーの 1、別の記号キーの Shift）
  if (['num', 'symbol', 'shifted'].includes(def.cat) && av.chars.has(keyLabel(code, mode))) return false;
  return true;
}
