/**
 * Weather Clock — 配对后端适配器
 * 支持两种模式：
 *   1. local  — Pi 上运行的 pair-server (默认)
 *   2. firebase — Google Firebase Realtime Database
 *
 * 两种模式 API 格式统一，切换只需改 `PAIR_BACKEND` 配置
 */

const PairBackend = (() => {
    'use strict';

    // =========================================
    // 配置
    // =========================================

    /** 后端模式: 'local' | 'firebase' */
    const PAIR_BACKEND = 'local';

    /** Firebase 项目配置（硬编码，公开的） */
    const FIREBASE_CONFIG = {
        databaseURL: 'https://weather-clock-pair-default-rtdb.firebaseio.com',
    };

    /** 本地配对服务器地址（自动从 HA URL 推断） */
    function getLocalServerUrl() {
        const haUrl = document.getElementById('ha-url')?.value?.trim();
        if (haUrl) {
            try {
                const u = new URL(haUrl);
                return `${u.protocol}//${u.hostname}:8768`;
            } catch (e) {}
        }
        return 'http://192.168.100.5:8768';
    }

    // =========================================
    // 公共 API（两种模式通用）
    // =========================================

    /**
     * 获取配对页面的基础 URL（用于 QR 码）
     * 手机扫码后会打开这个 URL
     */
    function getPairPageBaseUrl() {
        if (PAIR_BACKEND === 'firebase') {
            // Firebase 模式：配对页面由 GitHub Pages 托管
            // 返回到 weather-clock 项目根目录
            const loc = window.location;
            const base = loc.origin + loc.pathname.replace(/\/[^/]*$/, '');
            return `${base}/pair.html`;
        } else {
            // 本地模式：配对页面由 pair-server 提供
            return `${getLocalServerUrl()}/pair`;
        }
    }

    /**
     * 创建配对码
     * @returns {Promise<{code: string, url: string}>} url = 手机打开的页面地址
     */
    async function createPair() {
        if (PAIR_BACKEND === 'firebase') {
            // Firebase: POST 到 /pairs.json，用返回的 key 作为配对码
            const entry = { token: null, ha_url: null, created_at: Date.now() };
            const res = await fetch(`${FIREBASE_CONFIG.databaseURL}/pairs.json`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(entry),
            });
            if (!res.ok) throw new Error(`Firebase ${res.status}`);
            const result = await res.json();
            const code = result.name; // Firebase 自动生成的 key

            const pairPageBase = getPairPageBaseUrl();
            return {
                code: code.substring(0, 6).toUpperCase(),
                url: `${pairPageBase}#code=${code}`,
            };
        } else {
            // 本地 pair-server — 只用于 API，配对页面走 pair.html
            const serverUrl = getLocalServerUrl();
            const res = await fetch(`${serverUrl}/api/pair/create`);
            if (!res.ok) throw new Error(`Server ${res.status}`);
            const data = await res.json();
            // QR 码指向 weather-clock 上的 pair.html（手机打开后可异步提交令牌）
            const baseUrl = window.location.origin + window.location.pathname.replace(/\/[^/]*$/, '');
            return { code: data.code, url: `${baseUrl}/pair.html#code=${data.code}` };
        }
    }

    /**
     * 轮询配对状态
     * @param {string} code - 配对码
     * @returns {Promise<{paired: boolean, token?: string, ha_url?: string}>}
     */
    async function pollStatus(code) {
        if (PAIR_BACKEND === 'firebase') {
            const res = await fetch(`${FIREBASE_CONFIG.databaseURL}/pairs/${code}.json`);
            if (!res.ok) return { paired: false };
            const data = await res.json();
            if (!data) return { paired: false };
            if (data.token) {
                return { paired: true, token: data.token, ha_url: data.ha_url };
            }
            return { paired: false };
        } else {
            const serverUrl = getLocalServerUrl();
            const res = await fetch(`${serverUrl}/api/pair/${code}/status`);
            if (!res.ok) return { paired: false };
            const data = await res.json();
            return data; // {paired: true/false, token, ha_url}
        }
    }

    /**
     * 手机端提交令牌
     * @param {string} code - 配对码
     * @param {string} token - HA 令牌
     * @param {string} haUrl - HA 地址
     * @returns {Promise<{ok: boolean}>}
     */
    async function submitToken(code, token, haUrl) {
        if (PAIR_BACKEND === 'firebase') {
            // 先检查配对是否存在
            const res = await fetch(`${FIREBASE_CONFIG.databaseURL}/pairs/${code}.json`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ token, ha_url: haUrl }),
            });
            if (!res.ok) throw new Error(`Firebase ${res.status}`);
            return { ok: true };
        } else {
            // 本地 pair-server - 用表单提交
            const serverUrl = getLocalServerUrl();
            const res = await fetch(`${serverUrl}/pair/${code}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: `ha_token=${encodeURIComponent(token)}&ha_url=${encodeURIComponent(haUrl)}`,
            });
            if (!res.ok) throw new Error(`Server ${res.status}`);
            return { ok: true };
        }
    }

    // =========================================
    // 手机配对页面工具
    // =========================================

    /**
     * 检查当前页是否是配对页（供 pair.html 使用）
     */
    function isPairPage() {
        return window.location.pathname.endsWith('pair.html');
    }

    /**
     * 从 URL hash 中提取配对码（供 pair.html 使用）
     */
    function getCodeFromHash() {
        const hash = window.location.hash.substring(1);
        const params = new URLSearchParams(hash);
        return params.get('code') || '';
    }

    return {
        PAIR_BACKEND,
        createPair,
        pollStatus,
        submitToken,
        getPairPageBaseUrl,
        isPairPage,
        getCodeFromHash,
    };
})();
