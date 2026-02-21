/**
 * fortune-engine.js — 占い＆営業戦略エンジン
 *
 * 表向き: 生年月日から星座・数秘術で「今月の運勢」を生成（エンタメ仕様）
 * 裏向き: 星座/数秘タイプから営業攻略メモを自動生成（営業担当者専用）
 *
 * ⚠️ 外部API不使用。完全ローカル動作。
 * ⚠️ 占い結果は娯楽目的のコンテンツであり、科学的根拠はありません。
 */

import EventBus, { EVENTS } from './event-bus.js';

// -----------------------------------------------------------------------
// 星座定義
// -----------------------------------------------------------------------
const ZODIAC_TABLE = [
    { name: '山羊座', en: 'capricorn', start: [1, 1], end: [1, 19] },
    { name: '水瓶座', en: 'aquarius', start: [1, 20], end: [2, 18] },
    { name: '魚座', en: 'pisces', start: [2, 19], end: [3, 20] },
    { name: '牡羊座', en: 'aries', start: [3, 21], end: [4, 19] },
    { name: '牡牛座', en: 'taurus', start: [4, 20], end: [5, 20] },
    { name: '双子座', en: 'gemini', start: [5, 21], end: [6, 21] },
    { name: '蟹座', en: 'cancer', start: [6, 22], end: [7, 22] },
    { name: '獅子座', en: 'leo', start: [7, 23], end: [8, 22] },
    { name: '乙女座', en: 'virgo', start: [8, 23], end: [9, 22] },
    { name: '天秤座', en: 'libra', start: [9, 23], end: [10, 23] },
    { name: '蠍座', en: 'scorpio', start: [10, 24], end: [11, 22] },
    { name: '射手座', en: 'sagittarius', start: [11, 23], end: [12, 21] },
    { name: '山羊座', en: 'capricorn', start: [12, 22], end: [12, 31] },
];

// -----------------------------------------------------------------------
// 星座別ベースデータ（エンタメ文体）
// -----------------------------------------------------------------------
const ZODIAC_DATA = {
    capricorn: { archetype: '堅実な戦略家', charm: '揺るぎない信頼感', element: '土', luckyColor: 'チャコールグレー' },
    aquarius: { archetype: '未来の発明家', charm: '前衛的な視点', element: '風', luckyColor: 'エレクトリックブルー' },
    pisces: { archetype: '共感の詩人', charm: '繊細な感受性', element: '水', luckyColor: 'ラベンダー' },
    aries: { archetype: '情熱の先駆者', charm: '熱量と行動力', element: '火', luckyColor: 'スカーレット' },
    taurus: { archetype: '美の守護者', charm: '圧倒的な安定感', element: '土', luckyColor: 'エメラルドグリーン' },
    gemini: { archetype: '天才的な話者', charm: '変幻自在の知性', element: '風', luckyColor: 'シルバー' },
    cancer: { archetype: '絆の守り人', charm: '深い包容力', element: '水', luckyColor: 'パールホワイト' },
    leo: { archetype: '舞台の主役', charm: '圧倒的なカリスマ', element: '火', luckyColor: 'サンゴールド' },
    virgo: { archetype: '完璧主義の職人', charm: '鋭い分析力', element: '土', luckyColor: 'モスグリーン' },
    libra: { archetype: '調和の仲裁者', charm: '洗練されたセンス', element: '風', luckyColor: 'ローズゴールド' },
    scorpio: { archetype: '深淵の探求者', charm: '圧倒的な集中力', element: '水', luckyColor: 'ディープバーガンディ' },
    sagittarius: { archetype: '自由の冒険家', charm: '無限の好奇心', element: '火', luckyColor: 'ターコイズ' },
};

// -----------------------------------------------------------------------
// 数秘術別 営業攻略メモ
// -----------------------------------------------------------------------
const STRATEGY_BY_LIFEPATH = {
    1: { decisionSpeed: '速い（直感型）', preferredStyle: '結論から話す・数字で根拠を示す', taboo: '曖昧な表現・先延ばしの示唆', keywords: ['業界初', '圧倒的', 'リード'] },
    2: { decisionSpeed: '遅い（合意型）', preferredStyle: '感情に寄り添い、チームへの影響を語る', taboo: '一方的な押し付け・早急な結論', keywords: ['一緒に', '信頼', '安心'] },
    3: { decisionSpeed: '速い（感情型）', preferredStyle: 'ビジョンと可能性を語る・エモーショナル', taboo: '単調な数字羅列・マニュアル感', keywords: ['ワクワク', '可能性', '未来'] },
    4: { decisionSpeed: '遅い（慎重型）', preferredStyle: '詳細な資料・手順を重視', taboo: '曖昧な保証・急かす言動', keywords: ['実績', '安定', '確実'] },
    5: { decisionSpeed: '速い（好奇型）', preferredStyle: '新しさと変化を前面に出す', taboo: 'ルーティン感・変化のなさ', keywords: ['革新', '初導入', '変革'] },
    6: { decisionSpeed: '中程度（責任型）', preferredStyle: 'チーム・顧客・社会へのメリットを語る', taboo: '自己利益優先の印象', keywords: ['貢献', '守る', 'チーム'] },
    7: { decisionSpeed: '遅い（分析型）', preferredStyle: 'エビデンスとデータを徹底提示', taboo: '根拠なき主張・感情論', keywords: ['論文', 'データ', '証明'] },
    8: { decisionSpeed: '速い（結果型）', preferredStyle: 'ROIと成功事例で語る', taboo: 'プロセスの長さ・言い訳', keywords: ['ROI', '成果', '勝ち'] },
    9: { decisionSpeed: '中程度（理想型）', preferredStyle: '社会的意義と長期ビジョンを語る', taboo: '短期的・利益優先の印象', keywords: ['社会', '理念', '変える'] },
};

// 星座別補正（戦略メモに追加するヒント）
const ZODIAC_STRATEGY_HINT = {
    capricorn: '実績と費用対効果を必ず数値化して提示すること。',
    aquarius: '革新性と「他社とは違う」点を強調すること。',
    pisces: '感情的共感を先に示してから提案に入ること。',
    aries: '最初の5分で核心に触れること。長い前置きは禁物。',
    taurus: '一度気に入られれば強固なファンになる。焦らず丁寧に。',
    gemini: '話題を絶やさず、多角的な視点を次々と提供すること。',
    cancer: '個人的な信頼関係の構築を最優先すること。',
    leo: 'プライドを立てる言葉を意識的に使うこと。',
    virgo: '資料の誤字・数値ミスは致命的。完璧な準備を。',
    libra: '複数の選択肢を提示して「選ばせる」展開にすること。',
    scorpio: '深く静かに信頼を積み上げること。軽薄な態度はNG。',
    sagittarius: 'スケール感とグローバルな視点で語ること。',
};

// 運勢フレーバーテキスト（月ごとのランダム多様性用）
const FORTUNE_PHRASES = [
    '彗星のような突破力で、停滞した状況を一気に動かすとき。',
    'あなたの言葉が、誰かの決断の最後のひと押しになる予感。',
    '積み重ねた信頼が、今月ついに形になって返ってくる。',
    '直感を信じて動いた先に、想定外の大きな縁が待っている。',
    '「あなただから」と選ばれる瞬間が、今月は特に多い。',
    '静かに放たれた誠実さが、相手の心の奥に届く。',
    '計画通りではなく、流れに乗った行動が最大の成果を生む。',
    '今月はあなたのビジョンが人を動かす。大きく語るべきタイミング。',
];

// -----------------------------------------------------------------------
// パブリック API
// -----------------------------------------------------------------------

/**
 * 生年月日から占い結果を生成し FORTUNE_READY を発火する。
 * @param {string} birthdate - YYYY-MM-DD
 * @param {object} [opts]
 * @param {string} [opts.audioTimestamp] - 音声入力の場合の録音タイムスタンプ
 * @returns {FortuneProfile}
 */
export function analyze(birthdate, { audioTimestamp = null } = {}) {
    const zodiacEn = _getZodiac(birthdate);
    const zodiacData = ZODIAC_DATA[zodiacEn] ?? ZODIAC_DATA.aries;
    const lpn = _lifePathNumber(birthdate);
    const strategy = STRATEGY_BY_LIFEPATH[lpn] ?? STRATEGY_BY_LIFEPATH[1];
    const hint = ZODIAC_STRATEGY_HINT[zodiacEn] ?? '';
    const phrase = FORTUNE_PHRASES[Math.floor(Math.random() * FORTUNE_PHRASES.length)];

    const profile = {
        id: _genId(),
        analyzedAt: new Date().toISOString(),
        audioTimestamp: audioTimestamp,
        birthdate,
        zodiac: ZODIAC_TABLE.find(z => z.en === zodiacEn)?.name ?? zodiacEn,
        zodiacEn,
        lifePathNumber: lpn,
        personalityType: zodiacData.archetype,
        element: zodiacData.element,
        luckyColor: zodiacData.luckyColor,
        charm: zodiacData.charm,
        fortuneMessage: `あなたは${zodiacData.archetype}。${phrase} ラッキーカラーは${zodiacData.luckyColor}。`,
        strategyMemo: {
            decisionSpeed: strategy.decisionSpeed,
            preferredStyle: strategy.preferredStyle,
            taboo: strategy.taboo,
            keywords: strategy.keywords,
            hint,
        },
    };

    EventBus.emit(EVENTS.FORTUNE_READY, { profile });
    return profile;
}

// -----------------------------------------------------------------------
// 内部計算
// -----------------------------------------------------------------------
function _getZodiac(birthdate) {
    const d = new Date(birthdate);
    const m = d.getMonth() + 1;
    const day = d.getDate();
    for (const z of ZODIAC_TABLE) {
        const [sm, sd] = z.start;
        const [em, ed] = z.end;
        if ((m === sm && day >= sd) || (m === em && day <= ed)) return z.en;
    }
    return 'capricorn';
}

function _lifePathNumber(birthdate) {
    const digits = birthdate.replace(/-/g, '').split('').map(Number);
    let sum = digits.reduce((a, b) => a + b, 0);
    while (sum > 9 && sum !== 11 && sum !== 22 && sum !== 33) {
        sum = String(sum).split('').reduce((a, b) => a + Number(b), 0);
    }
    return sum > 9 ? sum % 9 || 9 : sum;
}

function _genId() {
    return `fp-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}
