import {
  parseDts,
  propCells,
  propInt,
  propString,
  groupBindings,
  type DtsNode,
} from './dts';
import {
  KEY_COUNT,
  bindingToString,
  trans,
  type Binding,
  type Combo,
  type HoldTapFlavor,
  type HoldTapOverride,
  type KeymapModel,
  type Layer,
  type Macro,
} from '../model/types';

const MACRO_COMPAT = 'zmk,behavior-macro';

function parseHoldTap(node: DtsNode): HoldTapOverride {
  const ht: HoldTapOverride = { extraProps: [] };
  for (const p of node.props) {
    if (p.name === 'flavor') ht.flavor = propString(node, 'flavor') as HoldTapFlavor;
    else if (p.name === 'tapping-term-ms') ht.tappingTermMs = propInt(node, p.name);
    else if (p.name === 'quick-tap-ms') ht.quickTapMs = propInt(node, p.name);
    else if (p.name === 'require-prior-idle-ms') ht.requirePriorIdleMs = propInt(node, p.name);
    else ht.extraProps.push(p.raw);
  }
  return ht;
}

function parseCombo(node: DtsNode): Combo {
  const combo: Combo = {
    node: node.name,
    keyPositions: (propCells(node, 'key-positions') ?? []).map(Number),
    binding: groupBindings(propCells(node, 'bindings') ?? [])[0] ?? { behavior: 'none', params: [] },
    extraProps: [],
  };
  for (const p of node.props) {
    if (p.name === 'timeout-ms') combo.timeoutMs = propInt(node, p.name);
    else if (p.name === 'layers') combo.layers = (propCells(node, 'layers') ?? []).map(Number);
    else if (p.name === 'require-prior-idle-ms') combo.requirePriorIdleMs = propInt(node, p.name);
    else if (p.name !== 'key-positions' && p.name !== 'bindings') combo.extraProps.push(p.raw);
  }
  return combo;
}

function parseMacro(node: DtsNode): Macro {
  const m: Macro = {
    name: node.labels[0] ?? node.name,
    bindings: groupBindings(propCells(node, 'bindings') ?? []),
    extraProps: [],
  };
  for (const p of node.props) {
    if (p.name === 'display-name' || p.name === 'label') m.displayName = propString(node, p.name);
    else if (p.name === 'wait-ms') m.waitMs = propInt(node, p.name);
    else if (p.name === 'tap-ms') m.tapMs = propInt(node, p.name);
    else if (!['compatible', '#binding-cells', 'bindings'].includes(p.name)) m.extraProps.push(p.raw);
  }
  return m;
}

function parseLayer(node: DtsNode): Layer {
  const bindings = groupBindings(propCells(node, 'bindings') ?? []);
  while (bindings.length < KEY_COUNT) bindings.push(trans());
  const dn = propString(node, 'display-name');
  const lb = propString(node, 'label');
  return {
    node: node.name,
    label: dn ?? lb ?? '',
    labelProp: dn !== undefined ? 'display-name' : lb !== undefined ? 'label' : 'display-name',
    bindings: bindings.slice(0, KEY_COUNT),
  };
}

export function parseKeymap(src: string): KeymapModel {
  const doc = parseDts(src.replace(/\r\n/g, '\n'));
  const model: KeymapModel = {
    header: doc.preprocessor,
    holdTaps: { lt: null, mt: null },
    rawOverrides: [],
    rawRootChildren: [],
    rawMacros: [],
    macros: [],
    combos: [],
    layers: [],
  };
  for (const o of doc.overrides) {
    if (o.name === '&lt') model.holdTaps.lt = parseHoldTap(o);
    else if (o.name === '&mt') model.holdTaps.mt = parseHoldTap(o);
    else model.rawOverrides.push(o.raw);
  }
  for (const root of doc.roots) {
    for (const p of root.props) model.rawRootChildren.push(p.raw);
    for (const child of root.children) {
      const compat = propString(child, 'compatible');
      if (compat === 'zmk,combos') model.combos.push(...child.children.map(parseCombo));
      else if (compat === 'zmk,keymap') model.layers.push(...child.children.map(parseLayer));
      else if (child.name === 'macros') {
        for (const m of child.children) {
          if (propString(m, 'compatible') === MACRO_COMPAT && propInt(m, '#binding-cells') === 0) model.macros.push(parseMacro(m));
          else model.rawMacros.push(m.raw);
        }
      } else model.rawRootChildren.push(child.raw);
    }
  }
  // 既存レイヤーのラベル指定方法に合わせる（ラベル未指定レイヤー用）
  const used = model.layers.find((l) => l.label)?.labelProp;
  if (used) for (const l of model.layers) if (!l.label) l.labelProp = used;
  return model;
}

/* ---------------- 生成 ---------------- */

const REQUIRED_INCLUDES: { behaviors: string[]; include: string }[] = [
  { behaviors: ['bt'], include: '#include <dt-bindings/zmk/bt.h>' },
  { behaviors: ['out'], include: '#include <dt-bindings/zmk/outputs.h>' },
  { behaviors: ['mkp', 'mmv', 'msc'], include: '#include <dt-bindings/zmk/pointing.h>' },
  { behaviors: ['rgb_ug'], include: '#include <dt-bindings/zmk/rgb.h>' },
  { behaviors: ['ext_power'], include: '#include <dt-bindings/zmk/ext_power.h>' },
];

function usedBehaviors(m: KeymapModel): Set<string> {
  const s = new Set<string>();
  for (const l of m.layers) for (const b of l.bindings) s.add(b.behavior);
  for (const c of m.combos) s.add(c.binding.behavior);
  for (const mc of m.macros) for (const b of mc.bindings) s.add(b.behavior);
  return s;
}

function genHeader(m: KeymapModel): string[] {
  const header = [...m.header];
  const used = usedBehaviors(m);
  const hasKeys = header.some((h) => h.includes('dt-bindings/zmk/keys.h'));
  if (!hasKeys) header.push('#include <dt-bindings/zmk/keys.h>');
  if (!header.some((h) => h.includes('behaviors.dtsi'))) header.unshift('#include <behaviors.dtsi>');
  for (const r of REQUIRED_INCLUDES) {
    if (r.behaviors.some((b) => used.has(b)) && !header.some((h) => h.trim() === r.include)) header.push(r.include);
  }
  return header;
}

function genHoldTap(name: string, ht: HoldTapOverride | null): string | null {
  if (!ht) return null;
  const lines: string[] = [];
  if (ht.flavor) lines.push(`    flavor = "${ht.flavor}";`);
  if (ht.tappingTermMs !== undefined) lines.push(`    tapping-term-ms = <${ht.tappingTermMs}>;`);
  if (ht.quickTapMs !== undefined) lines.push(`    quick-tap-ms = <${ht.quickTapMs}>;`);
  if (ht.requirePriorIdleMs !== undefined) lines.push(`    require-prior-idle-ms = <${ht.requirePriorIdleMs}>;`);
  for (const r of ht.extraProps) lines.push(`    ${r}`);
  if (!lines.length) return null;
  return `&${name} {\n${lines.join('\n')}\n};`;
}

function indentRaw(raw: string, indent: string) {
  return indent + raw;
}

function genCombo(c: Combo): string {
  const I = '            ';
  const lines = [`        ${c.node} {`];
  if (c.timeoutMs !== undefined) lines.push(`${I}timeout-ms = <${c.timeoutMs}>;`);
  lines.push(`${I}key-positions = <${c.keyPositions.join(' ')}>;`);
  lines.push(`${I}bindings = <${bindingToString(c.binding)}>;`);
  if (c.layers?.length) lines.push(`${I}layers = <${c.layers.join(' ')}>;`);
  if (c.requirePriorIdleMs !== undefined) lines.push(`${I}require-prior-idle-ms = <${c.requirePriorIdleMs}>;`);
  for (const r of c.extraProps) lines.push(I + r);
  lines.push('        };');
  return lines.join('\n');
}

/** マクロの bindings を、&macro_xxx 制御バインディングごとに <...> へ分ける */
function macroChunks(bindings: Binding[]): string[] {
  const chunks: Binding[][] = [];
  for (const b of bindings) {
    if (b.behavior.startsWith('macro_') || !chunks.length) chunks.push([b]);
    else chunks[chunks.length - 1].push(b);
  }
  return chunks.map((c) => `<${c.map(bindingToString).join(' ')}>`);
}

function genMacro(m: Macro): string {
  const I = '            ';
  const lines = [`        ${m.name}: ${m.name} {`, `${I}compatible = "${MACRO_COMPAT}";`, `${I}#binding-cells = <0>;`];
  if (m.displayName) lines.push(`${I}display-name = "${m.displayName}";`);
  if (m.waitMs !== undefined) lines.push(`${I}wait-ms = <${m.waitMs}>;`);
  if (m.tapMs !== undefined) lines.push(`${I}tap-ms = <${m.tapMs}>;`);
  for (const r of m.extraProps) lines.push(I + r);
  const chunks = macroChunks(m.bindings);
  if (chunks.length <= 1) lines.push(`${I}bindings = ${chunks[0] ?? '<>'};`);
  else lines.push(`${I}bindings\n${I}    = ${chunks.join(`\n${I}    , `)}\n${I}    ;`);
  lines.push('        };');
  return lines.join('\n');
}

export function formatLayerBindings(bindings: Binding[]): string {
  const cols = 10;
  const cells = bindings.map(bindingToString);
  const rows: string[][] = [];
  for (let r = 0; r * cols < cells.length; r++) rows.push(cells.slice(r * cols, r * cols + cols));
  const widths = Array.from({ length: cols }, (_, c) => Math.max(...rows.map((row) => (row[c] ?? '').length)));
  return rows.map((row) => row.map((cell, c) => (c === row.length - 1 ? cell : cell.padEnd(widths[c] + 2))).join('')).join('\n');
}

function genLayer(l: Layer): string {
  const lines = [`        ${l.node} {`];
  if (l.label) lines.push(`            ${l.labelProp} = "${l.label}";`);
  lines.push('            bindings = <');
  lines.push(formatLayerBindings(l.bindings));
  lines.push('            >;');
  lines.push('        };');
  return lines.join('\n');
}

export function generateKeymap(m: KeymapModel): string {
  const parts: string[] = [genHeader(m).join('\n')];
  const lt = genHoldTap('lt', m.holdTaps.lt);
  const mt = genHoldTap('mt', m.holdTaps.mt);
  for (const o of [lt, mt, ...m.rawOverrides]) if (o) parts.push(o);

  const sections: string[] = [];
  for (const raw of m.rawRootChildren) sections.push(indentRaw(raw, '    '));
  if (m.macros.length || m.rawMacros.length) {
    const children = [...m.rawMacros.map((r) => indentRaw(r, '        ')), ...m.macros.map(genMacro)];
    sections.push(`    macros {\n${children.join('\n\n')}\n    };`);
  }
  if (m.combos.length) {
    sections.push(`    combos {\n        compatible = "zmk,combos";\n\n${m.combos.map(genCombo).join('\n\n')}\n    };`);
  }
  sections.push(`    keymap {\n        compatible = "zmk,keymap";\n\n${m.layers.map(genLayer).join('\n\n')}\n    };`);
  parts.push(`/ {\n${sections.join('\n\n')}\n};`);
  return parts.join('\n\n') + '\n';
}
