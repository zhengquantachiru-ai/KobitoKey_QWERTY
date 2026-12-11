import { KEYS, keyLabel, type KeyCategory, type LabelMode } from '../model/keycodes';
import { BT_COMMANDS, MOUSE_BUTTONS, OUT_COMMANDS, SIMPLE_BEHAVIORS, layerName, tapKeycode } from '../model/behaviors';
import { kp, type Binding, type KeyboardModel } from '../model/types';

export interface PaletteItem {
  id: string;
  label: string;
  sub?: string;
  /** ツールチップ */
  title: string;
  search: string;
  /** 現在のキー割り当てを受け取り、新しい割り当てを返す */
  apply: (cur: Binding) => Binding;
  /** 単純なキー（&kp X）のときのキーコード。未割り当ての色分けに使う */
  code?: string;
}

export interface PaletteGroup {
  id: string;
  name: string;
  items: PaletteItem[];
}

const fixed = (b: Binding, label: string, sub?: string): PaletteItem => {
  const code = ['&' + b.behavior, ...b.params].join(' ');
  return { id: code, label, sub, title: code, search: `${label} ${sub ?? ''} ${code}`.toLowerCase(), apply: () => b };
};

const keyItem = (code: string, label: string, sub?: string): PaletteItem => ({ ...fixed(kp(code), label, sub), code });

const keyItems = (cats: KeyCategory[], mode: LabelMode) =>
  KEYS.filter((k) => cats.includes(k.cat)).map((k) => keyItem(k.code, keyLabel(k.code, mode), k.code === keyLabel(k.code, mode) ? undefined : k.code));

/** 既存割り当てのタップキーを残したままホールド動作を付ける変換 */
const holdTransform = (id: string, label: string, make: (tap: string) => Binding): PaletteItem => ({
  id,
  label,
  sub: 'ホールド化',
  title: '現在のキーをタップに残し、長押しの動作を付けます',
  search: `${label} hold ホールド ${id}`.toLowerCase(),
  apply: (cur) => make(tapKeycode(cur) ?? 'SPACE'),
});

export function buildPalette(m: KeyboardModel, mode: LabelMode): PaletteGroup[] {
  const layers = m.keymap.layers.map((_, i) => i);
  return [
    { id: 'basic', name: '英数字', items: keyItems(['alpha', 'num'], mode) },
    { id: 'symbol', name: '記号', items: keyItems(['symbol', 'shifted'], mode) },
    {
      id: 'mod',
      name: '修飾',
      items: [
        ...keyItems(['mod'], mode),
        holdTransform('mt_shift', 'Shift', (t) => ({ behavior: 'mt', params: ['LSHFT', t] })),
        holdTransform('mt_ctrl', 'Ctrl', (t) => ({ behavior: 'mt', params: ['LCTRL', t] })),
        holdTransform('mt_alt', 'Alt', (t) => ({ behavior: 'mt', params: ['LALT', t] })),
        holdTransform('mt_gui', 'Win/Cmd', (t) => ({ behavior: 'mt', params: ['LGUI', t] })),
        ...['LSHFT', 'LCTRL', 'LALT', 'LGUI'].map((c) => fixed({ behavior: 'sk', params: [c] }, keyLabel(c, mode), 'ワンショット')),
      ],
    },
    { id: 'edit', name: '編集・移動', items: keyItems(['edit', 'nav'], mode) },
    { id: 'jp', name: '日本語', items: [...keyItems(['jp'], mode), keyItem('GRAVE', mode === 'jis' ? '半/全' : '`', 'GRAVE')] },
    { id: 'fn', name: 'F・メディア', items: keyItems(['fn', 'media', 'keypad'], mode) },
    {
      id: 'layer',
      name: 'レイヤー',
      items: layers.flatMap((n) => [
        holdTransform(`lt_${n}`, `L${n} ${layerName(m, n)}`, (t) => ({ behavior: 'lt', params: [String(n), t] })),
        fixed({ behavior: 'mo', params: [String(n)] }, `MO ${n}`, layerName(m, n)),
        fixed({ behavior: 'to', params: [String(n)] }, `TO ${n}`, layerName(m, n)),
        fixed({ behavior: 'tog', params: [String(n)] }, `TOG ${n}`, layerName(m, n)),
        fixed({ behavior: 'sl', params: [String(n)] }, `SL ${n}`, layerName(m, n)),
      ]),
    },
    {
      id: 'mouse',
      name: 'マウス・BT',
      items: [
        ...Object.entries(MOUSE_BUTTONS).map(([c, l]) => fixed({ behavior: 'mkp', params: [c] }, l, c)),
        ...[0, 1, 2, 3, 4].map((n) => fixed({ behavior: 'bt', params: ['BT_SEL', String(n)] }, `BT ${n}`, '接続先')),
        ...['BT_CLR', 'BT_CLR_ALL', 'BT_NXT', 'BT_PRV'].map((c) => fixed({ behavior: 'bt', params: [c] }, BT_COMMANDS[c], c)),
        ...Object.entries(OUT_COMMANDS).map(([c, l]) => fixed({ behavior: 'out', params: [c] }, l, c)),
      ],
    },
    {
      id: 'special',
      name: 'マクロ・特殊',
      items: [
        ...Object.entries(SIMPLE_BEHAVIORS).map(([b, l]) => fixed({ behavior: b, params: [] }, l, '&' + b)),
        ...m.keymap.macros.map((mc) => fixed({ behavior: mc.name, params: [] }, mc.displayName || mc.name, 'マクロ')),
      ],
    },
  ];
}
