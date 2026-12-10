import { keyLabel, type LabelMode } from './keycodes';
import type { Binding, KeyboardModel } from './types';

/** 先頭パラメータがレイヤー番号のビヘイビア */
export const LAYER_BEHAVIORS = ['lt', 'mo', 'to', 'tog', 'sl'] as const;

export const BUILTIN_BEHAVIORS = new Set([
  'kp', 'mt', 'lt', 'mo', 'to', 'tog', 'sl', 'sk', 'trans', 'none', 'bt', 'mkp', 'mmv', 'msc', 'out',
  'sys_reset', 'bootloader', 'studio_unlock', 'caps_word', 'key_repeat', 'rgb_ug', 'ext_power', 'gresc', 'soft_off',
  'macro_tap', 'macro_press', 'macro_release', 'macro_pause_for_release', 'macro_wait_time', 'macro_tap_time',
]);

export const MOUSE_BUTTONS: Record<string, string> = {
  MB1: '左クリック',
  MB2: '右クリック',
  MB3: '中クリック',
  MB4: '戻る',
  MB5: '進む',
};

export const BT_COMMANDS: Record<string, string> = {
  BT_SEL: 'BT 接続先',
  BT_CLR: 'BT 現在の接続解除',
  BT_CLR_ALL: 'BT 全接続解除',
  BT_NXT: 'BT 次へ',
  BT_PRV: 'BT 前へ',
  BT_DISC: 'BT 切断',
};

export const OUT_COMMANDS: Record<string, string> = {
  OUT_USB: 'USB 出力',
  OUT_BLE: 'BLE 出力',
  OUT_TOG: 'USB/BLE 切替',
};

export const SIMPLE_BEHAVIORS: Record<string, string> = {
  trans: '透過',
  none: '無効',
  sys_reset: 'リセット',
  bootloader: 'ブートローダー',
  studio_unlock: 'Studio 解除',
  caps_word: 'Caps Word',
  key_repeat: 'キーリピート',
  soft_off: '電源 OFF',
};

export type BindingKind = 'key' | 'hold' | 'layer' | 'trans' | 'none' | 'mouse' | 'bt' | 'system' | 'macro' | 'raw';

export interface BindingView {
  main: string;
  sub?: string;
  kind: BindingKind;
}

export function layerName(m: KeyboardModel, n: number) {
  const l = m.keymap.layers[n];
  return l ? l.label || l.node : `?${n}`;
}

export function describeBinding(b: Binding, m: KeyboardModel, mode: LabelMode): BindingView {
  const p = b.params;
  const ln = (s: string) => layerName(m, Number(s));
  switch (b.behavior) {
    case 'kp':
      return { main: keyLabel(p[0] ?? '', mode), kind: 'key' };
    case 'mt':
      return { main: keyLabel(p[1] ?? '', mode), sub: keyLabel(p[0] ?? '', mode), kind: 'hold' };
    case 'lt':
      return { main: keyLabel(p[1] ?? '', mode), sub: `L${p[0]} ${ln(p[0])}`, kind: 'hold' };
    case 'mo':
    case 'to':
    case 'tog':
    case 'sl':
      return { main: `${b.behavior.toUpperCase()} ${p[0]}`, sub: ln(p[0]), kind: 'layer' };
    case 'sk':
      return { main: keyLabel(p[0] ?? '', mode), sub: 'ワンショット', kind: 'hold' };
    case 'trans':
      return { main: '▽', kind: 'trans' };
    case 'none':
      return { main: '✕', kind: 'none' };
    case 'mkp':
      return { main: MOUSE_BUTTONS[p[0]] ?? p[0], kind: 'mouse' };
    case 'bt':
      return p[0] === 'BT_SEL' || p[0] === 'BT_DISC'
        ? { main: `BT ${p[1]}`, sub: p[0] === 'BT_SEL' ? '接続先' : '切断', kind: 'bt' }
        : { main: BT_COMMANDS[p[0]] ?? p[0], kind: 'bt' };
    case 'out':
      return { main: OUT_COMMANDS[p[0]] ?? p[0], kind: 'bt' };
  }
  if (SIMPLE_BEHAVIORS[b.behavior]) return { main: SIMPLE_BEHAVIORS[b.behavior], kind: 'system' };
  const macro = m.keymap.macros.find((x) => x.name === b.behavior);
  if (macro) return { main: macro.displayName || macro.name, sub: 'マクロ', kind: 'macro' };
  return { main: ['&' + b.behavior, ...p].join(' '), kind: 'raw' };
}

/** キーテスター等で使う「タップ時に送るキーコード」 */
export function tapKeycode(b: Binding): string | undefined {
  if (b.behavior === 'kp' || b.behavior === 'sk') return b.params[0];
  if (b.behavior === 'mt' || b.behavior === 'lt') return b.params[1];
  return undefined;
}

/** カスタムビヘイビアのラベル（raw ノードから抽出） */
export function customBehaviorNames(m: KeyboardModel): string[] {
  const names = new Set<string>();
  for (const raw of [...m.keymap.rawRootChildren, ...m.keymap.rawMacros]) {
    for (const x of raw.matchAll(/(?:^|\s)([A-Za-z_][A-Za-z0-9_]*)\s*:\s*[A-Za-z_]/g)) names.add(x[1]);
  }
  return [...names];
}
