/**
 * node-factory.js — 豪鬼の右足 ノード生成ファクトリー
 *
 * テキストデータを受け取り、renderer.js が描画できる「ノードオブジェクト」を生成する。
 * - テーマカラー（ゴールド/ブルー）をキーワードや熱量に基づいて自動選択
 * - 座標・サイズ・重要度・浮遊パラメータを付与
 *
 * ⚠️ DOM / Canvas には一切触れない。データ生成のみ担当。
 */

import EventBus, { EVENTS } from '../core/event-bus.js';
import { THEME } from '../../common/config.js';

// -----------------------------------------------------------------------
// キーワード辞書（重要度・色判定）
// -----------------------------------------------------------------------
const GOLD_KEYWORDS = [
    '課題', '問題', '重要', '優先', '決定', '予算', '契約', '成約', '決裁',
    '目標', 'KPI', '社長', '役員', '決定権', 'クロージング',
];

const BLUE_KEYWORDS = [
    'システム', 'データ', 'トレサ', '改革', '人材', '戦略', '計画',
    '提案', '導入', 'DX', 'IT', 'AI', 'クラウド', '効率',
];

// -----------------------------------------------------------------------
// NodeFactory クラス
// -----------------------------------------------------------------------
export class NodeFactory {
    /**
     * @param {object} options
     * @param {HTMLCanvasElement} options.canvas - レイアウト計算に使うキャンバス参照
     */
    constructor({ canvas }) {
        this._canvas = canvas;
        this._nodeMap = new Map();  // id → node
    }

    /**
     * テキストからノードを生成し、EventBus に NODE_CREATED を発火する。
     * @param {object} params
     * @param {string} params.text       - ノードのラベルテキスト
     * @param {number} [params.heat]     - 熱量 0.0–1.0（音量や強調度）
     * @param {string} [params.parentId] - 親ノードID（ルートなら省略）
     * @param {string} [params.id]       - 外部指定ID（省略時は自動生成）
     * @returns {NodeObject}
     */
    create({ text, heat = 0.5, parentId = null, id = null }) {
        const nodeId = id ?? _genId();
        const color = this._resolveColor(text, heat);
        const size = this._resolveSize(text, heat);
        const importance = this._resolveImportance(text, heat);

        // 生成座標: メインエリア（左80%）の内側ランダム、かつ下端付近（浮上開始位置）
        const w = this._canvas.width * 0.8;
        const h = this._canvas.height * 0.88;
        const x = 60 + Math.random() * (w - 120);
        const y = h + size;  // 画面下から浮上開始

        const node = {
            id: nodeId,
            text,
            heat,
            color,
            glowColor: color === THEME.colors.gold ? 'rgba(255,215,0,0.5)' : 'rgba(0,191,255,0.5)',
            size,       // 基本半径(px)
            importance, // 0.0–1.0
            parentId,

            // 物理パラメータ（renderer.js が使用）
            x, y,
            vx: (Math.random() - 0.5) * 0.4,  // 初速（水平）
            vy: -(0.6 + Math.random() * 0.6),  // 初速（上向き）
            ax: 0, ay: 0,                       // 加速度（斥力計算後に設定）

            // 浮遊アニメーション
            wobblePhase: Math.random() * Math.PI * 2,  // 揺れの位相オフセット
            wobbleAmpX: 1.5 + Math.random() * 2,      // X方向の揺れ幅(px)
            wobbleAmpY: 1.0 + Math.random() * 1.5,    // Y方向の揺れ幅(px)
            wobbleSpeed: 0.006 + Math.random() * 0.008, // 揺れ速度

            // 状態フラグ
            landed: false,     // true: 目標座標に定着済み
            targetY: null,      // 定着目標Y座標（renderer が計算）
            pulseScale: 1.0,       // 音量パルスによるスケール（1.0=通常）
            pulseGlow: 0.0,       // 音量パルスによる輝度（0.0=通常）

            createdAt: Date.now(),
        };

        this._nodeMap.set(nodeId, node);
        EventBus.emit(EVENTS.NODE_CREATED, { node });
        return node;
    }

    /**
     * 登録済みノードを取得する。
     * @param {string} id
     * @returns {NodeObject | undefined}
     */
    get(id) { return this._nodeMap.get(id); }

    /** 全ノードを配列で返す */
    getAll() { return Array.from(this._nodeMap.values()); }

    /** ノードを削除する */
    remove(id) { this._nodeMap.delete(id); }

    // -----------------------------------------------------------------------
    // 内部ヘルパー
    // -----------------------------------------------------------------------

    _resolveColor(text, heat) {
        if (GOLD_KEYWORDS.some(k => text.includes(k))) return THEME.colors.gold;
        if (BLUE_KEYWORDS.some(k => text.includes(k))) return THEME.colors.blue;
        // 熱量が高い（0.75以上）はゴールド、低いはブルー
        return heat >= 0.75 ? THEME.colors.gold : THEME.colors.blue;
    }

    _resolveSize(text, heat) {
        // 文字数が多い or 熱量が高いほど大きい（16〜38px）
        const textFactor = Math.min(text.length / 12, 1);
        const heatFactor = heat;
        return Math.round(16 + (textFactor * 0.5 + heatFactor * 0.5) * 22);
    }

    _resolveImportance(text, heat) {
        const isKey = GOLD_KEYWORDS.some(k => text.includes(k))
            || BLUE_KEYWORDS.some(k => text.includes(k));
        return Math.min((isKey ? 0.4 : 0) + heat * 0.6 + (text.length > 8 ? 0.1 : 0), 1.0);
    }
}

// -----------------------------------------------------------------------
// ユーティリティ
// -----------------------------------------------------------------------
function _genId() {
    return `n-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}
