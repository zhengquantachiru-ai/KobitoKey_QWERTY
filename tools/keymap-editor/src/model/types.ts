/** 1キー分の割り当て。例: `&lt 2 SPACE` → { behavior: 'lt', params: ['2', 'SPACE'] } */
export interface Binding {
  behavior: string;
  params: string[];
}

export const KEY_COUNT = 40;

export interface Layer {
  node: string;
  label: string;
  /** 既存ファイルで使われていたプロパティ名（label / display-name）。新規レイヤーは display-name */
  labelProp: 'label' | 'display-name';
  bindings: Binding[];
}

export interface Combo {
  node: string;
  keyPositions: number[];
  binding: Binding;
  timeoutMs?: number;
  layers?: number[];
  requirePriorIdleMs?: number;
  /** 解釈しないプロパティ（原文の行） */
  extraProps: string[];
}

export interface Macro {
  /** DT ラベル兼ノード名。キーマップでは &name で参照 */
  name: string;
  displayName?: string;
  waitMs?: number;
  tapMs?: number;
  bindings: Binding[];
  extraProps: string[];
}

export type HoldTapFlavor = 'hold-preferred' | 'balanced' | 'tap-preferred' | 'tap-unless-interrupted';

export interface HoldTapOverride {
  flavor?: HoldTapFlavor;
  tappingTermMs?: number;
  quickTapMs?: number;
  requirePriorIdleMs?: number;
  extraProps: string[];
}

export interface KeymapModel {
  /** #include などのプリプロセッサ行 */
  header: string[];
  holdTaps: { lt: HoldTapOverride | null; mt: HoldTapOverride | null };
  /** &lt / &mt 以外の &xxx { } 上書き（原文） */
  rawOverrides: string[];
  /** ルート直下の未対応ノード（原文） */
  rawRootChildren: string[];
  /** macros ノード内の未対応子ノード（原文） */
  rawMacros: string[];
  macros: Macro[];
  combos: Combo[];
  layers: Layer[];
}

export interface DeviceModel {
  autoMouse: {
    /** zip_temp_layer が overlay に定義されているか（無ければ ON にできない） */
    available: boolean;
    enabled: boolean;
    layer: number;
    timeoutMs: number;
    requirePriorIdleMs: number;
    excludedPositions: number[];
  };
  tbRight: { cpi: number; rotation: number; invertX: boolean; invertY: boolean };
  tbLeft: {
    cpi: number;
    rotation: number;
    scaleX: [number, number];
    scaleY: [number, number];
    invertX: boolean;
    invertY: boolean;
  };
  rgb: {
    showLayerColors: boolean;
    /** index = レイヤー番号, 値 = 0..7 の色番号 */
    layerColors: number[];
    batteryHigh: number;
    batteryLow: number;
    batteryCritical: number;
  };
}

export interface KeyboardModel {
  keymap: KeymapModel;
  device: DeviceModel;
}

export const trans = (): Binding => ({ behavior: 'trans', params: [] });
export const none = (): Binding => ({ behavior: 'none', params: [] });
export const kp = (code: string): Binding => ({ behavior: 'kp', params: [code] });

export function bindingToString(b: Binding): string {
  return ['&' + b.behavior, ...b.params].join(' ');
}

export function sameBinding(a: Binding, b: Binding) {
  return bindingToString(a) === bindingToString(b);
}
