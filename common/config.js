/**
 * config.js — 豪鬼の右足 マスター設定
 * すべての定数・初期値はここで一元管理する。
 * ⚠️ このファイルを変更した場合は全モジュールへの影響を確認すること。
 */

// -----------------------------------------------------------------------
// 営業担当者リスト
// -----------------------------------------------------------------------
export const MEMBERS = [
    { id: 'A', name: '営業A' },
    { id: 'B', name: '営業B' },
];

// -----------------------------------------------------------------------
// 商談モード
// -----------------------------------------------------------------------
export const MODES = [
    { id: 'strategy', label: '経営戦略' },
    { id: 'food_trace', label: '食品トレサ' },
    { id: 'hr_reform', label: '人材改革' },
];

// -----------------------------------------------------------------------
// 呪文（スペル）設定
// -----------------------------------------------------------------------
export const SPELL_SETTINGS = {
    maxChars: 100,          // 1呪文あたりの最大文字数
    repeatCount: 2,         // 読み上げ回数（2回読み対応）
    templates: [
        {
            id: 'open',
            label: 'オープニング',
            text: '本日はお時間をいただきありがとうございます。早速ですが、御社の課題についてお聞かせください。',
        },
        {
            id: 'close',
            label: 'クロージング',
            text: 'ご検討いただけますでしょうか。次のステップとしてご提案書をお送りします。',
        },
        {
            id: 'empathy',
            label: '共感フレーズ',
            text: 'おっしゃる通りです。その点について、弊社では具体的にこのような解決策がございます。',
        },
    ],
};

// -----------------------------------------------------------------------
// テーマ（ダークモード：ゴールド × ディープブルー基調）
// -----------------------------------------------------------------------
export const THEME = {
    colors: {
        gold: '#ffd700',
        blue: '#00bfff',
        background: '#0a0a1a',
        surface: '#141428',
        surfaceAlt: '#1e1e3c',
        border: '#2a2a50',
        textPrimary: '#f0f0ff',
        textSecondary: '#a0a0cc',
        danger: '#ff4444',
        success: '#00e676',
        warning: '#ffd700',
    },
    fonts: {
        primary: "'Inter', 'Noto Sans JP', sans-serif",
        mono: "'JetBrains Mono', 'Consolas', monospace",
    },
    borderRadius: {
        sm: '4px',
        md: '8px',
        lg: '16px',
        xl: '24px',
    },
    shadow: {
        gold: '0 0 16px rgba(255, 215,   0, 0.35)',
        blue: '0 0 16px rgba(  0, 191, 255, 0.35)',
        dark: '0 4px 24px rgba(0, 0, 0, 0.6)',
    },
};

// -----------------------------------------------------------------------
// システム共通設定
// -----------------------------------------------------------------------
export const SYSTEM = {
    appName: '豪鬼の右足',
    appNameEn: 'Gouki-Migiasi',
    version: '0.1.0',
    storagePrefix: 'gouki_',
    logRetainDays: 90,
};

// -----------------------------------------------------------------------
// モード別キーワード辞書
// logic-engine.js がテキスト解析時に参照する。
// heat: そのキーワードをノード化するときの初期熱量（0.0–1.0）
// -----------------------------------------------------------------------
export const MODE_DICT = {
    strategy: {
        label: '経営戦略',
        keywords: [
            { word: '経営課題', heat: 0.95 },
            { word: '中期計画', heat: 0.90 },
            { word: 'KPI', heat: 0.88 },
            { word: '競合', heat: 0.85 },
            { word: '市場拡大', heat: 0.85 },
            { word: '予算', heat: 0.92 },
            { word: '決裁', heat: 0.94 },
            { word: 'ROI', heat: 0.88 },
            { word: 'コスト削減', heat: 0.87 },
            { word: 'DX推進', heat: 0.83 },
            { word: 'リスク', heat: 0.80 },
            { word: 'ガバナンス', heat: 0.78 },
            { word: 'イノベーション', heat: 0.75 },
        ],
    },
    food_trace: {
        label: '食品トレサ',
        keywords: [
            { word: 'トレーサビリティ', heat: 0.95 },
            { word: '産地証明', heat: 0.92 },
            { word: '食品安全', heat: 0.90 },
            { word: 'HACCP', heat: 0.90 },
            { word: 'ロット管理', heat: 0.88 },
            { word: '異物混入', heat: 0.87 },
            { word: '回収対応', heat: 0.86 },
            { word: 'QRコード', heat: 0.80 },
            { word: 'サプライチェーン', heat: 0.82 },
            { word: '法規制', heat: 0.85 },
            { word: 'データ連携', heat: 0.78 },
            { word: '表示義務', heat: 0.82 },
        ],
    },
    hr_reform: {
        label: '人材改革',
        keywords: [
            { word: '採用コスト', heat: 0.92 },
            { word: '離職率', heat: 0.95 },
            { word: '人材育成', heat: 0.88 },
            { word: 'スキルマップ', heat: 0.85 },
            { word: '評価制度', heat: 0.87 },
            { word: 'エンゲージメント', heat: 0.83 },
            { word: '多様性', heat: 0.80 },
            { word: '働き方改革', heat: 0.86 },
            { word: 'リスキリング', heat: 0.85 },
            { word: 'タレントマネジメント', heat: 0.82 },
            { word: '組織改革', heat: 0.90 },
            { word: '上司', heat: 0.70 },
        ],
    },
    // 全モード共通キーワード
    _universal: {
        keywords: [
            { word: '課題', heat: 0.90 },
            { word: '問題', heat: 0.88 },
            { word: '期待', heat: 0.82 },
            { word: '予算', heat: 0.93 },
            { word: '決裁者', heat: 0.95 },
            { word: '契約', heat: 0.96 },
            { word: '成約', heat: 0.96 },
            { word: '導入', heat: 0.85 },
            { word: '提案', heat: 0.80 },
            { word: '競合', heat: 0.85 },
            { word: '懸念', heat: 0.88 },
            { word: '検討', heat: 0.78 },
        ],
    },
};

// -----------------------------------------------------------------------
// タスクパターン（宿題・TODO 検出用正規表現）
// logic-engine.js が発話テキストに対してマッチングする。
// -----------------------------------------------------------------------
export const TASK_PATTERNS = [
    {
        id: 'deadline',
        label: '期限タスク',
        pattern: /(.{2,20}?)(?:までに|以内に|までに(.{1,15}する))/u,
        priority: 'high',
        icon: '⏰',
    },
    {
        id: 'action',
        label: '行動タスク',
        pattern: /(.{2,20}?)(?:します|する予定|を実施|を送付|を確認|を検討)/u,
        priority: 'medium',
        icon: '✅',
    },
    {
        id: 'owner',
        label: '担当割当',
        pattern: /(?:担当は|担当者は|(.{1,10})が担当)(.{2,20})/u,
        priority: 'medium',
        icon: '👤',
    },
    {
        id: 'followup',
        label: 'フォローアップ',
        pattern: /(?:後日|改めて|次回|また|折り返し)(.{2,20})(?:します|する|ください|ます)/u,
        priority: 'low',
        icon: '🔄',
    },
    {
        id: 'provide',
        label: '資料提供',
        pattern: /(.{2,20}?)(?:を送る|を提供|をお送り|を共有|を提出)/u,
        priority: 'medium',
        icon: '📄',
    },
];
