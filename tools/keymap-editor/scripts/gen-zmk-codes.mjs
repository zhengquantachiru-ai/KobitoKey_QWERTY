// ZMK v0.3 の keys.h から「キー名 → 32bit 値」の表を作り、src/model/zmkCodes.ts に書き出す。
// ZMK Studio でキーボードにキー割り当てを送るときに使う（Studio はキーを数値で受け取るため）。
// 使い方: node scripts/gen-zmk-codes.mjs   （ZMK を上げたら REF を変えて再生成）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REF = 'v0.3';
const BASE = `https://raw.githubusercontent.com/zmkfirmware/zmk/${REF}/app/include/dt-bindings/zmk`;
const FILES = ['hid_usage_pages.h', 'hid_usage.h', 'modifiers.h', 'keys.h'];

const objectMacros = new Map();
const funcMacros = new Map();
const keyNames = [];

for (const f of FILES) {
  const res = await fetch(`${BASE}/${f}`);
  if (!res.ok) throw new Error(`${f}: ${res.status}`);
  const text = (await res.text()).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\\\r?\n/g, ' ');
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*#define\s+([A-Za-z_][A-Za-z0-9_]*)(\(([^)]*)\))?\s*(.*?)\s*(\/\/.*)?$/.exec(line);
    if (!m || !m[4]) continue;
    const [, name, , args, body] = m;
    if (args !== undefined) funcMacros.set(name, { args: args.split(',').map((s) => s.trim()), body });
    else {
      objectMacros.set(name, body);
      if (f === 'keys.h') keyNames.push(name);
    }
  }
}

/** オブジェクト形式のマクロを文字列として展開する（関数形式は JS の関数として残す） */
function expand(expr) {
  let out = expr;
  for (let i = 0; i < 60; i++) {
    let changed = false;
    out = out.replace(/\b([A-Za-z_][A-Za-z0-9_]*)\b/g, (all, name) => {
      if (!objectMacros.has(name)) return all;
      changed = true;
      return `(${objectMacros.get(name)})`;
    });
    if (!changed) return out;
  }
  throw new Error(`展開が深すぎます: ${expr}`);
}

const fnNames = [...funcMacros.keys()];
const fnSource = [...funcMacros].map(([name, fm]) => `const ${name} = (${fm.args.join(', ')}) => (${expand(fm.body)});`).join('\n');

function evaluate(name) {
  const expr = expand(name);
  const rest = expr.replace(new RegExp(`\\b(${fnNames.join('|')})\\b`, 'g'), '');
  if (!/^[\s0-9a-fA-FxX()<>|&~+\-*,]+$/.test(rest)) throw new Error(`数値にできません: ${name} → ${expr}`);
  const v = Function(`"use strict";\n${fnSource}\nreturn (${expr});`)();
  return Number(BigInt.asUintN(32, BigInt(v)));
}

const table = {};
const skipped = [];
for (const name of keyNames) {
  try {
    table[name] = evaluate(name);
  } catch {
    skipped.push(name);
  }
}

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(here, '../src/model/zmkCodes.ts');
const body = Object.entries(table)
  .map(([k, v]) => `  ${k}: 0x${v.toString(16).padStart(8, '0')},`)
  .join('\n');
fs.writeFileSync(
  out,
  `// 自動生成: node scripts/gen-zmk-codes.mjs（ZMK ${REF} の dt-bindings/zmk/keys.h より）。手で編集しない。
// 値は ZMK のキーコード: 上位 8bit = 修飾キー、次の 8bit = HID usage page、下位 16bit = usage id
export const ZMK_KEYCODES: Readonly<Record<string, number>> = {
${body}
};
`,
);
console.log(`${Object.keys(table).length} keys → ${path.relative(process.cwd(), out)}${skipped.length ? `（展開できず: ${skipped.join(', ')}）` : ''}`);
