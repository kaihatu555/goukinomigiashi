/**
 * renderer.js — 豪鬼の右足 アンチグラビティ描画エンジン
 *
 * Canvas を「8:2」に分割して管理する。
 *   - 左80% : メイン図解エリア（ノード浮遊・接続線）
 *   - 右20% : タスク/ログエリア（テキストリスト）
 *
 * アンチグラビティ原則:
 *   - ノードは画面下から浮上し、微細な揺れを保ちながら定着
 *   - ノード間に簡易斥力（重なり防止）
 *   - AUDIO_VOLUME_TICK により光彩・サイズがリアルタイムに波打つ
 *
 * ⚠️ DOM操作なし。Canvas 描画のみ。通知は EventBus 経由。
 */

import EventBus, { EVENTS } from '../core/event-bus.js';
import { THEME } from '../../common/config.js';

// -----------------------------------------------------------------------
// 定数
// -----------------------------------------------------------------------
const MAIN_RATIO = 0.8;     // 左エリア幅の割合
const GRAVITY = 0.012;   // 上向きに働く「アンチグラビティ係数」（負の重力）
const FRICTION = 0.97;    // 速度の減衰
const REPULSION_R = 90;      // 斥力が働く距離(px)
const REPULSION_STR = 2.8;     // 斥力の強さ
const SETTLE_SPEED = 0.04;    // 定着時の収束速度
const FONT_FAMILY = "'Inter','Noto Sans JP',sans-serif";
const LOG_MAX = 40;      // ログパネルの最大表示行数
const TICK_INTERVAL = 1000;    // MAP_UPDATE 発火間隔(ms)

// -----------------------------------------------------------------------
// 内部状態
// -----------------------------------------------------------------------
let _canvas = null;
let _ctx = null;
let _nodes = [];     // NodeObject[]（node-factory.js 由来）
let _logs = [];     // ログパネルのテキスト行
let _tasks = [];     // TaskItem[]（logic-engine.js 由来）
let _volume = 0;      // 最新の音量 0.0–1.0
let _rafId = null;
let _running = false;
let _tick = 0;      // requestAnimationFrame カウンタ
let _lastMapTick = 0;      // MAP_UPDATE 最終発火タイムスタンプ
let _particles = [];   // 吸い込み演出用パーティクル


// -----------------------------------------------------------------------
// パブリック API
// -----------------------------------------------------------------------

/**
 * エンジンを初期化する。
 * @param {HTMLCanvasElement} canvas
 */
export function init(canvas) {
    _canvas = canvas;
    _ctx = canvas.getContext('2d');
    _setupResize();
    _bindBusEvents();
    console.log('[renderer] init', canvas.width, 'x', canvas.height);
}

/**
 * 描画ループを開始する。
 */
export function start() {
    if (_running) return;
    _running = true;
    _loop();
    console.log('[renderer] start');
}

/**
 * 描画ループを停止する。
 */
export function stop() {
    _running = false;
    if (_rafId) { cancelAnimationFrame(_rafId); _rafId = null; }
}

/**
 * ノードを追加する（node-factory.js が生成した NodeObject を渡す）。
 * @param {object} node
 */
export function addNode(node) {
    // 定着目標Y座標を決定（上半分にランダム配置）
    node.targetY = 60 + Math.random() * (_canvas.height * 0.88 * 0.6);
    _nodes.push(node);
    _addLog(`◆ ${node.text}`);
}

/**
 * ログパネルにテキストを追加する。
 * @param {string} text
 */
export function addLog(text) {
    _addLog(text);
}

/**
 * 全ノードを削除してリセットする。
 */
export function reset() {
    _nodes = [];
    _logs = [];
    _tasks = [];
}

/**
 * タスクをパネルに追加する（logic-engine.js 由来）。
 * @param {object} task - TaskItem
 */
export function addTask(task) {
    _tasks.unshift(task);  // 新しいものを上に
    if (_tasks.length > 20) _tasks.pop();
    _addLog(`${task.icon} ${task.label}`);
}

// -----------------------------------------------------------------------
// EventBus 購読
// -----------------------------------------------------------------------
function _bindBusEvents() {
    EventBus.on(EVENTS.NODE_CREATED, ({ node }) => addNode(node));
    EventBus.on(EVENTS.AUDIO_VOLUME_TICK, ({ volume }) => { _volume = volume; });
    EventBus.on(EVENTS.TASK_DETECTED, ({ task }) => addTask(task));
}

// -----------------------------------------------------------------------
// リサイズ対応
// -----------------------------------------------------------------------
function _setupResize() {
    const resize = () => {
        const dpr = window.devicePixelRatio || 1;
        _canvas.width = _canvas.offsetWidth * dpr;
        _canvas.height = _canvas.offsetHeight * dpr;
        _ctx.scale(dpr, dpr);
    };
    resize();
    window.addEventListener('resize', resize);
}

// -----------------------------------------------------------------------
// メインループ
// -----------------------------------------------------------------------
function _loop() {
    if (!_running) return;
    _rafId = requestAnimationFrame(_loop);
    _tick++;

    const W = _canvas.offsetWidth;
    const H = _canvas.offsetHeight;
    const mainW = W * MAIN_RATIO;

    // ── 全消去 ──
    _ctx.clearRect(0, 0, W, H);

    // ── 背景 ──
    _drawBackground(W, H, mainW);

    // ── 物理更新 ──
    _updatePhysics(mainW, H);

    // ── 接続線 ──
    _drawEdges();

    // ── ノード ──
    _drawNodes();

    // ── パーティクル（吸い込み） ──
    _updateParticles();
    _drawParticles();


    // ── ログパネル ──
    _drawLogPanel(mainW, W, H);

    // ── 仕切り線 ──
    _drawDivider(mainW, H);

    // ── MAP_UPDATE 発火（一定間隔） ──
    const now = Date.now();
    if (now - _lastMapTick > TICK_INTERVAL) {
        EventBus.emit(EVENTS.MAP_UPDATE, { nodeCount: _nodes.length, tick: _tick });
        _lastMapTick = now;
    }
}

// -----------------------------------------------------------------------
// 背景描画
// -----------------------------------------------------------------------
function _drawBackground(W, H, mainW) {
    // メインエリア
    _ctx.fillStyle = '#0a0a1a';
    _ctx.fillRect(0, 0, mainW, H);

    // サブエリア
    _ctx.fillStyle = '#0d0d22';
    _ctx.fillRect(mainW, 0, W - mainW, H);

    // メインエリア: 上部に薄いグラデーション光源
    const grad = _ctx.createRadialGradient(mainW / 2, 0, 0, mainW / 2, 0, H * 0.6);
    grad.addColorStop(0, 'rgba(0,191,255,0.04)');
    grad.addColorStop(1, 'transparent');
    _ctx.fillStyle = grad;
    _ctx.fillRect(0, 0, mainW, H);
}

// -----------------------------------------------------------------------
// 物理演算（アンチグラビティ + 斥力 + 揺れ）
// -----------------------------------------------------------------------
function _updatePhysics(mainW, H) {
    const t = _tick;

    // 斥力計算（O(n²)、ノード数 < 80 なら許容範囲）
    for (let i = 0; i < _nodes.length; i++) {
        _nodes[i].ax = 0;
        _nodes[i].ay = 0;
        for (let j = 0; j < _nodes.length; j++) {
            if (i === j) continue;
            const dx = _nodes[i].x - _nodes[j].x;
            const dy = _nodes[i].y - _nodes[j].y;
            const dist = Math.sqrt(dx * dx + dy * dy) || 0.001;
            if (dist < REPULSION_R) {
                const force = REPULSION_STR * (1 - dist / REPULSION_R) / dist;
                _nodes[i].ax += dx * force;
                _nodes[i].ay += dy * force;
            }
        }
    }

    for (const n of _nodes) {
        if (n.landed) {
            // 定着後: ゆらゆら揺れる
            const wobbleX = Math.sin(t * n.wobbleSpeed + n.wobblePhase) * n.wobbleAmpX;
            const wobbleY = Math.sin(t * n.wobbleSpeed * 1.3 + n.wobblePhase + 1) * n.wobbleAmpY;
            n.x = n.x + (n.ax * 0.01) + wobbleX * 0.04;
            n.y = n.y + (n.ay * 0.01) + wobbleY * 0.04;
        } else {
            // 浮上中: アンチグラビティ + 斥力 + 速度減衰
            n.vy += -GRAVITY + n.ay * 0.001;  // 上方向に引っ張る
            n.vx = (n.vx + n.ax * 0.001) * FRICTION;
            n.vy *= FRICTION;
            n.x += n.vx;
            n.y += n.vy;

            // 目標Y座標付近に到達したら定着
            if (n.targetY !== null && n.y <= n.targetY + 2) {
                // 収束アニメーション
                n.x = n.x + (n.x - n.x) * SETTLE_SPEED;
                n.y = n.y + (n.targetY - n.y) * SETTLE_SPEED;
                if (Math.abs(n.y - n.targetY) < 1.5) {
                    n.landed = true;
                    n.y = n.targetY;
                }
            }
        }

        // 境界クランプ（メインエリア内）
        const margin = n.size + 10;
        n.x = Math.max(margin, Math.min(mainW - margin, n.x));
        n.y = Math.max(margin, Math.min(H - margin, n.y));

        // 音量パルス
        n.pulseScale = 1.0 + _volume * 0.18 * n.importance;
        n.pulseGlow = _volume * 0.7 * n.importance;
    }
}

// -----------------------------------------------------------------------
// 接続線（親→子）描画
// -----------------------------------------------------------------------
function _drawEdges() {
    for (const n of _nodes) {
        if (!n.parentId) continue;
        const parent = _nodes.find(p => p.id === n.parentId);
        if (!parent) continue;

        _ctx.save();
        _ctx.beginPath();
        _ctx.moveTo(parent.x, parent.y);

        // ベジェ曲線で柔らかく繋ぐ
        const cpX = (parent.x + n.x) / 2;
        const cpY = Math.min(parent.y, n.y) - 30;
        _ctx.quadraticCurveTo(cpX, cpY, n.x, n.y);

        const alpha = 0.15 + n.pulseGlow * 0.2;
        _ctx.strokeStyle = `rgba(255,215,0,${alpha})`;
        _ctx.lineWidth = 1;
        _ctx.setLineDash([4, 6]);
        _ctx.stroke();
        _ctx.restore();
    }
}

// -----------------------------------------------------------------------
// ノード描画
// -----------------------------------------------------------------------
function _drawNodes() {
    for (const n of _nodes) {
        const r = n.size * n.pulseScale;
        const ctx = _ctx;

        ctx.save();
        ctx.translate(n.x, n.y);

        // 光彩（glow）
        const glowR = r + 8 + n.pulseGlow * 20;
        const glow = ctx.createRadialGradient(0, 0, r * 0.3, 0, 0, glowR);
        glow.addColorStop(0, n.glowColor.replace('0.5)', `${0.3 + n.pulseGlow * 0.5})`));
        glow.addColorStop(1, 'transparent');
        ctx.beginPath();
        ctx.arc(0, 0, glowR, 0, Math.PI * 2);
        ctx.fillStyle = glow;
        ctx.fill();

        // 本体: 円 + グラデーション
        const bodyGrad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, 0, 0, 0, r);
        if (n.color === THEME.colors.gold) {
            bodyGrad.addColorStop(0, '#fff0a0');
            bodyGrad.addColorStop(0.5, '#ffd700');
            bodyGrad.addColorStop(1, '#b8960c');
        } else {
            bodyGrad.addColorStop(0, '#b0eeff');
            bodyGrad.addColorStop(0.5, '#00bfff');
            bodyGrad.addColorStop(1, '#0060aa');
        }
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = bodyGrad;
        ctx.fill();

        // 縁取り
        ctx.strokeStyle = n.color === THEME.colors.gold
            ? `rgba(255,255,200,${0.6 + n.pulseGlow * 0.4})`
            : `rgba(180,240,255,${0.6 + n.pulseGlow * 0.4})`;
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // テキスト
        const fontSize = Math.max(10, r * 0.55);
        ctx.font = `600 ${fontSize}px ${FONT_FAMILY}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = n.color === THEME.colors.gold ? '#1a1200' : '#001a2a';

        // テキストが長い場合は折り返し
        const maxChars = Math.floor(r * 1.6 / (fontSize * 0.6));
        const lines = _wrapText(n.text, maxChars);
        const lineH = fontSize * 1.25;
        const offsetY = -(lines.length - 1) * lineH / 2;
        lines.forEach((line, i) => {
            ctx.fillText(line, 0, offsetY + i * lineH);
        });

        ctx.restore();
    }
}

// -----------------------------------------------------------------------
// 右パネル描画（上半分: タスクスタック / 下半分: ライブログ）
// -----------------------------------------------------------------------
function _drawLogPanel(mainW, W, H) {
    const padX = mainW + 14;
    const panelH = H;
    const splitY = panelH * 0.52;   // 上52%をタスク、下48%をログ
    const lineH = 18;

    _ctx.save();
    _ctx.textAlign = 'left';

    // ═══ TASKS セクション ═══
    _ctx.font = `700 10px ${FONT_FAMILY}`;
    _ctx.fillStyle = THEME.colors.gold;
    _ctx.fillText('─── TASKS ───', padX, 46);

    const taskVisible = _tasks.slice(0, Math.floor((splitY - 60) / (lineH + 4)));
    taskVisible.forEach((task, i) => {
        const y = 60 + i * (lineH + 4);
        _drawTaskRow(padX, y, task, W - mainW - 18, lineH);
    });

    if (_tasks.length === 0) {
        _ctx.font = `400 10px ${FONT_FAMILY}`;
        _ctx.fillStyle = 'rgba(100,100,140,0.5)';
        _ctx.fillText('タスクなし', padX, 78);
    }

    // 分割線
    const divGrad = _ctx.createLinearGradient(padX, splitY, W, splitY);
    divGrad.addColorStop(0, 'rgba(255,215,0,0.2)');
    divGrad.addColorStop(1, 'transparent');
    _ctx.fillStyle = divGrad;
    _ctx.fillRect(padX, splitY, W - mainW - 14, 1);

    // ═══ LIVE LOG セクション ═══
    _ctx.font = `700 10px ${FONT_FAMILY}`;
    _ctx.fillStyle = THEME.colors.blue;
    _ctx.fillText('─── LOG ───', padX, splitY + 16);

    const logStartY = splitY + 28;
    const logMaxRows = Math.floor((panelH - logStartY) / lineH);
    const visible = _logs.slice(-logMaxRows);
    visible.forEach((line, i) => {
        const y = logStartY + i * lineH;
        const alpha = 0.3 + (i / Math.max(visible.length - 1, 1)) * 0.6;
        _ctx.font = `400 10px ${FONT_FAMILY}`;
        _ctx.fillStyle = `rgba(140,140,190,${alpha})`;
        _ctx.fillText(_truncate(line, 22), padX, y);
    });

    _ctx.restore();
}

/**
 * タスク1行を描画する（優先度に応じた色帯付き）。
 */
function _drawTaskRow(x, y, task, maxW, rowH) {
    const ctx = _ctx;

    // 優先度カラー
    const priorityColor = {
        high: { bg: 'rgba(255,68,68,0.15)', accent: '#ff4444', text: '#ffaaaa' },
        medium: { bg: 'rgba(255,215,0,0.10)', accent: '#ffd700', text: '#ffe066' },
        low: { bg: 'rgba(0,191,255,0.08)', accent: '#00bfff', text: '#80dfff' },
    }[task.priority] ?? { bg: 'rgba(100,100,140,0.1)', accent: '#8888bb', text: '#aaaacc' };

    // 背景帯
    ctx.fillStyle = task.done ? 'rgba(0,230,118,0.06)' : priorityColor.bg;
    _roundRect(x - 2, y - rowH * 0.75, maxW, rowH + 2, 4);
    ctx.fill();

    // 左アクセントライン
    ctx.fillStyle = task.done ? '#00e676' : priorityColor.accent;
    ctx.fillRect(x - 2, y - rowH * 0.75, 2, rowH + 2);

    // テキスト
    ctx.font = `${task.done ? '400' : '600'} 10px ${FONT_FAMILY}`;
    ctx.fillStyle = task.done ? 'rgba(0,230,118,0.6)' : priorityColor.text;
    const label = task.done ? `✓ ${task.label}` : task.label;
    ctx.fillText(_truncate(label, 20), x + 4, y);

    // 完了済みに取り消し線
    if (task.done) {
        const tw = ctx.measureText(_truncate(label, 20)).width;
        ctx.strokeStyle = 'rgba(0,230,118,0.4)';
        ctx.lineWidth = 1;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.moveTo(x + 4, y - 4);
        ctx.lineTo(x + 4 + tw, y - 4);
        ctx.stroke();
    }
}

// -----------------------------------------------------------------------
// 仕切り線描画
// -----------------------------------------------------------------------
function _drawDivider(mainW, H) {
    const grad = _ctx.createLinearGradient(mainW, 0, mainW, H);
    grad.addColorStop(0, 'transparent');
    grad.addColorStop(0.2, 'rgba(255,215,0,0.25)');
    grad.addColorStop(0.8, 'rgba(0,191,255,0.25)');
    grad.addColorStop(1, 'transparent');
    _ctx.fillStyle = grad;
    _ctx.fillRect(mainW, 0, 1, H);
}

// -----------------------------------------------------------------------
// ユーティリティ
// -----------------------------------------------------------------------
function _addLog(text) {
    _logs.push(`${_timeLabel()} ${text}`);
    if (_logs.length > LOG_MAX) _logs.shift();
}

function _timeLabel() {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function _wrapText(text, maxChars) {
    if (text.length <= maxChars) return [text];
    const lines = [];
    for (let i = 0; i < text.length; i += maxChars) {
        lines.push(text.slice(i, i + maxChars));
        if (lines.length >= 3) break;  // 最大3行
    }
    return lines;
}

function _truncate(str, max) {
    return str.length > max ? str.slice(0, max - 1) + '…' : str;
}

/**
 * 角丸矩形パスを生成する（Canvas 2D 標準の roundRect が未サポートの場合の fallback）。
 */
function _roundRect(x, y, w, h, r) {
    const ctx = _ctx;
    ctx.beginPath();
    if (ctx.roundRect) {
        ctx.roundRect(x, y, w, h, r);
    } else {
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + w - r, y);
        ctx.quadraticCurveTo(x + w, y, x + w, y + r);
        ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
        ctx.lineTo(x + r, y + h);
        ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r);
        ctx.quadraticCurveTo(x, y, x + r, y);
        ctx.closePath();
    }
}

// -----------------------------------------------------------------------
// 吸い込み演出（パーティクルシステム）
// -----------------------------------------------------------------------

/**
 * 名刺データがキャンバス中央へ吸い込まれるような演出を開始し、完了後に resolve する。
 * @param {object} card - 名刺データ
 * @returns {Promise}
 */
export function playInhalationEffect(card) {
    return new Promise((resolve) => {
        const text = `${card.companyName}\n${card.personName}`;
        const W = _canvas.offsetWidth;
        const H = _canvas.offsetHeight;
        const mainW = W * MAIN_RATIO;
        const centerX = mainW / 2;
        const centerY = H / 2;

        const startX = 60;
        const startY = H - 100;

        for (let i = 0; i < 30; i++) {
            _particles.push({
                x: startX + (Math.random() - 0.5) * 40,
                y: startY + (Math.random() - 0.5) * 40,
                tx: centerX,
                ty: centerY,
                vx: (Math.random() - 0.5) * 12,
                vy: (Math.random() - 0.5) * 12 - 6,
                life: 1.0,
                decay: 0.012 + Math.random() * 0.015,
                color: Math.random() > 0.5 ? THEME.blue : THEME.gold,
                size: 2 + Math.random() * 4
            });
        }

        // 0.8秒後に演出終了とする
        setTimeout(() => {
            _addLog(`📇 吸い込み完了: ${card.companyName}`);
            resolve();
        }, 800);
    });
}

function _updateParticles() {
    for (let i = _particles.length - 1; i >= 0; i--) {
        const p = _particles[i];

        // 中央への誘導力
        const dx = p.tx - p.x;
        const dy = p.ty - p.y;
        p.vx += dx * 0.006;
        p.vy += dy * 0.006;

        p.vx *= 0.93;
        p.vy *= 0.93;
        p.x += p.vx;
        p.y += p.vy;

        p.life -= p.decay;
        if (p.life <= 0) {
            _particles.splice(i, 1);
        }
    }
}

function _drawParticles() {
    const ctx = _ctx;
    for (const p of _particles) {
        ctx.save();
        ctx.globalAlpha = p.life;
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.life * 10);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
    }
    ctx.globalAlpha = 1.0;
}

