/**
 * Weather Clock — 背景管理
 * 两种模式：无背景 / 必应壁纸
 */

const BG_STORAGE_KEY = 'wc_background';
const BING_CACHE_KEY = 'wc_bing_cache';
const BING_SWITCH_KEY = 'wc_bing_switch';

// =========================================
// 背景状态
// =========================================
function getBgConfig() {
  try {
    const raw = localStorage.getItem(BG_STORAGE_KEY);
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return { mode: 'none', blur: 0, bgColor: 'dark' };
}

function saveBgConfig(config) {
  try {
    localStorage.setItem(BG_STORAGE_KEY, JSON.stringify(config));
  } catch (e) {}
}

// =========================================
// 壁纸层
// =========================================
function getWallpaper() {
  return document.getElementById('bg-wallpaper');
}

function setWallpaperBlur(value) {
  const pct = Math.max(0, Math.min(100, parseInt(value) || 0));
  // 0% → 0px, 100% → 30px
  const blurPx = Math.round((pct / 100) * 30);
  document.documentElement.style.setProperty('--wallpaper-blur', blurPx + 'px');

  const config = getBgConfig();
  config.blur = pct;
  saveBgConfig(config);

  // 更新滑块显示
  const slider = document.getElementById('bg-opacity-slider');
  const valDisplay = document.getElementById('bg-opacity-value');
  if (slider) slider.value = pct;
  if (valDisplay) valDisplay.textContent = pct + '%';
}

// =========================================
// 无背景配色（暗/白切换）
// =========================================
function applyBgColor(color) {
  const wp = getWallpaper();
  if (!wp) return;
  if (color === 'white') {
    wp.style.background = '#ffffff';
    wp.style.backgroundImage = '';
  } else {
    wp.style.background = '';
    wp.style.backgroundImage = '';
  }
  // 更新"无背景"图标的显示
  const icon = document.querySelector('.bg-mode-radio[data-mode="none"] .bg-mode-icon');
  if (icon) icon.textContent = color === 'white' ? '⬜' : '⬛';
}

// =========================================
// 必应壁纸
// =========================================
let _bingIndex = 0;

function getBingIndex() {
  try {
    return parseInt(localStorage.getItem('wc_bing_index') || '0', 10);
  } catch (e) {
    return 0;
  }
}

function saveBingIndex(idx) {
  try {
    localStorage.setItem('wc_bing_index', String(idx));
  } catch (e) {}
}

async function fetchBingWallpaper(index) {
  try {
    // 使用 bing.biturl.top（支持 CORS，无需代理）
    const res = await fetch(`https://bing.biturl.top/?resolution=1920&format=json&index=${index}&mkt=zh-CN`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (!data || !data.url) throw new Error('no image');

    const url = data.url;
    const title = data.copyright || '';

    // 缓存到 localStorage（只存 URL，不存图片数据）
    const cache = { url, title, fetched_at: Date.now() };
    try {
      localStorage.setItem(BING_CACHE_KEY, JSON.stringify(cache));
    } catch (e) {}

    return { url, title };
  } catch (err) {
    console.warn('Bing wallpaper fetch failed:', err);
    // 尝试使用缓存的壁纸
    try {
      const cached = localStorage.getItem(BING_CACHE_KEY);
      if (cached) {
        const c = JSON.parse(cached);
        return { url: c.url, title: c.title || '' };
      }
    } catch (e) {}
    return null;
  }
}

async function applyBingWallpaper(index) {
  const idx = index != null ? index : 0;
  const result = await fetchBingWallpaper(idx);
  if (result && result.url) {
    const wp = getWallpaper();
    if (!wp) return;
    wp.style.backgroundImage = `url(${result.url})`;
    wp.style.backgroundSize = 'cover';
    wp.style.backgroundPosition = 'center';
    wp.style.backgroundAttachment = 'fixed';
  }
}

// =========================================
// 壁纸自动切换模式
// =========================================
// 模式: 'manual' | '1h' | '6h' | '12h' | '1d'
let _bingTimerId = null;
let _lastSwitchHour = -1;
let _lastSwitchDay = -1;

function getBingSwitchMode() {
  try {
    return localStorage.getItem(BING_SWITCH_KEY) || 'manual';
  } catch (e) {
    return 'manual';
  }
}

function saveBingSwitchMode(mode) {
  try {
    localStorage.setItem(BING_SWITCH_KEY, mode);
  } catch (e) {}
}

function _recordManualSwitch() {
  const now = new Date();
  _lastSwitchHour = now.getHours();
  _lastSwitchDay = now.getDate();
}

/** 核心：前进一张壁纸（无UI闪烁） */
async function _advanceBingWallpaper() {
  const current = getBingIndex();
  const next = current >= 7 ? 0 : current + 1;
  saveBingIndex(next);
  _bingIndex = next;
  _recordManualSwitch();
  await applyBingWallpaper(next);
}

function setBingSwitchMode(mode) {
  saveBingSwitchMode(mode);
  // 更新 UI 选中状态
  document.querySelectorAll('.bing-switch-radio').forEach(el => {
    el.classList.toggle('active', el.dataset.mode === mode);
  });
  // 重启定时器
  _startBingTimer();
}

function _startBingTimer() {
  // 清除旧定时器
  if (_bingTimerId) {
    clearInterval(_bingTimerId);
    _bingTimerId = null;
  }

  const mode = getBingSwitchMode();
  if (mode === 'manual') return;

  // 每30秒检查一次，赶上整点
  _bingTimerId = setInterval(_checkBingSwitch, 30000);
  // 立即检查一次（可能正好在整点打开页面）
  _checkBingSwitch();
}

function _checkBingSwitch() {
  const mode = getBingSwitchMode();
  if (mode === 'manual') return;

  const now = new Date();
  const hour = now.getHours();
  const minute = now.getMinutes();

  // 只在整点（:00）切换
  if (minute !== 0) return;

  let shouldSwitch = false;

  switch (mode) {
    case '1h':
      // 每小时整点切换
      if (_lastSwitchHour !== hour) {
        shouldSwitch = true;
        _lastSwitchHour = hour;
      }
      break;
    case '6h':
      // 0:00, 6:00, 12:00, 18:00
      if (hour % 6 === 0 && _lastSwitchHour !== hour) {
        shouldSwitch = true;
        _lastSwitchHour = hour;
      }
      break;
    case '12h':
      // 0:00, 12:00
      if (hour % 12 === 0 && _lastSwitchHour !== hour) {
        shouldSwitch = true;
        _lastSwitchHour = hour;
      }
      break;
    case '1d':
      // 每天 0:00 切换
      const day = now.getDate();
      if (hour === 0 && _lastSwitchDay !== day) {
        shouldSwitch = true;
        _lastSwitchDay = day;
      }
      break;
  }

  if (shouldSwitch) {
    _advanceBingWallpaper();
  }
}

// =========================================
// 手动切换（刷新按钮与上一张）
// =========================================
async function refreshBingWallpaper() {
  const btn = document.getElementById('bg-bing-refresh');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '刷新中…';
  }
  // 往前翻一天（最多7天前）
  const current = getBingIndex();
  const next = current >= 7 ? 0 : current + 1;
  saveBingIndex(next);
  _bingIndex = next;
  _recordManualSwitch();
  await applyBingWallpaper(next);
  if (btn) {
    btn.disabled = false;
    btn.textContent = '🔄 换一张';
  }
}

async function previousBingWallpaper() {
  const btn = document.getElementById('bg-bing-prev');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '加载中…';
  }
  // 往后翻一天（最多7天前）
  const current = getBingIndex();
  const prev = current <= 0 ? 7 : current - 1;
  saveBingIndex(prev);
  _bingIndex = prev;
  _recordManualSwitch();
  await applyBingWallpaper(prev);
  if (btn) {
    btn.disabled = false;
    btn.textContent = '◀ 上一张';
  }
}

// =========================================
// 主入口
// =========================================
function applyBackground(mode, skipToggle) {
  const config = getBgConfig();

  if (mode === 'none' && config.mode === 'none' && !skipToggle) {
    // 无背景模式下再次点击 → 切换黑白
    config.bgColor = config.bgColor === 'white' ? 'dark' : 'white';
  } else {
    config.mode = mode;
    if (!config.bgColor) config.bgColor = 'dark';
  }
  saveBgConfig(config);

  // 更新 UI 选中状态
  document.querySelectorAll('.bg-mode-radio').forEach(el => {
    el.classList.toggle('active', el.dataset.mode === mode);
  });

  // 显示/隐藏 相关控件
  const opacityRow = document.getElementById('bg-opacity-row');
  const bingRow = document.getElementById('bg-bing-row');
  if (opacityRow) opacityRow.style.display = mode !== 'none' ? '' : 'none';
  if (bingRow) bingRow.style.display = mode === 'bing' ? '' : 'none';

  // 恢复已保存的模糊值
  const savedBlur = config.blur || 0;
  setWallpaperBlur(savedBlur);

  if (mode === 'none') {
    applyBgColor(config.bgColor);
    // 停止壁纸定时器
    if (_bingTimerId) {
      clearInterval(_bingTimerId);
      _bingTimerId = null;
    }
  } else if (mode === 'bing') {
    const idx = getBingIndex();
    applyBingWallpaper(idx);
    // 启动壁纸定时器
    _startBingTimer();
  }
}

function initBackground() {
  const config = getBgConfig();

  // 应用已保存的背景模式
  applyBackground(config.mode, true);
  // 同步无背景图标（applyBackground 在 skipToggle 时不会更新图标）
  if (config.mode === 'none') {
    const icon = document.querySelector('.bg-mode-radio[data-mode="none"] .bg-mode-icon');
    if (icon) icon.textContent = config.bgColor === 'white' ? '⬜' : '⬛';
  }

  // 同步切换模式 UI 状态
  const savedMode = getBingSwitchMode();
  document.querySelectorAll('.bing-switch-radio').forEach(el => {
    el.classList.toggle('active', el.dataset.mode === savedMode);
  });
}

// 暴露到全局
window.applyBackground = applyBackground;
window.setWallpaperBlur = setWallpaperBlur;
window.refreshBingWallpaper = refreshBingWallpaper;
window.previousBingWallpaper = previousBingWallpaper;
window.setBingSwitchMode = setBingSwitchMode;
window.initBackground = initBackground;
