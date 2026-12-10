# KobitoKey Keymap Editor

KobitoKey 専用のローカル Web キーマップエディタ。`config/` の keymap / overlay / conf を読み込んで GUI で編集し、差分を確認してから書き戻す。

## 起動

Node.js 20 以上が必要。

```sh
cd tools/keymap-editor
npm install      # 初回のみ
npm run dev      # http://127.0.0.1:5173 がブラウザで開く
```

## できること

| タブ | 内容 |
|---|---|
| キーマップ | レイヤーごとのキー割り当て。キーをクリック → パレットをクリック（またはドラッグ＆ドロップ）。レイヤーの追加・複製・並べ替え・削除（参照番号は自動付け替え）。大西配列 / QWERTY をワンクリックでレイヤー0に適用。PNG 書き出し |
| コンボ | 同時押しの追加・編集。キー位置をクリックで選択、出力・タイムアウト・有効レイヤー |
| マクロ | `zmk,behavior-macro` の作成。ステップ編集と「文字列から追加」 |
| ホールドタップ | `&lt` / `&mt` の flavor・tapping-term-ms などの上書き |
| トラックボール・LED | オートマウス ON/OFF・対象レイヤー・維持時間・誤爆防止時間・維持キー、左右ボールの CPI・回転・反転・スクロール量、RGB LED のレイヤー色・バッテリー閾値 |
| プリセット | 現在の状態を名前付きで保存・読み出し・インポート/エクスポート（`presets/*.json`） |
| キーテスター | 押したキーがどのポジションに当たるかを表示。マウスボタン・スクロール・移動量も確認できる |

- 画面右上の JIS / US で、PC 側の配列設定に合わせたキー表示に切り替わる（例: `LBKT` は JIS 配列 OS では `@`）
- Ctrl+Z / Ctrl+Y で元に戻す / やり直し、Ctrl+S で保存（差分確認）
- 保存時は変更のあったファイルだけを書き込み、元のファイルを `.backup/<日時>/` に退避する
- overlay と conf は値の部分だけを書き換えるので、コメントなどは残る

## キーボードへの反映

保存後に commit → push すると GitHub Actions がファームをビルドする。Artifacts の `.uf2` を左右それぞれに書き込む。

## 開発

```sh
npm test           # パーサ・生成のテスト（tests/fixtures の元設定 + 実際の config/ の往復）
npm run build      # 型チェック + ビルド
npm run test:e2e   # 画面操作のテスト（Playwright + Microsoft Edge）
```

E2E テストはポート 5174 で専用の開発サーバーを立て、`tests/fixtures/` の設定を `.e2e-sandbox/` にコピーして使います
（環境変数 `KEYMAP_EDITOR_SANDBOX`）。実際の `config/`・`presets/` は書き換えません。
ブラウザのコンソールにエラーが出たテストは失敗扱いです。画面幅ごとのスクリーンショットは `test-results/layout-*.png` に出ます。

構成:

- `server/configApi.ts` — Vite 開発サーバーに `/api/config`・`/api/presets` を追加
- `src/parser/` — keymap の解析・生成（`keymap.ts`）、overlay / conf の読み取りと部分書き換え（`overlay.ts`, `kconfig.ts`）
- `src/model/` — データ型、キーコード辞書、レイヤー操作・検証
- `src/components/` — 画面
