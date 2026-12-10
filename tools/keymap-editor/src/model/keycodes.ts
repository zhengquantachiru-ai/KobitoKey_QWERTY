/**
 * ZMK キーコード辞書。
 * label は US 配列 OS での表示、jis は日本語配列 OS で実際に入力される文字。
 */

export type KeyCategory = 'alpha' | 'num' | 'symbol' | 'shifted' | 'mod' | 'edit' | 'nav' | 'jp' | 'fn' | 'media' | 'keypad';

export interface KeyDef {
  code: string;
  aliases: string[];
  label: string;
  jis: string;
  cat: KeyCategory;
  /** KeyboardEvent.code（キーテスター用） */
  dom?: string;
  /** 記号キーの場合、Shift 版の基底キー */
  shiftOf?: string;
}

export const CATEGORY_LABELS: Record<KeyCategory, string> = {
  alpha: '英字',
  num: '数字',
  symbol: '記号',
  shifted: 'Shift記号',
  mod: '修飾',
  edit: '編集',
  nav: '移動',
  jp: '日本語',
  fn: 'F キー',
  media: 'メディア',
  keypad: 'テンキー',
};

const defs: KeyDef[] = [];
const add = (code: string, aliases: string[], label: string, jis: string, cat: KeyCategory, dom?: string, shiftOf?: string) =>
  defs.push({ code, aliases, label, jis, cat, dom, shiftOf });

for (let c = 65; c <= 90; c++) {
  const ch = String.fromCharCode(c);
  add(ch, [], ch, ch, 'alpha', `Key${ch}`);
}

// [code, aliases, US, US+Shift, JIS, JIS+Shift, dom]
const BASE: [string, string[], string, string, string, string, string][] = [
  ['N1', ['NUMBER_1'], '1', '!', '1', '!', 'Digit1'],
  ['N2', ['NUMBER_2'], '2', '@', '2', '"', 'Digit2'],
  ['N3', ['NUMBER_3'], '3', '#', '3', '#', 'Digit3'],
  ['N4', ['NUMBER_4'], '4', '$', '4', '$', 'Digit4'],
  ['N5', ['NUMBER_5'], '5', '%', '5', '%', 'Digit5'],
  ['N6', ['NUMBER_6'], '6', '^', '6', '&', 'Digit6'],
  ['N7', ['NUMBER_7'], '7', '&', '7', "'", 'Digit7'],
  ['N8', ['NUMBER_8'], '8', '*', '8', '(', 'Digit8'],
  ['N9', ['NUMBER_9'], '9', '(', '9', ')', 'Digit9'],
  ['N0', ['NUMBER_0'], '0', ')', '0', '(なし)', 'Digit0'],
  ['MINUS', [], '-', '_', '-', '=', 'Minus'],
  ['EQUAL', [], '=', '+', '^', '~', 'Equal'],
  ['LBKT', ['LEFT_BRACKET'], '[', '{', '@', '`', 'BracketLeft'],
  ['RBKT', ['RIGHT_BRACKET'], ']', '}', '[', '{', 'BracketRight'],
  ['BSLH', ['BACKSLASH'], '\\', '|', ']', '}', 'Backslash'],
  ['NUHS', ['NON_US_HASH'], '#', '~', ']', '}', 'Backslash'],
  ['SEMI', ['SEMICOLON'], ';', ':', ';', '+', 'Semicolon'],
  ['APOS', ['APOSTROPHE', 'SQT', 'SINGLE_QUOTE'], "'", '"', ':', '*', 'Quote'],
  ['GRAVE', [], '`', '~', '半/全', '(なし)', 'Backquote'],
  ['COMMA', [], ',', '<', ',', '<', 'Comma'],
  ['DOT', ['PERIOD'], '.', '>', '.', '>', 'Period'],
  ['SLASH', ['FSLH'], '/', '?', '/', '?', 'Slash'],
];
const SHIFT_JIS: Record<string, string> = {};
const SHIFT_US: Record<string, string> = {};
for (const [code, aliases, us, usS, jis, jisS, dom] of BASE) {
  add(code, aliases, us, jis, code.startsWith('N') && code.length === 2 ? 'num' : 'symbol', dom);
  SHIFT_US[code] = usS;
  SHIFT_JIS[code] = jisS;
}

const SHIFTED: [string, string[], string][] = [
  ['EXCL', ['EXCLAMATION'], 'N1'],
  ['AT', ['AT_SIGN'], 'N2'],
  ['HASH', ['POUND'], 'N3'],
  ['DLLR', ['DOLLAR'], 'N4'],
  ['PRCNT', ['PERCENT'], 'N5'],
  ['CARET', [], 'N6'],
  ['AMPS', ['AMPERSAND'], 'N7'],
  ['ASTRK', ['ASTERISK', 'STAR'], 'N8'],
  ['LPAR', ['LEFT_PARENTHESIS'], 'N9'],
  ['RPAR', ['RIGHT_PARENTHESIS'], 'N0'],
  ['UNDER', ['UNDERSCORE'], 'MINUS'],
  ['PLUS', [], 'EQUAL'],
  ['LBRC', ['LEFT_BRACE'], 'LBKT'],
  ['RBRC', ['RIGHT_BRACE'], 'RBKT'],
  ['PIPE', [], 'BSLH'],
  ['COLON', [], 'SEMI'],
  ['DQT', ['DOUBLE_QUOTES'], 'APOS'],
  ['TILDE', [], 'GRAVE'],
  ['LT', ['LESS_THAN'], 'COMMA'],
  ['GT', ['GREATER_THAN'], 'DOT'],
  ['QMARK', ['QUESTION'], 'SLASH'],
];
for (const [code, aliases, base] of SHIFTED) add(code, aliases, SHIFT_US[base], SHIFT_JIS[base], 'shifted', undefined, base);

add('LSHFT', ['LSHIFT', 'LEFT_SHIFT'], 'Shift', 'Shift', 'mod', 'ShiftLeft');
add('LCTRL', ['LCTL', 'LEFT_CONTROL'], 'Ctrl', 'Ctrl', 'mod', 'ControlLeft');
add('LALT', ['LEFT_ALT'], 'Alt', 'Alt', 'mod', 'AltLeft');
add('LGUI', ['LCMD', 'LWIN', 'LMETA', 'LEFT_GUI'], 'Win/Cmd', 'Win/Cmd', 'mod', 'MetaLeft');
add('RSHFT', ['RSHIFT', 'RIGHT_SHIFT'], 'RShift', 'RShift', 'mod', 'ShiftRight');
add('RCTRL', ['RCTL', 'RIGHT_CONTROL'], 'RCtrl', 'RCtrl', 'mod', 'ControlRight');
add('RALT', ['RIGHT_ALT'], 'RAlt', 'RAlt', 'mod', 'AltRight');
add('RGUI', ['RCMD', 'RWIN', 'RMETA', 'RIGHT_GUI'], 'RWin/Cmd', 'RWin/Cmd', 'mod', 'MetaRight');

add('ENTER', ['RET', 'RETURN'], 'Enter', 'Enter', 'edit', 'Enter');
add('ESC', ['ESCAPE'], 'Esc', 'Esc', 'edit', 'Escape');
add('BSPC', ['BACKSPACE'], 'BS', 'BS', 'edit', 'Backspace');
add('TAB', [], 'Tab', 'Tab', 'edit', 'Tab');
add('SPACE', [], 'Space', 'Space', 'edit', 'Space');
add('DEL', ['DELETE'], 'Del', 'Del', 'edit', 'Delete');
add('INS', ['INSERT'], 'Ins', 'Ins', 'edit', 'Insert');
add('CAPS', ['CAPSLOCK', 'CLCK'], 'Caps', 'Caps', 'edit', 'CapsLock');
add('PSCRN', ['PRINTSCREEN'], 'PrtSc', 'PrtSc', 'edit', 'PrintScreen');
add('SLCK', ['SCROLLLOCK'], 'ScrLk', 'ScrLk', 'edit', 'ScrollLock');
add('PAUSE_BREAK', [], 'Pause', 'Pause', 'edit', 'Pause');
add('K_APP', ['K_APPLICATION', 'K_CONTEXT_MENU', 'K_CMENU'], 'Menu', 'Menu', 'edit', 'ContextMenu');

add('UP', ['UP_ARROW'], '↑', '↑', 'nav', 'ArrowUp');
add('DOWN', ['DOWN_ARROW'], '↓', '↓', 'nav', 'ArrowDown');
add('LEFT', ['LEFT_ARROW'], '←', '←', 'nav', 'ArrowLeft');
add('RIGHT', ['RIGHT_ARROW'], '→', '→', 'nav', 'ArrowRight');
add('HOME', [], 'Home', 'Home', 'nav', 'Home');
add('END', [], 'End', 'End', 'nav', 'End');
add('PG_UP', ['PAGE_UP'], 'PgUp', 'PgUp', 'nav', 'PageUp');
add('PG_DN', ['PAGE_DOWN'], 'PgDn', 'PgDn', 'nav', 'PageDown');

add('LANG2', ['LANG_HANJA'], '英数', '英数', 'jp', 'Lang2');
add('LANG1', ['LANG_HANGEUL'], 'かな', 'かな', 'jp', 'Lang1');
add('INT5', ['INT_MUHENKAN', 'INTERNATIONAL_5'], '無変換', '無変換', 'jp', 'NonConvert');
add('INT4', ['INT_HENKAN', 'INTERNATIONAL_4'], '変換', '変換', 'jp', 'Convert');
add('INT2', ['INT_KATAKANAHIRAGANA', 'INTERNATIONAL_2'], 'カタカナ', 'カタカナ', 'jp', 'KanaMode');
add('INT1', ['INT_RO', 'INTERNATIONAL_1'], 'Ro', '\\ ろ', 'jp', 'IntlRo');
add('INT3', ['INT_YEN', 'INTERNATIONAL_3'], 'Yen', '¥', 'jp', 'IntlYen');

for (let n = 1; n <= 24; n++) add(`F${n}`, [], `F${n}`, `F${n}`, 'fn', `F${n}`);

add('C_VOL_UP', ['C_VOLUME_UP'], '音量+', '音量+', 'media', 'AudioVolumeUp');
add('C_VOL_DN', ['C_VOLUME_DOWN'], '音量-', '音量-', 'media', 'AudioVolumeDown');
add('C_MUTE', [], 'ミュート', 'ミュート', 'media', 'AudioVolumeMute');
add('C_PP', ['C_PLAY_PAUSE'], '再生/停止', '再生/停止', 'media', 'MediaPlayPause');
add('C_NEXT', [], '次の曲', '次の曲', 'media', 'MediaTrackNext');
add('C_PREV', ['C_PREVIOUS'], '前の曲', '前の曲', 'media', 'MediaTrackPrevious');
add('C_BRI_UP', ['C_BRIGHTNESS_INC'], '明るさ+', '明るさ+', 'media');
add('C_BRI_DN', ['C_BRIGHTNESS_DEC'], '明るさ-', '明るさ-', 'media');

for (let n = 0; n <= 9; n++) add(`KP_N${n}`, [`KP_NUMBER_${n}`], `KP${n}`, `KP${n}`, 'keypad', `Numpad${n}`);
add('KP_PLUS', [], 'KP+', 'KP+', 'keypad', 'NumpadAdd');
add('KP_MINUS', ['KP_SUBTRACT'], 'KP-', 'KP-', 'keypad', 'NumpadSubtract');
add('KP_MULTIPLY', ['KP_ASTERISK'], 'KP*', 'KP*', 'keypad', 'NumpadMultiply');
add('KP_DIVIDE', ['KP_SLASH'], 'KP/', 'KP/', 'keypad', 'NumpadDivide');
add('KP_DOT', [], 'KP.', 'KP.', 'keypad', 'NumpadDecimal');
add('KP_ENTER', [], 'KPEnt', 'KPEnt', 'keypad', 'NumpadEnter');

export const KEYS: readonly KeyDef[] = defs;

const byCode = new Map<string, KeyDef>();
for (const d of defs) {
  byCode.set(d.code, d);
  for (const a of d.aliases) byCode.set(a, d);
}

/** 別名ごとに表示を変えたいもの（Cmd と Win など） */
const ALIAS_LABEL: Record<string, string> = {
  LCMD: 'Cmd',
  RCMD: 'RCmd',
  LWIN: 'Win',
  RWIN: 'RWin',
  LGUI: 'GUI',
  RGUI: 'RGUI',
};

export function findKey(code: string): KeyDef | undefined {
  return byCode.get(code);
}

export const MODIFIER_FNS = [
  { fn: 'LC', label: 'Ctrl', code: 'LCTRL' },
  { fn: 'LS', label: 'Shift', code: 'LSHFT' },
  { fn: 'LA', label: 'Alt', code: 'LALT' },
  { fn: 'LG', label: 'Win', code: 'LGUI' },
  { fn: 'RC', label: 'RCtrl', code: 'RCTRL' },
  { fn: 'RS', label: 'RShift', code: 'RSHFT' },
  { fn: 'RA', label: 'RAlt', code: 'RALT' },
  { fn: 'RG', label: 'RWin', code: 'RGUI' },
] as const;

export type ModFn = (typeof MODIFIER_FNS)[number]['fn'];

/** `LC(LS(A))` → { mods: ['LC','LS'], key: 'A' } */
export function parseModExpr(param: string): { mods: ModFn[]; key: string } {
  const mods: ModFn[] = [];
  let s = param.trim();
  for (;;) {
    const m = /^(LC|LS|LA|LG|RC|RS|RA|RG)\((.*)\)$/.exec(s);
    if (!m) break;
    mods.push(m[1] as ModFn);
    s = m[2].trim();
  }
  return { mods, key: s };
}

export function buildModExpr(mods: readonly string[], key: string): string {
  return mods.reduceRight((acc, m) => `${m}(${acc})`, key);
}

export type LabelMode = 'us' | 'jis';

export function keyLabel(param: string, mode: LabelMode = 'us'): string {
  const { mods, key } = parseModExpr(param);
  const def = findKey(key);
  let base = def ? (ALIAS_LABEL[key] ?? (mode === 'jis' ? def.jis : def.label)) : key;
  // 日本語配列で Shift + 記号は記号自体が変わる
  if (def && mods.length === 1 && (mods[0] === 'LS' || mods[0] === 'RS') && (def.cat === 'num' || def.cat === 'symbol')) {
    return mode === 'jis' ? SHIFT_JIS[def.code] : SHIFT_US[def.code];
  }
  const prefix = mods.map((m) => MODIFIER_FNS.find((x) => x.fn === m)!.label).join('+');
  if (prefix) base = `${prefix}+${base}`;
  return base;
}

export function isKnownKey(param: string): boolean {
  return !!findKey(parseModExpr(param).key);
}

/** キーテスター用: ZMK キーコードから KeyboardEvent.code と Shift の要否を求める */
export function domCodeOf(param: string): { dom: string; shift: boolean } | undefined {
  const { mods, key } = parseModExpr(param);
  const def = findKey(key);
  if (!def) return undefined;
  if (def.shiftOf) {
    const base = findKey(def.shiftOf);
    return base?.dom ? { dom: base.dom, shift: true } : undefined;
  }
  return def.dom ? { dom: def.dom, shift: mods.includes('LS') || mods.includes('RS') } : undefined;
}

/** 文字 → ZMK キーコード（マクロの文字列入力用） */
export function charToKeycode(ch: string, mode: LabelMode): string | undefined {
  if (/^[a-z]$/.test(ch)) return ch.toUpperCase();
  if (/^[A-Z]$/.test(ch)) return `LS(${ch})`;
  if (ch === ' ') return 'SPACE';
  if (ch === '\n') return 'ENTER';
  if (ch === '\t') return 'TAB';
  for (const d of defs) {
    if (d.cat !== 'num' && d.cat !== 'symbol') continue;
    const plain = mode === 'jis' ? d.jis : d.label;
    const shifted = mode === 'jis' ? SHIFT_JIS[d.code] : SHIFT_US[d.code];
    if (plain === ch) return d.code;
    if (shifted === ch) return `LS(${d.code})`;
  }
  if (mode === 'jis' && ch === '\\') return 'INT1';
  if (mode === 'jis' && ch === '_') return 'LS(INT1)';
  if (mode === 'jis' && ch === '|') return 'LS(INT3)';
  return undefined;
}
