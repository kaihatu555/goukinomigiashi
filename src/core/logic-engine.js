/**
 * logic-engine.js — 豪鬼の右足 テキスト解析・タスク抽出エンジン
 *
 * 担当する責務:
 *   1. テキストから重要キーワードを抽出 → KEYWORD_EXTRACTED 発火
 *   2. キーワードを NodeFactory 経由で浮上させる → NODE_CREATED 発火
 *   3. タスク（宿題）パターンを検出 → TASK_DETECTED 発火
 *
 * ⚠️ 描画・音声・DOM には一切触れない。解析とイベント発火のみ。
 */

import EventBus, { EVENTS } from './event-bus.js';
import { MODE_DICT, TASK_PATTERNS } from '../../common/config.js';

// -----------------------------------------------------------------------
// 設定
// -----------------------------------------------------------------------
const MAX_NODES_PER_ANALYSIS = 5;    // 1回の解析で最大浮上ノード数
const NODE_STAGGER_MS = 600;  // ノード浮上の時差(ms)（美しい順次出現）
const DEDUP_WINDOW_MS = 8000; // 同一キーワードを重複抽出しない時間窓(ms)

// -----------------------------------------------------------------------
// 内部状態
// -----------------------------------------------------------------------
let _currentMode = '';    // アクティブな商談モードID
let _recentKeywords = [];   // { word, time } — 重複除去用タームバッグ
let _nodeFactoryRef = null; // NodeFactory インスタンス（外部から注入）
let _taskList = [];   // 検出済みタスク（renderer が参照）

// -----------------------------------------------------------------------
// 初期化
// -----------------------------------------------------------------------

/**
 * エンジンを初期化する。
 * @param {object} params
 * @param {string} params.mode          - 商談モードID（MODES.id）
 * @param {object} params.nodeFactory   - NodeFactory インスタンス
 */
export function init({ mode, nodeFactory }) {
    _currentMode = mode;
    _nodeFactoryRef = nodeFactory;
    _recentKeywords = [];
    _taskList = [];
    console.log('[logic-engine] 初期化完了 mode:', mode);
}

/**
 * テキストを解析し、キーワード抽出とタスク検出を実行する。
 * メインエントリポイント。
 * @param {string} text - 解析対象テキスト（発話・入力）
 * @param {object} [options]
 * @param {number} [options.baseHeat] - 基本熱量 0.0–1.0（音量等から渡す）
 * @returns {{ keywords: string[], tasks: object[] }}
 */
export function analyze(text, { baseHeat = 0.5 } = {}) {
    if (!text || typeof text !== 'string') return { keywords: [], tasks: [] };

    const keywords = _extractKeywords(text, baseHeat);
    const tasks = _detectTasks(text);

    // キーワード → ノードとして浮上（時差あり）
    keywords.slice(0, MAX_NODES_PER_ANALYSIS).forEach((kw, i) => {
        setTimeout(() => {
            if (_nodeFactoryRef) {
                _nodeFactoryRef.create({ text: kw.word, heat: kw.heat });
            }
            EventBus.emit(EVENTS.KEYWORD_EXTRACTED, { word: kw.word, heat: kw.heat });
        }, i * NODE_STAGGER_MS);
    });

    // タスク → TASK_DETECTED 発火
    tasks.forEach(task => {
        _taskList.push(task);
        EventBus.emit(EVENTS.TASK_DETECTED, { task });
    });

    return { keywords: keywords.map(k => k.word), tasks };
}

/**
 * シミュレーター: サンプルテキストを自動的に analyze() に通す。
 * 外部 AI API 未連携の状態でも動作確認できる。
 * @param {string} [mode] - 省略時は _currentMode を使用
 */
export function runSimulator(mode) {
    const m = mode ?? _currentMode;
    const samples = _getSimulatorSamples(m);
    console.log('[logic-engine] シミュレーター起動 mode:', m);

    samples.forEach((sample, i) => {
        setTimeout(() => {
            console.log('[logic-engine][SIM]', sample);
            analyze(sample, { baseHeat: 0.5 + Math.random() * 0.4 });
        }, i * 2500);  // 2.5秒ごとに1文ずつ
    });
}

/**
 * 現在のタスクリストを返す。
 * @returns {TaskItem[]}
 */
export function getTaskList() { return [..._taskList]; }

/**
 * タスクを完了済みにマークする。
 * @param {string} taskId
 */
export function completeTask(taskId) {
    const t = _taskList.find(t => t.id === taskId);
    if (t) {
        t.done = true;
        EventBus.emit(EVENTS.MAP_UPDATE, { reason: 'task_completed', taskId });
    }
}

// -----------------------------------------------------------------------
// キーワード抽出（内部）
// -----------------------------------------------------------------------

/**
 * @param {string} text
 * @param {number} baseHeat
 * @returns {{ word: string, heat: number }[]}
 */
function _extractKeywords(text, baseHeat) {
    const now = Date.now();
    const dict = _buildDict(_currentMode);
    const found = [];

    // 重複除去ウィンドウ更新
    _recentKeywords = _recentKeywords.filter(r => now - r.time < DEDUP_WINDOW_MS);

    for (const entry of dict) {
        if (!text.includes(entry.word)) continue;
        if (_recentKeywords.some(r => r.word === entry.word)) continue; // 重複スキップ

        const adjustedHeat = Math.min(entry.heat * (0.8 + baseHeat * 0.4), 1.0);
        found.push({ word: entry.word, heat: adjustedHeat });
        _recentKeywords.push({ word: entry.word, time: now });
    }

    // 重要度（heat）降順でソート
    found.sort((a, b) => b.heat - a.heat);
    return found;
}

/**
 * モードIDに応じた辞書配列を生成する（モード固有 + ユニバーサル結合）。
 * @param {string} modeId
 * @returns {{ word: string, heat: number }[]}
 */
function _buildDict(modeId) {
    const universal = MODE_DICT._universal?.keywords ?? [];
    const modePart = MODE_DICT[modeId]?.keywords ?? [];
    // モード固有を先に（高優先）、ユニバーサルを後ろに結合
    return [...modePart, ...universal];
}

// -----------------------------------------------------------------------
// タスク検出（内部）
// -----------------------------------------------------------------------

/**
 * @param {string} text
 * @returns {TaskItem[]}
 */
function _detectTasks(text) {
    const results = [];

    for (const pattern of TASK_PATTERNS) {
        const match = text.match(pattern.pattern);
        if (!match) continue;

        const label = (match[1] || match[2] || match[0]).trim().slice(0, 30);
        const task = {
            id: _genId(),
            patternId: pattern.id,
            label: `${pattern.icon} ${label}`,
            fullText: match[0].trim(),
            priority: pattern.priority,
            icon: pattern.icon,
            done: false,
            detectedAt: new Date().toISOString(),
        };
        results.push(task);
    }
    return results;
}

// -----------------------------------------------------------------------
// シミュレーターサンプル文
// -----------------------------------------------------------------------
function _getSimulatorSamples(modeId) {
    const base = {
        strategy: [
            '経営課題として人材不足とコスト削減が挙げられています。',
            '予算は来期の中期計画に組み込む予定です。決裁は来週までにお願いします。',
            'KPIの達成に向けて、競合他社との差別化が急務です。',
            '提案書を金曜日までにお送りします。担当は営業Aが担当します。',
            'ROIを明確にしてDX推進の根拠を示す必要があります。',
        ],
        food_trace: [
            'トレーサビリティの整備が法規制対応として急務です。',
            '異物混入のリスクに備え、ロット管理を強化したい。',
            '産地証明のデータ連携について、次回改めて資料をお送りします。',
            'HACCPの認証取得までに体制を整える予定です。',
            'QRコードを活用したサプライチェーンの可視化を検討しています。',
        ],
        hr_reform: [
            '離職率が昨年比で20%上昇しており、採用コストが問題です。',
            '人材育成のスキルマップを来月末までに作成します。',
            'エンゲージメント向上のため評価制度を見直す予定です。',
            'リスキリングを全社導入する担当は人事部が担当します。',
            '組織改革の計画書を来週の役員会で提示します。',
        ],
    };
    return base[modeId] ?? base.strategy;
}

// -----------------------------------------------------------------------
// ユーティリティ
// -----------------------------------------------------------------------
function _genId() {
    return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}

// -----------------------------------------------------------------------
// JSDoc 型
// -----------------------------------------------------------------------
/**
 * @typedef {object} TaskItem
 * @property {string}  id
 * @property {string}  patternId
 * @property {string}  label
 * @property {string}  fullText
 * @property {'high'|'medium'|'low'} priority
 * @property {string}  icon
 * @property {boolean} done
 * @property {string}  detectedAt
 */
