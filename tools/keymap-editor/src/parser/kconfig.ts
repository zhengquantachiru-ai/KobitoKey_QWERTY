/** .conf（Kconfig フラグメント）の値の読み取りと行単位の置換 */

export function readConf(text: string, key: string): string | undefined {
  const m = new RegExp(`^\\s*${key}\\s*=\\s*(.*?)\\s*$`, 'm').exec(text);
  return m?.[1];
}

export function readConfInt(text: string, key: string): number | undefined {
  const v = readConf(text, key);
  if (v === undefined) return undefined;
  const n = parseInt(v, 10);
  return Number.isFinite(n) ? n : undefined;
}

export function readConfBool(text: string, key: string): boolean | undefined {
  const v = readConf(text, key);
  return v === undefined ? undefined : v === 'y';
}

/** 既存行があれば値だけ置換、無ければ末尾に追記。値が同じなら何もしない */
export function setConf(text: string, key: string, value: string): string {
  const re = new RegExp(`^(\\s*${key}\\s*=\\s*)(.*?)(\\s*)$`, 'm');
  const m = re.exec(text);
  if (m) {
    if (m[2] === value) return text;
    return text.slice(0, m.index) + m[1] + value + m[3] + text.slice(m.index + m[0].length);
  }
  const sep = text === '' || text.endsWith('\n') ? '' : '\n';
  return `${text}${sep}${key}=${value}`;
}
