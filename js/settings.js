/**
 * Weather Clock — 设置面板
 * 侧边抽屉式设置，主题/背景/磨砂
 */

// =========================================
// 初始化
// =========================================
function initSettings() {
    // 打开设置
    document.getElementById('settings-btn').addEventListener('click', openSettings);

    // 关闭设置（遮罩和关闭按钮）
    document.getElementById('settings-overlay').addEventListener('click', closeSettings);
    document.getElementById('settings-close-btn').addEventListener('click', closeSettings);

    // Tab 切换
    document.querySelectorAll('.settings-tab').forEach(tab => {
        tab.addEventListener('click', () => switchSettingsTab(tab.dataset.stab));
    });

    // 初始化主题选择
    initThemeSettings();

    // 初始化背景模式选择
    initBgSettings();
}

// =========================================
// 打开/关闭
// =========================================
function openSettings() {
    document.getElementById('settings-overlay').classList.add('active');
    document.getElementById('settings-drawer').classList.add('active');
    document.body.style.overflow = 'hidden';
}

function closeSettings() {
    document.getElementById('settings-overlay').classList.remove('active');
    document.getElementById('settings-drawer').classList.remove('active');
    document.body.style.overflow = '';
}

// =========================================
// Tab 切换
// =========================================
function switchSettingsTab(tabId) {
    document.querySelectorAll('.settings-tab').forEach(t => t.classList.toggle('active', t.dataset.stab === tabId));
    document.querySelectorAll('.settings-tab-page').forEach(p => p.classList.toggle('active', p.id === 'stab-' + tabId));
}

// =========================================
// 主题设置
// =========================================
function initThemeSettings() {
    document.querySelectorAll('.theme-swatch').forEach(el => {
        el.addEventListener('click', () => {
            const theme = el.dataset.theme;
            if (theme && window.applyTheme) {
                window.applyTheme(theme);
            }
        });
    });
}

// =========================================
// 背景设置
// =========================================
function initBgSettings() {
    // 背景模式选择
    document.querySelectorAll('.bg-mode-radio').forEach(el => {
        el.addEventListener('click', () => {
            const mode = el.dataset.mode;
            if (mode && window.applyBackground) {
                window.applyBackground(mode);
            }
        });
    });

    // 壁纸模糊滑块
    const slider = document.getElementById('bg-opacity-slider');
    if (slider) {
        slider.addEventListener('input', () => {
            if (window.setWallpaperBlur) {
                window.setWallpaperBlur(slider.value);
            }
        });
    }

    // 必应刷新
    const refreshBtn = document.getElementById('bg-bing-refresh');
    if (refreshBtn) {
        refreshBtn.addEventListener('click', () => {
            if (window.refreshBingWallpaper) {
                window.refreshBingWallpaper();
            }
        });
    }

    // 必应上一张
    const prevBtn = document.getElementById('bg-bing-prev');
    if (prevBtn) {
        prevBtn.addEventListener('click', () => {
            if (window.previousBingWallpaper) {
                window.previousBingWallpaper();
            }
        });
    }

    // 必应自动切换模式
    document.querySelectorAll('.bing-switch-radio').forEach(el => {
        el.addEventListener('click', () => {
            const mode = el.dataset.mode;
            if (mode && window.setBingSwitchMode) {
                window.setBingSwitchMode(mode);
            }
        });
    });

    // 磨砂透明度
    initGlassSlider();
}

// =========================================
// 磨砂程度
// =========================================
const GLASS_STORAGE_KEY = 'wc_glass_blur';

function getGlassBlur() {
    try {
        const val = localStorage.getItem(GLASS_STORAGE_KEY);
        if (val !== null) {
            const num = parseInt(val, 10);
            return isNaN(num) ? 60 : Math.max(0, Math.min(100, num));
        }
    } catch (e) {}
    return 60;
}

function saveGlassBlur(val) {
    try {
        localStorage.setItem(GLASS_STORAGE_KEY, String(val));
    } catch (e) {}
}

function applyGlassBlur(val) {
    const num = parseInt(val, 10);
    const pct = isNaN(num) ? 60 : Math.max(0, Math.min(100, num));
    // 0% → 0px, 100% → 30px
    const blurPx = Math.round((pct / 100) * 30);
    document.documentElement.style.setProperty('--glass-blur', blurPx + 'px');
    saveGlassBlur(pct);
    const slider = document.getElementById('glass-opacity-slider');
    const display = document.getElementById('glass-opacity-value');
    if (slider) slider.value = pct;
    if (display) display.textContent = pct + '%';
}

function initGlassSlider() {
    // 加载已保存的值
    const saved = getGlassBlur();
    applyGlassBlur(saved);

    const slider = document.getElementById('glass-opacity-slider');
    if (slider) {
        slider.addEventListener('input', () => {
            applyGlassBlur(slider.value);
        });
    }
}
