/** ベース層の英字部分（ポジション 0〜29）に適用する組み込み配列 */
export interface AlphaPreset {
  id: string;
  name: string;
  description: string;
  codes: string[];
}

export const ONISHI: AlphaPreset = {
  id: 'onishi',
  name: '大西配列',
  description: '母音を左手ホーム、子音を右手に集めたローマ字入力向け配列。親指列・他レイヤー・コンボはそのまま',
  codes: [
    'Q', 'L', 'U', 'COMMA', 'DOT', 'F', 'W', 'R', 'Y', 'P',
    'E', 'I', 'A', 'O', 'MINUS', 'K', 'T', 'N', 'S', 'H',
    'Z', 'X', 'C', 'V', 'SEMI', 'G', 'D', 'M', 'J', 'B',
  ],
};

export const QWERTY: AlphaPreset = {
  id: 'qwerty',
  name: 'QWERTY',
  description: 'このリポジトリの元の英字配置（右下は APOS）',
  codes: [
    'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P',
    'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'SEMI',
    'Z', 'X', 'C', 'V', 'B', 'N', 'M', 'COMMA', 'DOT', 'APOS',
  ],
};

export const ALPHA_PRESETS = [ONISHI, QWERTY];
