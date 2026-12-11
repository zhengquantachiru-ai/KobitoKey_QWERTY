/**
 * ZMK Studio との通信（USB シリアル）。
 * キーボード側の変更は RAM 上だけで行い、saveChanges は呼ばない。
 * そのため抜く・リセット・スリープで、書き込み済みファームの配列に戻る。
 */
import { call_rpc, create_rpc_connection, MetaError, type RpcConnection } from '@zmkfirmware/zmk-studio-ts-client';
import type { RpcTransport } from '@zmkfirmware/zmk-studio-ts-client/transport/index';
import type { DeviceBehavior, DeviceBinding } from './encode';
import type { DeviceKeymap } from './sync';

export interface StudioRpc {
  deviceName: string;
  getKeymap(): Promise<DeviceKeymap>;
  listBehaviors(): Promise<DeviceBehavior[]>;
  /** 成功なら null、失敗なら理由 */
  setLayerBinding(layerId: number, pos: number, binding: DeviceBinding): Promise<string | null>;
  discardChanges(): Promise<void>;
  close(): Promise<void>;
  /** USB が抜けた等で切れたときに呼ばれる */
  onClosed(cb: (reason: string) => void): void;
}

/** E2E テストが偽の接続を差し込むための口（通常は undefined） */
declare global {
  interface Window {
    __keymapEditorStudioMock?: () => Promise<StudioRpc>;
  }
}

// Web Serial の最小限の型（TypeScript の DOM 型にはまだ入っていない）
interface SerialPortLike {
  open(o: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
}
interface SerialLike {
  getPorts(): Promise<SerialPortLike[]>;
  requestPort(o?: { filters?: { usbVendorId?: number }[] }): Promise<SerialPortLike>;
  addEventListener(type: 'disconnect', cb: (e: Event) => void): void;
  removeEventListener(type: 'disconnect', cb: (e: Event) => void): void;
}

/** ZMK の既定の USB ベンダー ID */
const ZMK_USB_VID = 0x1d50;
const TIMEOUT_MS = 5000;

export const hasWebSerial = () => typeof window !== 'undefined' && (!!window.__keymapEditorStudioMock || 'serial' in navigator);

const SET_BINDING_ERRORS: Record<number, string> = {
  1: 'キー位置またはレイヤーが不正です',
  2: 'このビヘイビアは使えません',
  3: '引数が不正です',
};

function withTimeout<T>(p: Promise<T>, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`${what}: キーボードから応答がありません`)), TIMEOUT_MS);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

function describeError(e: unknown): string {
  if (e instanceof MetaError) {
    return e.condition === 1 ? 'キーボードがロックされています。&studio_unlock のキーを押してから、もう一度接続してください' : `キーボードがエラーを返しました（${e.condition}）`;
  }
  if (e instanceof DOMException && e.name === 'NetworkError')
    return 'シリアルポートを開けませんでした。ZMK Studio（zmk.studio）など、他のアプリでつないでいたら閉じてください';
  if (e instanceof DOMException && e.name === 'NotFoundError') return 'キーボードが選ばれませんでした';
  return e instanceof Error ? e.message : String(e);
}

export async function connectSerial(): Promise<StudioRpc> {
  if (window.__keymapEditorStudioMock) return window.__keymapEditorStudioMock();
  if (!hasWebSerial()) throw new Error('このブラウザは USB シリアルに対応していません（Edge か Chrome を使ってください）');
  const serial = (navigator as unknown as { serial: SerialLike }).serial;

  try {
    const granted = (await serial.getPorts()).filter((p) => p.getInfo().usbVendorId === ZMK_USB_VID);
    const port = granted[0] ?? (await serial.requestPort({ filters: [{ usbVendorId: ZMK_USB_VID }] }));
    await port.open({ baudRate: 12500 });

    const abortController = new AbortController();
    let closedCb: ((reason: string) => void) | null = null;
    let closed = false;
    const shutdown = async (reason: string | null) => {
      if (closed) return;
      closed = true;
      serial.removeEventListener('disconnect', onDisconnect);
      abortController.abort();
      await port.writable?.close().catch(() => undefined);
      await port.readable?.cancel().catch(() => undefined);
      await port.close().catch(() => undefined);
      if (reason) closedCb?.(reason);
    };
    const onDisconnect = (e: Event) => {
      if ((e.target as unknown) === port) void shutdown('キーボードの USB が外れました');
    };
    serial.addEventListener('disconnect', onDisconnect);

    const transport: RpcTransport = {
      label: 'USB',
      abortController,
      readable: port.readable!,
      writable: port.writable!,
    };
    const conn: RpcConnection = create_rpc_connection(transport, { signal: abortController.signal });
    const rpc = async (req: Parameters<typeof call_rpc>[1], what: string) => {
      try {
        return await withTimeout(call_rpc(conn, req), what);
      } catch (e) {
        const msg = describeError(e);
        void shutdown(msg);
        throw new Error(msg);
      }
    };

    const info = await rpc({ core: { getDeviceInfo: true } }, '接続確認');
    return {
      deviceName: info.core?.getDeviceInfo?.name ?? 'keyboard',
      async getKeymap() {
        const r = await rpc({ keymap: { getKeymap: true } }, 'キーマップ取得');
        const km = r.keymap?.getKeymap;
        if (!km) throw new Error('キーマップを取得できませんでした');
        return { layers: km.layers.map((l) => ({ id: l.id, name: l.name, bindings: l.bindings.map((b) => ({ ...b })) })) };
      },
      async listBehaviors() {
        const r = await rpc({ behaviors: { listAllBehaviors: true } }, 'ビヘイビア一覧');
        const out: DeviceBehavior[] = [];
        for (const id of r.behaviors?.listAllBehaviors?.behaviors ?? []) {
          const d = await rpc({ behaviors: { getBehaviorDetails: { behaviorId: id } } }, 'ビヘイビア詳細');
          out.push({ id, displayName: d.behaviors?.getBehaviorDetails?.displayName ?? '' });
        }
        return out;
      },
      async setLayerBinding(layerId, keyPosition, binding) {
        const r = await rpc({ keymap: { setLayerBinding: { layerId, keyPosition, binding } } }, 'キー割り当て');
        const code = r.keymap?.setLayerBinding ?? 0;
        return code === 0 ? null : (SET_BINDING_ERRORS[code] ?? `エラー ${code}`);
      },
      async discardChanges() {
        await rpc({ keymap: { discardChanges: true } }, '元に戻す');
      },
      close: () => shutdown(null),
      onClosed(cb) {
        closedCb = cb;
      },
    };
  } catch (e) {
    throw new Error(describeError(e));
  }
}
