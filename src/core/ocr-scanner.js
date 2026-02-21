/**
 * ocr-scanner.js — 名刺OCRスキャナ
 *
 * 責務:
 *   1. カメラ起動 / ファイル選択 でカラー画像を取得
 *   2. Canvas で 800px に圧縮 → Base64 変換（localStorage 対策）
 *   3. Tesseract.js（CDN 経由 window.Tesseract）で OCR テキスト抽出
 *   4. 正規表現でフィールド解析（会社名/氏名/役職/TEL/Mail）
 *   5. CARD_SCANNED イベント発火 → UI が確認モーダルを表示
 *   6. 確定後 CARD_CONFIRMED → renderer が吸い込み演出を起動
 *
 * ⚠️ Tesseract.js は CDN ('//cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js')
 *    から index.html で <script type="module"> importmap 経由で読み込む。
 */

import EventBus, { EVENTS } from './event-bus.js';

const MAX_WIDTH = 800;   // 圧縮後の最大横幅(px)
const JPEG_Q = 0.6;   // JPEG 品質 (0.82 -> 0.6 に引き下げて最適化)

// -----------------------------------------------------------------------
// 状態
// -----------------------------------------------------------------------
let _stream = null;   // MediaStream (カメラ)
let _scanning = false;

// -----------------------------------------------------------------------
// パブリック API
// -----------------------------------------------------------------------

/**
 * カメラで名刺を撮影して OCR を実行する。
 * @param {HTMLVideoElement} videoEl  - カメラプレビュー用 video 要素
 * @param {HTMLCanvasElement} snapCanvas - フレームキャプチャ用 canvas
 */
export async function scanFromCamera(videoEl, snapCanvas) {
    if (_scanning) return;
    _scanning = true;
    try {
        _stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment', width: { ideal: 1280 } },
        });
        videoEl.srcObject = _stream;
        await videoEl.play();
        // 呼び出し元で「シャッター」ボタンを押したら captureAndOcr() を呼ぶ
    } catch (err) {
        _scanning = false;
        console.error('[ocr] カメラ起動失敗:', err);
        throw err;
    }
}

/**
 * カメラフレームをキャプチャして OCR を実行する。
 * @param {HTMLVideoElement}  videoEl
 * @param {HTMLCanvasElement} snapCanvas
 * @returns {Promise<BusinessCard>}
 */
export async function captureAndOcr(videoEl, snapCanvas) {
    const base64 = _captureFrame(videoEl, snapCanvas);
    return _runOcr(base64);
}

/**
 * ファイル（input[type=file]）から OCR を実行する。
 * @param {File} file - 画像ファイル
 * @returns {Promise<BusinessCard>}
 */
export async function scanFromFile(file) {
    if (_scanning) return;
    _scanning = true;
    try {
        const base64 = await _fileToBase64(file);
        return _runOcr(base64);
    } finally {
        _scanning = false;
    }
}

/**
 * カメラストリームを停止する。
 */
export function stopCamera() {
    if (_stream) {
        _stream.getTracks().forEach(t => t.stop());
        _stream = null;
    }
    _scanning = false;
}

// -----------------------------------------------------------------------
// OCR コア
// -----------------------------------------------------------------------
async function _runOcr(base64) {
    const rawText = await _tesseract(base64);
    const fields = _parseCardText(rawText);
    const card = {
        id: _genId(),
        scannedAt: new Date().toISOString(),
        imageBase64: base64,
        rawOcrText: rawText,
        ...fields,
    };
    EventBus.emit(EVENTS.CARD_SCANNED, { card });
    return card;
}

/**
 * Tesseract.js で OCR を実行する。
 * window.Tesseract が存在しない場合はモックテキストを返す（開発用）。
 */
async function _tesseract(imageBase64) {
    // Tesseract.js が CDN からロード済みかチェック
    if (typeof window !== 'undefined' && window.Tesseract) {
        const { data: { text } } = await window.Tesseract.recognize(
            imageBase64,
            'jpn+eng',
            { logger: () => { } },
        );
        return text;
    }
    // フォールバック: Tesseract 未ロード時のモックデータ（開発・テスト用）
    console.warn('[ocr] Tesseract.js が未ロード。モックデータを返します。');
    return `株式会社サンプル
代表取締役社長
山田 太郎
TEL: 03-1234-5678
EMAIL: yamada@sample.co.jp`;
}

// -----------------------------------------------------------------------
// フィールド解析（正規表現）
// -----------------------------------------------------------------------
function _parseCardText(text) {
    const lines = text.split(/\n/).map(l => l.trim()).filter(Boolean);

    // メールアドレス
    const emailMatch = text.match(/[\w.+-]+@[\w.-]+\.\w{2,}/);
    const email = emailMatch ? emailMatch[0] : '';

    // 電話番号
    const phoneMatch = text.match(/(?:TEL[:\s]?|電話[:\s]?)?(\d[\d\s()-]{7,14}\d)/i);
    const phone = phoneMatch ? phoneMatch[1].replace(/\s/g, '') : '';

    // 役職 (一般的な肩書きパターン)
    const titleMatch = text.match(/(代表取締役|取締役|社長|部長|課長|係長|マネージャー|Director|Manager|CEO|CTO|CFO|VP|シニア|上席)[^\n]*/i);
    const title = titleMatch ? titleMatch[0].trim().slice(0, 30) : '';

    // 会社名 (株式会社/有限会社/合同会社/Co.|Inc.|Corp の行)
    const companyMatch = text.match(/((?:株式会社|有限会社|合同会社|一般社団法人)[^\n]{1,25}|[^\n]{1,25}(?:Co\.|Inc\.|Corp\.?|LLC|Ltd\.?))/);
    const companyName = companyMatch ? companyMatch[0].trim() : (lines[0] ?? '');

    // 氏名 (メール/TEL/会社/役職行を除いた最も短い日本語行 or 英字二語行)
    const excluded = new Set([email, phone, title, companyName].filter(Boolean));
    const nameLine = lines.find(l =>
        !excluded.has(l) &&
        !l.match(/[@\d\-()（）]/) &&
        l.length >= 2 && l.length <= 16
    );
    const personName = nameLine ?? '';

    return { companyName, personName, title, email, phone };
}

// -----------------------------------------------------------------------
// 画像変換ユーティリティ
// -----------------------------------------------------------------------

/** video フレームを Canvas に描画して Base64 に変換 */
function _captureFrame(videoEl, canvasEl) {
    const ratio = Math.min(MAX_WIDTH / videoEl.videoWidth, 1);
    canvasEl.width = videoEl.videoWidth * ratio;
    canvasEl.height = videoEl.videoHeight * ratio;
    canvasEl.getContext('2d').drawImage(videoEl, 0, 0, canvasEl.width, canvasEl.height);
    return canvasEl.toDataURL('image/jpeg', JPEG_Q);
}

/** File → リサイズ済み Base64 */
function _fileToBase64(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = (e) => {
            const img = new Image();
            img.onerror = reject;
            img.onload = () => {
                const ratio = Math.min(MAX_WIDTH / img.width, 1);
                const canvas = document.createElement('canvas');
                canvas.width = img.width * ratio;
                canvas.height = img.height * ratio;
                canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', JPEG_Q));
            };
            img.src = e.target.result;
        };
        reader.readAsDataURL(file);
    });
}

function _genId() {
    return `card-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
}
