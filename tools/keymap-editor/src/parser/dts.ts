/**
 * keymap 用の最小 devicetree パーサ。
 * コメントは同じ長さの空白に置換してから解析し、各ノード/プロパティの原文（コメント込み）を raw に保持する。
 */

export type DtsValue =
  | { kind: 'cells'; items: string[] }
  | { kind: 'string'; value: string }
  | { kind: 'ref'; value: string }
  | { kind: 'bytes'; raw: string };

export interface DtsProp {
  name: string;
  /** null = 値なし（boolean プロパティ） */
  values: DtsValue[] | null;
  raw: string;
}

export interface DtsNode {
  /** ノード名。ルートは '/'、上書きは '&label' */
  name: string;
  labels: string[];
  /** /omit-if-no-ref/ などの前置き */
  prefix: string;
  props: DtsProp[];
  children: DtsNode[];
  raw: string;
}

export interface DtsDoc {
  preprocessor: string[];
  roots: DtsNode[];
  overrides: DtsNode[];
}

export class DtsParseError extends Error {}

/** コメントを空白に置換（改行は残す）。文字列リテラル内は保持 */
export function blankComments(src: string): string {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') j += src[j] === '\\' ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j + 1;
    } else if (c === '/' && src[i + 1] === '/') {
      const j = src.indexOf('\n', i);
      const end = j < 0 ? src.length : j;
      out += ' '.repeat(end - i);
      i = end;
    } else if (c === '/' && src[i + 1] === '*') {
      const j = src.indexOf('*/', i + 2);
      const end = j < 0 ? src.length : j + 2;
      out += src.slice(i, end).replace(/[^\n]/g, ' ');
      i = end;
    } else {
      out += c;
      i++;
    }
  }
  return out;
}

/** `<...>` の中身をトークンに分割。括弧内の空白は分割しない（例: LC(A), (-24)） */
export function splitCells(inner: string): string[] {
  const items: string[] = [];
  let cur = '';
  let depth = 0;
  for (const ch of inner) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (cur) items.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur) items.push(cur);
  return items;
}

export function parseDts(src: string): DtsDoc {
  const clean = blankComments(src);
  const doc: DtsDoc = { preprocessor: [], roots: [], overrides: [] };
  let i = 0;

  const err = (msg: string): never => {
    const line = clean.slice(0, i).split('\n').length;
    throw new DtsParseError(`${msg} (line ${line})`);
  };
  const skipWs = () => {
    while (i < clean.length && /\s/.test(clean[i])) i++;
  };
  const expect = (ch: string) => {
    skipWs();
    if (clean[i] !== ch) err(`'${ch}' expected`);
    i++;
  };

  const parseValues = (): DtsValue[] => {
    const values: DtsValue[] = [];
    for (;;) {
      skipWs();
      const c = clean[i];
      if (c === '<') {
        let j = i + 1;
        let depth = 0;
        while (j < clean.length && !(clean[j] === '>' && depth === 0)) {
          if (clean[j] === '(') depth++;
          if (clean[j] === ')') depth--;
          j++;
        }
        values.push({ kind: 'cells', items: splitCells(clean.slice(i + 1, j)) });
        i = j + 1;
      } else if (c === '"') {
        let j = i + 1;
        while (j < clean.length && clean[j] !== '"') j += clean[j] === '\\' ? 2 : 1;
        values.push({ kind: 'string', value: clean.slice(i + 1, j) });
        i = j + 1;
      } else if (c === '&') {
        const m = /^&[A-Za-z0-9_]+/.exec(clean.slice(i));
        if (!m) err('reference expected');
        values.push({ kind: 'ref', value: m![0].slice(1) });
        i += m![0].length;
      } else if (c === '[') {
        const j = clean.indexOf(']', i);
        values.push({ kind: 'bytes', raw: clean.slice(i, j + 1) });
        i = j + 1;
      } else {
        err('property value expected');
      }
      skipWs();
      if (clean[i] === ',') {
        i++;
        continue;
      }
      return values;
    }
  };

  const parseHeader = (header: string) => {
    let h = header.trim();
    let prefix = '';
    const pm = /^((?:\/[a-z-]+\/\s*)+)/.exec(h);
    if (pm) {
      prefix = pm[1].trim();
      h = h.slice(pm[1].length).trim();
    }
    const tokens = h.split(/\s+/).filter(Boolean);
    const labels = tokens.filter((t) => t.endsWith(':')).map((t) => t.slice(0, -1));
    const name = tokens.filter((t) => !t.endsWith(':')).pop() ?? '';
    return { prefix, labels, name };
  };

  /** '{' の直後から '};' までを解析 */
  const parseBody = (node: DtsNode) => {
    for (;;) {
      skipWs();
      if (i >= clean.length) err('unexpected end of file');
      if (clean[i] === '}') {
        i++;
        expect(';');
        return;
      }
      const stmtStart = i;
      // '{' '=' ';' のうち最初に現れるものでノード/プロパティを判別
      let j = i;
      while (j < clean.length && !'{=;'.includes(clean[j])) j++;
      const header = clean.slice(i, j);
      if (clean[j] === '{') {
        i = j + 1;
        const h = parseHeader(header);
        const child: DtsNode = { ...h, props: [], children: [], raw: '' };
        parseBody(child);
        child.raw = src.slice(stmtStart, i);
        node.children.push(child);
      } else {
        const name = header.trim();
        i = j + 1;
        let values: DtsValue[] | null = null;
        if (clean[j] === '=') {
          values = parseValues();
          expect(';');
        }
        node.props.push({ name, values, raw: src.slice(stmtStart, i) });
      }
    }
  };

  while (i < clean.length) {
    skipWs();
    if (i >= clean.length) break;
    const start = i;
    if (clean[i] === '#') {
      const j = clean.indexOf('\n', i);
      const end = j < 0 ? clean.length : j;
      doc.preprocessor.push(src.slice(i, end).trimEnd());
      i = end;
      continue;
    }
    if (clean.startsWith('/dts-v1/', i)) {
      i = clean.indexOf(';', i) + 1;
      continue;
    }
    const brace = clean.indexOf('{', i);
    if (brace < 0) err('node expected');
    const header = clean.slice(i, brace).trim();
    i = brace + 1;
    if (header === '/') {
      const node: DtsNode = { name: '/', labels: [], prefix: '', props: [], children: [], raw: '' };
      parseBody(node);
      node.raw = src.slice(start, i);
      doc.roots.push(node);
    } else if (/^&[A-Za-z0-9_]+$/.test(header)) {
      const node: DtsNode = { name: header, labels: [], prefix: '', props: [], children: [], raw: '' };
      parseBody(node);
      node.raw = src.slice(start, i);
      doc.overrides.push(node);
    } else {
      err(`unsupported top-level statement: ${header}`);
    }
  }
  return doc;
}

export function propCells(node: DtsNode, name: string): string[] | undefined {
  const p = node.props.find((x) => x.name === name);
  if (!p?.values) return undefined;
  return p.values.flatMap((v) => (v.kind === 'cells' ? v.items : []));
}

export function propString(node: DtsNode, name: string): string | undefined {
  const p = node.props.find((x) => x.name === name);
  const v = p?.values?.[0];
  return v?.kind === 'string' ? v.value : undefined;
}

export function propInt(node: DtsNode, name: string): number | undefined {
  const c = propCells(node, name);
  if (!c?.length) return undefined;
  return parseIntCell(c[0]);
}

/** `200`, `(-24)`, `0x10` などを数値化 */
export function parseIntCell(s: string): number | undefined {
  const t = s.replace(/[()\s]/g, '');
  const n = t.startsWith('0x') || t.startsWith('-0x') ? parseInt(t, 16) : parseInt(t, 10);
  return Number.isFinite(n) ? n : undefined;
}

/** トークン列を & 区切りのバインディングに分ける */
export function groupBindings(items: string[]): { behavior: string; params: string[] }[] {
  const out: { behavior: string; params: string[] }[] = [];
  for (const t of items) {
    if (t.startsWith('&')) out.push({ behavior: t.slice(1), params: [] });
    else if (out.length) out[out.length - 1].params.push(t);
  }
  return out;
}
