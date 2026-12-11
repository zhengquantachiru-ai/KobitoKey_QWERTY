// キーボードとのやりとり（書き込み・試用）の E2E。実機・git・gh は使わず模擬する。
import fs from 'node:fs';
import path from 'node:path';
import { test, expect, open, saveButton, paletteKey } from './fixtures.ts';
import { SANDBOX } from './sandbox.ts';

const LEFT_UF2 = 'KobitoKey_left rgbled_adapter-seeeduino_xiao_ble-zmk.uf2';

/** リセット2回押しで XIAO の USB ドライブが出た状態を作る */
function plugDrive(name = 'XIAO-SENSE') {
  const drive = path.join(SANDBOX, 'drives', name);
  fs.mkdirSync(drive, { recursive: true });
  fs.writeFileSync(path.join(drive, 'INFO_UF2.TXT'), 'UF2 Bootloader\nModel: Seeed XIAO nRF52840\n');
  return drive;
}

test.describe('キーボードに書き込む（模擬）', () => {
  test('保存して書き込む: push → ビルド → ダウンロード → USB ドライブへコピー', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '大西配列を適用' }).first().click();
    await saveButton(page).click();
    await page.getByRole('button', { name: '保存してキーボードに書き込む' }).click();

    const modal = page.getByRole('dialog', { name: 'キーボードに書き込む' });
    await expect(modal).toContainText('keymap-editor');
    await expect(modal).toContainText('リセットボタンを素早く2回', { timeout: 15_000 });
    await expect(modal.locator('.flash-step.done')).toHaveCount(3);
    await page.screenshot({ path: 'test-results/flash-waiting.png' });

    const drive = plugDrive();
    await expect(modal).toContainText('書き込みが終わりました', { timeout: 15_000 });
    expect(fs.readdirSync(drive)).toContain(LEFT_UF2);

    // 右手側は今回不要（トラックボール設定を変えていない）が、任意で書き込める
    await expect(modal.getByRole('button', { name: '右手側も書き込む' })).toBeVisible();
    await page.screenshot({ path: 'test-results/flash-done.png' });
    await modal.locator('.modal-foot').getByRole('button', { name: '閉じる' }).click();
    await expect(modal).toHaveCount(0);
  });

  test('ヘッダーの「書き込み」: 未保存なら先に差分確認を出す', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '大西配列を適用' }).first().click();
    await page.getByRole('button', { name: '書き込み', exact: true }).click();
    await expect(page.locator('.modal h2')).toHaveText('変更内容の確認');
    await page.getByRole('button', { name: 'キャンセル' }).click();
    // 保存済み（未保存の変更なし）ならそのまま書き込み画面
    await page.locator('header button[title^="元に戻す"]').click();
    await page.getByRole('button', { name: '書き込み', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'キーボードに書き込む' })).toBeVisible();
  });
});

test.describe('キーボードで試す（偽の ZMK Studio 接続）', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const names = ['Key Press', 'Mod-Tap', 'Layer-Tap', 'Momentary Layer', 'To Layer', 'Toggle Layer', 'Sticky Layer', 'Sticky Key', 'Transparent', 'None', 'Bluetooth', 'Output Selection'];
      // 'Mouse Key Press' はわざと入れない（送れないキーの表示を確かめるため）
      const w = window as unknown as Record<string, unknown> & { __studioCalls: unknown[] };
      w.__studioCalls = [];
      w.__keymapEditorStudioMock = async () => ({
        deviceName: 'KobitoKey',
        getKeymap: async () => ({
          layers: [0, 1, 2, 3].map((id) => ({ id, name: `L${id}`, bindings: Array.from({ length: 40 }, () => ({ behaviorId: 0, param1: 0, param2: 0 })) })),
        }),
        listBehaviors: async () => names.map((displayName, id) => ({ id, displayName })),
        setLayerBinding: async (layerId: number, pos: number, b: object) => {
          w.__studioCalls.push({ layerId, pos, ...b });
          return null;
        },
        discardChanges: async () => void w.__studioCalls.push('discard'),
        close: async () => undefined,
        onClosed: () => undefined,
      });
    });
  });

  const calls = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { __studioCalls: unknown[] }).__studioCalls);

  test('つなぐと全体を送り、以降は変えたキーだけ送る。元に戻して終了できる', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'キーボードで試す' }).click();
    const chip = page.locator('button.live-btn.on');
    await expect(chip).toContainText('試用中');
    const initial = (await calls(page)).length;
    expect(initial).toBeGreaterThan(100);

    await page.locator('.keymap-main g[data-pos="5"]').click();
    await page.getByRole('button', { name: '日本語' }).click();
    await paletteKey(page, 'かな').click();
    await expect.poll(async () => (await calls(page)).length).toBe(initial + 1);
    expect((await calls(page)).at(-1)).toEqual({ layerId: 0, pos: 5, behaviorId: 0, param1: 0x00070090, param2: 0 });

    // 送れないキー（偽のキーボードには &mkp がない）はパネルに出る
    await expect(chip.locator('.live-count')).toHaveText('3');
    await chip.click();
    const panel = page.getByRole('dialog', { name: 'キーボードで試す' });
    await expect(panel).toContainText('送れなかったキー（3）');
    await expect(panel).toContainText('&mkp はキーボードのファームにありません');
    await page.screenshot({ path: 'test-results/live-panel.png' });
    await panel.getByRole('button', { name: '元に戻して終了' }).click();
    await expect(page.getByRole('button', { name: 'キーボードで試す' })).toBeVisible();
    expect((await calls(page)).at(-1)).toBe('discard');
  });
});
