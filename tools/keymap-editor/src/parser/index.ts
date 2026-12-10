import { parseKeymap, generateKeymap } from './keymap';
import { readDevice, patchDevice } from './overlay';
import type { ConfigFiles, ConfigFileKey } from '../model/files';
import type { KeyboardModel } from '../model/types';

const toLF = (s: string) => s.replace(/\r\n/g, '\n');
const eolOf = (s: string) => (s.includes('\r\n') ? '\r\n' : '\n');
const withEol = (s: string, eol: string) => (eol === '\r\n' ? s.replace(/\n/g, '\r\n') : s);

export function loadModel(files: ConfigFiles): KeyboardModel {
  return {
    keymap: parseKeymap(toLF(files.keymap)),
    device: readDevice({
      leftOverlay: toLF(files.leftOverlay),
      rightOverlay: toLF(files.rightOverlay),
      leftConf: toLF(files.leftConf),
    }),
  };
}

/** モデルからファイル内容を生成。元ファイルの改行コードを維持し、意味的に変化がなければ原文を返す */
export function generateFiles(model: KeyboardModel, files: ConfigFiles): ConfigFiles {
  const lf = {
    keymap: toLF(files.keymap),
    leftOverlay: toLF(files.leftOverlay),
    rightOverlay: toLF(files.rightOverlay),
    leftConf: toLF(files.leftConf),
  };
  const sameKeymap = JSON.stringify(parseKeymap(lf.keymap)) === JSON.stringify(model.keymap);
  const keymap = sameKeymap ? lf.keymap : generateKeymap(model.keymap);
  const dev = patchDevice(lf, model.device);
  const out: ConfigFiles = { keymap, ...dev };
  for (const k of Object.keys(out) as ConfigFileKey[]) {
    out[k] = out[k] === lf[k] ? files[k] : withEol(out[k], eolOf(files[k]));
  }
  return out;
}

export function changedFiles(model: KeyboardModel, files: ConfigFiles): ConfigFileKey[] {
  const gen = generateFiles(model, files);
  return (Object.keys(gen) as ConfigFileKey[]).filter((k) => gen[k] !== files[k]);
}
