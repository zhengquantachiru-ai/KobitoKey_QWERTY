import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { CONFIG_FILES, type ConfigFiles, type ConfigFileKey } from '../src/model/files';
import { loadModel } from '../src/parser';
import { KEYS } from '../src/model/keycodes';
import { availability, isKeycodeAvailable, isUnassigned } from '../src/model/usage';

const read = (root: string) => {
  const out = {} as ConfigFiles;
  for (const k of Object.keys(CONFIG_FILES) as ConfigFileKey[]) out[k] = fs.readFileSync(path.join(root, CONFIG_FILES[k]), 'utf8');
  return out;
};
const model = loadModel(read(path.resolve(__dirname, 'fixtures')));

describe('未割り当てのキー', () => {
  it('割り当て済みのキー・Shift で出せる記号は打てる扱い', () => {
    const a = availability(model, 'jis');
    expect(isKeycodeAvailable('Q', a.codes)).toBe(true);
    expect(isKeycodeAvailable('EXCL', a.codes)).toBe(true); // LS(N1)。N1 が NUMBER レイヤーにある
    expect(isUnassigned('Q', a, 'jis')).toBe(false);
  });

  it('外したキーは未割り当てになる。コンボで出せれば割り当て済み', () => {
    const m = structuredClone(model);
    m.keymap.layers[0].bindings[0] = { behavior: 'none', params: [] }; // Q
    expect(isUnassigned('Q', availability(m, 'jis'), 'jis')).toBe(true);
    m.keymap.combos[0].binding = { behavior: 'kp', params: ['Q'] };
    expect(isUnassigned('Q', availability(m, 'jis'), 'jis')).toBe(false);
  });

  it('&mt の修飾キー・&lt のタップ側も数える', () => {
    const m = structuredClone(model);
    m.keymap.layers[0].bindings[1] = { behavior: 'mt', params: ['RCTRL', 'W'] };
    const a = availability(m, 'jis');
    expect(isUnassigned('RCTRL', a, 'jis')).toBe(false);
    expect(isUnassigned('W', a, 'jis')).toBe(false);
  });

  it('F13 やメディアキーは色分けの対象外', () => {
    expect(isUnassigned('F13', availability(model, 'jis'), 'jis')).toBe(false);
  });

  it('テンキーの数字で同じ文字を打てれば、数字キーは割り当て済み扱い', () => {
    const m = structuredClone(model);
    m.keymap.layers.forEach((l) => (l.bindings = l.bindings.map((b) => (b.behavior === 'kp' && b.params[0] === 'N1' ? { behavior: 'kp', params: ['KP_N1'] } : b))));
    const a = availability(m, 'jis');
    expect(isKeycodeAvailable('N1', a.codes)).toBe(false);
    expect(isUnassigned('N1', a, 'jis')).toBe(false);
    expect(isUnassigned('EXCL', a, 'jis')).toBe(true); // ! は Shift+1（数字キー）でしか出ない
  });

  it('（参考）手元の config/ で未割り当てのキー', () => {
    const live = loadModel(read(path.resolve(__dirname, '../../..')));
    const a = availability(live, 'jis');
    console.log('未割り当て:', KEYS.filter((k) => isUnassigned(k.code, a, 'jis')).map((k) => `${k.code}(${k.cat})`).join(' '));
  });
});
