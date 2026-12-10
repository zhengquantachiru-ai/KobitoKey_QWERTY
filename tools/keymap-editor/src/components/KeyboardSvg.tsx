import type { DragEvent } from 'react';
import { KEY_POSITIONS, LAYOUT_WIDTH, TRACKBALLS } from '../model/layout';
import { describeBinding, type BindingKind } from '../model/behaviors';
import type { LabelMode } from '../model/keycodes';
import type { KeyboardModel } from '../model/types';

export const U = 64;
const GAP = 5;
const PAD = 14;

const KIND_FILL: Record<BindingKind, string> = {
  key: '#ffffff',
  hold: '#eaf2ff',
  layer: '#fff2dc',
  trans: '#f3f4f6',
  none: '#f3f4f6',
  mouse: '#e6f7ec',
  bt: '#efe9ff',
  system: '#ffecee',
  macro: '#e3f8f8',
  raw: '#fffbe6',
};

export interface KeyboardSvgProps {
  model: KeyboardModel;
  layer: number;
  labelMode: LabelMode;
  selected?: number | null;
  /** 選択モード（コンボ・維持キー編集）で選ばれているキー */
  picked?: ReadonlySet<number>;
  /** キーテスター: 押下中 / 押下済み */
  pressed?: ReadonlySet<number>;
  tested?: ReadonlySet<number>;
  showCombos?: boolean;
  showTrackballs?: boolean;
  title?: string;
  onKeyClick?: (pos: number, e: React.MouseEvent) => void;
  onKeyDrop?: (pos: number, e: DragEvent) => void;
  onTrackballClick?: (side: 'left' | 'right') => void;
  scale?: number;
  /** 親要素の幅いっぱいに拡大して描画する */
  fluid?: boolean;
}

function fontSize(text: string, base: number, min = 0) {
  return Math.max(min, rawFontSize(text, base));
}

function rawFontSize(text: string, base: number) {
  const len = [...text].reduce((n, ch) => n + (ch.charCodeAt(0) > 0xff ? 2 : 1), 0);
  if (len <= 3) return base;
  if (len <= 5) return base * 0.8;
  if (len <= 8) return base * 0.62;
  if (len <= 11) return base * 0.5;
  return base * 0.42;
}

export function KeyboardSvg(p: KeyboardSvgProps) {
  const { model, layer, labelMode } = p;
  const bindings = model.keymap.layers[layer]?.bindings ?? [];
  const titleH = p.title ? 34 : 0;
  const ballsH = p.showTrackballs ? U * 1.75 : 0;
  const width = LAYOUT_WIDTH * U + PAD * 2;
  const height = 4 * U + PAD * 2 + titleH + ballsH;
  const kx = (x: number) => PAD + x * U;
  const ky = (y: number) => PAD + titleH + y * U;
  const center = (pos: number) => ({ x: kx(KEY_POSITIONS[pos].x) + U / 2, y: ky(KEY_POSITIONS[pos].y) + U / 2 });

  const combos = p.showCombos ? model.keymap.combos.filter((c) => !c.layers?.length || c.layers.includes(layer)) : [];
  const am = model.device.autoMouse;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${width} ${height}`}
      width={p.fluid ? '100%' : width * (p.scale ?? 1)}
      height={p.fluid ? undefined : height * (p.scale ?? 1)}
      style={{ fontFamily: '"Segoe UI", "Yu Gothic UI", Meiryo, sans-serif', userSelect: 'none', maxWidth: p.fluid ? width * 1.35 : '100%', display: 'block' }}
    >
      <rect x={0} y={0} width={width} height={height} rx={14} fill="#e9ecf1" />
      {p.title && (
        <text x={PAD + 4} y={PAD + 18} fontSize={18} fontWeight={700} fill="#1f2937">
          {p.title}
        </text>
      )}
      {KEY_POSITIONS.map((kp) => {
        const b = bindings[kp.index];
        if (!b) return null;
        const v = describeBinding(b, model, labelMode);
        const x = kx(kp.x) + GAP / 2;
        const y = ky(kp.y) + GAP / 2;
        const w = U - GAP;
        const isSel = p.selected === kp.index;
        const isPicked = p.picked?.has(kp.index);
        const isPressed = p.pressed?.has(kp.index);
        const isTested = p.tested?.has(kp.index);
        let fill = KIND_FILL[v.kind];
        if (isTested) fill = '#d1fae5';
        if (isPicked) fill = '#c7dcff';
        if (isPressed) fill = '#34d399';
        const stroke = isSel ? '#2563eb' : isPicked ? '#3b82f6' : '#b8bfca';
        const fg = v.kind === 'trans' || v.kind === 'none' ? '#9ca3af' : '#111827';
        const mainSize = fontSize(v.main, 19, 9);
        return (
          <g
            key={kp.index}
            data-pos={kp.index}
            style={{ cursor: p.onKeyClick ? 'pointer' : 'default' }}
            onClick={(e) => p.onKeyClick?.(kp.index, e)}
            onDragOver={p.onKeyDrop ? (e) => e.preventDefault() : undefined}
            onDrop={p.onKeyDrop ? (e) => p.onKeyDrop!(kp.index, e) : undefined}
          >
            <rect x={x} y={y + 2} width={w} height={w} rx={8} fill="#c5cbd5" />
            <rect x={x} y={y} width={w} height={w} rx={8} fill={fill} stroke={stroke} strokeWidth={isSel ? 3 : 1} />
            <text x={x + 4} y={y + 11} fontSize={8} fill="#9aa3af">
              {kp.index}
            </text>
            {p.layer === am.layer && am.enabled && am.excludedPositions.includes(kp.index) && (
              <circle cx={x + w - 7} cy={y + 7} r={3} fill="#10b981">
                <title>オートマウス維持キー</title>
              </circle>
            )}
            <text
              x={x + w / 2}
              y={v.sub ? y + w / 2 - 1 : y + w / 2 + mainSize * 0.35}
              fontSize={mainSize}
              fontWeight={600}
              textAnchor="middle"
              fill={fg}
            >
              {v.main}
            </text>
            {v.sub && (
              <text x={x + w / 2} y={y + w - 9} fontSize={fontSize(v.sub, 11, 8.5)} textAnchor="middle" fill="#4b5563">
                {v.sub}
              </text>
            )}
            <title>{['&' + b.behavior, ...b.params].join(' ')}</title>
          </g>
        );
      })}
      {combos.map((c) => {
        const pts = c.keyPositions.filter((pos) => pos >= 0 && pos < 40).map(center);
        if (!pts.length) return null;
        const cx = pts.reduce((s, q) => s + q.x, 0) / pts.length;
        const cy = pts.reduce((s, q) => s + q.y, 0) / pts.length + (pts.every((q) => q.y === pts[0].y) ? U / 2 : 0);
        const label = describeBinding(c.binding, model, labelMode).main;
        const w = Math.max(30, [...label].length * 9 + 12);
        return (
          <g key={c.node} pointerEvents="none">
            {pts.map((q, i) => (
              <line key={i} x1={cx} y1={cy} x2={q.x} y2={q.y + U / 2 - 10} stroke="#8b5cf6" strokeWidth={1.5} strokeDasharray="3 2" opacity={0.8} />
            ))}
            <rect x={cx - w / 2} y={cy - 10} width={w} height={20} rx={10} fill="#8b5cf6" />
            <text x={cx} y={cy + 4} fontSize={11} fontWeight={600} fill="#fff" textAnchor="middle">
              {label}
            </text>
          </g>
        );
      })}
      {p.showTrackballs &&
        (['left', 'right'] as const).map((side) => {
          const tb = TRACKBALLS[side];
          const cx = PAD + tb.x * U;
          const cy = PAD + titleH + tb.y * U;
          const r = tb.r * U;
          const d = model.device;
          const label =
            side === 'left'
              ? `スクロール / CPI ${d.tbLeft.cpi}`
              : `カーソル / CPI ${d.tbRight.cpi}${d.autoMouse.enabled ? ` / AML ${d.autoMouse.layer}` : ''}`;
          return (
            <g key={side} style={{ cursor: p.onTrackballClick ? 'pointer' : 'default' }} onClick={() => p.onTrackballClick?.(side)}>
              <circle cx={cx} cy={cy} r={r} fill="url(#ball)" stroke="#9ca3af" />
              <text x={cx} y={cy + r + 17} fontSize={12} fill="#374151" textAnchor="middle">
                {side === 'left' ? '左ボール' : '右ボール'}: {label}
              </text>
            </g>
          );
        })}
      <defs>
        <radialGradient id="ball" cx="35%" cy="35%" r="70%">
          <stop offset="0%" stopColor="#fca5a5" />
          <stop offset="100%" stopColor="#b91c1c" />
        </radialGradient>
      </defs>
    </svg>
  );
}
