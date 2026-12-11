/** モデルを直接書き換える操作（store の commit 内でドラフトに対して使う） */
import { BUILTIN_BEHAVIORS, LAYER_BEHAVIORS, customBehaviorNames } from './behaviors';
import { isKnownKey } from './keycodes';
import { KEY_COUNT, kp, none, trans, type Binding, type KeyboardModel, type Layer } from './types';
import type { AlphaPreset } from './builtinPresets';

export function uniqueName(base: string, existing: string[]): string {
  const clean = base.toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/^([0-9])/, '_$1') || 'node';
  if (!existing.includes(clean)) return clean;
  for (let n = 2; ; n++) if (!existing.includes(`${clean}_${n}`)) return `${clean}_${n}`;
}

/** devicetree のノード名・ラベルとして使える名前か。問題があれば理由を返す */
export function nameError(name: string, taken: readonly string[]): string | null {
  if (!name) return '名前を入力してください';
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) return '英小文字・数字・_ のみ（先頭は英字か _）';
  if (taken.includes(name)) return 'ほかと同じ名前です';
  return null;
}

/** マクロ名として使えない名前（他のマクロ、組み込みビヘイビア、keymap 内の独自ビヘイビア） */
export function takenMacroNames(m: KeyboardModel, except: string): string[] {
  return [...m.keymap.macros.map((x) => x.name), ...BUILTIN_BEHAVIORS, ...customBehaviorNames(m)].filter((n) => n !== except);
}

export function applyAlphaPreset(m: KeyboardModel, preset: AlphaPreset, layer = 0) {
  preset.codes.forEach((code, pos) => {
    m.keymap.layers[layer].bindings[pos] = kp(code);
  });
}

/** 各バインディングに対して fn を適用（レイヤー、コンボ、マクロ） */
function forEachBinding(m: KeyboardModel, fn: (b: Binding) => Binding) {
  for (const l of m.keymap.layers) l.bindings = l.bindings.map(fn);
  for (const c of m.keymap.combos) c.binding = fn(c.binding);
  for (const mc of m.keymap.macros) mc.bindings = mc.bindings.map(fn);
}

/**
 * レイヤー番号の付け替え。map(旧番号) が null のときはそのレイヤーが消えたことを意味する。
 * &lt は &kp に、&mo/&to/&tog/&sl は &none に置き換える。
 */
export function remapLayerRefs(m: KeyboardModel, map: (old: number) => number | null) {
  forEachBinding(m, (b) => {
    if (!(LAYER_BEHAVIORS as readonly string[]).includes(b.behavior)) return b;
    const n = map(Number(b.params[0]));
    if (n === null) return b.behavior === 'lt' ? kp(b.params[1]) : none();
    return { ...b, params: [String(n), ...b.params.slice(1)] };
  });
  for (const c of m.keymap.combos) {
    if (c.layers) c.layers = c.layers.map(map).filter((x): x is number => x !== null);
  }
  const am = m.device.autoMouse;
  const nl = map(am.layer);
  if (nl === null) am.enabled = false;
  else am.layer = nl;
  const colors: number[] = [];
  m.device.rgb.layerColors.forEach((c, old) => {
    const n = map(old);
    if (n !== null) colors[n] = c;
  });
  for (let i = 0; i < colors.length; i++) colors[i] ??= 0;
  m.device.rgb.layerColors = colors;
}

export function addLayer(m: KeyboardModel, label: string): number {
  const layers = m.keymap.layers;
  const labelProp = layers.find((l) => l.label)?.labelProp ?? 'display-name';
  const layer: Layer = {
    node: uniqueName(`layer_${label || layers.length}`, layers.map((l) => l.node)),
    label,
    labelProp,
    bindings: Array.from({ length: KEY_COUNT }, trans),
  };
  layers.push(layer);
  return layers.length - 1;
}

export function duplicateLayer(m: KeyboardModel, i: number): number {
  const src = m.keymap.layers[i];
  const n = addLayer(m, `${src.label || src.node} copy`);
  m.keymap.layers[n].bindings = src.bindings.map((b) => ({ ...b, params: [...b.params] }));
  return n;
}

export function deleteLayer(m: KeyboardModel, i: number) {
  m.keymap.layers.splice(i, 1);
  remapLayerRefs(m, (old) => (old === i ? null : old > i ? old - 1 : old));
}

export function moveLayer(m: KeyboardModel, from: number, to: number) {
  const layers = m.keymap.layers;
  if (to < 0 || to >= layers.length || from === to) return;
  const [l] = layers.splice(from, 1);
  layers.splice(to, 0, l);
  remapLayerRefs(m, (old) => {
    if (old === from) return to;
    if (from < to && old > from && old <= to) return old - 1;
    if (from > to && old >= to && old < from) return old + 1;
    return old;
  });
}

/** オートマウス層で「押してもオートマウスを抜けない」べきキー（trans / none / レイヤー切替以外） */
export function suggestExcludedPositions(m: KeyboardModel): number[] {
  const layer = m.keymap.layers[m.device.autoMouse.layer];
  if (!layer) return [];
  const out: number[] = [];
  layer.bindings.forEach((b, pos) => {
    if (['trans', 'none'].includes(b.behavior)) return;
    if ((LAYER_BEHAVIORS as readonly string[]).includes(b.behavior)) return;
    out.push(pos);
  });
  return out;
}

export interface Issue {
  level: 'error' | 'warn';
  message: string;
}

export function validate(m: KeyboardModel): Issue[] {
  const issues: Issue[] = [];
  const layers = m.keymap.layers;
  const known = new Set([...BUILTIN_BEHAVIORS, ...m.keymap.macros.map((x) => x.name), ...customBehaviorNames(m)]);
  const where = (li: number, pos: number) => `レイヤー${li}「${layers[li].label || layers[li].node}」のキー${pos}`;

  const checkBinding = (b: Binding, ctx: string) => {
    if (!known.has(b.behavior)) issues.push({ level: 'warn', message: `${ctx}: 不明なビヘイビア &${b.behavior}` });
    if ((LAYER_BEHAVIORS as readonly string[]).includes(b.behavior)) {
      const n = Number(b.params[0]);
      if (!Number.isInteger(n) || n < 0 || n >= layers.length)
        issues.push({ level: 'error', message: `${ctx}: 存在しないレイヤー ${b.params[0]} を参照しています` });
    }
    const keyParam = b.behavior === 'kp' || b.behavior === 'sk' ? b.params[0] : b.behavior === 'mt' || b.behavior === 'lt' ? b.params[1] : undefined;
    if (keyParam !== undefined && !isKnownKey(keyParam))
      issues.push({ level: 'warn', message: `${ctx}: 辞書にないキーコード ${keyParam}（ビルドが通るか確認してください）` });
    if (b.behavior === 'mt' && !isKnownKey(b.params[0] ?? ''))
      issues.push({ level: 'warn', message: `${ctx}: 辞書にない修飾キー ${b.params[0]}` });
  };

  layers.forEach((l, li) => l.bindings.forEach((b, pos) => checkBinding(b, where(li, pos))));
  layers[0]?.bindings.forEach((b, pos) => {
    if (b.behavior === 'trans') issues.push({ level: 'warn', message: `ベースレイヤーのキー${pos} が透過(&trans)です` });
  });

  const seen = new Map<string, string>();
  m.keymap.combos.forEach((c, ci) => {
    const ctx = `コンボ「${c.node}」`;
    const bad = nameError(c.node, m.keymap.combos.filter((_, j) => j !== ci).map((x) => x.node));
    if (bad) issues.push({ level: 'error', message: `${ctx}の名前: ${bad}` });
    checkBinding(c.binding, ctx);
    if (c.keyPositions.length < 2) issues.push({ level: 'error', message: `${ctx}: キーを2つ以上選んでください` });
    if (c.keyPositions.some((p) => p < 0 || p >= KEY_COUNT)) issues.push({ level: 'error', message: `${ctx}: キー位置が範囲外です` });
    const key = [...c.keyPositions].sort((a, b) => a - b).join(',') + '|' + (c.layers ?? []).join(',');
    if (seen.has(key)) issues.push({ level: 'warn', message: `${ctx}: 「${seen.get(key)}」と同じキーの組み合わせです` });
    seen.set(key, c.node);
  });

  m.keymap.macros.forEach((mc, i) => {
    const bad = nameError(mc.name, [...m.keymap.macros.filter((_, j) => j !== i).map((x) => x.name), ...BUILTIN_BEHAVIORS]);
    if (bad) issues.push({ level: 'error', message: `マクロ「${mc.displayName || mc.name}」の識別名: ${bad}` });
    mc.bindings.forEach((b) => checkBinding(b, `マクロ「${mc.name}」`));
  });

  const am = m.device.autoMouse;
  if (am.enabled && (am.layer < 0 || am.layer >= layers.length))
    issues.push({ level: 'error', message: `オートマウスの対象レイヤー ${am.layer} が存在しません` });
  if (am.enabled && !am.available)
    issues.push({ level: 'error', message: 'overlay に zip_temp_layer が定義されていないためオートマウスを有効にできません' });

  const names = [...m.keymap.macros.map((x) => x.name), ...m.keymap.combos.map((c) => c.node)];
  const dup = names.filter((n, i) => names.indexOf(n) !== i);
  for (const d of new Set(dup)) issues.push({ level: 'error', message: `名前「${d}」が重複しています` });

  // どこからも切り替えられないレイヤー（&mo / &lt などがない）は使えない
  const reachable = new Set<number>([0]);
  if (am.enabled) reachable.add(am.layer);
  const visit = (b: Binding) => {
    if ((LAYER_BEHAVIORS as readonly string[]).includes(b.behavior)) reachable.add(Number(b.params[0]));
  };
  layers.forEach((l) => l.bindings.forEach(visit));
  m.keymap.combos.forEach((c) => visit(c.binding));
  m.keymap.macros.forEach((mc) => mc.bindings.forEach(visit));
  layers.forEach((l, i) => {
    if (!reachable.has(i))
      issues.push({ level: 'warn', message: `レイヤー${i}「${l.label || l.node}」に切り替えるキーがありません（&mo・&lt などを置かないと使えません）` });
  });
  return issues;
}
