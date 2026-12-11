/**
 * 「キーボードに書き込む」: config/ の変更を commit・push → GitHub Actions のビルドを待つ →
 * .uf2 をダウンロード → XIAO の USB ドライブ（リセット2回押しで出る）にコピー、までを行う。
 *
 * - commit するのは config/ の4ファイル（src/model/files.ts）だけ。他のファイルは巻き込まない
 * - push 先は origin だけ。main/master ブランチ、upstream（元の作者のリポジトリ）を指す origin では中止する
 * - 外部コマンドは execFile（シェルを通さない）
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { CONFIG_FILES } from '../src/model/files.ts';

export type Half = 'left' | 'right';
export type Phase = 'idle' | 'preparing' | 'pushing' | 'building' | 'downloading' | 'ready' | 'done' | 'error';

export interface FlashState {
  phase: Phase;
  message: string;
  branch?: string;
  repo?: string;
  sha?: string;
  committed?: boolean;
  pushed?: boolean;
  runUrl?: string;
  buildStartedAt?: number;
  /** 書き込みが必要な側 */
  halves: Half[];
  uf2: Partial<Record<Half, string>>;
  flashed: Half[];
  /** USB ドライブ待ち・コピー中の側 */
  copying: Half | null;
  copyError?: string;
  error?: string;
  /** エラーになったときの段階 */
  failedPhase?: Phase;
}

export interface Pending {
  /** commit されていない config の変更 */
  files: string[];
  /** push されていないコミット数 */
  unpushed: number;
  branch: string;
}

export interface Runner {
  git(args: string[]): Promise<string>;
  gh(args: string[]): Promise<string>;
  /** UF2 ドライブの候補（Windows なら D:\ 〜 Z:\） */
  driveRoots(): string[];
  pollMs: number;
  firmwareDir: string;
  /** 新しい書き込みを始めるとき（模擬モードの状態を戻す） */
  reset?(): void;
}

export const COMMIT_MESSAGE = 'Update keymap from editor';
const UPSTREAM_OWNER = 'juichi50iii';
const RUN_APPEAR_TIMEOUT = 3 * 60_000;
const BUILD_TIMEOUT = 20 * 60_000;
const DRIVE_TIMEOUT = 3 * 60_000;

// ---- 純関数（単体テスト対象） ----

/** origin の URL → "owner/repo" */
export function parseGithubRepo(url: string): string | null {
  const m = /github\.com[/:]([^/\s]+)\/([^/\s]+?)(?:\.git)?\/?$/.exec(url.trim());
  return m ? `${m[1]}/${m[2]}` : null;
}

export interface RunInfo {
  id: number;
  status: string;
  conclusion: string;
  url: string;
}

/** `gh run list --json databaseId,status,conclusion,url` の出力から最新の実行を取り出す */
export function pickRun(json: string): RunInfo | null {
  const runs = JSON.parse(json || '[]') as { databaseId: number; status: string; conclusion: string; url: string }[];
  const r = runs[0];
  return r ? { id: r.databaseId, status: r.status, conclusion: r.conclusion, url: r.url } : null;
}

/** 変わったファイルから、書き込みが必要な側を決める（右 overlay が変われば右も） */
export function halvesFor(changed: readonly string[]): Half[] {
  const norm = changed.map((f) => f.replace(/\\/g, '/'));
  return norm.includes(CONFIG_FILES.rightOverlay) ? ['left', 'right'] : ['left'];
}

export function findUf2(files: readonly string[]): Partial<Record<Half, string>> {
  const out: Partial<Record<Half, string>> = {};
  for (const f of files) {
    const base = path.basename(f);
    if (!base.endsWith('.uf2')) continue;
    if (base.startsWith('KobitoKey_left')) out.left = f;
    else if (base.startsWith('KobitoKey_right')) out.right = f;
  }
  return out;
}

/** XIAO nRF52840 のブートローダーが出す INFO_UF2.TXT か */
export const isXiaoInfo = (text: string) => /XIAO/i.test(text) && /nRF52840/i.test(text);

// ---- 実際のコマンド実行 ----

function run(cmd: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, windowsHide: true, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout);
      const code = (err as NodeJS.ErrnoException).code;
      if (code === 'ENOENT') return reject(new Error(cmd === 'gh' ? 'GitHub CLI（gh）が見つかりません' : `${cmd} が見つかりません`));
      const detail = (stderr || stdout || err.message).trim().split('\n').slice(-4).join('\n');
      reject(new Error(`${cmd} ${args[0]} に失敗しました: ${detail}`));
    });
  });
}

function defaultDriveRoots(): string[] {
  if (process.platform === 'win32') return 'DEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((l) => `${l}:\\`);
  const dirs = process.platform === 'darwin' ? ['/Volumes'] : [`/media/${process.env.USER ?? ''}`, `/run/media/${process.env.USER ?? ''}`];
  return dirs.flatMap((d) => (fs.existsSync(d) ? fs.readdirSync(d).map((n) => path.join(d, n)) : []));
}

export function realRunner(repoRoot: string, firmwareDir: string): Runner {
  return {
    git: (args) => run('git', args, repoRoot),
    gh: (args) => run('gh', args, repoRoot),
    driveRoots: defaultDriveRoots,
    pollMs: 10_000,
    firmwareDir,
  };
}

/** E2E テスト用: git/gh を呼ばずに各段階を模擬し、sandbox/drives/* を USB ドライブとみなす */
export function mockRunner(sandbox: string): Runner {
  let committed = false;
  let pushed = false;
  let runPolls = 0;
  return {
    pollMs: 100,
    firmwareDir: path.join(sandbox, '.firmware'),
    reset() {
      committed = false;
      pushed = false;
      runPolls = 0;
    },
    driveRoots: () => {
      const d = path.join(sandbox, 'drives');
      return fs.existsSync(d) ? fs.readdirSync(d).map((n) => path.join(d, n)) : [];
    },
    async git(args) {
      const a = args.join(' ');
      if (a === 'rev-parse --abbrev-ref HEAD') return 'keymap-editor\n';
      if (a === 'remote get-url origin') return 'https://github.com/example/KobitoKey_QWERTY.git\n';
      if (a.startsWith('status --porcelain')) return committed ? '' : ` M ${CONFIG_FILES.keymap}\n`;
      if (a.startsWith('commit ')) return void (committed = true), '';
      if (a.startsWith('rev-parse --verify')) return 'x\n';
      if (a.startsWith('rev-list --count')) return committed && !pushed ? '1\n' : '0\n';
      if (a.startsWith('diff --name-only')) return committed && !pushed ? `${CONFIG_FILES.keymap}\n` : '';
      if (a.startsWith('push ')) return void (pushed = true), '';
      if (a === 'rev-parse HEAD') return 'c0ffee0000000000000000000000000000000000\n';
      throw new Error(`mock git: ${a}`);
    },
    async gh(args) {
      if (args[0] === 'auth') return '';
      if (args[0] === 'run' && args[1] === 'list') {
        runPolls++;
        if (runPolls === 1) return '[]';
        const status = runPolls === 2 ? 'in_progress' : 'completed';
        return JSON.stringify([{ databaseId: 1, status, conclusion: status === 'completed' ? 'success' : '', url: 'https://github.com/example/run/1' }]);
      }
      if (args[0] === 'run' && args[1] === 'download') {
        const dir = path.join(args[args.indexOf('-D') + 1], 'firmware');
        fs.mkdirSync(dir, { recursive: true });
        for (const n of ['KobitoKey_left rgbled_adapter-seeeduino_xiao_ble-zmk.uf2', 'KobitoKey_right rgbled_adapter-seeeduino_xiao_ble-zmk.uf2', 'settings_reset-seeeduino_xiao_ble-zmk.uf2'])
          fs.writeFileSync(path.join(dir, n), `mock ${n}`);
        return '';
      }
      throw new Error(`mock gh: ${args.join(' ')}`);
    },
  };
}

// ---- ジョブ ----

class FlashError extends Error {}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}

const lines = (s: string) => s.split('\n').map((l) => l.trim()).filter(Boolean);
const configPaths = () => Object.values(CONFIG_FILES);

export function createFlasher(runner: Runner) {
  const initial = (): FlashState => ({ phase: 'idle', message: '', halves: [], uf2: {}, flashed: [], copying: null });
  let state = initial();
  let generation = 0;

  const set = (patch: Partial<FlashState>) => (state = { ...state, ...patch });
  const active = () => ['preparing', 'pushing', 'building', 'downloading'].includes(state.phase);

  async function pending(): Promise<Pending> {
    const branch = lines(await runner.git(['rev-parse', '--abbrev-ref', 'HEAD']))[0] ?? '';
    const files = lines(await runner.git(['status', '--porcelain', '--', ...configPaths()])).map((l) => l.slice(2).trim());
    let unpushed = 0;
    try {
      await runner.git(['rev-parse', '--verify', '--quiet', `origin/${branch}`]);
      unpushed = Number(lines(await runner.git(['rev-list', '--count', `origin/${branch}..HEAD`]))[0] ?? 0);
    } catch {
      unpushed = 1; // まだ push していないブランチ
    }
    return { files, unpushed, branch };
  }

  async function pipeline(gen: number) {
    const check = () => {
      if (gen !== generation) throw new FlashError('中止しました');
    };
    set({ phase: 'preparing', message: '確認しています…' });
    const p = await pending();
    if (!p.branch || ['main', 'master', 'HEAD'].includes(p.branch))
      throw new FlashError(`${p.branch || '(不明)'} ブランチでは書き込めません。作業ブランチに切り替えてください`);
    const origin = lines(await runner.git(['remote', 'get-url', 'origin']))[0] ?? '';
    const repo = parseGithubRepo(origin);
    if (!repo) throw new FlashError(`origin が GitHub のリポジトリではありません: ${origin}`);
    if (repo.toLowerCase().startsWith(`${UPSTREAM_OWNER}/`)) throw new FlashError('origin が元の作者のリポジトリを指しています。自分のリポジトリにしてください');
    await runner.gh(['auth', 'status']).catch(() => {
      throw new FlashError('GitHub CLI にログインしていません（ターミナルで gh auth login を実行してください）');
    });
    set({ branch: p.branch, repo });
    check();

    // commit・push
    set({ phase: 'pushing', message: `変更を commit して origin/${p.branch} に push しています…` });
    let changed = [...p.files];
    if (p.files.length) {
      await runner.git(['commit', '-m', COMMIT_MESSAGE, '--', ...p.files]);
      set({ committed: true });
    }
    let hasRemote = true;
    await runner.git(['rev-parse', '--verify', '--quiet', `origin/${p.branch}`]).catch(() => (hasRemote = false));
    const unpushed = hasRemote ? Number(lines(await runner.git(['rev-list', '--count', `origin/${p.branch}..HEAD`]))[0] ?? 0) : 1;
    if (hasRemote && unpushed) changed = [...changed, ...lines(await runner.git(['diff', '--name-only', `origin/${p.branch}`, 'HEAD', '--', ...configPaths()]))];
    if (unpushed) {
      await runner.git(['push', 'origin', p.branch]);
      set({ pushed: true });
    }
    const sha = lines(await runner.git(['rev-parse', 'HEAD']))[0];
    set({ sha, halves: halvesFor(changed) });
    check();

    // ビルド待ち
    set({ phase: 'building', message: 'GitHub でビルドが始まるのを待っています…', buildStartedAt: Date.now() });
    const started = Date.now();
    let runInfo: RunInfo | null = null;
    for (;;) {
      check();
      runInfo = pickRun(await runner.gh(['run', 'list', '-R', repo, '--commit', sha, '--json', 'databaseId,status,conclusion,url', '--limit', '5']));
      if (runInfo) set({ runUrl: runInfo.url, message: 'GitHub でビルドしています（2 分ほどかかります）…' });
      if (runInfo?.status === 'completed') break;
      if (!runInfo && Date.now() - started > RUN_APPEAR_TIMEOUT) throw new FlashError('GitHub Actions のビルドが始まりませんでした');
      if (Date.now() - started > BUILD_TIMEOUT) throw new FlashError('ビルドが時間内に終わりませんでした');
      await sleep(runner.pollMs);
    }
    if (runInfo.conclusion !== 'success') throw new FlashError(`ビルドに失敗しました（${runInfo.conclusion}）。GitHub の実行ページでログを確認してください`);

    // ダウンロード
    set({ phase: 'downloading', message: 'ファームウェアをダウンロードしています…' });
    const dir = path.join(runner.firmwareDir, sha.slice(0, 7));
    let uf2 = findUf2(listFiles(dir));
    if (!uf2.left) {
      fs.rmSync(dir, { recursive: true, force: true });
      await runner.gh(['run', 'download', String(runInfo.id), '-R', repo, '-D', dir]);
      uf2 = findUf2(listFiles(dir));
    }
    if (!uf2.left) throw new FlashError('ダウンロードしたファイルに左手側のファームウェアがありません');
    check();
    set({ phase: 'ready', message: 'ファームウェアの準備ができました', uf2 });
  }

  async function waitAndCopy(half: Half, gen: number) {
    const src = state.uf2[half]!;
    const started = Date.now();
    for (;;) {
      if (gen !== generation) return;
      for (const root of runner.driveRoots()) {
        const info = path.join(root, 'INFO_UF2.TXT');
        let text = '';
        try {
          text = fs.readFileSync(info, 'utf8');
        } catch {
          continue;
        }
        if (!isXiaoInfo(text)) continue;
        try {
          await fs.promises.copyFile(src, path.join(root, path.basename(src)));
        } catch (e) {
          // 書き込み直後にキーボードが再起動してドライブが消えると、コピーがエラーになることがある（Windows の 0x800701B1 と同じ）
          await sleep(1500);
          if (fs.existsSync(info)) throw e;
        }
        const flashed = state.flashed.includes(half) ? state.flashed : [...state.flashed, half];
        set({ flashed, copying: null, phase: state.halves.every((h) => flashed.includes(h)) ? 'done' : state.phase });
        return;
      }
      if (Date.now() - started > DRIVE_TIMEOUT) {
        set({ copying: null, copyError: 'キーボードのドライブが見つかりませんでした。リセットボタンを素早く2回押してから、もう一度お試しください' });
        return;
      }
      await sleep(Math.min(runner.pollMs, 1000));
    }
  }

  return {
    async getState() {
      let p: Pending | null = null;
      try {
        p = await pending();
      } catch {
        p = null;
      }
      return { state, pending: p };
    },
    start() {
      if (active() || state.copying) return false;
      const gen = ++generation;
      state = initial();
      runner.reset?.();
      pipeline(gen).catch((e) => {
        if (gen !== generation) return;
        set({ phase: 'error', failedPhase: state.phase, error: e instanceof Error ? e.message : String(e), message: '' });
      });
      return true;
    },
    copy(half: Half) {
      if (!['ready', 'done'].includes(state.phase) || !state.uf2[half]) return 'ファームウェアの準備ができていません';
      if (state.copying) return '書き込み中です';
      set({ copying: half, copyError: undefined });
      const gen = generation;
      waitAndCopy(half, gen).catch((e) => set({ copying: null, copyError: `コピーに失敗しました: ${e instanceof Error ? e.message : e}` }));
      return null;
    },
    cancel() {
      generation++;
      state = active() || state.copying ? { ...state, phase: 'error', failedPhase: state.phase, error: '中止しました', copying: null } : initial();
    },
  };
}
