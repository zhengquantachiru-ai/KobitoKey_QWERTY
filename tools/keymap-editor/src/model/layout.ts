/** 物理配置（config/KobitoKey.json と同じ座標、単位 = 1キー幅） */
const X_ROW = [0, 1, 2, 3, 4, 6.5, 7.5, 8.5, 9.5, 10.5];
const X_THUMB = [0, 1, 2.5, 3.5, 4.5, 6, 7, 8, 9.5, 10.5];

export interface KeyPos {
  index: number;
  row: number;
  col: number;
  x: number;
  y: number;
}

export const KEY_POSITIONS: KeyPos[] = Array.from({ length: 40 }, (_, index) => {
  const row = Math.floor(index / 10);
  const col = index % 10;
  return { index, row, col, x: row === 3 ? X_THUMB[col] : X_ROW[col], y: row };
});

export const LAYOUT_WIDTH = 11.5;
export const LAYOUT_HEIGHT = 4;

/** トラックボールの描画位置（キーボード下側、各手の親指寄り） */
export const TRACKBALLS = {
  left: { x: 3.2, y: 4.6, r: 0.5 },
  right: { x: 8.3, y: 4.6, r: 0.5 },
};

export const isLeftHand = (index: number) => index % 10 < 5;
