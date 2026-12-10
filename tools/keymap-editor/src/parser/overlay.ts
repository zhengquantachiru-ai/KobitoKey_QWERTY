/**
 * overlay / conf から KobitoKey 固有の設定値を読み取り、該当箇所だけを書き換える。
 * 値が変わっていない箇所のテキストは一切変更しない。
 */
import { blankComments, parseIntCell, splitCells } from './dts';
import { readConfBool, readConfInt, setConf } from './kconfig';
import type { DeviceModel } from '../model/types';

interface Block {
  bodyStart: number;
  bodyEnd: number; // 閉じ '}' の位置
}

/** headerRe にマッチするノードの本体範囲を返す（コメントを除外して探索） */
function findBlock(text: string, headerRe: RegExp): Block | null {
  const clean = blankComments(text);
  const m = new RegExp(headerRe.source, 'g').exec(clean);
  if (!m) return null;
  const bodyStart = m.index + m[0].length;
  let depth = 1;
  for (let i = bodyStart; i < clean.length; i++) {
    if (clean[i] === '{') depth++;
    if (clean[i] === '}' && --depth === 0) return { bodyStart, bodyEnd: i };
  }
  return null;
}

interface PropLoc {
  stmtStart: number; // プロパティ名の先頭
  valueStart: number; // '=' の直後
  valueEnd: number; // ';' の位置
  value: string; // 原文
  cleanValue: string; // コメント除去済み
}

function findProp(text: string, block: Block, name: string): PropLoc | null {
  const clean = blankComments(text);
  const body = clean.slice(block.bodyStart, block.bodyEnd);
  const re = new RegExp(`(^|[\\s;{])(${name.replace(/[-]/g, '\\-')})\\s*=`, 'g');
  let m: RegExpExecArray | null;
  let depth = 0;
  let last = 0;
  while ((m = re.exec(body))) {
    // ネストした子ノード内のプロパティは除外
    for (let i = last; i < m.index; i++) {
      if (body[i] === '{') depth++;
      if (body[i] === '}') depth--;
    }
    last = m.index;
    if (depth !== 0) continue;
    const stmtStart = block.bodyStart + m.index + m[1].length;
    const valueStart = block.bodyStart + m.index + m[0].length;
    const valueEnd = clean.indexOf(';', valueStart);
    return {
      stmtStart,
      valueStart,
      valueEnd,
      value: text.slice(valueStart, valueEnd),
      cleanValue: clean.slice(valueStart, valueEnd),
    };
  }
  return null;
}

function replaceRange(text: string, start: number, end: number, s: string) {
  return text.slice(0, start) + s + text.slice(end);
}

/* ---------- input-processors リスト ---------- */

interface ProcEntry {
  name: string;
  args: string[];
}

function parseProcs(cleanValue: string): ProcEntry[] {
  const out: ProcEntry[] = [];
  for (const m of cleanValue.matchAll(/<([^>]*)>/g)) {
    const items = splitCells(m[1]);
    if (items[0]?.startsWith('&')) out.push({ name: items[0].slice(1), args: items.slice(1) });
  }
  return out;
}

const procStr = (e: ProcEntry) => `<${['&' + e.name, ...e.args].join(' ')}>`;

function formatProcs(oldValue: string, entries: ProcEntry[]): string {
  const ml = /^[ \t]*\r?\n([ \t]*)/.exec(oldValue);
  if (ml) return `\n${ml[1]}${entries.map(procStr).join(`,\n${ml[1]}`)}`;
  return ` ${entries.map(procStr).join(', ')}`;
}

/** 値が変わった場合のみプロパティを書き換える。entries が空ならプロパティ行ごと削除 */
function writeProcs(text: string, headerRe: RegExp, entries: ProcEntry[]): string {
  const block = findBlock(text, headerRe);
  if (!block) return text;
  const p = findProp(text, block, 'input-processors');
  if (p) {
    const before = parseProcs(p.cleanValue);
    if (before.map(procStr).join() === entries.map(procStr).join()) return text;
    if (!entries.length) return removeStatement(text, p);
    return replaceRange(text, p.valueStart, p.valueEnd, formatProcs(p.value, entries));
  }
  if (!entries.length) return text;
  return insertProp(text, block, `input-processors = ${entries.map(procStr).join(', ')};`);
}

function removeStatement(text: string, p: PropLoc): string {
  let start = p.stmtStart;
  while (start > 0 && /[ \t]/.test(text[start - 1])) start--;
  if (text[start - 1] === '\n') start--;
  if (text[start - 1] === '\r') start--;
  return replaceRange(text, start, p.valueEnd + 1, '');
}

function insertProp(text: string, block: Block, stmt: string): string {
  // 閉じ括弧の行の手前に、ブロック内の既存インデントで挿入
  const body = text.slice(block.bodyStart, block.bodyEnd);
  const indent = /\n([ \t]+)\S/.exec(body)?.[1] ?? '    ';
  let at = block.bodyEnd;
  while (at > block.bodyStart && /[ \t]/.test(text[at - 1])) at--;
  const nl = text.includes('\r\n') ? '\r\n' : '\n';
  const needNl = text.slice(block.bodyStart, at).trimEnd() === text.slice(block.bodyStart, at) ? nl : '';
  return text.slice(0, at) + needNl + indent + stmt + nl + text.slice(at);
}

/* ---------- 単一値 / セル配列 ---------- */

function readInt(text: string, headerRe: RegExp, prop: string): number | undefined {
  const b = findBlock(text, headerRe);
  const p = b && findProp(text, b, prop);
  if (!p) return undefined;
  const m = /<([^>]*)>/.exec(p.cleanValue);
  return m ? parseIntCell(m[1]) : undefined;
}

function writeInt(text: string, headerRe: RegExp, prop: string, value: number): string {
  const b = findBlock(text, headerRe);
  const p = b && findProp(text, b, prop);
  if (!p) return text;
  const m = /<([^>]*)>/.exec(p.cleanValue);
  if (!m || parseIntCell(m[1]) === value) return text;
  const s = value < 0 ? `(${value})` : String(value);
  const start = p.valueStart + m.index + 1;
  return replaceRange(text, start, start + m[1].length, s);
}

function readCells(text: string, headerRe: RegExp, prop: string): string[] | undefined {
  const b = findBlock(text, headerRe);
  const p = b && findProp(text, b, prop);
  if (!p) return undefined;
  const m = /<([^>]*)>/.exec(p.cleanValue);
  return m ? splitCells(m[1]) : [];
}

function writeCells(text: string, headerRe: RegExp, prop: string, items: string[]): string {
  const b = findBlock(text, headerRe);
  if (!b) return text;
  const p = findProp(text, b, prop);
  if (!p) return items.length ? insertProp(text, b, `${prop} = <${items.join(' ')}>;`) : text;
  const m = /<([^>]*)>/.exec(p.cleanValue);
  if (m && splitCells(m[1]).join(' ') === items.join(' ')) return text;
  if (!items.length) return removeStatement(text, p);
  let s: string;
  const inner = m?.[1] ?? '';
  if (inner.includes('\n')) {
    const itemIndent = /\n([ \t]*)\S/.exec(inner)?.[1] ?? '        ';
    const closeIndent = /\n([ \t]*)$/.exec(inner)?.[1] ?? '    ';
    const nl = inner.includes('\r\n') ? '\r\n' : '\n';
    s = `${nl}${items.map((i) => itemIndent + i).join(nl)}${nl}${closeIndent}`;
  } else s = items.join(' ');
  if (!m) return replaceRange(text, p.valueStart, p.valueEnd, ` <${s}>`);
  const start = p.valueStart + m.index + 1;
  return replaceRange(text, start, start + inner.length, s);
}

/* ---------- KobitoKey 固有のノード ---------- */

const RE = {
  tbLeft: /\btb_left\s*:\s*[\w@,-]+\s*\{/,
  tbRight: /\btb_right\s*:\s*[\w@,-]+\s*\{/,
  rotLeft: /\bsensor_rotation_left\s*:\s*[\w@,-]+\s*\{/,
  rotRight: /\bsensor_rotation_right\s*:\s*[\w@,-]+\s*\{/,
  leftListener: /&tb_left_listener\s*\{/,
  rightListener: /&tb_right_listener\s*\{/,
  rightSplit: /&tb_right_split\s*\{/,
  tempLayerDef: /\bzip_temp_layer\s*:\s*zip_temp_layer\s*\{/,
  tempLayerRef: /&zip_temp_layer\s*\{/,
};

const X_INV = 'INPUT_TRANSFORM_X_INVERT';
const Y_INV = 'INPUT_TRANSFORM_Y_INVERT';

function procs(text: string, headerRe: RegExp): ProcEntry[] {
  const b = findBlock(text, headerRe);
  const p = b && findProp(text, b, 'input-processors');
  return p ? parseProcs(p.cleanValue) : [];
}

function flagsOf(entries: ProcEntry[], name: string) {
  const all = entries.filter((e) => e.name === name).flatMap((e) => e.args).join(' ');
  return { x: all.includes(X_INV), y: all.includes(Y_INV) };
}

export interface DeviceFiles {
  leftOverlay: string;
  rightOverlay: string;
  leftConf: string;
}

const RGB = 'CONFIG_RGBLED_WIDGET';

export function readDevice(f: DeviceFiles): DeviceModel {
  const L = f.leftOverlay;
  const R = f.rightOverlay;
  const rightList = procs(L, RE.rightListener);
  const temp = rightList.find((e) => e.name === 'zip_temp_layer');
  const leftList = procs(L, RE.leftListener);
  const scaler = (name: string): [number, number] => {
    const e = leftList.find((x) => x.name === name);
    return e ? [parseIntCell(e.args[0]) ?? 1, parseIntCell(e.args[1]) ?? 1] : [1, 1];
  };
  const excluded = readCells(L, RE.tempLayerRef, 'excluded-positions') ?? readCells(L, RE.tempLayerDef, 'excluded-positions') ?? [];
  const leftFlags = flagsOf(leftList, 'zip_scroll_transform');
  const rightFlags = flagsOf(procs(R, RE.rightSplit), 'zip_xy_transform');

  const layerColors: number[] = [];
  for (let n = 0; n < 10; n++) {
    const v = readConfInt(f.leftConf, `${RGB}_LAYER_${n}_COLOR`);
    if (v !== undefined) layerColors[n] = v;
  }
  for (let n = 0; n < layerColors.length; n++) layerColors[n] ??= 0;

  return {
    autoMouse: {
      available: findBlock(L, RE.tempLayerDef) !== null,
      enabled: !!temp,
      layer: temp ? (parseIntCell(temp.args[0]) ?? 3) : 3,
      timeoutMs: temp ? (parseIntCell(temp.args[1]) ?? 5000) : 5000,
      requirePriorIdleMs: readInt(L, RE.tempLayerDef, 'require-prior-idle-ms') ?? 0,
      excludedPositions: excluded.map(Number).filter((n) => Number.isFinite(n)),
    },
    tbRight: {
      cpi: readInt(R, RE.tbRight, 'cpi') ?? 600,
      rotation: readInt(L, RE.rotRight, 'rotation-angle') ?? 0,
      invertX: rightFlags.x,
      invertY: rightFlags.y,
    },
    tbLeft: {
      cpi: readInt(L, RE.tbLeft, 'cpi') ?? 200,
      rotation: readInt(L, RE.rotLeft, 'rotation-angle') ?? 0,
      scaleX: scaler('zip_x_scaler'),
      scaleY: scaler('zip_y_scaler'),
      invertX: leftFlags.x,
      invertY: leftFlags.y,
    },
    rgb: {
      showLayerColors: readConfBool(f.leftConf, `${RGB}_SHOW_LAYER_COLORS`) ?? false,
      layerColors,
      batteryHigh: readConfInt(f.leftConf, `${RGB}_BATTERY_LEVEL_HIGH`) ?? 60,
      batteryLow: readConfInt(f.leftConf, `${RGB}_BATTERY_LEVEL_LOW`) ?? 30,
      batteryCritical: readConfInt(f.leftConf, `${RGB}_BATTERY_LEVEL_CRITICAL`) ?? 10,
    },
  };
}

function setScaler(list: ProcEntry[], name: string, v: [number, number]) {
  const i = list.findIndex((e) => e.name === name);
  if (i >= 0) {
    const cur = [parseIntCell(list[i].args[0]), parseIntCell(list[i].args[1])];
    if (cur[0] !== v[0] || cur[1] !== v[1]) list[i] = { name, args: [String(v[0]), String(v[1])] };
  } else if (v[0] !== 1 || v[1] !== 1) {
    const at = list.findIndex((e) => e.name === 'zip_xy_to_scroll_mapper');
    list.splice(at < 0 ? list.length : at, 0, { name, args: [String(v[0]), String(v[1])] });
  }
}

function setFlags(list: ProcEntry[], name: string, want: { x: boolean; y: boolean }, combined: boolean): ProcEntry[] {
  const cur = flagsOf(list, name);
  if (cur.x === want.x && cur.y === want.y) return list;
  const out = list.filter((e) => e.name !== name);
  const flags = [...(want.y ? [Y_INV] : []), ...(want.x ? [X_INV] : [])];
  if (!flags.length) return out;
  if (combined) out.push({ name, args: [flags.length > 1 ? `(${flags.join(' | ')})` : flags[0]] });
  else for (const f of flags) out.push({ name, args: [f] });
  return out;
}

export function patchDevice(f: DeviceFiles, d: DeviceModel): DeviceFiles {
  let L = f.leftOverlay;
  let R = f.rightOverlay;
  let C = f.leftConf;

  // 右トラックボール（カーソル + オートマウス）
  R = writeInt(R, RE.tbRight, 'cpi', d.tbRight.cpi);
  L = writeInt(L, RE.rotRight, 'rotation-angle', d.tbRight.rotation);
  R = writeProcs(R, RE.rightSplit, setFlags(procs(R, RE.rightSplit), 'zip_xy_transform', { x: d.tbRight.invertX, y: d.tbRight.invertY }, true));

  let rightList = procs(L, RE.rightListener);
  const ti = rightList.findIndex((e) => e.name === 'zip_temp_layer');
  if (d.autoMouse.enabled && d.autoMouse.available) {
    const entry = { name: 'zip_temp_layer', args: [String(d.autoMouse.layer), String(d.autoMouse.timeoutMs)] };
    if (ti >= 0) rightList[ti] = entry;
    else rightList.push(entry);
  } else if (ti >= 0) rightList = rightList.filter((_, i) => i !== ti);
  L = writeProcs(L, RE.rightListener, rightList);
  L = writeInt(L, RE.tempLayerDef, 'require-prior-idle-ms', d.autoMouse.requirePriorIdleMs);
  const exItems = [...d.autoMouse.excludedPositions].sort((a, b) => a - b).map(String);
  if (findBlock(L, RE.tempLayerRef)) L = writeCells(L, RE.tempLayerRef, 'excluded-positions', exItems);
  else L = writeCells(L, RE.tempLayerDef, 'excluded-positions', exItems);

  // 左トラックボール（スクロール）
  L = writeInt(L, RE.tbLeft, 'cpi', d.tbLeft.cpi);
  L = writeInt(L, RE.rotLeft, 'rotation-angle', d.tbLeft.rotation);
  let leftList = procs(L, RE.leftListener);
  setScaler(leftList, 'zip_x_scaler', d.tbLeft.scaleX);
  setScaler(leftList, 'zip_y_scaler', d.tbLeft.scaleY);
  leftList = setFlags(leftList, 'zip_scroll_transform', { x: d.tbLeft.invertX, y: d.tbLeft.invertY }, false);
  L = writeProcs(L, RE.leftListener, leftList);

  // RGB LED（読み取り時から変わった値だけ書く。未記載の項目をむやみに追記しない）
  const orig = readDevice(f).rgb;
  if (orig.showLayerColors !== d.rgb.showLayerColors) C = setConf(C, `${RGB}_SHOW_LAYER_COLORS`, d.rgb.showLayerColors ? 'y' : 'n');
  d.rgb.layerColors.forEach((c, n) => {
    if (orig.layerColors[n] !== c) C = setConf(C, `${RGB}_LAYER_${n}_COLOR`, String(c));
  });
  if (orig.batteryHigh !== d.rgb.batteryHigh) C = setConf(C, `${RGB}_BATTERY_LEVEL_HIGH`, String(d.rgb.batteryHigh));
  if (orig.batteryLow !== d.rgb.batteryLow) C = setConf(C, `${RGB}_BATTERY_LEVEL_LOW`, String(d.rgb.batteryLow));
  if (orig.batteryCritical !== d.rgb.batteryCritical) C = setConf(C, `${RGB}_BATTERY_LEVEL_CRITICAL`, String(d.rgb.batteryCritical));

  return { leftOverlay: L, rightOverlay: R, leftConf: C };
}
