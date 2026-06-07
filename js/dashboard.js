/**
 * DataBoard — HA 设备控制面板（纯静态版，直连 HA REST API）
 * 根据 localStorage 配置读取实体，轮询状态，渲染控制卡片
 */

const CONTROL_MODE_LABELS = { off: '关闭', cool: '制冷', heat: '制热', dry: '除湿', fan_only: '送风', auto: '自动' };

let haPollTimer = null;
let haConfig = null;

// =========================================
// 初始化
// =========================================
function initHaControl() {
    loadHaConfig();
    if (!haConfig || !haConfig.url || !haConfig.token || !haConfig.entities || haConfig.entities.length === 0) {
        // 没有配置，隐藏设备控制区
        const section = document.getElementById('ha-control-section');
        if (section) section.style.display = 'none';
        return;
    }

    // 不直接设置 display，让顶部 tab 系统控制可见性
    // 但确保 section 内容被渲染
    const section = document.getElementById('ha-control-section');
    if (section && !section.dataset.initialized) {
        section.dataset.initialized = '1';
    }

    // 立即拉取并渲染
    fetchAndRender();

    // 启动轮询（每5秒）
    if (haPollTimer) clearInterval(haPollTimer);
    haPollTimer = setInterval(fetchAndRender, 5000);
}

function loadHaConfig() {
    try {
        const raw = localStorage.getItem('databoard_ha_config');
        if (raw) haConfig = JSON.parse(raw);
        else haConfig = null;
    } catch (e) {
        haConfig = null;
    }
}

// =========================================
// HA REST API 调用
// =========================================
function haApiHeaders() {
    if (!haConfig) return {};
    return {
        'Authorization': `Bearer ${haConfig.token}`,
        'Content-Type': 'application/json'
    };
}

async function haFetch(path) {
    if (!haConfig || !haConfig.url) throw new Error('HA 未配置');
    const url = `${haConfig.url.replace(/\/+$/, '')}${path}`;
    const res = await fetch(url, { headers: haApiHeaders() });
    if (!res.ok) throw new Error(`HA API ${res.status}`);
    return res.json();
}

async function haPost(path, body) {
    if (!haConfig || !haConfig.url) throw new Error('HA 未配置');
    const url = `${haConfig.url.replace(/\/+$/, '')}${path}`;
    const res = await fetch(url, {
        method: 'POST',
        headers: haApiHeaders(),
        body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok) throw new Error(`HA API ${res.status}`);
    return res.json();
}

// =========================================
// 获取并渲染设备控制面板
// =========================================
async function fetchAndRender() {
    try {
        const states = await haFetch('/api/states');
        renderControlPanel(states);
    } catch (e) {
        console.error('HA poll error:', e);
    }
}

// escHtml 定义在 utils.js 中（已加载）

function renderControlPanel(allStates) {
    const container = document.getElementById('ha-control-container');
    if (!container) return;

    // 按 domain 分组
    const selectedEntities = haConfig.entities;
    const stateMap = {};
    allStates.forEach(s => { stateMap[s.entity_id] = s; });

    // 只保留用户勾选的实体
    const groups = {};
    selectedEntities.forEach(ent => {
        const state = stateMap[ent.id];
        if (!state) return;
        const domain = ent.id.split('.')[0];
        if (!groups[domain]) groups[domain] = [];
        groups[domain].push({
            entity_id: ent.id,
            friendly_name: ent.name || state.attributes?.friendly_name || ent.id,
            state: state.state,
            attributes: state.attributes || {}
        });
    });

    const domainOrder = ['climate', 'cover', 'fan', 'light', 'switch'];
    const domainIcons = {
        climate: '❄️',
        cover: '🪟',
        fan: '🌀',
        light: '💡',
        switch: '🔘',
    };
    const domainNames = {
        climate: '空调',
        cover: '晾衣架/窗帘',
        fan: '风扇',
        light: '灯',
        switch: '开关',
    };

    let html = '';
    let hasDevices = false;

    domainOrder.forEach(domain => {
        const devices = groups[domain];
        if (!devices || !devices.length) return;
        hasDevices = true;

        const isComplex = domain === 'climate' || domain === 'cover';
        const bodyClass = isComplex ? 'ctrl-group-body' : 'ctrl-group-body ctrl-group-body-sm';

        html += `<details class="ctrl-group" open>
            <summary class="ctrl-group-header">
                <span>${domainIcons[domain] || '🔧'} ${domainNames[domain] || domain}</span>
                <span class="ctrl-count">${devices.length}</span>
            </summary>
            <div class="${bodyClass}">`;

        devices.forEach(dev => {
            const eid = escHtml(dev.entity_id);
            const eidSafe = eid.replace(/\./g, '_');
            const isOn = dev.state !== 'off' && dev.state !== 'unavailable' && dev.state !== 'closed';
            const unavail = dev.state === 'unavailable';

            if (domain === 'climate') {
                // ── 空调卡片 ──
                const attrs = dev.attributes;
                const modes = attrs.hvac_modes || [];
                const fanModes = attrs.fan_modes || [];
                const setTemp = attrs.temperature || 24;
                let modeBtns = '';
                modes.forEach(m => {
                    const label = CONTROL_MODE_LABELS[m] || m;
                    const active = isOn && dev.state === m ? ' active' : '';
                    modeBtns += `<button class="btn${active}" data-ac-action="1" data-eid="${eid}" data-action="set_mode" data-mode="${escHtml(m)}">${escHtml(label)}</button>`;
                });
                let fanBtns = '';
                fanModes.forEach(f => {
                    fanBtns += `<button class="btn btn-sm" data-ac-action="1" data-eid="${eid}" data-action="set_fan" data-fan-mode="${escHtml(f)}">${escHtml(f)}</button>`;
                });
                html += `<div class="control-card" id="card-${eidSafe}">
                    <div class="ac-name">${escHtml(dev.friendly_name)}</div>
                    <div class="ac-state">${isOn ? '运行中' : '已关闭'}</div>
                    ${attrs.current_temperature ? `<div class="ac-temp">${attrs.current_temperature}°C</div>` : ''}
                    <div class="control-row">
                        <label>开关</label>
                        <div class="toggle-sw${isOn ? ' on' : ''}" id="tg-${eidSafe}" data-toggle-eid="${eid}"></div>
                        <span class="ctrl-mode-label">${isOn ? escHtml(CONTROL_MODE_LABELS[dev.state]||dev.state) : 'OFF'}</span>
                    </div>
                    ${modes.length > 1 ? `<div class="control-row"><label>模式</label>${modeBtns}</div>` : ''}
                    <div class="control-row">
                        <label>温度</label>
                        <button class="btn btn-sm" data-ac-action="1" data-eid="${eid}" data-action="set_temp" data-mode="${setTemp - 1}">−</button>
                        <span class="ctrl-temp-val">${setTemp}°C</span>
                        <button class="btn btn-sm" data-ac-action="1" data-eid="${eid}" data-action="set_temp" data-mode="${setTemp + 1}">+</button>
                    </div>
                    ${fanModes.length > 1 ? `<div class="control-row"><label>风速</label>${fanBtns}</div>` : ''}
                </div>`;
            } else if (domain === 'cover') {
                // ── 晾衣架/窗帘卡片 ──
                const attrs = dev.attributes;
                const currentPos = attrs.current_position != null ? attrs.current_position : 50;
                const isCurtain = attrs.device_class === 'curtain';
                const liftLabel = isCurtain ? '打开' : '升起';
                const lowerLabel = isCurtain ? '关闭' : '降下';

                html += `<div class="control-card ctrl-card-cover" id="card-${eidSafe}">
                    <div class="cover-header">
                        <span class="ctrl-dev-icon">🪟</span>
                        <span class="cover-title">${escHtml(dev.friendly_name)}</span>
                    </div>
                    <div class="cover-body">
                        <div class="cover-section">
                            <div class="cover-row">
                                <span>${isCurtain ? '🚪' : '🪟'} ${liftLabel}</span>
                                <button class="btn" data-cover-action="1" data-eid="${eid}" data-action="open">${liftLabel}</button>
                                <button class="btn" data-cover-action="1" data-eid="${eid}" data-action="stop">停止</button>
                                <button class="btn" data-cover-action="1" data-eid="${eid}" data-action="close">${lowerLabel}</button>
                            </div>
                            <div class="cover-row">
                                <label>位置</label>
                                <input type="range" class="range-slider" min="0" max="100" value="${currentPos}"
                                       data-cover-range="${eid}">
                                <span class="cover-val" id="cover-pos-label-${eidSafe}">${currentPos}%</span>
                            </div>
                        </div>
                    </div>
                </div>`;
            } else if (domain === 'fan') {
                // ── 风扇卡片 ──
                const attrs = dev.attributes;
                const pct = attrs.percentage || 0;
                const osc = attrs.oscillating ? ' on' : '';
                const modeBtns = (attrs.preset_modes || []).map(m => {
                    const active = m === attrs.preset_mode ? ' active' : '';
                    return `<button class="btn fan-preset-btn${active}" data-fan-eid="${eid}" data-preset="${escHtml(m)}">${escHtml(m)}</button>`;
                }).join('');
                html += `<div class="control-card ctrl-card-fan" id="card-${eidSafe}">
                    <div class="fan-header">
                        <span>🌀 ${escHtml(dev.friendly_name)}</span>
                        <div class="toggle-sw${isOn ? ' on' : ''}" id="tg-${eidSafe}" data-fan-toggle-eid="${eid}"></div>
                    </div>
                    <div class="fan-row">
                        <label>风速</label>
                        <input type="range" class="range-slider" min="0" max="100" value="${pct}"
                               data-fan-eid="${eid}" data-action="set_speed">
                        <span class="fan-pct-label" id="fan-pct-${eidSafe}">${pct}%</span>
                    </div>
                    <div class="fan-row">
                        <label>摇头</label>
                        <button class="btn fan-oscillate-btn${osc}" data-fan-eid="${eid}" data-oscillate="true">开</button>
                        <button class="btn fan-oscillate-btn${!attrs.oscillating ? ' on' : ''}" data-fan-eid="${eid}" data-oscillate="false">关</button>
                    </div>
                    ${modeBtns ? `<div class="fan-row"><label>模式</label>${modeBtns}</div>` : ''}
                </div>`;
            } else {
                // ── 通用开关/灯卡片 ──
                html += `<div class="control-card ctrl-card-sm" id="card-${eidSafe}">
                    <div class="ctrl-dev-name">
                        <span class="ctrl-dev-icon">${domainIcons[domain] || '🔧'}</span>
                        ${escHtml(dev.friendly_name)}
                        ${unavail ? '<span class="ctrl-offline">离线</span>' : ''}
                    </div>
                    <div class="ctrl-dev-state">${isOn ? '已开启' : '已关闭'}</div>
                    <div class="toggle-sw${isOn ? ' on' : ''}" id="tg-${eidSafe}"
                         ${unavail ? '' : `data-toggle-eid="${eid}"`}
                         style="${unavail ? 'opacity:0.3;cursor:default' : ''}"></div>
                </div>`;
            }
        });

        html += `</div></details>`;
    });

    if (!hasDevices) {
        html = '<p class="ctrl-err">所选设备无可用状态数据</p>';
    }

    container.innerHTML = html;

    // 事件绑定（一次性委托）
    if (!container.dataset.ctrlBound) {
        container.dataset.ctrlBound = '1';
        container.addEventListener('click', handleHaClick);
        container.addEventListener('input', handleHaInput);
        container.addEventListener('change', handleHaChange);
    }
}

// =========================================
// 事件处理
// =========================================
function handleHaClick(e) {
    // Toggle switches
    const toggleEl = e.target.closest('[data-toggle-eid]');
    if (toggleEl) {
        const eid = toggleEl.dataset.toggleEid;
        if (eid) toggleDev(eid);
        return;
    }
    // Fan toggle
    const fanToggle = e.target.closest('[data-fan-toggle-eid]');
    if (fanToggle) {
        const eid = fanToggle.dataset.fanToggleEid;
        if (eid) toggleDev(eid);
        return;
    }
    // AC control
    const acBtn = e.target.closest('[data-ac-action]');
    if (acBtn) {
        const { eid, action, mode, fanMode } = acBtn.dataset;
        const modeVal = action === 'set_temp' ? parseFloat(mode) : (mode || null);
        controlAc(eid, action, modeVal, fanMode || null);
        return;
    }
    // Cover lift
    const coverBtn = e.target.closest('[data-cover-action]');
    if (coverBtn) {
        const { eid, action, position } = coverBtn.dataset;
        controlCover(eid, action, position ? parseInt(position) : undefined);
        return;
    }
    // Fan oscillate
    const oscBtn = e.target.closest('[data-oscillate]');
    if (oscBtn && oscBtn.classList.contains('fan-oscillate-btn')) {
        const { fanEid, oscillate } = oscBtn.dataset;
        if (fanEid) controlFan(fanEid, 'oscillate', undefined, oscillate === 'true');
        return;
    }
    // Fan preset
    const presetBtn = e.target.closest('[data-preset]');
    if (presetBtn && presetBtn.classList.contains('fan-preset-btn')) {
        const { fanEid, preset } = presetBtn.dataset;
        if (fanEid) controlFan(fanEid, 'set_preset', undefined, undefined, preset);
        return;
    }
}

function handleHaInput(e) {
    // Cover position slider (label update only)
    const coverSlider = e.target.closest('[data-cover-range]');
    if (coverSlider) {
        const { eid } = coverSlider.dataset;
        const val = parseInt(coverSlider.value);
        const label = document.getElementById(`cover-pos-label-${eid.replace(/\./g, '_')}`);
        if (label) label.textContent = val + '%';
        return;
    }
    // Fan speed slider (label update only)
    const fanSlider = e.target.closest('[data-fan-eid]');
    if (fanSlider && fanSlider.type === 'range') {
        const { fanEid } = fanSlider.dataset;
        const val = parseInt(fanSlider.value);
        const label = document.getElementById(`fan-pct-${fanEid.replace(/\./g, '_')}`);
        if (label) label.textContent = val + '%';
        return;
    }
}

function handleHaChange(e) {
    // Cover position commit
    const coverSlider = e.target.closest('[data-cover-range]');
    if (coverSlider) {
        const { eid } = coverSlider.dataset;
        const val = parseInt(coverSlider.value);
        controlCover(eid, 'set_position', val);
        return;
    }
    // Fan speed commit
    const fanSlider = e.target.closest('[data-fan-eid]');
    if (fanSlider && fanSlider.type === 'range') {
        const { fanEid } = fanSlider.dataset;
        const val = parseInt(fanSlider.value);
        controlFan(fanEid, 'set_speed', val);
        return;
    }
}

// =========================================
// 控制函数（直连 HA REST API）
// =========================================
async function toggleDev(entityId) {
    const eidSafe = entityId.replace(/\./g, '_');
    const toggle = document.getElementById(`tg-${eidSafe}`);
    if (toggle) toggle.classList.toggle('on');

    try {
        const domain = entityId.split('.')[0];
        await haPost(`/api/services/${domain}/toggle`, { entity_id: entityId });
    } catch (e) {
        console.error('Toggle error:', e);
        if (toggle) toggle.classList.toggle('on');
    }
}

async function controlAc(entityId, action, mode, fanMode) {
    try {
        const domain = entityId.split('.')[0];
        if (action === 'set_mode') {
            await haPost(`/api/services/climate/set_hvac_mode`, {
                entity_id: entityId,
                hvac_mode: mode
            });
        } else if (action === 'set_temp') {
            await haPost(`/api/services/climate/set_temperature`, {
                entity_id: entityId,
                temperature: mode
            });
        } else if (action === 'set_fan') {
            await haPost(`/api/services/climate/set_fan_mode`, {
                entity_id: entityId,
                fan_mode: fanMode
            });
        } else if (action === 'turn_on') {
            await haPost(`/api/services/climate/turn_on`, { entity_id: entityId });
        } else if (action === 'turn_off') {
            await haPost(`/api/services/climate/turn_off`, { entity_id: entityId });
        }
    } catch (e) {
        console.error('AC control error:', e);
    }
}

async function controlCover(entityId, action, position) {
    try {
        const domain = entityId.split('.')[0];
        if (action === 'open') {
            await haPost(`/api/services/${domain}/open_cover`, { entity_id: entityId });
        } else if (action === 'close') {
            await haPost(`/api/services/${domain}/close_cover`, { entity_id: entityId });
        } else if (action === 'stop') {
            await haPost(`/api/services/${domain}/stop_cover`, { entity_id: entityId });
        } else if (action === 'set_position') {
            await haPost(`/api/services/${domain}/set_cover_position`, {
                entity_id: entityId,
                position: position
            });
        }
    } catch (e) {
        console.error('Cover control error:', e);
    }
}

async function controlFan(entityId, action, percentage, oscillating, presetMode) {
    try {
        const domain = entityId.split('.')[0];
        if (action === 'set_speed') {
            await haPost(`/api/services/${domain}/set_percentage`, {
                entity_id: entityId,
                percentage: percentage
            });
        } else if (action === 'oscillate') {
            await haPost(`/api/services/${domain}/oscillate`, {
                entity_id: entityId,
                oscillating: oscillating
            });
        } else if (action === 'set_preset') {
            await haPost(`/api/services/${domain}/set_preset_mode`, {
                entity_id: entityId,
                preset_mode: presetMode
            });
        } else if (action === 'turn_on') {
            await haPost(`/api/services/${domain}/turn_on`, { entity_id: entityId });
        } else if (action === 'turn_off') {
            await haPost(`/api/services/${domain}/turn_off`, { entity_id: entityId });
        }
    } catch (e) {
        console.error('Fan control error:', e);
    }
}

async function setLightBrightness(entityId, brightnessPercent) {
    const brightness = Math.round(Math.max(1, Math.min(100, brightnessPercent)) / 100 * 255);
    try {
        await haPost(`/api/services/light/turn_on`, {
            entity_id: entityId,
            brightness: brightness
        });
    } catch (e) {
        console.error('Light brightness error:', e);
    }
}
