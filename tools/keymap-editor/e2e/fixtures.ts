import { test as base, expect, type Page } from '@playwright/test';
import { resetSandbox } from './sandbox.ts';

/** 各テスト前にサンドボックスを初期化し、コンソールエラー・例外があればテストを失敗させる */
export const test = base.extend<{ errors: string[] }>({
  errors: [
    async ({ page }, use) => {
      resetSandbox();
      const errors: string[] = [];
      page.on('console', (m) => {
        if ((m.type() === 'error' && !m.text().startsWith('Failed to load resource')) || (m.type() === 'warning' && /React|key/.test(m.text()))) errors.push(`console.${m.type()}: ${m.text()}`);
      });
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
      page.on('response', (r) => {
        if (r.status() >= 400 && !r.url().includes('/api/config')) errors.push(`HTTP ${r.status()}: ${r.url()}`);
      });
      await use(errors);
      expect(errors, 'ブラウザのコンソールにエラーが出ていない').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

export async function open(page: Page, tab = 'keymap') {
  await page.goto(`/?tab=${tab}`);
  await page.locator('header h1').waitFor();
  await expect(page.locator('.fatal')).toHaveCount(0);
}

export const keyBinding = (page: Page, pos: number) => page.locator(`.keymap-main g[data-pos="${pos}"] > title`);
export const nav = (page: Page, name: string) => page.locator('button.nav', { hasText: name }).click();
export const saveButton = (page: Page) => page.locator('header button.primary');

/** ページが横方向にはみ出していないか */
export async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

/** パレットのボタン（表示名で完全一致。補足ラベルは無視する） */
export const paletteKey = (page: Page, label: string) =>
  page.locator('button.pkey').filter({ has: page.locator('.pkey-main').getByText(label, { exact: true }) });
