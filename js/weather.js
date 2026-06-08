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
let prevTimeStr = '';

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

    // 首次渲染
    if (!clockEl.dataset.time) {
        clockEl.dataset.time = timeStr;
        clockEl.innerHTML = renderFlipDigits(timeStr);
        return;
    }

    if (clockEl.dataset.time !== timeStr) {
        clockEl.dataset.time = timeStr;
        // 逐位检查并触发翻页动画
        const digitEls = clockEl.querySelectorAll('.flip-digit');
        for (let i = 0; i < timeStr.length && i < digitEls.length; i++) {
            const newDigit = timeStr[i];
            if (digitEls[i].dataset.digit !== newDigit) {
                animateFlipDigit(digitEls[i], newDigit);
            }
        }
    }
}

function renderFlipDigits(timeStr) {
    const digits = timeStr.split('');
    let html = '';
    for (let i = 0; i < digits.length; i++) {
        const ch = digits[i];
        if (i === 2 || i === 4) {
            // 冒号分隔符
            html += `<div class="flip-colon"><span>:</span></div>`;
        }
        html += `<div class="flip-digit" data-digit="${ch}">
            <div class="flip-digit-top"><span class="digit-char">${ch}</span></div>
            <div class="flip-digit-bottom"><span class="digit-char">${ch}</span></div>
            <div class="flip-card-top"><span class="digit-char">${ch}</span></div>
            <div class="flip-card-bottom"><span class="digit-char">${ch}</span></div>
        </div>`;
    }
    return html;
}

// 翻页动画
function animateFlipDigit(el, newDigit) {
    const oldDigit = el.dataset.digit;
    if (oldDigit === newDigit) return;
    if (el.classList.contains('flipping')) return; // 动画进行中

    const topChar = el.querySelector('.flip-digit-top .digit-char');
    const bottomChar = el.querySelector('.flip-digit-bottom .digit-char');
    const flipTop = el.querySelector('.flip-card-top');
    const flipBottom = el.querySelector('.flip-card-bottom');
    const flipTopChar = flipTop.querySelector('.digit-char');
    const flipBottomChar = flipBottom.querySelector('.digit-char');

    // 设置翻牌内容为新数字
    flipTopChar.textContent = newDigit;
    flipBottomChar.textContent = newDigit;

    el.classList.add('flipping');

    // 上半翻牌：从0°翻到-180°
    flipTop.style.transition = 'none';
    flipTop.style.transform = 'rotateX(0deg)';
    void flipTop.offsetHeight; // 强制重排

    requestAnimationFrame(() => {
        flipTop.style.transition = 'transform 0.3s ease-in';
        flipTop.style.transform = 'rotateX(-180deg)';
    });

    // 下半翻牌：从180°翻到0°
    flipBottom.style.transition = 'none';
    flipBottom.style.transform = 'rotateX(180deg)';
    void flipBottom.offsetHeight;

    setTimeout(() => {
        flipBottom.style.transition = 'transform 0.3s ease-out';
        flipBottom.style.transform = 'rotateX(0deg)';
    }, 20); // 微延迟让上半先动

    // 中间点：更新静态显示
    setTimeout(() => {
        topChar.textContent = newDigit;
        bottomChar.textContent = newDigit;
    }, 150);

    // 动画结束清理
    setTimeout(() => {
        flipTop.style.transition = 'none';
        flipTop.style.transform = 'rotateX(90deg)';
        flipBottom.style.transition = 'none';
        flipBottom.style.transform = 'rotateX(-90deg)';
        el.dataset.digit = newDigit;
        el.classList.remove('flipping');
    }, 350);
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
