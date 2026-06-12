/**
 * Weather Clock — 屏保（防烧屏）
 * 5 分钟无操作 → 全黑屏仅显示 HH:MM → 每分钟随机移位 → 双击唤醒
 */

const SS_STORAGE_KEY = 'wc_screensaver_enabled';
const SS_TIMEOUT_KEY = 'wc_screensaver_timeout';
const SS_MOVE_INTERVAL = 60 * 1000;  // 每分钟移位

let ssEnabled = true;
let ssTimeoutMs = 5 * 60 * 1000; // 默认 5 分钟
let ssIdleTimer = null;
let ssActive = false;
let ssMoveTimer = null;
let ssEventCleanup = [];
let ssOverlay = null;
let ssClockEl = null;
let ssLastClick = 0;

// =========================================
// 初始化
// =========================================
function initScreensaver() {
    loadSSSettings();
    if (ssEnabled) {
        startIdleDetection();
        addDoubleClickToEnter();
    }
    initScreensaverUI();
}

function loadSSSettings() {
    try {
        const v = localStorage.getItem(SS_STORAGE_KEY);
        if (v !== null) ssEnabled = v === 'true';
    } catch (e) {}
    loadSSTimeout();
}

function loadSSTimeout() {
    try {
        const t = localStorage.getItem(SS_TIMEOUT_KEY);
        if (t !== null) {
            const sec = parseInt(t, 10);
            ssTimeoutMs = (isFinite(sec) && sec > 0) ? sec * 1000 : 5 * 60 * 1000;
        }
    } catch (e) {}
}

function saveSSTimeout() {
    try {
        localStorage.setItem(SS_TIMEOUT_KEY, String(Math.round(ssTimeoutMs / 1000)));
    } catch (e) {}
}

function saveSSSettings() {
    try {
        localStorage.setItem(SS_STORAGE_KEY, String(ssEnabled));
    } catch (e) {}
}

// =========================================
// 亮屏时双击直接进入屏保
// =========================================
let ssEnterClick = 0;

function addDoubleClickToEnter() {
    const handler = () => {
        if (ssActive || !ssEnabled) return;
        const now = Date.now();
        if (now - ssEnterClick < 500) {
            activateScreensaver();
        }
        ssEnterClick = now;
    };
    document.addEventListener('click', handler);
    ssEventCleanup.push(() => document.removeEventListener('click', handler));
}

function updateTimeoutVisibility() {
    const group = document.getElementById('ss-timeout-group');
    if (group) {
        group.style.display = ssEnabled ? '' : 'none';
    }
}

// =========================================
// 设置面板 UI
// =========================================
function initScreensaverUI() {
    const toggle = document.getElementById('ss-toggle');
    if (!toggle) return;
    toggle.checked = ssEnabled;
    updateTimeoutVisibility();
    toggle.addEventListener('change', () => {
        ssEnabled = toggle.checked;
        saveSSSettings();
        updateTimeoutVisibility();
        if (ssEnabled) {
            startIdleDetection();
            addDoubleClickToEnter();
        } else {
            stopAllDetection();
            deactivateScreensaver();
        }
    });

    // 超时时间选择
    const timeoutList = document.getElementById('ss-timeout-list');
    if (timeoutList) {
        const sec = Math.round(ssTimeoutMs / 1000);
        timeoutList.querySelectorAll('.ss-timeout-radio').forEach(el => {
            const val = parseInt(el.dataset.sec, 10);
            el.classList.toggle('active', val === sec);
            el.addEventListener('click', () => {
                timeoutList.querySelectorAll('.ss-timeout-radio').forEach(r => r.classList.remove('active'));
                el.classList.add('active');
                setScreensaverTimeout(parseInt(el.dataset.sec, 10) || 300);
            });
        });
    }
}

function setScreensaverTimeout(seconds) {
    ssTimeoutMs = seconds * 1000;
    saveSSTimeout();
    if (ssEnabled && !ssActive) {
        // 只在空闲检测运行时重置定时器
        resetIdleTimer();
    }
}

// =========================================
// 空闲检测
// =========================================
function startIdleDetection() {
    const events = ['mousemove', 'touchstart', 'click', 'keydown', 'scroll'];
    const handler = () => {
        // 屏保激活期间由 overlay 控制唤醒，文档级不处理
        if (ssActive) return;
        resetIdleTimer();
    };
    events.forEach(e => document.addEventListener(e, handler));
    ssEventCleanup.push(() => events.forEach(e => document.removeEventListener(e, handler)));
    resetIdleTimer();
}

function resetIdleTimer() {
    clearTimeout(ssIdleTimer);
    ssIdleTimer = setTimeout(activateScreensaver, ssTimeoutMs);
}

function stopAllDetection() {
    clearTimeout(ssIdleTimer);
    ssIdleTimer = null;
    ssEventCleanup.forEach(fn => fn());
    ssEventCleanup = [];
}

// =========================================
// 激活 / 退出屏保
// =========================================
function activateScreensaver() {
    if (ssActive || !ssEnabled) return;
    ssActive = true;
    document.body.classList.add('ss-active');
    showClockOverlay();
    startMoveTimer();
}

function deactivateScreensaver() {
    if (!ssActive) return;
    ssActive = false;
    document.body.classList.remove('ss-active');
    hideClockOverlay();
    stopMoveTimer();
}

// =========================================
// 全黑屏 + 时钟叠加层
// =========================================
function showClockOverlay() {
    if (document.getElementById('ss-clocksaver')) return;

    // 创建全黑遮罩
    const overlay = document.createElement('div');
    overlay.id = 'ss-clocksaver';
    overlay.className = 'ss-clocksaver-overlay';

    // 时钟文字
    const clock = document.createElement('div');
    clock.id = 'ss-clocksaver-clock';
    clock.className = 'ss-clocksaver-clock';
    clock.textContent = getTimeStr();

    overlay.appendChild(clock);
    document.body.appendChild(overlay);
    ssOverlay = overlay;
    ssClockEl = clock;

    // 等一帧让浏览器完成布局，再读取尺寸做随机定位
    requestAnimationFrame(() => {
        positionClockRandomly();
    });

    // 双击唤醒
    overlay.addEventListener('click', handleDoubleClick);
    // 双指触摸唤醒（触摸设备）
    overlay.addEventListener('touchstart', handleTwoFingerTouch);
}

function hideClockOverlay() {
    const el = document.getElementById('ss-clocksaver');
    if (el) el.remove();
    ssOverlay = null;
    ssClockEl = null;
}

function handleDoubleClick(e) {
    const now = Date.now();
    if (now - ssLastClick < 500) {
        deactivateScreensaver();
    }
    ssLastClick = now;
}

function handleTwoFingerTouch(e) {
    if (e.touches.length >= 2) {
        deactivateScreensaver();
    }
}

// =========================================
// 时间获取 & 随机移位
// =========================================
function getTimeStr() {
    const d = new Date();
    return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}

function startMoveTimer() {
    clearInterval(ssMoveTimer);
    ssMoveTimer = setInterval(() => {
        if (ssClockEl) {
            ssClockEl.textContent = getTimeStr();   // 更新时间
            positionClockRandomly();                  // 随机移位
        }
    }, SS_MOVE_INTERVAL);
}

function stopMoveTimer() {
    clearInterval(ssMoveTimer);
    ssMoveTimer = null;
}

function positionClockRandomly() {
    if (!ssClockEl) return;

    const cw = ssClockEl.offsetWidth;
    const ch = ssClockEl.offsetHeight;
    const sw = window.innerWidth;
    const sh = window.innerHeight;

    const maxX = Math.max(0, sw - cw);
    const maxY = Math.max(0, sh - ch);

    ssClockEl.style.left = Math.random() * maxX + 'px';
    ssClockEl.style.top  = Math.random() * maxY + 'px';
}

// =========================================
// 清理（切换屏保开关时用）
// =========================================
function cleanupAll() {
    stopAllDetection();
    deactivateScreensaver();
}
