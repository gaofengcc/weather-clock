/**
 * DataBoard — 设置面板
 * 侧边抽屉式设置，HA 配置管理与持久化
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

    // 测试连接
    document.getElementById('ha-test-btn').addEventListener('click', testHaConnection);

    // 添加手动实体
    document.getElementById('ha-add-entity-btn').addEventListener('click', addManualEntity);
    document.getElementById('ha-manual-entity').addEventListener('keydown', (e) => {
        if (e.key === 'Enter') addManualEntity();
    });

    // 保存/清除
    document.getElementById('ha-save-btn').addEventListener('click', saveHaConfig);
    document.getElementById('ha-clear-btn').addEventListener('click', clearHaConfig);

    // 加载已有配置到输入框
    loadHaConfigToForm();
}

// =========================================
// 打开/关闭
// =========================================
function openSettings() {
    document.getElementById('settings-overlay').classList.add('active');
    document.getElementById('settings-drawer').classList.add('active');
    document.body.style.overflow = 'hidden';
    // 重新加载配置到表单
    loadHaConfigToForm();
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
// 加载已有配置到表单
// =========================================
function loadHaConfigToForm() {
    try {
        const raw = localStorage.getItem('databoard_ha_config');
        if (!raw) {
            document.getElementById('ha-url').value = '';
            document.getElementById('ha-token').value = '';
            return;
        }
        const cfg = JSON.parse(raw);
        document.getElementById('ha-url').value = cfg.url || '';
        document.getElementById('ha-token').value = cfg.token || '';
        // 如果有实体配置，显示已连接状态
        if (cfg.url && cfg.token) {
            const resultEl = document.getElementById('ha-test-result');
            resultEl.innerHTML = '<span class="settings-success">已连接 ✔</span>';
        }
    } catch (e) {
        // ignore
    }
}

// =========================================
// 测试 HA 连接
// =========================================
async function testHaConnection() {
    const url = document.getElementById('ha-url').value.trim();
    const token = document.getElementById('ha-token').value.trim();
    const resultEl = document.getElementById('ha-test-result');
    const entitiesSection = document.getElementById('ha-entities-section');

    if (!url || !token) {
        resultEl.innerHTML = '<span class="settings-error">请填写 HA 地址和令牌</span>';
        return;
    }

    resultEl.innerHTML = '<span class="settings-info">测试连接中…</span>';

    try {
        const cleanUrl = url.replace(/\/+$/, '');
        const res = await fetch(`${cleanUrl}/api/states`, {
            headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
            }
        });

        if (!res.ok) {
            resultEl.innerHTML = `<span class="settings-error">连接失败: HTTP ${res.status}</span>`;
            entitiesSection.style.display = 'none';
            return;
        }

        const states = await res.json();
        resultEl.innerHTML = `<span class="settings-success">连接成功 ✔ 共 ${states.length} 个实体</span>`;

        // 解析实体，按 domain 分组
        renderEntityList(states);
        entitiesSection.style.display = 'block';

        // 临时保存 URL 和 token 以便保存按钮使用
        window._haTestUrl = cleanUrl;
        window._haTestToken = token;

    } catch (e) {
        resultEl.innerHTML = `<span class="settings-error">连接失败: ${escHtml(e.message)}</span>`;
        entitiesSection.style.display = 'none';
    }
}

// =========================================
// 渲染实体列表
// =========================================
const ALLOWED_DOMAINS = ['climate', 'light', 'switch', 'fan', 'cover'];

function renderEntityList(states) {
    const listEl = document.getElementById('ha-entities-list');

    // 过滤虚拟/非真实设备的关键词
    const SKIP_EID_KEYWORDS = ['mute', 'disturb', 'alarm', 'delay', 'physical_controls',
        'wires_jdq', 'b19_on', 'enable_manual', 'locked',
        'auto_screen', 'screen_brightness', 'touch_sound',
        'key_name', 'agree_privacy', 'sleep_mode', 'anti_flicker',
        'motor_reverse', 'wake_up', 'adaptive', 'indicator'];
    const SKIP_NAME_KEYWORDS = ['指示灯', '提示音', '电机反向', '防闪烁', '唤醒', '自适应',
        '禁麦', '睡眠', '自动息屏', '麦克风', '勿扰', '闹钟',
        '延时', '童锁', '转无线', '网关 开关', '扩展功能'];

    // 过滤允许的 domain
    let filtered = states.filter(s => ALLOWED_DOMAINS.includes(s.entity_id.split('.')[0]));

    // 过滤虚拟设备
    filtered = filtered.filter(s => {
        const eid = s.entity_id.toLowerCase();
        const name = (s.attributes?.friendly_name || '').toLowerCase();
        for (const kw of SKIP_EID_KEYWORDS) {
            if (eid.includes(kw)) return false;
        }
        for (const kw of SKIP_NAME_KEYWORDS) {
            if (name.includes(kw.toLowerCase())) return false;
        }
        return true;
    });

    // 按 domain 分组
    const groups = {};
    filtered.forEach(s => {
        const domain = s.entity_id.split('.')[0];
        if (!groups[domain]) groups[domain] = [];
        groups[domain].push(s);
    });

    // 加载已有勾选
    const checkedIds = getCheckedEntityIds();

    let html = '';
    const domainNames = {
        climate: '❄️ 空调',
        cover: '🪟 晾衣架/窗帘',
        fan: '🌀 风扇',
        light: '💡 灯',
        switch: '🔘 开关'
    };

    ALLOWED_DOMAINS.forEach(domain => {
        const items = groups[domain];
        if (!items || !items.length) return;

        html += `<details class="entity-group" open>
            <summary class="entity-group-header">
                <span>${domainNames[domain] || domain}</span>
                <span class="entity-count">${items.length}</span>
            </summary>
            <div class="entity-group-body">`;

        items.forEach(s => {
            const name = s.attributes?.friendly_name || s.entity_id;
            const checked = checkedIds.includes(s.entity_id) ? 'checked' : '';
            html += `<label class="entity-item">
                <input type="checkbox" class="entity-checkbox" value="${escHtml(s.entity_id)}"
                       data-entity-name="${escHtml(name)}" ${checked}>
                <span class="entity-name">${escHtml(name)}</span>
                <span class="entity-id">${escHtml(s.entity_id)}</span>
            </label>`;
        });

        html += `</div></details>`;
    });

    listEl.innerHTML = html;
}

function getCheckedEntityIds() {
    try {
        const raw = localStorage.getItem('databoard_ha_config');
        if (!raw) return [];
        const cfg = JSON.parse(raw);
        return (cfg.entities || []).map(e => e.id);
    } catch (e) {
        return [];
    }
}

// =========================================
// 手动添加实体
// =========================================
function addManualEntity() {
    const input = document.getElementById('ha-manual-entity');
    const eid = input.value.trim();
    if (!eid) return;

    // 验证格式
    if (!eid.includes('.')) {
        alert('实体 ID 格式错误，应为 domain.entity_id');
        return;
    }

    // 添加到实体列表
    const listEl = document.getElementById('ha-entities-list');
    // 检查是否已存在
    const existing = listEl.querySelector(`input[value="${escHtml(eid)}"]`);
    if (existing) {
        existing.checked = true;
        input.value = '';
        return;
    }

    // 找到对应的 group
    const domain = eid.split('.')[0];
    // 找到匹配 domain 的 group，若不存在则找到第一个可用的
    let targetGroup = listEl.querySelector(`details.entity-group .entity-group-body`);
    // 尝试匹配 domain
    const allGroups = listEl.querySelectorAll('details.entity-group');
    for (const g of allGroups) {
        const header = g.querySelector('.entity-group-header span');
        if (header && header.textContent.toLowerCase().includes(domain)) {
            targetGroup = g.querySelector('.entity-group-body');
            break;
        }
    }
    const name = eid.split('.').pop(); // 取 entity_id 后半部分作为显示名

    // 插入到正确的 group
    if (targetGroup) {
        const label = document.createElement('label');
        label.className = 'entity-item';
        label.innerHTML = `<input type="checkbox" class="entity-checkbox" value="${escHtml(eid)}" data-entity-name="${escHtml(name)}" checked>
            <span class="entity-name">${escHtml(name)}</span>
            <span class="entity-id">${escHtml(eid)}</span>`;
        targetGroup.appendChild(label);
    }

    input.value = '';
}

// =========================================
// 保存/清除配置
// =========================================
function saveHaConfig() {
    const url = document.getElementById('ha-url').value.trim();
    const token = document.getElementById('ha-token').value.trim();

    if (!url || !token) {
        alert('请填写 HA 地址和令牌');
        return;
    }

    // 收集勾选的实体
    const checkboxes = document.querySelectorAll('.entity-checkbox:checked');
    const entities = [];
    checkboxes.forEach(cb => {
        entities.push({
            id: cb.value,
            name: cb.dataset.entityName || cb.value
        });
    });

    const config = { url, token, entities };
    localStorage.setItem('databoard_ha_config', JSON.stringify(config));

    // 显示成功消息
    const resultEl = document.getElementById('ha-test-result');
    resultEl.innerHTML = `<span class="settings-success">配置已保存 ✔ (${entities.length} 个设备)</span>`;

    // 关闭设置面板
    setTimeout(() => {
        closeSettings();
        // 重新初始化 HA 控制
        if (window.initHaControl) {
            // 清除旧轮询
            if (window.haPollTimer) clearInterval(window.haPollTimer);
            window.haPollTimer = null;
            initHaControl();
        }
        // 更新顶部 tab 可见性
        if (window.updateHaTabVisibility) {
            window.updateHaTabVisibility();
        }
    }, 500);
}

function clearHaConfig() {
    if (!confirm('确定清除所有 HA 配置？')) return;

    localStorage.removeItem('databoard_ha_config');
    document.getElementById('ha-url').value = '';
    document.getElementById('ha-token').value = '';
    document.getElementById('ha-test-result').innerHTML = '';
    document.getElementById('ha-entities-section').style.display = 'none';
    document.getElementById('ha-entities-list').innerHTML = '';

    // 清除临时缓存
    window._haTestUrl = null;
    window._haTestToken = null;

    // 隐藏设备控制区
    const section = document.getElementById('ha-control-section');
    if (section) section.style.display = 'none';
    if (window.haPollTimer) clearInterval(window.haPollTimer);
    window.haPollTimer = null;

    // 更新顶部 tab 可见性
    if (window.updateHaTabVisibility) {
        window.updateHaTabVisibility();
    }

    closeSettings();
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
