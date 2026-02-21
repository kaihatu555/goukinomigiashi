/**
 * calibration.js — 豪鬼の右足 声紋キャリブレーション
 *
 * manager.js の AUDIO_RECORDING_START イベントを受けて実際の録音を開始。
 * processor.js の音声データを分析し、2回読みが完了したら声紋を localStorage に保存。
 *
 * ⚠️ UI への通知はすべて EventBus 経由。DOM を直接触らない。
 */

import EventBus, { EVENTS } from '../core/event-bus.js';
import {
    startProcessing,
    stopProcessing,
    getFrequencyData,
    getSampleRate,
    getBinCount,
} from './processor.js';
import { SPELL_SETTINGS, SYSTEM } from '../../common/config.js';

// -----------------------------------------------------------------------
// キャリブレーション設定
// -----------------------------------------------------------------------
const REQUIRED_READS = SPELL_SETTINGS.repeatCount;  // 2回読み
const VOICE_WIN_MS = 4000;    // 1回の読みを「完了」とみなすウィンドウ時間(ms)
const SILENCE_GAP_MS = 1200;    // 読みとみなす無音ギャップ(ms)
const SAMPLE_INTERVAL = 200;     // 周波数サンプリング間隔(ms)

// -----------------------------------------------------------------------
// 内部状態
// -----------------------------------------------------------------------
let _currentRead = 0;        // 完了した読みの回数（0, 1, 2）
let _isActive = false;
let _readStartTime = null;
let _silenceTimer = null;
let _sampleTimer = null;
let _freqSamples = [];       // 1読み分の周波数サンプル
let _allReadSamples = [];       // 全読みの平均周波数サンプル
let _targetMemberId = '';

// -----------------------------------------------------------------------
// EventBus 購読の初期化（モジュールロード時に一度だけ実行）
// -----------------------------------------------------------------------
EventBus.on(EVENTS.AUDIO_RECORDING_START, onRecordingStart);
EventBus.on(EVENTS.AUDIO_RECORDING_STOP, onRecordingStop);

// VAD: 音声が検出されたら「読み開始」トリガー
EventBus.on(EVENTS.AUDIO_VOICE_DETECTED, onVoiceDetected);

// -----------------------------------------------------------------------
// ハンドラー
// -----------------------------------------------------------------------

async function onRecordingStart(data) {
    if (_isActive) return;
    _isActive = true;
    _currentRead = 0;
    _allReadSamples = [];
    _targetMemberId = data?.memberId ?? '';

    await startProcessing();
    // startProcessing がエラーを emit した場合 AUDIO_MIC_ERROR が飛ぶので
    // 以降の処理は AUDIO_VOICE_DETECTED 経由で進む
}

function onRecordingStop() {
    _cleanup();
    stopProcessing();
}

function onVoiceDetected({ volume }) {
    if (!_isActive) return;
    if (_currentRead >= REQUIRED_READS) return;
    if (_readStartTime !== null) return; // すでに1読み中

    // --- 新しい「読み」の開始 ---
    _readStartTime = Date.now();
    _freqSamples = [];

    // プログレスを manager へ通知（読み開始）
    _emitProgress(_currentRead + 1, 0);

    // サンプリング開始
    _sampleTimer = setInterval(_sampleFrequency, SAMPLE_INTERVAL);

    // VOICE_WIN_MS 後に強制的に1読み完了と見なす（声が途切れても継続できるよう）
    _silenceTimer = setTimeout(() => _completeCurrentRead(), VOICE_WIN_MS);
}

// -----------------------------------------------------------------------
// 内部: 周波数サンプリング
// -----------------------------------------------------------------------
function _sampleFrequency() {
    if (!_readStartTime) return;

    const freqData = getFrequencyData();
    if (!freqData) return;

    // 平均周波数（基本周波数の近似）を Hz に変換
    const sampleRate = getSampleRate();
    const binCount = getBinCount();
    const binHz = sampleRate / (2 * binCount);

    let weightedSum = 0;
    let totalAmp = 0;
    for (let i = 0; i < freqData.length; i++) {
        const amp = freqData[i];
        weightedSum += amp * (i * binHz);
        totalAmp += amp;
    }
    const avgHz = totalAmp > 0 ? weightedSum / totalAmp : 0;
    _freqSamples.push(avgHz);

    // プログレス更新（経過時間ベース）
    const elapsed = Date.now() - _readStartTime;
    const progress = Math.min(elapsed / VOICE_WIN_MS, 0.99);
    _emitProgress(_currentRead + 1, progress);
}

// -----------------------------------------------------------------------
// 内部: 1読み完了
// -----------------------------------------------------------------------
function _completeCurrentRead() {
    if (_sampleTimer) { clearInterval(_sampleTimer); _sampleTimer = null; }
    if (_silenceTimer) { clearTimeout(_silenceTimer); _silenceTimer = null; }

    const avgHz = _freqSamples.length > 0
        ? _freqSamples.reduce((a, b) => a + b, 0) / _freqSamples.length
        : 0;

    _allReadSamples.push({ readIndex: _currentRead + 1, avgHz, samples: _freqSamples.length });
    _currentRead++;
    _readStartTime = null;

    // プログレス 100% 通知
    _emitProgress(_currentRead, 1.0);

    if (_currentRead >= REQUIRED_READS) {
        _finishCalibration();
    }
    // REQUIRED_READS 未満なら次の AUDIO_VOICE_DETECTED を待つ
}

// -----------------------------------------------------------------------
// 内部: キャリブレーション完了（2回読み終了）
// -----------------------------------------------------------------------
function _finishCalibration() {
    _isActive = false;

    // 声紋データを生成（簡易版: 各読みの平均周波数の平均）
    const voiceprintHz = _allReadSamples.reduce((sum, r) => sum + r.avgHz, 0)
        / _allReadSamples.length;

    const voiceprint = {
        memberId: _targetMemberId,
        avgHz: voiceprintHz,
        reads: _allReadSamples,
        calibratedAt: new Date().toISOString(),
        version: 1,
    };

    // localStorage に保存
    try {
        const key = `${SYSTEM.storagePrefix}voiceprint_${_targetMemberId}`;
        localStorage.setItem(key, JSON.stringify(voiceprint));
        console.info('[calibration] 声紋保存完了 →', key, voiceprint);
    } catch (e) {
        console.warn('[calibration] localStorage 書き込み失敗:', e);
    }

    // EventBus で完了通知（manager.js が録音ボタンUI・起動ボタン活性化を処理）
    EventBus.emit(EVENTS.VOICEPRINT_REGISTERED, {
        memberId: _targetMemberId,
        voiceprint,
    });

    stopProcessing();
}

// -----------------------------------------------------------------------
// 内部: プログレス通知ヘルパー
// -----------------------------------------------------------------------
function _emitProgress(step, progress) {
    // AUDIO_RECORDING_START に乗せて専用チャンネルを使う代わりに
    // SESSION_SAVED を再利用するのは筋が悪いため、専用イベントとして AUDIO_TRANSCRIBED を流用。
    // 将来は CALIB_PROGRESS イベントを追加することを推奨。
    EventBus.emit(EVENTS.AUDIO_TRANSCRIBED, {
        _type: 'calib_progress',
        step,            // 1 or 2
        progress,        // 0.0 〜 1.0
    });
}

// -----------------------------------------------------------------------
// 内部: クリーンアップ
// -----------------------------------------------------------------------
function _cleanup() {
    _isActive = false;
    _readStartTime = null;
    if (_sampleTimer) { clearInterval(_sampleTimer); _sampleTimer = null; }
    if (_silenceTimer) { clearTimeout(_silenceTimer); _silenceTimer = null; }
}
