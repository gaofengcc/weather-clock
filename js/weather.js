/**
 * DataBoard — 天气时钟页面（纯静态版，直连 Open-Meteo）
 * 翻页时钟 + 实时天气 + 7 天预报
 */

const WEEK_DAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

// =========================================
// WMO 天气代码映射
// =========================================
const WMO_CODE_MAP = {
    0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️',
    45: '🌫️', 48: '🌫️',
    51: '🌦️', 53: '🌦️', 55: '🌦️', 56: '🌧️', 57: '🌧️',
    61: '🌧️', 63: '🌧️', 65: '🌧️', 66: '🌧️', 67: '🌧️',
    71: '🌨️', 73: '🌨️', 75: '🌨️', 77: '🌨️',
    80: '🌦️', 81: '🌧️', 82: '🌧️',
    85: '🌨️', 86: '🌨️',
    95: '⛈️', 96: '⛈️', 99: '⛈️'
};

const WMO_DESC_MAP = {
    0: '晴天', 1: '少云', 2: '多云', 3: '阴天',
    45: '雾', 48: '雾凇',
    51: '小毛毛雨', 53: '毛毛雨', 55: '大毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨',
    61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
    71: '小雪', 73: '中雪', 75: '大雪', 77: '米雪',
    80: '阵雨', 81: '中阵雨', 82: '大阵雨',
    85: '小阵雪', 86: '大阵雪',
    95: '雷暴', 96: '雷暴+冰雹', 99: '雷暴+大冰雹'
};

const UV_DESC = {
    0: '无', 1: '低', 2: '低', 3: '中等', 4: '中等',
    5: '中等', 6: '高', 7: '高', 8: '极高', 9: '极高', 10: '极高', 11: '极高'
};

// Open-Meteo 坐标（默认深圳）
const WEATHER_LAT = 22.54;
const WEATHER_LON = 114.06;

let weatherTimer = null;
let clockInterval = null;

// =========================================
// 页面初始化
// =========================================
function initWeatherPage() {
    const container = document.querySelector('.weather-clock');
    if (!container) return;

    // 容器结构已由 HTML 直接提供，不再动态创建

    // 启动时钟
    updateClock();
    if (clockInterval) clearInterval(clockInterval);
    clockInterval = setInterval(updateClock, 1000);

    // 获取天气
    fetchWeather();
    if (weatherTimer) clearInterval(weatherTimer);
    weatherTimer = setInterval(fetchWeather, 5 * 60 * 1000); // 每5分钟刷新
}

function updateClock() {
    const now = new Date();
    const h = String(now.getHours()).padStart(2, '0');
    const m = String(now.getMinutes()).padStart(2, '0');
    const s = String(now.getSeconds()).padStart(2, '0');
    const timeStr = h + m + s;

    // 日期
    const y = now.getFullYear();
    const mon = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const wd = WEEK_DAYS[now.getDay()];
    const dateEl = document.getElementById('header-date');
    if (dateEl) dateEl.textContent = `${y}年${mon}月${d}日 ${wd}`;

    // 翻页时钟
    const clockEl = document.getElementById('flip-clock');
    if (!clockEl) return;

    const prevTime = clockEl.dataset.time || '';
    if (prevTime === timeStr) return;

    clockEl.dataset.time = timeStr;

    if (!prevTime) {
        // 首次渲染 — 一次性 innerHTML + 缓存所有 DOM 引用
        clockEl.innerHTML = renderFlipDigits(timeStr);
        const digitEls = clockEl.querySelectorAll('.flip-digit');
        clockEl._digits = digitEls;
        for (let i = 0; i < digitEls.length; i++) {
            _cacheDigitRefs(digitEls[i]);
        }
        return;
    }

    // 使用缓存的 digit 列表，避免每秒 querySelectorAll
    const digitEls = clockEl._digits;
    if (!digitEls) return;
    for (let i = 0; i < timeStr.length && i < digitEls.length; i++) {
        const newDigit = timeStr[i];
        if (digitEls[i].dataset.digit !== newDigit) {
            animateFlipDigit(digitEls[i], newDigit);
        }
    }
}

/** 缓存一个 digit 格子内的所有子元素引用到 el._r */
function _cacheDigitRefs(el) {
    el._r = {
        st: el.querySelector('.flip-static-top .digit-char'),
        sb: el.querySelector('.flip-static-bottom .digit-char'),
        p:  el.querySelector('.flip-paper'),
        pf: el.querySelector('.flip-paper-front .digit-char'),
        pb: el.querySelector('.flip-paper-back .digit-char'),
    };
}

function renderFlipDigits(timeStr) {
    const digits = timeStr.split('');
    let html = '';
    for (let i = 0; i < digits.length; i++) {
        const ch = digits[i];
        if (i === 2 || i === 4) {
            html += `<div class="flip-colon"><span>:</span></div>`;
        }
        html += `<div class="flip-digit" data-digit="${ch}">
            <div class="flip-static">
                <div class="flip-static-top"><span class="digit-char">${ch}</span></div>
                <div class="flip-static-bottom"><span class="digit-char">${ch}</span></div>
            </div>
            <div class="flip-paper">
                <div class="flip-paper-front"><span class="digit-char">${ch}</span></div>
                <div class="flip-paper-back"><span class="digit-char">${ch}</span></div>
            </div>
        </div>`;
    }
    return html;
}

/**
 * 4半区 3D物理叠层翻页动画
 *
 * 布局（每个 digit）：
 *   静态上半 — NEXT 新数字（被 paper 遮住）
 *   静态下半 — CURR 旧数字
 *   paper正面 — CURR 旧数字上半部
 *   paper背面 — NEXT 新数字下半部
 *
 * 时序：
 *  ① 填入4个半区 → ② paper rotateX(-180deg)（600ms缓动）
 *  ③ transitionend → ④ 瞬间重置 paper + 更新静态下半
 */
function animateFlipDigit(el, newDigit) {
    const r = el._r;
    const oldDigit = el.dataset.digit;
    if (oldDigit === newDigit) return;
    if (el.classList.contains('flipping')) return;

    // ── ① 填入4个半区 ──
    r.st.textContent = newDigit;   // 静态上半 = NEXT
    r.sb.textContent = oldDigit;   // 静态下半 = CURR
    r.pf.textContent = oldDigit;   // paper正面 = CURR 上半
    r.pb.textContent = newDigit;   // paper背面 = NEXT 下半

    // ── 准备 start 位置 ──
    el.classList.add('flipping');
    r.p.style.transition = 'none';
    r.p.style.transform = 'rotateX(0deg)';
    void el.offsetHeight; // 单次强制重排

    // ── ② 触发翻转 −180° ──
    requestAnimationFrame(() => {
        r.p.style.transition = 'transform 0.6s cubic-bezier(0.4, 0, 0.2, 1)';
        r.p.style.transform = 'rotateX(-180deg)';
    });

    // ── ③ 监听 transitionend ──
    const onEnd = () => {
        r.p.removeEventListener('transitionend', onEnd);

        // ── ④ 瞬间重置 ──
        r.p.style.transition = 'none';
        r.p.style.transform = 'rotateX(0deg)';
        r.pf.textContent = newDigit;  // paper正面 → NEXT 上半
        r.sb.textContent = newDigit;  // 静态下半 → NEXT 下半

        el.dataset.digit = newDigit;
        el.classList.remove('flipping');
    };
    r.p.addEventListener('transitionend', onEnd);
}

// =========================================
// 天气数据（直连 Open-Meteo）
// =========================================
async function fetchWeather() {
    try {
        const params = new URLSearchParams({
            latitude: WEATHER_LAT,
            longitude: WEATHER_LON,
            current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,uv_index',
            daily: 'temperature_2m_max,temperature_2m_min,weather_code,precipitation_probability_max',
            timezone: 'Asia/Shanghai',
            forecast_days: '7'
        });
        const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw = await res.json();

        // 转为前端所需格式
        const data = transformOpenMeteoData(raw);
        renderCurrentWeather(data);
        renderForecast(data);
    } catch (err) {
        console.error('Weather fetch error:', err);
        showWeatherError(err.message);
    }
}

function transformOpenMeteoData(raw) {
    const cur = raw.current;
    const daily = raw.daily;
    const code = cur.weather_code;
    const icon = WMO_CODE_MAP[code] || '❓';
    const desc = WMO_DESC_MAP[code] || '未知';

    const data = {
        current: {
            icon: icon,
            temp: cur.temperature_2m,
            desc: desc,
            humidity: cur.relative_humidity_2m,
            wind_speed: cur.wind_speed_10m,
            uv_desc: UV_DESC[Math.round(cur.uv_index)] || '--'
        },
        daily: []
    };

    for (let i = 0; i < daily.time.length; i++) {
        const dcode = daily.weather_code[i];
        data.daily.push({
            date: daily.time[i],
            icon: WMO_CODE_MAP[dcode] || '❓',
            desc: WMO_DESC_MAP[dcode] || '未知',
            temp_max: daily.temperature_2m_max[i],
            temp_min: daily.temperature_2m_min[i],
            precip_prob: daily.precipitation_probability_max[i]
        });
    }

    return data;
}

function showWeatherError(msg) {
    const curEl = document.getElementById('wc-current');
    const foreEl = document.getElementById('wc-forecast');
    if (curEl) curEl.innerHTML = `<div class="wc-error">天气加载失败: ${msg}</div>`;
    if (foreEl) foreEl.innerHTML = '';
}

function renderCurrentWeather(data) {
    const cur = data.current;
    const el = document.getElementById('wc-current');
    if (!cur || !el) return;

    el.innerHTML = `
        <div class="wc-now-icon">${cur.icon}</div>
        <div class="wc-now-temp">${cur.temp != null ? Math.round(cur.temp) : '--'}°</div>
        <div class="wc-now-desc">${cur.desc}</div>
        <div class="wc-now-details">
            <span>💧 ${cur.humidity != null ? cur.humidity + '%' : '--'}</span>
            <span>💨 ${cur.wind_speed != null ? cur.wind_speed + 'km/h' : '--'}</span>
            <span>☀️ ${cur.uv_desc || '--'}</span>
        </div>
    `;
}

function renderForecast(data) {
    const daily = data.daily;
    const el = document.getElementById('wc-forecast');
    if (!daily || !daily.length || !el) return;

    let html = '';
    // 从第1天开始（第0天=今天，已显示在当前天气中），显示5天
    for (let idx = 1; idx < Math.min(daily.length, 6); idx++) {
        const day = daily[idx];
        let dayLabel = '';
        if (idx === 1) {
            dayLabel = '明天';
        } else if (idx === 2) {
            dayLabel = '后天';
        } else {
            const dt = new Date(day.date + 'T12:00:00');
            dayLabel = WEEK_DAYS[dt.getDay()] || '';
        }

        const prob = day.precip_prob != null ? day.precip_prob : null;
        html += `
            <div class="wc-forecast-card">
                <div class="wf-day">${dayLabel}</div>
                <div class="wf-icon">${day.icon}</div>
                <div class="wf-desc-small">${day.desc}</div>
                <div class="wf-temp-range">
                    <span class="wf-temp-max">${day.temp_max != null ? Math.round(day.temp_max) + '°' : '--'}</span>
                    <span class="wf-temp-sep">/</span>
                    <span class="wf-temp-min">${day.temp_min != null ? Math.round(day.temp_min) + '°' : '--'}</span>
                </div>
                ${prob != null ? `<div class="wf-precip ${prob > 50 ? 'wf-precip-high' : ''}">🌧 ${prob}%</div>` : ''}
            </div>
        `;
    }
    el.innerHTML = html;
}
