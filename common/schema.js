/**
 * schema.js — 豪鬼の右足 データスキーマ定義
 * 商談データ（セッション）の JSON 構造テンプレートを定義する。
 * 保存・読み込み時はこのスキーマに準拠すること。
 */

// -----------------------------------------------------------------------
// ファクトリ関数 — スキーマ準拠のオブジェクトを生成する
// -----------------------------------------------------------------------

/**
 * 新規商談セッションを生成する。
 * @param {object} params
 * @param {string} params.memberId   - 担当者ID（MEMBERS.id）
 * @param {string} params.mode       - 商談モードID（MODES.id）
 * @param {string} [params.clientName] - 顧客名（任意）
 * @returns {SessionSchema}
 */
export function createSession({ memberId, mode, clientName = '' }) {
    return {
        id: generateId(),
        version: 1,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        memberId,
        mode,
        clientName,
        status: 'active',       // 'active' | 'completed' | 'archived'
        transcript: [],
        mindMap: createMindMap(),
        spellsUsed: [],
        notes: '',
        tags: [],
        businessCard: null,   // BusinessCard | null
        fortuneProfile: null,   // FortuneProfile | null
    };
}

/**
 * 文字起こしエントリを生成する。
 * @param {object} params
 * @param {string} params.speaker   - 話者ラベル（'member' | 'client' | 'unknown'）
 * @param {string} params.text      - 発話テキスト
 * @param {number} [params.confidence] - 音声認識の信頼度 0–1
 * @returns {TranscriptEntry}
 */
export function createTranscriptEntry({ speaker, text, confidence = 1.0 }) {
    return {
        id: generateId(),
        timestamp: new Date().toISOString(),
        speaker,
        text,
        confidence,
        voiceprintMatch: null,   // 声紋マッチ結果（登録済みの場合）
    };
}

/**
 * マインドマップの初期構造を生成する。
 * @returns {MindMapSchema}
 */
export function createMindMap() {
    return {
        rootNodeId: 'root',
        nodes: {
            root: {
                id: 'root',
                label: '商談メモ',
                parentId: null,
                children: [],
                color: null,
                note: '',
                createdAt: new Date().toISOString(),
            },
        },
    };
}

/**
 * マインドマップのノードを生成する。
 * @param {object} params
 * @param {string} params.label    - ノードラベル
 * @param {string} params.parentId - 親ノードID
 * @param {string} [params.color]  - ノードカラー（CSS color）
 * @returns {MindMapNode}
 */
export function createMindMapNode({ label, parentId, color = null }) {
    return {
        id: generateId(),
        label,
        parentId,
        children: [],
        color,
        note: '',
        createdAt: new Date().toISOString(),
    };
}

/**
 * 声紋プロファイルを生成する。
 * @param {object} params
 * @param {string} params.memberId - 担当者ID
 * @param {string} params.label    - 表示名
 * @returns {VoiceprintProfile}
 */
export function createVoiceprintProfile({ memberId, label }) {
    return {
        id: generateId(),
        memberId,
        label,
        registeredAt: new Date().toISOString(),
        featureVector: null,   // Float32Array を Base64 でシリアライズして格納
    };
}

// -----------------------------------------------------------------------
// ユーティリティ
// -----------------------------------------------------------------------

/** @returns {string} — タイムスタンプベースのユニークID */
function generateId() {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// -----------------------------------------------------------------------
// JSDoc 型定義（参照用）
// -----------------------------------------------------------------------

/**
 * @typedef {object} SessionSchema
 * @property {string}   id
 * @property {number}   version
 * @property {string}   createdAt
 * @property {string}   updatedAt
 * @property {string}   memberId
 * @property {string}   mode
 * @property {string}   clientName
 * @property {'active'|'completed'|'archived'} status
 * @property {TranscriptEntry[]} transcript
 * @property {MindMapSchema}     mindMap
 * @property {string[]}          spellsUsed
 * @property {string}            notes
 * @property {string[]}          tags
 */

/**
 * @typedef {object} TranscriptEntry
 * @property {string} id
 * @property {string} timestamp
 * @property {'member'|'client'|'unknown'} speaker
 * @property {string} text
 * @property {number} confidence
 * @property {string|null} voiceprintMatch
 */

/**
 * @typedef {object} MindMapSchema
 * @property {string}              rootNodeId
 * @property {Object.<string, MindMapNode>} nodes
 */

/**
 * @typedef {object} MindMapNode
 * @property {string}      id
 * @property {string}      label
 * @property {string|null} parentId
 * @property {string[]}    children
 * @property {string|null} color
 * @property {string}      note
 * @property {string}      createdAt
 */

/**
 * @typedef {object} VoiceprintProfile
 * @property {string}      id
 * @property {string}      memberId
 * @property {string}      label
 * @property {string}      registeredAt
 * @property {string|null} featureVector
 */
