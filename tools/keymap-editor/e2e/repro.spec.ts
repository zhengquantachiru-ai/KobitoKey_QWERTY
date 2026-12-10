// 報告された不具合の再現テスト:「F・メディア」の 9 などをクリックすると、手がわずかに動いただけで
// ドラッグ扱いになり、割り当てられなかった
import { test, expect, open, keyBinding, paletteKey } from './fixtures.ts';

test.beforeEach(async ({ page }) => {
  await open(page);
  await page.locator('.keymap-main g[data-pos="0"]').click();
  await page.getByRole('button', { name: 'F・メディア' }).click();
});

test('静止したクリックでパレットから割り当てられる', async ({ page }) => {
  await paletteKey(page, 'F9').click();
  await expect(keyBinding(page, 0)).toHaveText('&kp F9');
});

test('クリック中に数ピクセル動いても割り当てられる（トラックボール想定）', async ({ page }) => {
  const box = (await paletteKey(page, 'F9').boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 7, y + 4, { steps: 4 });
  await page.mouse.up();
  await expect(keyBinding(page, 0)).toHaveText('&kp F9');
});

test('キーボード操作（Tab で移動して Enter）でも割り当てられる', async ({ page }) => {
  await paletteKey(page, 'F9').focus();
  await page.keyboard.press('Enter');
  await expect(keyBinding(page, 0)).toHaveText('&kp F9');
});
