/**
 * event-bus.js — 豪鬼の右足 通信ハブ
 * 各モジュールが直接干渉せず「信号（Event）」でやり取りする Pub/Sub パターン実装。
 *
 * ルール：モジュール間は必ずこのバスを経由すること。直接参照禁止。
 */

const EventBus = (() => {
    /** @type {Map<string, Set<Function>>} */
    const _listeners = new Map();

    /**
     * イベントを発火する。
     * @param {string} event - イベント名
     * @param {*} data - 任意のペイロード
     */
    function emit(event, data) {
        if (!_listeners.has(event)) return;
        _listeners.get(event).forEach(cb => {
            try {
                cb(data);
            } catch (err) {
                console.error(`[EventBus] Error in listener for "${event}":`, err);
            }
        });
    }

    /**
     * イベントを監視する。
     * @param {string} event - イベント名
     * @param {Function} callback - 受信時に呼ばれるコールバック
     * @returns {Function} 購読解除関数
     */
    function on(event, callback) {
        if (!_listeners.has(event)) {
            _listeners.set(event, new Set());
        }
        _listeners.get(event).add(callback);

        // 購読解除関数を返す
        return () => off(event, callback);
    }

    /**
     * イベントリスナーを解除する。
     * @param {string} event - イベント名
     * @param {Function} callback - 解除するコールバック
     */
    function off(event, callback) {
        if (!_listeners.has(event)) return;
        _listeners.get(event).delete(callback);
    }

    /**
     * 一度だけ受信する監視。
     * @param {string} event - イベント名
     * @param {Function} callback - 受信時に呼ばれるコールバック（1回のみ）
     */
    function once(event, callback) {
        const unsubscribe = on(event, (data) => {
            callback(data);
            unsubscribe();
        });
    }

    return { emit, on, off, once };
})();

export default EventBus;

// -----------------------------------------------------------------------
// 定義済みイベント名 — 全モジュールはこれを参照して文字列ミスを防ぐ
// -----------------------------------------------------------------------
export const EVENTS = {
    // 音声
    AUDIO_RECORDING_START: 'audio:recording:start',
    AUDIO_RECORDING_STOP: 'audio:recording:stop',
    AUDIO_TRANSCRIBED: 'audio:transcribed',
    VOICEPRINT_REGISTERED: 'audio:voiceprint:registered',
    AUDIO_VOICE_DETECTED: 'audio:voice:detected',   // VAD — 音声アクティビティ検出
    AUDIO_VOLUME_TICK: 'audio:volume:tick',       // 毎フレームの音量（0–1）
    AUDIO_MIC_ERROR: 'audio:mic:error',         // マイク取得失敗

    // 商談
    SESSION_STARTED: 'session:started',
    SESSION_ENDED: 'session:ended',
    SESSION_SAVED: 'session:saved',

    // マインドマップ / 描画エンジン
    MAP_NODE_ADDED: 'map:node:added',
    MAP_NODE_UPDATED: 'map:node:updated',
    MAP_EXPORTED: 'map:exported',
    NODE_CREATED: 'map:node:created',    // 新ノードが浮かび上がる
    MAP_UPDATE: 'map:updated',          // 描画内容が更新された

    // ロジックエンジン
    KEYWORD_EXTRACTED: 'logic:keyword',           // 重要キーワード抽出
    TASK_DETECTED: 'logic:task:detected',     // タスク（宿題）検出

    // 名刺OCR
    CARD_SCANNED: 'card:scanned',            // OCR解析完了
    CARD_CONFIRMED: 'card:confirmed',          // 手修正後に確定
    CARD_NODE_REQUESTED: 'card:node:requested',     // キャンバスへ吸い込み演出要求

    // 占い・戦略エンジン
    FORTUNE_READY: 'fortune:ready',           // 占い結果生成完了

    // ストレージ
    SESSION_LOADED: 'session:loaded',          // セッション読み込み完了

    // UI
    UI_MODE_CHANGED: 'ui:mode:changed',
    UI_MEMBER_SELECTED: 'ui:member:selected',
    UI_SPELL_TRIGGERED: 'ui:spell:triggered',

    // 管理
    ADMIN_LOG_UPDATED: 'admin:log:updated',
};
