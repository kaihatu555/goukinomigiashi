/**
 * storage-manager.js — 豪鬼の右足 ストレージ管理
 *
 * localStorage を抽象化し、セッションデータ（名刺・占い・攻略メモ）を
 * 一元管理する。全操作は EventBus を通じて通知される。
 *
 * キー設計:
 *   gouki_sessions_index  - string[] (セッションIDリスト)
 *   gouki_session_{id}    - SessionSchema JSON
 *   gouki_voiceprint_{id} - 声紋データ
 */

import EventBus, { EVENTS } from './event-bus.js';
import { SYSTEM } from '../../common/config.js';

const PREFIX = SYSTEM.storagePrefix;
const INDEX_KEY = `${PREFIX}sessions_index`;

// -----------------------------------------------------------------------
// セッション CRUD
// -----------------------------------------------------------------------

/**
 * セッションを保存（新規 or 上書き）する。
 * @param {SessionSchema} session
 */
export function saveSession(session) {
    session.updatedAt = new Date().toISOString();
    const key = `${PREFIX}session_${session.id}`;

    // 保存前にインデックスを更新して容量チェックを行う準備
    _updateIndex(session.id);

    try {
        const data = JSON.stringify(session);
        // 容量チェックと整理（保存前に実行可能か試みる）
        _checkCapacityAndCleanup(data.length);

        localStorage.setItem(key, data);
        EventBus.emit(EVENTS.SESSION_SAVED, { sessionId: session.id });
        return true;
    } catch (e) {
        if (e.name === 'QuotaExceededError') {
            console.warn('[storage] 容量不足。古いデータを削除して再試行します');
            _autoCleanup(true); // 強制的に1件削除
            return saveSession(session); // 再試行
        }
        console.error('[storage] 保存失敗:', e);
        return false;
    }
}

/**
 * セッションを1件読み込む。
 * @param {string} sessionId
 * @returns {SessionSchema|null}
 */
export function loadSession(sessionId) {
    const raw = localStorage.getItem(`${PREFIX}session_${sessionId}`);
    if (!raw) return null;
    try {
        const session = JSON.parse(raw);
        EventBus.emit(EVENTS.SESSION_LOADED, { session });
        return session;
    } catch {
        return null;
    }
}

/**
 * 全セッションを読み込む（新しい順）。
 * @returns {SessionSchema[]}
 */
export function loadAllSessions() {
    const index = _getIndex();
    const sessions = [];
    for (const id of index) {
        const raw = localStorage.getItem(`${PREFIX}session_${id}`);
        if (raw) {
            try { sessions.push(JSON.parse(raw)); } catch { /* skip */ }
        }
    }
    return sessions.sort((a, b) =>
        new Date(b.updatedAt) - new Date(a.updatedAt)
    );
}

/**
 * セッションを削除する。
 * @param {string} sessionId
 */
export function deleteSession(sessionId) {
    localStorage.removeItem(`${PREFIX}session_${sessionId}`);
    const index = _getIndex().filter(id => id !== sessionId);
    localStorage.setItem(INDEX_KEY, JSON.stringify(index));
}

// -----------------------------------------------------------------------
// セッションへのデータ統合（便利メソッド）
// -----------------------------------------------------------------------

/**
 * 既存セッションに名刺データをマージして保存する。
 * @param {string}       sessionId
 * @param {BusinessCard} cardData
 */
export function mergeBusinessCard(sessionId, cardData) {
    const session = loadSession(sessionId);
    if (!session) return false;
    session.businessCard = cardData;
    if (cardData.companyName && !session.clientName) {
        session.clientName = cardData.companyName;
    }
    return saveSession(session);
}

/**
 * 既存セッションに占い/攻略メモをマージして保存する。
 * @param {string}         sessionId
 * @param {FortuneProfile} fortuneData
 */
export function mergeFortuneProfile(sessionId, fortuneData) {
    const session = loadSession(sessionId);
    if (!session) return false;
    session.fortuneProfile = fortuneData;
    return saveSession(session);
}

// -----------------------------------------------------------------------
// インデックス管理
// -----------------------------------------------------------------------
function _getIndex() {
    const raw = localStorage.getItem(INDEX_KEY);
    try { return raw ? JSON.parse(raw) : []; } catch { return []; }
}

function _updateIndex(sessionId) {
    const index = _getIndex();
    if (!index.includes(sessionId)) {
        index.unshift(sessionId); // 新しいものを先頭に
        localStorage.setItem(INDEX_KEY, JSON.stringify(index));
    }
}

/**
 * 容量不足を未然に防ぎ、古いセッションを整理する。
 * @param {number} newDataLength - これから保存するデータの目安サイズ
 */
function _checkCapacityAndCleanup(newDataLength) {
    // セッション数上限（例: 50件）
    const MAX_SESSIONS = 50;
    const index = _getIndex();

    if (index.length > MAX_SESSIONS) {
        console.log(`[storage] セッション数が上限${MAX_SESSIONS}を超えました。整理します。`);
        _autoCleanup();
    }
}

/**
 * 最も古い（インデックスの末尾にある）セッションを1件削除する。
 */
function _autoCleanup(force = false) {
    const index = _getIndex();
    if (index.length === 0) return;

    const oldestId = index[index.length - 1];
    localStorage.removeItem(`${PREFIX}session_${oldestId}`);
    index.pop();
    localStorage.setItem(INDEX_KEY, JSON.stringify(index));
    console.log(`[storage] 自動整理: 古いセッション ${oldestId} を削除しました`);
}

// -----------------------------------------------------------------------
// JSDoc 型
// -----------------------------------------------------------------------
/**
 * @typedef {object} BusinessCard
 * @property {string} id
 * @property {string} scannedAt
 * @property {string} companyName
 * @property {string} personName
 * @property {string} title
 * @property {string} email
 * @property {string} phone
 * @property {string|null} imageBase64  - canvas で圧縮済みの Base64
 * @property {string} rawOcrText        - OCR生テキスト（手修正前）
 */

/**
 * @typedef {object} FortuneProfile
 * @property {string} id
 * @property {string} analyzedAt
 * @property {string} birthdate       - YYYY-MM-DD
 * @property {string} zodiac          - 星座
 * @property {number} lifePathNumber  - 数秘ライフパスナンバー
 * @property {string} personalityType - 性格タイプ名
 * @property {string} fortuneMessage  - 表向きの占いメッセージ
 * @property {string} luckyColor
 * @property {object} strategyMemo    - 裏の攻略メモ（営業担当者専用）
 * @property {string} strategyMemo.decisionSpeed   - 決断の速さ
 * @property {string} strategyMemo.preferredStyle  - 好む説明スタイル
 * @property {string} strategyMemo.taboo           - 対人タブー
 * @property {string[]} strategyMemo.keywords      - 刺さるキーワード
 */
