import { useEffect, useRef, useState, type MouseEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { PaletteItem } from './palette';

/**
 * これ未満の移動はクリックとして扱う（px）。
 * トラックボールでクリックすると押下中にカーソルが数 px 揺れるため、ブラウザ標準の
 * ドラッグ＆ドロップ（数 px でドラッグ開始）ではクリックが失われていた。
 */
export const DRAG_THRESHOLD = 14;

export interface DragView {
  item: PaletteItem;
  x: number;
  y: number;
  /** ポインター下のキー位置（キー上でなければ null） */
  target: number | null;
}

interface DragStart {
  item: PaletteItem;
  x: number;
  y: number;
  pointerId: number;
  active: boolean;
  target: number | null;
}

function keyAt(x: number, y: number): number | null {
  const g = document.elementFromPoint(x, y)?.closest('g[data-pos]');
  return g ? Number(g.getAttribute('data-pos')) : null;
}

/** パレット項目のクリック / ドラッグ＆ドロップをポインターイベントで判定する */
export function usePaletteDrag(onPick: (item: PaletteItem) => void, onDrop: (pos: number, item: PaletteItem) => void) {
  const start = useRef<DragStart | null>(null);
  const handlers = useRef({ onPick, onDrop });
  handlers.current = { onPick, onDrop };
  const [view, setView] = useState<DragView | null>(null);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.pointerId) return;
      if (!s.active && Math.hypot(e.clientX - s.x, e.clientY - s.y) < DRAG_THRESHOLD) return;
      s.active = true;
      s.target = keyAt(e.clientX, e.clientY);
      setView({ item: s.item, x: e.clientX, y: e.clientY, target: s.target });
    };
    const up = (e: PointerEvent) => {
      const s = start.current;
      if (!s || e.pointerId !== s.pointerId) return;
      start.current = null;
      setView(null);
      if (!s.active) handlers.current.onPick(s.item);
      else if (s.target !== null) handlers.current.onDrop(s.target, s.item);
    };
    const cancel = () => {
      start.current = null;
      setView(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle('palette-dragging', !!view);
  }, [view]);

  const bind = (item: PaletteItem) => ({
    onPointerDown: (e: ReactPointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault(); // テキスト選択を防ぐ
      start.current = { item, x: e.clientX, y: e.clientY, pointerId: e.pointerId, active: false, target: null };
    },
    // Enter / Space でのボタン操作（detail === 0）だけをここで拾う。マウスは pointerup で判定済み
    onClick: (e: MouseEvent) => {
      if (e.detail === 0) handlers.current.onPick(item);
    },
  });

  return { bind, view };
}
