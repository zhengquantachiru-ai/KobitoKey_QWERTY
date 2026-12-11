/**
 * 「キーボードで試す」の状態。接続中はエディタの編集を監視し、変わったキーだけをキーボードへ送る。
 * キーボード側には保存しない（RAM 上だけ）ので、抜く・リセット・スリープで元に戻る。
 */
import { create } from 'zustand';
import { useEditor } from '../state/store';
import type { KeyboardModel } from '../model/types';
import { behaviorIdMap, type DeviceBehavior } from './encode';
import { planSync, type DeviceKeymap, type SyncProblem } from './sync';
import { connectSerial, type StudioRpc } from './rpc';

export type LiveStatus = 'off' | 'connecting' | 'live';

interface LiveState {
  status: LiveStatus;
  deviceName: string;
  /** 送れなかったキー */
  problems: SyncProblem[];
  /** 直近の同期で送ったキーの数 */
  lastSent: number;
  busy: boolean;
  connect: () => Promise<void>;
  /** キーボードを書き込み済みの配列に戻して切断 */
  revertAndDisconnect: () => Promise<void>;
  /** 送った変更はキーボードに残したまま切断（抜く・リセットで元に戻る） */
  disconnect: () => Promise<void>;
}

const DEBOUNCE_MS = 150;

let rpc: StudioRpc | null = null;
let device: DeviceKeymap | null = null;
let behaviors: DeviceBehavior[] = [];
let unsubscribe: (() => void) | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;

const notify = (msg: string) => useEditor.getState().notify(msg);

function teardown() {
  unsubscribe?.();
  unsubscribe = null;
  if (timer) clearTimeout(timer);
  timer = null;
  rpc = null;
  device = null;
  behaviors = [];
}

async function syncOnce(model: KeyboardModel) {
  if (!rpc || !device) return;
  const ctx = { behaviorIds: behaviorIdMap(behaviors, model), layerIds: device.layers.map((l) => l.id) };
  const plan = planSync(model, device, ctx);
  const problems = [...plan.problems];
  useLive.setState({ busy: plan.changes.length > 0 });
  let sent = 0;
  for (const c of plan.changes) {
    const err = await rpc.setLayerBinding(c.layerId, c.pos, c.binding);
    if (!rpc || !device) return; // 途中で切断された
    if (err) problems.push({ layer: c.layerIndex, pos: c.pos, text: '', reason: err });
    else {
      device.layers[c.layerIndex].bindings[c.pos] = c.binding;
      sent++;
    }
  }
  useLive.setState({ problems, lastSent: sent, busy: false });
}

/** 編集のたびに呼ぶ。送信中に編集されたら、終わってから最新の状態でもう一度送る */
function sync(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    try {
      do {
        again = false;
        const model = useEditor.getState().model;
        if (model) await syncOnce(model);
      } while (again && rpc);
    } catch (e) {
      // 切断時は rpc.onClosed 側で通知する
      if (rpc) notify(`キーボードへの送信に失敗しました: ${e instanceof Error ? e.message : e}`);
    } finally {
      running = null;
    }
  })();
  return running;
}

export const useLive = create<LiveState>((set, get) => ({
  status: 'off',
  deviceName: '',
  problems: [],
  lastSent: 0,
  busy: false,

  connect: async () => {
    if (get().status !== 'off') return;
    set({ status: 'connecting', problems: [], lastSent: 0 });
    try {
      const r = await connectSerial();
      rpc = r;
      r.onClosed((reason) => {
        teardown();
        set({ status: 'off', busy: false });
        notify(`キーボードとの接続が切れました: ${reason}`);
      });
      device = await r.getKeymap();
      behaviors = await r.listBehaviors();
      set({ status: 'live', deviceName: r.deviceName });
      unsubscribe = useEditor.subscribe((s, prev) => {
        if (s.model === prev.model) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void sync(), DEBOUNCE_MS);
      });
      await sync();
      const { problems, lastSent } = get();
      notify(
        `${r.deviceName} につなぎました。${lastSent ? `${lastSent} キーを送りました。` : ''}以降の編集はすぐキーボードに反映されます` +
          (problems.length ? `（送れないキーが ${problems.length} 件あります）` : ''),
      );
    } catch (e) {
      const r = rpc;
      teardown();
      await r?.close();
      set({ status: 'off', busy: false });
      notify(`キーボードにつなげませんでした: ${e instanceof Error ? e.message : e}`);
    }
  },

  revertAndDisconnect: async () => {
    const r = rpc;
    if (!r) return;
    try {
      await running;
      await r.discardChanges();
      notify('キーボードを書き込み済みの配列に戻しました');
    } catch (e) {
      notify(`元に戻せませんでした（キーボードのリセットでも戻ります）: ${e instanceof Error ? e.message : e}`);
    }
    teardown();
    await r.close();
    set({ status: 'off', problems: [], busy: false });
  },

  disconnect: async () => {
    const r = rpc;
    if (!r) return;
    await running;
    teardown();
    await r.close();
    set({ status: 'off', problems: [], busy: false });
    notify('接続を切りました。キーボードは試した配列のままです（抜く・リセットで元に戻ります）');
  },
}));
