/**
 * dashboard.js — 豪鬼の右足 管理画面コントローラー
 * localStorage から商談データを読み込み、詳細表示を行う。
 */

import * as Storage from '../src/core/storage-manager.js';
import * as SuccessEngine from '../src/core/success-engine.js';

const sessionList = document.getElementById('session-list');
const emptyState = document.getElementById('empty-state');
const detailView = document.getElementById('detail-view');

// 取得した要素
const btnEmail = document.getElementById('btn-email');
const btnRoadmap = document.getElementById('btn-roadmap');

// サクセスモーダル
const successModal = document.getElementById('success-modal');
const sModalTitle = document.getElementById('s-modal-title');
const sThinking = document.getElementById('s-thinking');
const sResultText = document.getElementById('s-result-text');
const btnCopy = document.getElementById('btn-copy');
const btnCloseModal = document.getElementById('btn-close-modal');

// 詳細用
const detClient = document.getElementById('det-client');
const detMeta = document.getElementById('det-meta');
const detCompany = document.getElementById('det-company');
const detName = document.getElementById('det-name');
const detTitle = document.getElementById('det-title');
const detEmail = document.getElementById('det-email');
const detPhone = document.getElementById('det-phone');
const detCardImg = document.getElementById('det-card-img');

const detBday = document.getElementById('det-bday');
const detType = document.getElementById('det-type');
const detMsg = document.getElementById('det-msg');
const detStyle = document.getElementById('det-style');
const detTaboo = document.getElementById('det-taboo');
const detKeywords = document.getElementById('det-keywords');

const detTranscript = document.getElementById('det-transcript');

let _sessions = [];
let _activeId = null;

function init() {
    loadSessions();
    bindEvents();
}

function bindEvents() {
    btnEmail.addEventListener('click', () => runSuccessTask('email'));
    btnRoadmap.addEventListener('click', () => runSuccessTask('roadmap'));

    btnCloseModal.addEventListener('click', () => {
        successModal.classList.remove('is-open');
    });

    btnCopy.addEventListener('click', () => {
        sResultText.select();
        document.execCommand('copy');
        const oldText = btnCopy.textContent;
        btnCopy.textContent = '✅ コピーしました！';
        setTimeout(() => btnCopy.textContent = oldText, 2000);
    });
}

async function runSuccessTask(type) {
    const s = _sessions.find(x => x.id === _activeId);
    if (!s) return;

    // モーダル準備
    sModalTitle.textContent = type === 'email' ? '📧 パーソナライズ・メール案' : '📄 次回提案・戦略ロードマップ';
    sResultText.value = '';
    sResultText.style.display = 'none';
    sThinking.style.display = 'block';
    successModal.classList.add('is-open');

    try {
        let result = '';
        if (type === 'email') {
            result = await SuccessEngine.generateThankYouEmail(s);
        } else {
            result = await SuccessEngine.generateProposalOutline(s);
        }

        sThinking.style.display = 'none';
        sResultText.value = result;
        sResultText.style.display = 'block';
    } catch (err) {
        console.error('[success] 生成失敗:', err);
        sThinking.style.display = 'none';
        sResultText.value = 'エラーが発生しました。';
        sResultText.style.display = 'block';
    }
}

/**
 * localStorage からセッション一覧をロード
 */
function loadSessions() {
    const ids = Storage.getSessionIds();
    _sessions = ids.map(id => Storage.loadSession(id)).filter(s => !!s);

    // 日付順にソート
    _sessions.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    renderList();
}

function renderList() {
    sessionList.innerHTML = '';
    if (_sessions.length === 0) {
        sessionList.innerHTML = '<div style="padding:20px; color:#666; text-align:center;">No sessions found.</div>';
        return;
    }

    _sessions.forEach(s => {
        const item = document.createElement('div');
        item.className = `session-item ${s.id === _activeId ? 'is-active' : ''}`;

        const dateStr = new Date(s.createdAt).toLocaleString('ja-JP');
        item.innerHTML = `
            <div class="session-item__title">${s.clientName || 'No Name'}</div>
            <div class="session-item__meta">${dateStr} / ${s.mode}</div>
        `;

        item.addEventListener('click', () => selectSession(s.id));
        sessionList.appendChild(item);
    });
}

function selectSession(id) {
    _activeId = id;
    renderList();

    const s = _sessions.find(x => x.id === id);
    if (!s) return;

    emptyState.style.display = 'none';
    detailView.classList.add('is-visible');

    // 基本情報
    detClient.textContent = s.clientName || '未設定';
    detMeta.textContent = `Session ID: ${s.id} | Created: ${new Date(s.createdAt).toLocaleString()} | Member: ${s.memberId}`;

    // 名刺
    if (s.businessCard) {
        const bc = s.businessCard;
        detCompany.textContent = bc.companyName || '-';
        detName.textContent = bc.personName || '-';
        detTitle.textContent = bc.title || '-';
        detEmail.textContent = bc.email || '-';
        detPhone.textContent = bc.phone || '-';
        if (bc.imageBase64) {
            detCardImg.src = bc.imageBase64;
            detCardImg.style.display = 'block';
        } else {
            detCardImg.style.display = 'none';
        }
    } else {
        detCompany.textContent = '-';
        detName.textContent = '未登録';
        detCardImg.style.display = 'none';
    }

    // 占い・プロファイル
    if (s.fortuneProfile) {
        const p = s.fortuneProfile;
        detBday.textContent = p.birthdate || '-';
        detType.textContent = p.personalityType || '-';
        detMsg.textContent = p.fortuneMessage || '-';

        const sm = p.strategyMemo;
        detStyle.textContent = sm.preferredStyle || '-';
        detTaboo.textContent = sm.taboo || '-';

        detKeywords.innerHTML = '';
        sm.keywords.forEach(kw => {
            const span = document.createElement('span');
            span.className = 'tag';
            span.textContent = kw;
            detKeywords.appendChild(span);
        });
    } else {
        detType.textContent = '未実施';
        detMsg.textContent = '-';
        detStyle.textContent = '-';
        detTaboo.textContent = '-';
        detKeywords.innerHTML = '';
    }

    // トランスクリプト
    detTranscript.innerHTML = '';
    if (s.transcript && s.transcript.length > 0) {
        s.transcript.forEach(line => {
            const div = document.createElement('div');
            div.className = 'transcript-line';
            div.innerHTML = `<span class="time">${line.timestamp.split('T')[1].slice(0, 5)}</span> ${line.text}`;
            detTranscript.appendChild(div);
        });
    } else {
        detTranscript.innerHTML = '<div style="color:#666;">ログがありません。</div>';
    }
}

init();
