/** エディタのキーマップと、キーボードが今持っているキーマップの差分を求める */
import { bindingToString, type KeyboardModel } from '../model/types';
import { encodeBinding, sameDeviceBinding, type DeviceBinding, type EncodeContext } from './encode';

export interface DeviceLayer {
  id: number;
  name: string;
  bindings: DeviceBinding[];
}

export interface DeviceKeymap {
  layers: DeviceLayer[];
}

export interface SyncChange {
  layerIndex: number;
  layerId: number;
  pos: number;
  binding: DeviceBinding;
}

export interface SyncProblem {
  layer: number;
  pos?: number;
  text: string;
  reason: string;
}

export interface SyncPlan {
  changes: SyncChange[];
  problems: SyncProblem[];
}

export function planSync(model: KeyboardModel, device: DeviceKeymap, ctx: EncodeContext): SyncPlan {
  const changes: SyncChange[] = [];
  const problems: SyncProblem[] = [];
  model.keymap.layers.forEach((layer, li) => {
    const dl = device.layers[li];
    if (!dl) {
      problems.push({ layer: li, text: layer.label || layer.node, reason: 'キーボードにないレイヤーです（書き込みが必要）' });
      return;
    }
    layer.bindings.forEach((b, pos) => {
      const current = dl.bindings[pos];
      if (!current) return;
      const enc = encodeBinding(b, ctx);
      if (!enc.ok) {
        problems.push({ layer: li, pos, text: bindingToString(b), reason: enc.reason });
        return;
      }
      if (!sameDeviceBinding(enc.value, current)) changes.push({ layerIndex: li, layerId: dl.id, pos, binding: enc.value });
    });
  });
  return { changes, problems };
}
