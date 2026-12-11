import { test, expect, open, keyBinding, nav, saveButton, horizontalOverflow, paletteKey } from './fixtures.ts';
import { readSandbox } from './sandbox.ts';
import { CONFIG_FILES } from '../src/model/files.ts';

test.describe('キーマップ', () => {
  test('パレットからキーへドラッグ＆ドロップ', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '日本語' }).click();
    const src = (await page.locator('button.pkey', { hasText: 'かな' }).first().boundingBox())!;
    const dst = (await page.locator('.keymap-main g[data-pos="5"]').boundingBox())!;
    await page.mouse.move(src.x + src.width / 2, src.y + src.height / 2);
    await page.mouse.down();
    await page.mouse.move(dst.x + dst.width / 2, dst.y + dst.height / 2, { steps: 12 });
    await expect(page.locator('.drag-ghost')).toContainText('キー 5');
    await page.mouse.up();
    await expect(keyBinding(page, 5)).toHaveText('&kp LANG1');
    await expect(page.locator('.drag-ghost')).toHaveCount(0);
  });

  test('キー以外の場所で離したら何も変わらない', async ({ page }) => {
    await open(page);
    await page.locator('.keymap-main g[data-pos="0"]').click();
    const src = (await paletteKey(page, 'A').boundingBox())!;
    await page.mouse.move(src.x + 10, src.y + 10);
    await page.mouse.down();
    await page.mouse.move(src.x + 10, src.y - 120, { steps: 8 });
    await page.mouse.up();
    await expect(keyBinding(page, 0)).toHaveText('&kp Q');
    await expect(saveButton(page)).toHaveText('保存');
  });

  test('連続クリックで次々に割り当てられる（スクロールが必要な項目も）', async ({ page }) => {
    await open(page);
    await page.locator('.keymap-main g[data-pos="10"]').click();
    await page.getByRole('button', { name: 'F・メディア' }).click();
    for (const name of ['F9', 'KP9', '音量+', 'KP.']) {
      const b = paletteKey(page, name);
      await b.scrollIntoViewIfNeeded();
      await b.click();
    }
    await expect(keyBinding(page, 10)).toHaveText('&kp F9');
    await expect(keyBinding(page, 11)).toHaveText('&kp KP_N9');
    await expect(keyBinding(page, 12)).toHaveText('&kp C_VOL_UP');
    await expect(keyBinding(page, 13)).toHaveText('&kp KP_DOT');
    await expect(page.locator('.side h3')).toHaveText(/キー 14/);
  });

  test('検索・直接入力・ショートカット', async ({ page }) => {
    await open(page);
    await page.locator('.keymap-main g[data-pos="20"]').click();
    await page.getByPlaceholder('検索').fill('enter');
    await paletteKey(page, 'Enter').click();
    await expect(keyBinding(page, 20)).toHaveText('&kp ENTER');
    // 直接入力（選択は 21 に進んでいる）
    await page.getByPlaceholder('&kp LC(Z) など').fill('&kp LC(Z)');
    await page.getByPlaceholder('&kp LC(Z) など').press('Enter');
    await expect(keyBinding(page, 21)).toHaveText('&kp LC(Z)');
    // Delete で透過、矢印で移動、Ctrl+C / Ctrl+V
    await page.locator('.keymap-main g[data-pos="20"]').click();
    await page.keyboard.press('Control+c');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Control+v');
    await expect(keyBinding(page, 22)).toHaveText('&kp ENTER');
    await page.keyboard.press('Delete');
    await expect(keyBinding(page, 22)).toHaveText('&trans');
    await page.keyboard.press('Escape');
    await expect(page.locator('.side h3')).toHaveText('キー未選択');
  });

  test('どのレイヤーにもないキーはパレットで色分けされ、一覧で絞り込める', async ({ page }) => {
    await open(page);
    await expect(paletteKey(page, 'Q')).not.toHaveClass(/unassigned/);
    // Q を外すと色が付き、英数字の件数に出る
    await page.locator('.keymap-main g[data-pos="0"]').click();
    await page.keyboard.press('Delete'); // 透過にする
    await expect(paletteKey(page, 'Q')).toHaveClass(/unassigned/);
    await expect(page.locator('button.chip', { hasText: '英数字' }).locator('.chip-count')).toHaveText('1');
    await page.getByLabel('未割り当てだけ表示').check();
    await expect(page.locator('.palette-grid button.pkey')).toHaveCount(1);
    await page.screenshot({ path: 'test-results/palette-unassigned.png' });
    // パレットから割り当てると消える
    await paletteKey(page, 'Q').click();
    await expect(page.locator('.palette-grid button.pkey')).toHaveCount(0);
    await expect(page.locator('.palette-grid')).toContainText('未割り当てのキーはありません');
  });

  test('キーを選択していないときのパレットクリックは案内を出す', async ({ page }) => {
    await open(page);
    await paletteKey(page, 'A').click();
    await expect(page.locator('.toast')).toContainText('先にキーボード上のキー');
  });

  test('詳細パネルで全種類に切り替えても壊れない', async ({ page }) => {
    await open(page);
    await page.locator('.keymap-main g[data-pos="1"]').click();
    const kind = page.locator('.side .binding-editor select').first();
    const values = await kind.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    for (const v of values) {
      await kind.selectOption(v);
      await expect(page.locator('.keymap-main g[data-pos="1"]')).toBeVisible();
    }
    await kind.selectOption('kp');
    await page.locator('.side .mods label', { hasText: 'Ctrl' }).locator('input').check();
    await expect(keyBinding(page, 1)).toHaveText(/&kp LC\(/);
  });

  test('レイヤーの追加・名前変更・複製・移動・削除', async ({ page }) => {
    await open(page);
    page.once('dialog', (d) => d.accept('TEST'));
    await page.locator('button.tab.add').click();
    await expect(page.locator('button.tab.active')).toContainText('TEST');
    await page.getByRole('button', { name: '名前変更' }).click();
    await page.locator('.layer-actions input').fill('TEST2');
    await page.getByRole('button', { name: '確定' }).click();
    await expect(page.locator('button.tab.active')).toContainText('TEST2');
    await page.getByRole('button', { name: '複製' }).click();
    await expect(page.locator('button.tab:not(.add)')).toHaveCount(6);
    await page.locator('.layer-actions button[title^="左へ"]').click();
    await expect(page.locator('button.tab.active')).toContainText('TEST2 copy');
    page.once('dialog', (d) => d.accept());
    await page.locator('.layer-actions button.danger').click();
    await expect(page.locator('button.tab:not(.add)')).toHaveCount(5);
  });

  test('大西配列の適用と元に戻す・やり直し', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '大西配列を適用' }).first().click();
    await expect(keyBinding(page, 1)).toHaveText('&kp L');
    await page.locator('header button[title^="元に戻す"]').click();
    await expect(keyBinding(page, 1)).toHaveText('&kp W');
    await page.locator('header button[title^="やり直す"]').click();
    await expect(keyBinding(page, 1)).toHaveText('&kp L');
  });

  test('PNG 書き出し', async ({ page }) => {
    await open(page);
    const [one] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'このレイヤーを PNG' }).click()]);
    expect(one.suggestedFilename()).toMatch(/^kobitokey-layer0-.*\.png$/);
    const [all] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '全レイヤーを PNG' }).click()]);
    expect(all.suggestedFilename()).toBe('kobitokey-all-layers.png');
  });
});

test.describe('コンボ・マクロ・ホールドタップ', () => {
  test('コンボの追加・編集・削除', async ({ page }) => {
    await open(page, 'combos');
    await page.getByRole('button', { name: '＋ 追加' }).click();
    await page.locator('.detail g[data-pos="20"]').click();
    await page.locator('.detail g[data-pos="21"]').click();
    await expect(page.locator('.list-item.active')).toContainText('キー 20 + 21');
    await page.locator('.detail .binding-editor .key-select select').selectOption('DEL');
    await page.locator('.detail .checks label', { hasText: '1: NUMBER' }).locator('input').check();
    await expect(page.locator('.list-item.active')).toContainText('L1');
    page.once('dialog', (d) => d.accept());
    await page.locator('.detail button.danger').click();
    await expect(page.locator('.list-item')).toHaveCount(4);
  });

  test('コンボ名: 使えない名前は確定できず、元に戻る', async ({ page }) => {
    await open(page, 'combos');
    const name = page.getByLabel('コンボ名');
    const before = await name.inputValue();
    for (const [v, msg] of [
      ['', '名前を入力'],
      ['combo_tab', '同じ名前'],
      ['1abc', '先頭は英字'],
    ]) {
      await name.fill(v);
      await expect(page.locator('.field-error')).toContainText(msg);
      await name.press('Enter');
      await expect(name).toHaveValue(before);
    }
    await name.fill('combo_escape');
    await name.press('Tab');
    await expect(page.locator('.list-item.active')).toContainText('combo_escape');
    await expect(saveButton(page)).toHaveText('保存（1）');
  });

  test('読み込んだ設定の名前が不正なら保存できない', async ({ page }) => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { SANDBOX } = await import('./sandbox.ts');
    const file = path.join(SANDBOX, CONFIG_FILES.keymap);
    fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('combo_tab {', 'combo_esc {'));
    await open(page);
    await page.getByRole('button', { name: '大西配列を適用' }).first().click();
    await saveButton(page).click();
    await expect(page.locator('.issues.error')).toContainText('同じ名前');
    await expect(page.locator('.modal-foot button.primary')).toBeDisabled();
  });

  test('マクロの作成と文字列からの生成、キーへの割り当て', async ({ page }) => {
    await open(page, 'macros');
    await page.getByRole('button', { name: '＋ 追加' }).click();
    await page.getByPlaceholder('例: example@mail.com').fill('ab');
    await page.getByRole('button', { name: '末尾に追加' }).click();
    await expect(page.locator('.steps .step')).toHaveCount(3);
    await page.locator('.steps .step').nth(2).getByRole('button', { name: '↑' }).click();
    await page.locator('.steps .step').nth(0).getByRole('button', { name: '✕' }).click();
    await expect(page.locator('.steps .step')).toHaveCount(2);
    await nav(page, 'キーマップ');
    await page.locator('.keymap-main g[data-pos="4"]').click();
    await page.getByRole('button', { name: 'マクロ・特殊' }).click();
    await page.getByRole('button', { name: /新しいマクロ/ }).click();
    await expect(keyBinding(page, 4)).toHaveText('&mc_new');
    // 識別名を変えると参照も追従する
    await nav(page, 'マクロ');
    const name = page.getByLabel('マクロの識別名');
    await name.fill('kp');
    await expect(page.locator('.field-error')).toContainText('同じ名前');
    await name.fill('mc_hello');
    await name.press('Enter');
    await nav(page, 'キーマップ');
    await expect(keyBinding(page, 4)).toHaveText('&mc_hello');
  });


  test('ホールドタップの上書き', async ({ page }) => {
    await open(page, 'holdtap');
    await page.locator('.card').first().locator('.toggle').click();
    const term = page.locator('.card').first().locator('input[type=number]').first();
    await term.fill('180');
    await term.press('Enter');
    await saveButton(page).click();
    await expect(page.locator('.modal pre.diff')).toContainText('tapping-term-ms = <180>;');
  });
});

test.describe('デバイス設定', () => {
  test('オートマウス・トラックボール・LED の変更が差分に出る', async ({ page }) => {
    await open(page, 'device');
    await page.locator('.card').first().locator('.toggle').first().click();
    const cpi = page.locator('.card', { hasText: '右トラックボール（カーソル）' }).locator('input[type=number]').first();
    await cpi.fill('800');
    await cpi.press('Tab');
    await page.locator('.card', { hasText: 'RGB LED' }).locator('select').nth(1).selectOption('2');
    await page.getByRole('button', { name: 'マウスレイヤーから自動設定' }).click();
    await saveButton(page).click();
    const files = page.locator('.modal h3.mono');
    await expect(files).toHaveText([CONFIG_FILES.leftOverlay, CONFIG_FILES.rightOverlay, CONFIG_FILES.leftConf]);
    await expect(page.locator('.modal pre.diff').nth(1)).toContainText('cpi = <800>');
  });
});

test.describe('保存・プリセット', () => {
  test('保存すると config に書き込まれ、未保存表示が消える', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '大西配列を適用' }).first().click();
    await expect(saveButton(page)).toHaveText('保存（1）');
    await saveButton(page).click();
    await page.getByRole('button', { name: /保存のみ/ }).click();
    await expect(page.locator('.modal h2')).toHaveText('保存しました');
    expect(readSandbox(CONFIG_FILES.keymap)).toContain('&kp L');
    await page.locator('.modal-head button').click();
    await expect(saveButton(page)).toHaveText('保存');
  });

  test('外部でファイルが変わっていたら上書きしない', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: '大西配列を適用' }).first().click();
    const fs = await import('node:fs');
    const path = await import('node:path');
    const { SANDBOX } = await import('./sandbox.ts');
    fs.appendFileSync(path.join(SANDBOX, CONFIG_FILES.keymap), '\n// external edit\n');
    await saveButton(page).click();
    await page.getByRole('button', { name: /保存のみ/ }).click();
    await expect(page.locator('.modal .error')).toContainText('外部で変更');
    expect(readSandbox(CONFIG_FILES.keymap)).toContain('// external edit');
  });

  test('プリセットの登録・読み出し・名前変更・削除', async ({ page }) => {
    await open(page, 'presets');
    await expect(page.locator('table.presets tr')).toHaveCount(1); // 初回起動時の自動登録
    await page.getByRole('button', { name: '大西配列を適用' }).click();
    await page.getByPlaceholder(/プリセット名/).fill('大西テスト');
    await page.getByRole('button', { name: '登録', exact: true }).click();
    await expect(page.locator('table.presets tr')).toHaveCount(2);
    // QWERTY に戻してから読み出すと大西に戻る
    await page.getByRole('button', { name: 'QWERTYを適用' }).click();
    await page.locator('tr', { hasText: '大西テスト' }).getByRole('button', { name: '読み出し' }).click();
    await nav(page, 'キーマップ');
    await expect(keyBinding(page, 1)).toHaveText('&kp L');
    await nav(page, 'プリセット');
    await page.locator('tr', { hasText: '大西テスト' }).getByRole('button', { name: '名前変更' }).click();
    await page.locator('table.presets input').first().fill('大西テスト2');
    await page.getByRole('button', { name: '確定' }).click();
    await expect(page.locator('table.presets')).toContainText('大西テスト2');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('tr', { hasText: '大西テスト2' }).getByRole('button', { name: 'エクスポート' }).click()]);
    expect(dl.suggestedFilename()).toBe('大西テスト2.json');
    page.once('dialog', (d) => d.accept());
    await page.locator('tr', { hasText: '大西テスト2' }).getByRole('button', { name: '削除' }).click();
    await expect(page.locator('table.presets tr')).toHaveCount(1);
  });
});

test('キーテスター', async ({ page }) => {
  await open(page, 'tester');
  await page.keyboard.down('KeyQ');
  await expect(page.locator('g[data-pos="0"] rect:nth-of-type(2)')).toHaveAttribute('fill', '#34d399');
  await page.keyboard.up('KeyQ');
  await page.keyboard.press('Escape');
  await expect(page.locator('ol.log')).toContainText('コンボ combo_esc');
  // テスター中は Ctrl+Z が効かない（誤って編集を戻さない）
  await page.keyboard.press('Control+z');
  await expect(page.locator('header button[title^="元に戻す"]')).toBeDisabled();
});

for (const size of [
  { width: 1280, height: 800 },
  { width: 1024, height: 768 },
  { width: 820, height: 900 },
]) {
  test(`画面幅 ${size.width}px で横にはみ出さない`, async ({ page }) => {
    await page.setViewportSize(size);
    for (const tab of ['keymap', 'combos', 'macros', 'holdtap', 'device', 'presets', 'tester']) {
      await open(page, tab);
      expect(await horizontalOverflow(page), `${tab} タブ`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `test-results/layout-${size.width}-${tab}.png`, fullPage: true });
    }
  });
}
