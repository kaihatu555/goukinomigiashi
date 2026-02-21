/**
 * processor.js — 豪鬼の右足 音声処理エンジン
 *
 * Web Audio API でマイク入力を取得し、以下を担う:
 *   - VAD（ボイスアクティビティ検出）: 閾値以上の音量で AUDIO_VOICE_DETECTED を発火
 *   - 音量ティック: 毎フレーム AUDIO_VOLUME_TICK を発火（UI の呼吸感に利用）
 *   - スペクトラム解析: analyserNode.getByteFrequencyData() でマップ描画エンジンへ提供
 *
 * ⚠️ このモジュールは UI を一切直接操作しない。通信は必ず EventBus 経由。
 */

import EventBus, { EVENTS } from '../core/event-bus.js';

// -----------------------------------------------------------------------
// VAD 設定
// -----------------------------------------------------------------------
const VAD_THRESHOLD = 0.05;   // 0.0–1.0 (RMS 値)。これ以上を「発話」と判定
const VAD_HOLD_MS = 200;    // 音声検出後、無音になってもVAD継続する時間(ms)
const FFT_SIZE = 2048;   // スペクトラム解析の精度（2のべき乗）
const SMOOTHING = 0.8;    // analyserNode の時定数（0: 瞬時応答 / 1: 超スムーズ）

// -----------------------------------------------------------------------
// プライベート状態
// -----------------------------------------------------------------------
let _audioCtx = null;   // AudioContext
let _analyserNode = null;   // AnalyserNode
let _sourceNode = null;   // MediaStreamAudioSourceNode
let _stream = null;   // MediaStream（マイク）
let _rafId = null;   // requestAnimationFrame ID
let _isRunning = false;
let _vadActive = false;
let _vadHoldTimer = null;
let _freqData = null;   // Uint8Array — スペクトラムデータ（外部参照用）
let _timeData = null;   // Uint8Array — 波形データ

// -----------------------------------------------------------------------
// パブリック API
// -----------------------------------------------------------------------

/**
 * マイクを開いて音声処理を開始する。
 * @returns {Promise<void>}
 */
export async function startProcessing() {
    if (_isRunning) return;

    try {
        _stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch (err) {
        const reason = err.name === 'NotAllowedError' ? 'permission_denied'
            : err.name === 'NotFoundError' ? 'no_device'
                : 'unknown';
        console.warn('[processor] マイク取得失敗:', err);
        EventBus.emit(EVENTS.AUDIO_MIC_ERROR, { reason, originalError: err.message });
        return;
    }

    _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    _analyserNode = _audioCtx.createAnalyser();
    _analyserNode.fftSize = FFT_SIZE;
    _analyserNode.smoothingTimeConstant = SMOOTHING;

    _freqData = new Uint8Array(_analyserNode.frequencyBinCount);
    _timeData = new Uint8Array(_analyserNode.frequencyBinCount);

    _sourceNode = _audioCtx.createMediaStreamSource(_stream);
    _sourceNode.connect(_analyserNode);
    // AnalyserNode は destination に繋がない → スピーカーにはフィードバックしない

    _isRunning = true;
    _tick();

    console.log('[processor] 音声処理開始 sampleRate:', _audioCtx.sampleRate);
}

/**
 * 音声処理を停止してリソースを解放する。
 */
export function stopProcessing() {
    if (!_isRunning) return;
    _isRunning = false;

    if (_rafId) { cancelAnimationFrame(_rafId); _rafId = null; }
    if (_vadHoldTimer) { clearTimeout(_vadHoldTimer); _vadHoldTimer = null; }
    if (_stream) { _stream.getTracks().forEach(t => t.stop()); _stream = null; }
    if (_sourceNode) { _sourceNode.disconnect(); _sourceNode = null; }
    if (_audioCtx) { _audioCtx.close(); _audioCtx = null; }

    _analyserNode = null;
    _freqData = null;
    _timeData = null;
    _vadActive = false;

    console.log('[processor] 音声処理停止');
}

/**
 * 最新の周波数データを返す（描画エンジン向け）。
 * @returns {Uint8Array | null}
 */
export function getFrequencyData() {
    if (!_analyserNode || !_freqData) return null;
    _analyserNode.getByteFrequencyData(_freqData);
    return _freqData;
}

/**
 * 最新の波形データを返す（描画エンジン向け）。
 * @returns {Uint8Array | null}
 */
export function getTimeDomainData() {
    if (!_analyserNode || !_timeData) return null;
    _analyserNode.getByteTimeDomainData(_timeData);
    return _timeData;
}

/**
 * 現在のサンプルレートを返す（calibration.js での平均周波数計算に利用）。
 * @returns {number}
 */
export function getSampleRate() {
    return _audioCtx?.sampleRate ?? 0;
}

/**
 * AnalyserNode の frequencyBinCount を返す（外部ループ向け）。
 * @returns {number}
 */
export function getBinCount() {
    return _analyserNode?.frequencyBinCount ?? 0;
}

// -----------------------------------------------------------------------
// プライベート: メインループ
// -----------------------------------------------------------------------
function _tick() {
    if (!_isRunning) return;
    _rafId = requestAnimationFrame(_tick);

    if (!_analyserNode) return;

    // 時間領域データ → RMS 計算
    _analyserNode.getByteTimeDomainData(_timeData);
    const rms = _calcRMS(_timeData);

    // 音量ティック（0–1 に正規化）
    const volume = Math.min(rms / 128, 1); // 128 = 8bit中心値
    EventBus.emit(EVENTS.AUDIO_VOLUME_TICK, { volume, rms });

    // VAD
    if (volume >= VAD_THRESHOLD) {
        if (!_vadActive) {
            _vadActive = true;
            EventBus.emit(EVENTS.AUDIO_VOICE_DETECTED, { volume, rms });
        }
        // ホールドタイマーをリセット
        if (_vadHoldTimer) clearTimeout(_vadHoldTimer);
        _vadHoldTimer = setTimeout(() => { _vadActive = false; }, VAD_HOLD_MS);
    }
}

/**
 * 時間領域バッファから RMS を計算する。
 * @param {Uint8Array} buf
 * @returns {number}
 */
function _calcRMS(buf) {
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
        const s = (buf[i] - 128) / 128; // -1.0 〜 1.0 に正規化
        sum += s * s;
    }
    return Math.sqrt(sum / buf.length);
}
