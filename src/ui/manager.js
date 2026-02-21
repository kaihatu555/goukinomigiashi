/**
 * manager.js — 豪鬼の右足 UIマネージャー（第6指令：OCR・占い統合版）
 *
 * - OCR・占い・ストレージ管理の各エンジンを統合
 * - セッションデータの永続化 (storage-manager.js)
 * - 名刺スキャン演出のための Bus イベント中継
 */

import EventBus, { EVENTS } from '../core/event-bus.js';
import { MEMBERS, MODES, SPELL_SETTINGS } from '../../common/config.js';
import { createSession } from '../../common/schema.js';

// 各種エンジン（静的 import 可能なものは上に）
import * as Storage from '../core/storage-manager.js';
import * as Fortune from '../core/fortune-engine.js';
import * as OCR from '../core/ocr-scanner.js';

// calibration.js を import するだけで EventBus 購読が自動的に有効になる
import '../audio/calibration.js';

// 遅延 import 用変数
let _renderer = null;
let _nodeFactory = null;
let _logicEngine = null;

// -----------------------------------------------------------------------
// DOM参照（セットアップ画面）
// -----------------------------------------------------------------------
const selMember = document.getElementById('select-member');
const selMode = document.getElementById('select-mode');
const inpCompany = document.getElementById('input-company');
const inpCount = document.getElementById('input-count');
const spellText = document.getElementById('spell-text');
const btnRecord = document.getElementById('btn-record');
const btnLaunch = document.getElementById('btn-launch');
const statusBar = document.getElementById('status-bar');

const step1El = document.getElementById('step-1');
const step2El = document.getElementById('step-2');
const fill1 = document.getElementById('fill-1');
const fill2 = document.getElementById('fill-2');
const pct1 = document.getElementById('step-1-pct');
const pct2 = document.getElementById('step-2-pct');
const badge1 = document.getElementById('badge-1');
const badge2 = document.getElementById('badge-2');
const track1 = step1El.querySelector('[role="progressbar"]');
const track2 = step2El.querySelector('[role="progressbar"]');

// DOM参照（セッション画面）
const screenSetup = document.getElementById('screen-setup');
const screenSession = document.getElementById('screen-session');
const sessionCanvas = document.getElementById('session-canvas');
const hudMember = document.getElementById('hud-member');
const hudMode = document.getElementById('hud-mode');
const hudClient = document.getElementById('hud-client');
const hudVol = document.getElementById('hud-vol');
const btnAddNode = document.getElementById('btn-add-node');

// DOM参照（名刺OCR）
const btnScanFAB = document.getElementById('btn-scan-card');
const cardModal = document.getElementById('card-modal');
const btnCardClose = document.getElementById('card-modal-close');
const btnScanFile = document.getElementById('btn-scan-file');
const btnScanCam = document.getElementById('btn-scan-cam');
const fileInput = document.getElementById('scan-file-input');
const camWrap = document.getElementById('cam-preview-wrap');
const camVideo = document.getElementById('cam-video');
const camCanvas = document.getElementById('cam-snap-canvas');
const btnShutter = document.getElementById('btn-shutter');
const ocrLoading = document.getElementById('ocr-loading');
const cardImgPreview = document.getElementById('card-img-preview');
const btnCardSave = document.getElementById('btn-card-save');

const cfCompany = document.getElementById('cf-company');
const cfName = document.getElementById('cf-name');
const cfTitle = document.getElementById('cf-title');
const cfEmail = document.getElementById('cf-email');
const cfPhone = document.getElementById('cf-phone');

// DOM参照（占い）
const btnFortuneFAB = document.getElementById('btn-fortune');
const fortuneModal = document.getElementById('fortune-modal');
const btnFortuneClose = document.getElementById('fortune-modal-close');
const fortuneBirth = document.getElementById('fortune-birthdate');
const btnFortuneRun = document.getElementById('btn-fortune-run');
const btnFortuneVoice = document.getElementById('btn-fortune-voice');
const fortuneResult = document.getElementById('fortune-result');
const btnFortuneSave = document.getElementById('btn-fortune-save');

const frZodiac = document.getElementById('fr-zodiac');
const frType = document.getElementById('fr-type');
const frMsg = document.getElementById('fr-msg');
const frColor = document.getElementById('fr-color');

const srDecision = document.getElementById('sr-decision');
const srStyle = document.getElementById('sr-style');
const srTaboo = document.getElementById('sr-taboo');
const srHint = document.getElementById('sr-hint');
const srKeywords = document.getElementById('sr-keywords');

// -----------------------------------------------------------------------
// 状態管理
// -----------------------------------------------------------------------
const state = {
    memberId: '',
    mode: '',
    company: '',
    count: '',
    calibDone: false,
    isRecording: false,
    calibStep: 0,
    session: null,
};

let _currentVolume = 0;
let _breathRafId = null;
let _inSession = false;

// -----------------------------------------------------------------------
// 初期化
// -----------------------------------------------------------------------
function init() {
    populateMembers();
    populateModes();
    populateSpell();
    bindDOMEvents();
    bindBusEvents();
    updateLaunchState();
}

function populateMembers() {
    MEMBERS.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.name;
        selMember.appendChild(opt);
    });
}

function populateModes() {
    MODES.forEach(m => {
        const opt = document.createElement('option');
        opt.value = m.id;
        opt.textContent = m.label;
        selMode.appendChild(opt);
    });
}

function populateSpell() {
    const tmpl = SPELL_SETTINGS.templates[0];
    spellText.textContent = tmpl?.text ?? '（呪文が設定されていません）';
    if (tmpl && tmpl.text.length > SPELL_SETTINGS.maxChars) {
        console.warn('[manager] 呪文が maxChars を超えています');
    }
}

// -----------------------------------------------------------------------
// DOM イベントバインド
// -----------------------------------------------------------------------
function bindDOMEvents() {
    selMember.addEventListener('change', onMemberChange);
    selMode.addEventListener('change', onModeChange);
    inpCompany.addEventListener('input', onCompanyInput);
    inpCount.addEventListener('input', onCountInput);
    btnRecord.addEventListener('click', onRecordClick);
    btnLaunch.addEventListener('click', onLaunchClick);
    btnAddNode.addEventListener('click', onAddNodeClick);

    // テキスト解析入力（セッション画面にある場合）
    const analyzeInput = document.getElementById('analyze-input');
    const analyzeBtn = document.getElementById('analyze-btn');
    if (analyzeInput && analyzeBtn) {
        analyzeBtn.addEventListener('click', () => {
            const text = analyzeInput.value.trim();
            if (!text || !_logicEngine) return;
            _logicEngine.analyze(text, { baseHeat: 0.65 });
            analyzeInput.value = '';
        });
        analyzeInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                analyzeBtn.click();
            }
        });
    }

    bindOCRModalEvents();
    bindFortuneModalEvents();
}

function bindOCRModalEvents() {
    btnScanFAB.addEventListener('click', () => cardModal.classList.add('is-open'));
    btnCardClose.addEventListener('click', () => {
        cardModal.classList.remove('is-open');
        OCR.stopCamera();
        camWrap.classList.remove('is-active');
    });

    btnScanFile.addEventListener('click', () => {
        btnScanFile.classList.add('active');
        btnScanCam.classList.remove('active');
        camWrap.classList.remove('is-active');
        OCR.stopCamera();
        fileInput.click();
    });

    btnScanCam.addEventListener('click', async () => {
        btnScanCam.classList.add('active');
        btnScanFile.classList.remove('active');
        camWrap.classList.add('is-active');
        try {
            await OCR.scanFromCamera(camVideo, camCanvas);
        } catch (e) {
            setStatus('カメラの起動に失敗しました', 'error');
        }
    });

    fileInput.addEventListener('change', async (e) => {
        if (!e.target.files?.[0]) return;
        _showOcrLoading(true);
        try {
            await OCR.scanFromFile(e.target.files[0]);
        } catch (err) {
            setStatus('OCR解析に失敗しました', 'error');
            _showOcrLoading(false);
        }
    });

    btnShutter.addEventListener('click', async () => {
        _showOcrLoading(true);
        try {
            await OCR.captureAndOcr(camVideo, camCanvas);
            OCR.stopCamera();
            camWrap.classList.remove('is-active');
        } catch (err) {
            setStatus('キャプチャ失敗', 'error');
            _showOcrLoading(false);
        }
    });

    btnCardSave.addEventListener('click', onSaveCard);
}

function bindFortuneModalEvents() {
    btnFortuneFAB.addEventListener('click', () => fortuneModal.classList.add('is-open'));
    btnFortuneClose.addEventListener('click', () => {
        fortuneModal.classList.remove('is-open');
    });

    btnFortuneRun.addEventListener('click', () => {
        const bday = fortuneBirth.value;
        if (!bday) return setStatus('生年月日を入力してください', 'warn');
        Fortune.analyze(bday);
    });

    btnFortuneSave.addEventListener('click', onSaveFortune);

    // 音声入力ボタン (簡易モック — 音声認識実装時に拡張)
    btnFortuneVoice.addEventListener('click', () => {
        btnFortuneVoice.classList.add('is-listening');
        btnFortuneVoice.textContent = '聴取中… (19XX年X月X日 と話してください)';
        setStatus('音声入力を待機中...', '');
        // 本来は VAD/SpeechRecognition 連携
        setTimeout(() => {
            btnFortuneVoice.classList.remove('is-listening');
            btnFortuneVoice.textContent = '🎤 音声で入力する';
            setStatus('サンプル音声を認識しました(1985-05-15)', 'ok');
            fortuneBirth.value = '1985-05-15';
            Fortune.analyze('1985-05-15', { audioTimestamp: new Date().toISOString() });
        }, 3000);
    });
}

function _showOcrLoading(show) {
    ocrLoading.classList.toggle('is-active', show);
    cardImgPreview.classList.toggle('has-image', !show);
}

function onMemberChange(e) {
    state.memberId = e.target.value;
    EventBus.emit(EVENTS.UI_MEMBER_SELECTED, { memberId: state.memberId });
    updateLaunchState();
}
function onModeChange(e) {
    state.mode = e.target.value;
    EventBus.emit(EVENTS.UI_MODE_CHANGED, { mode: state.mode });
    updateLaunchState();
}
function onCompanyInput(e) { state.company = e.target.value.trim(); updateLaunchState(); }
function onCountInput(e) { state.count = e.target.value.trim(); updateLaunchState(); }

// -----------------------------------------------------------------------
// 録音ボタン
// -----------------------------------------------------------------------
function onRecordClick() {
    if (state.isRecording || state.calibDone) return;

    state.isRecording = true;
    btnRecord.classList.add('is-recording');
    btnRecord.setAttribute('aria-pressed', 'true');
    btnRecord.querySelector('.btn-record__label').textContent =
        '録音中 — 呪文を読み上げてください…';

    step1El.classList.add('is-active');
    badge1.textContent = 'SYNCING…';

    EventBus.emit(EVENTS.AUDIO_RECORDING_START, { memberId: state.memberId });
    setStatus('1回目の読み上げを認識中…', 'warn');
    _startBreathLoop();
}

// -----------------------------------------------------------------------
// EventBus 購読（音声エンジン / 描画エンジンからの通知）
// -----------------------------------------------------------------------
function bindBusEvents() {
    // キャリブレーション進捗
    EventBus.on(EVENTS.AUDIO_TRANSCRIBED, (data) => {
        if (data?._type !== 'calib_progress') return;
        const { step, progress } = data;
        const pct = Math.round(progress * 100);

        if (step === 1) {
            fill1.style.width = `${pct}%`;
            pct1.textContent = `${pct}%`;
            track1.setAttribute('aria-valuenow', pct);
            if (pct >= 100) {
                step1El.classList.remove('is-active');
                step1El.classList.add('is-done');
                badge1.textContent = 'SYNCED ✓';
                state.calibStep = 1;
                setStatus('2回目の読み上げで声紋を固定します', 'warn');
                setTimeout(() => step2El.classList.add('is-active'), 400);
                badge2.textContent = 'FIXING…';
            }
        } else if (step === 2) {
            fill2.style.width = `${pct}%`;
            pct2.textContent = `${pct}%`;
            track2.setAttribute('aria-valuenow', pct);
            if (pct >= 100) {
                step2El.classList.remove('is-active');
                step2El.classList.add('is-done');
                badge2.textContent = 'FIXED ✓';
            }
        }
    });

    // 声紋登録完了
    EventBus.on(EVENTS.VOICEPRINT_REGISTERED, () => {
        state.isRecording = false;
        state.calibDone = true;
        state.calibStep = 2;

        btnRecord.classList.remove('is-recording');
        btnRecord.setAttribute('aria-pressed', 'false');
        btnRecord.querySelector('.btn-record__label').textContent = 'キャリブレーション完了';
        btnRecord.disabled = true;

        _stopBreathLoop();
        setStatus('キャリブレーション完了 — 起動準備が整いました', 'ok');
        updateLaunchState();
    });

    // マイクエラー
    EventBus.on(EVENTS.AUDIO_MIC_ERROR, ({ reason }) => {
        state.isRecording = false;
        btnRecord.classList.remove('is-recording');
        btnRecord.setAttribute('aria-pressed', 'false');
        btnRecord.querySelector('.btn-record__label').textContent = '録音開始 — リトライ';

        const msg = reason === 'permission_denied'
            ? '⚠ マイクを許可してください — ブラウザの設定を確認してください'
            : reason === 'no_device'
                ? '⚠ マイクが見つかりません — デバイスを接続してください'
                : '⚠ マイクの取得に失敗しました';

        setStatus(msg, 'error');
        _stopBreathLoop();
    });

    // 音量ティック（呼吸感 + HUD ボリュームバー）
    EventBus.on(EVENTS.AUDIO_VOLUME_TICK, ({ volume }) => {
        _currentVolume = volume;
        if (_inSession && hudVol) {
            hudVol.style.width = `${Math.round(volume * 100)}%`;
        }
    });

    // タスク検出通知（ステータスバーに瞭間表示）
    EventBus.on(EVENTS.TASK_DETECTED, ({ task }) => {
        if (!_inSession) return;
        setStatus(`実隋検出: ${task.label}`, 'ok');
        setTimeout(() => setStatus('', ''), 3000);
    });

    // 名刺OCR解析完了
    EventBus.on(EVENTS.CARD_SCANNED, ({ card }) => {
        _showOcrLoading(false);
        cardImgPreview.src = card.imageBase64;
        cardImgPreview.classList.add('has-image');

        cfCompany.value = card.companyName;
        cfName.value = card.personName;
        cfTitle.value = card.title;
        cfEmail.value = card.email;
        cfPhone.value = card.phone;

        state._currentCard = card;
        setStatus('名刺を解析しました。内容を確認してください', 'ok');
    });

    // 占い結果生成完了
    EventBus.on(EVENTS.FORTUNE_READY, ({ profile }) => {
        fortuneResult.classList.add('is-visible');
        frZodiac.textContent = `✨ ${profile.zodiac}`;
        frType.textContent = profile.personalityType;
        frMsg.textContent = profile.fortuneMessage;
        frColor.textContent = profile.luckyColor;

        srDecision.textContent = profile.strategyMemo.decisionSpeed;
        srStyle.textContent = profile.strategyMemo.preferredStyle;
        srTaboo.textContent = profile.strategyMemo.taboo;
        srHint.textContent = profile.strategyMemo.hint;

        srKeywords.innerHTML = '';
        profile.strategyMemo.keywords.forEach(kw => {
            const span = document.createElement('span');
            span.className = 'strategy-keyword';
            span.textContent = kw;
            srKeywords.appendChild(span);
        });

        state._currentFortune = profile;
        setStatus('運勢とプロファイリングを生成しました', 'ok');
    });

    // 保存完了通知
    EventBus.on(EVENTS.SESSION_SAVED, () => {
        console.log('[manager] セッション保存完了');
    });
}

// -----------------------------------------------------------------------
// 呼吸感ループ
// -----------------------------------------------------------------------
function _startBreathLoop() {
    if (_breathRafId) return;
    function loop() {
        _breathRafId = requestAnimationFrame(loop);
        const v = _currentVolume;
        const blueGlow = Math.round(12 + v * 24);
        const blueAlpha = (0.3 + v * 0.7).toFixed(2);
        btnRecord.style.boxShadow = `0 0 ${blueGlow}px rgba(0,191,255,${blueAlpha})`;
        const activeBar = state.calibStep === 0 ? fill1 : fill2;
        if (activeBar) {
            const goldAlpha = (0.4 + v * 0.6).toFixed(2);
            activeBar.style.boxShadow = `0 0 ${Math.round(6 + v * 12)}px rgba(255,215,0,${goldAlpha})`;
        }
    }
    loop();
}

function _stopBreathLoop() {
    if (_breathRafId) { cancelAnimationFrame(_breathRafId); _breathRafId = null; }
    _currentVolume = 0;
    btnRecord.style.boxShadow = '';
    fill1.style.boxShadow = '';
    fill2.style.boxShadow = '';
}

// -----------------------------------------------------------------------
// 起動ボタン活性制御
// -----------------------------------------------------------------------
function updateLaunchState() {
    const configOk = state.memberId && state.mode && state.company && state.count;
    const ready = configOk && state.calibDone;

    btnLaunch.disabled = !ready;
    btnLaunch.setAttribute('aria-disabled', String(!ready));
    btnLaunch.classList.toggle('is-ready', ready);

    if (!ready) {
        if (!configOk && !state.calibDone) {
            setStatus('商談設定とキャリブレーションを完了してください', '');
        } else if (!configOk) {
            setStatus('商談設定を入力してください', 'warn');
        } else {
            setStatus('録音ボタンを押してキャリブレーションを行ってください', 'warn');
        }
    }
}

// -----------------------------------------------------------------------
// 起動処理 → 画面遷移
// -----------------------------------------------------------------------
async function onLaunchClick() {
    if (!btnLaunch.classList.contains('is-ready')) return;

    // セッションオブジェクト生成
    state.session = createSession({
        memberId: state.memberId,
        mode: state.mode,
        clientName: state.company,
    });

    // HUD の値を設定
    const memberLabel = MEMBERS.find(m => m.id === state.memberId)?.name ?? state.memberId;
    const modeLabel = MODES.find(m => m.id === state.mode)?.label ?? state.mode;
    if (hudMember) hudMember.textContent = memberLabel;
    if (hudMode) hudMode.textContent = modeLabel;
    if (hudClient) hudClient.textContent = state.company;

    // ① セットアップ画面フェードアウト
    screenSetup.classList.add('is-hidden');

    // ② セッション画面フェードイン（少し間を置く）
    await _sleep(200);
    document.body.style.overflow = 'hidden';
    screenSession.classList.add('is-active');
    _inSession = true;

    // ③ 描画エンジン動的ロード & 起動
    try {
        const [rendMod, factMod, logicMod] = await Promise.all([
            import('../map/renderer.js'),
            import('../map/node-factory.js'),
            import('../core/logic-engine.js'),
        ]);

        _renderer = rendMod;
        _nodeFactory = new factMod.NodeFactory({ canvas: sessionCanvas });
        _logicEngine = logicMod;

        _renderer.init(sessionCanvas);
        _renderer.start();

        // ロジックエンジン初期化
        _logicEngine.init({ mode: state.mode, nodeFactory: _nodeFactory });

        // 初期ルートノードを1つ生成（会社名から）
        _nodeFactory.create({
            text: state.company,
            heat: 0.8,
        });

        // シミュレーター起動（2.5秒後に開始）
        setTimeout(() => _logicEngine.runSimulator(state.mode), 2500);

        console.log('[manager] セッション開始:', state.session.id);
        EventBus.emit(EVENTS.SESSION_STARTED, { session: state.session });

    } catch (err) {
        console.error('[manager] 起動失敗:', err);
    }
}

// -----------------------------------------------------------------------
// ノード追加ボタン（デモ用）
// -----------------------------------------------------------------------
function onAddNodeClick() {
    if (!_nodeFactory) return;

    const demos = [
        { text: '課題発見', heat: 0.9 },
        { text: '予算決定', heat: 0.85 },
        { text: 'システム提案', heat: 0.6 },
        { text: '人材改革', heat: 0.7 },
        { text: 'DX戦略', heat: 0.75 },
        { text: 'データ連携', heat: 0.55 },
        { text: 'クロージング', heat: 0.95 },
    ];
    const pick = demos[Math.floor(Math.random() * demos.length)];
    _nodeFactory.create({ ...pick });
}

// -----------------------------------------------------------------------
// 名刺・占いデータの確定と保存
// -----------------------------------------------------------------------
async function onSaveCard() {
    if (!state._currentCard || !state.session) return;

    // クレンジングとバリデーション
    const cleaned = _cleanOcrData({
        companyName: cfCompany.value,
        personName: cfName.value,
        title: cfTitle.value,
        email: cfEmail.value,
        phone: cfPhone.value,
    });

    if (!cleaned.companyName || !cleaned.personName) {
        setStatus('⚠ 会社名と氏名は必須です', 'error');
        return;
    }

    const card = {
        ...state._currentCard,
        ...cleaned
    };

    // セッションデータ保存 (storage-manager.js)
    Storage.mergeBusinessCard(state.session.id, card);
    state.session.businessCard = card;

    // モーダルを閉じる
    cardModal.classList.remove('is-open');

    // 吸い込み演出の待機
    if (_renderer && _renderer.playInhalationEffect) {
        setStatus('演出中...', 'ok');
        await _renderer.playInhalationEffect(card);
    }

    // 演出完了後にノードを生成
    EventBus.emit(EVENTS.NODE_CREATED, {
        node: {
            id: `card-${Date.now()}`,
            text: `${card.companyName}\n${card.personName}`,
            heat: 1.0,
            color: '#ffd700', // Gold
            glow: true,
            fontSize: 14
        }
    });

    setStatus('名刺データを商談ログに統合しました', 'ok');
}

/**
 * OCR生データのクレンジング
 */
function _cleanOcrData(data) {
    const clean = (str) => (str || '').trim().replace(/[\n\r]/g, ' ');

    return {
        companyName: clean(data.companyName),
        personName: clean(data.personName),
        title: clean(data.title),
        email: clean(data.email).toLowerCase().replace(/\s/g, ''),
        phone: (data.phone || '').replace(/[^\d+x-]/g, '') // 数字、+、x、- 以外を除去
    };
}

function onSaveFortune() {
    if (!state._currentFortune || !state.session) return;

    const profile = state._currentFortune;
    Storage.mergeFortuneProfile(state.session.id, profile);
    state.session.fortuneProfile = profile;

    fortuneModal.classList.remove('is-open');
    setStatus('プロファイリング情報を戦略ログに保存しました', 'ok');
}

function _sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

// -----------------------------------------------------------------------
// 起動
// -----------------------------------------------------------------------
init();
