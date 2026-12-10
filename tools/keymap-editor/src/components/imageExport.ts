import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { KeyboardSvg } from './KeyboardSvg';
import { layerName } from '../model/behaviors';
import type { LabelMode } from '../model/keycodes';
import type { KeyboardModel } from '../model/types';

const SCALE = 2;

function svgFor(model: KeyboardModel, layer: number, mode: LabelMode) {
  return renderToStaticMarkup(
    createElement(KeyboardSvg, {
      model,
      layer,
      labelMode: mode,
      showCombos: layer === 0,
      showTrackballs: false,
      title: `Layer ${layer}  ${layerName(model, layer)}`,
    }),
  );
}

function loadImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
}

async function toPng(svgs: string[]): Promise<Blob> {
  const imgs = await Promise.all(svgs.map(loadImage));
  const gap = 16;
  const w = Math.max(...imgs.map((i) => i.width));
  const h = imgs.reduce((s, i) => s + i.height, 0) + gap * (imgs.length - 1);
  const canvas = document.createElement('canvas');
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let y = 0;
  for (const img of imgs) {
    ctx.drawImage(img, 0, y * SCALE, img.width * SCALE, img.height * SCALE);
    y += img.height + gap;
  }
  return new Promise((resolve) => canvas.toBlob((b) => resolve(b!), 'image/png'));
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function exportLayerPng(model: KeyboardModel, layer: number, mode: LabelMode) {
  const name = layerName(model, layer).replace(/[^\w-]+/g, '_');
  download(await toPng([svgFor(model, layer, mode)]), `kobitokey-layer${layer}-${name}.png`);
}

export async function exportAllLayersPng(model: KeyboardModel, mode: LabelMode) {
  const svgs = model.keymap.layers.map((_, i) => svgFor(model, i, mode));
  download(await toPng(svgs), 'kobitokey-all-layers.png');
}

export function downloadJson(data: unknown, name: string) {
  download(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), name);
}
