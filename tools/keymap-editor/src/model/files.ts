/** エディタが読み書きする設定ファイル（リポジトリルートからの相対パス） */
export const CONFIG_FILES = {
  keymap: 'config/KobitoKey.keymap',
  leftOverlay: 'config/boards/shields/KobitoKey/KobitoKey_left.overlay',
  rightOverlay: 'config/boards/shields/KobitoKey/KobitoKey_right.overlay',
  leftConf: 'config/boards/shields/KobitoKey/KobitoKey_left.conf',
} as const;

export type ConfigFileKey = keyof typeof CONFIG_FILES;
export type ConfigFiles = Record<ConfigFileKey, string>;
