/**
 * Weather Clock — 色彩主题
 * 内置多套配色方案，通过 CSS 变量切换
 */

const THEMES = {
  'deep-blue': {
    name: '深邃蓝',
    desc: '冷静科技',
    vars: {
      '--accent': '#36a2eb',
      '--accent-rgb': '54, 162, 235',
      '--card-bg': '#1a1d27',
      '--card-border': '#2a2d3a',
      '--text': '#e1e4ed',
      '--text-dim': '#8b8fa5',
      '--bg': '#0f1117',
      '--glass-bg': 'rgba(0,0,0,0.04)',
    }
  },
  'warm-orange': {
    name: '暖阳橙',
    desc: '温暖明亮',
    vars: {
      '--accent': '#f59e0b',
      '--accent-rgb': '245, 158, 11',
      '--card-bg': '#1f1a14',
      '--card-border': '#3a2f1a',
      '--text': '#f0ece4',
      '--text-dim': '#a09880',
      '--bg': '#14110c',
      '--glass-bg': 'rgba(0,0,0,0.04)',
    }
  },
  'jade-green': {
    name: '翡翠绿',
    desc: '清新自然',
    vars: {
      '--accent': '#10b981',
      '--accent-rgb': '16, 185, 129',
      '--card-bg': '#141f1a',
      '--card-border': '#1a3a2a',
      '--text': '#e4f0ea',
      '--text-dim': '#80a090',
      '--bg': '#0c1410',
      '--glass-bg': 'rgba(0,0,0,0.04)',
    }
  },
  'twilight-purple': {
    name: '暮光紫',
    desc: '典雅神秘',
    vars: {
      '--accent': '#8b5cf6',
      '--accent-rgb': '139, 92, 246',
      '--card-bg': '#1a1427',
      '--card-border': '#2a1a4a',
      '--text': '#e8e4f0',
      '--text-dim': '#9080b0',
      '--bg': '#0f0c1c',
      '--glass-bg': 'rgba(0,0,0,0.04)',
    }
  },
  'flame-red': {
    name: '烈焰红',
    desc: '热情活力',
    vars: {
      '--accent': '#ef4444',
      '--accent-rgb': '239, 68, 68',
      '--card-bg': '#271414',
      '--card-border': '#4a1a1a',
      '--text': '#f0e4e4',
      '--text-dim': '#b08080',
      '--bg': '#1c0c0c',
      '--glass-bg': 'rgba(0,0,0,0.04)',
    }
  },
  'cyber-cyan': {
    name: '极客青',
    desc: '赛博科技',
    vars: {
      '--accent': '#06b6d4',
      '--accent-rgb': '6, 182, 212',
      '--card-bg': '#141924',
      '--card-border': '#1a2a3a',
      '--text': '#e0ecf0',
      '--text-dim': '#70a0b0',
      '--bg': '#0a0f14',
      '--glass-bg': 'rgba(0,0,0,0.04)',
    }
  },
  'mono-black': {
    name: '纯黑',
    desc: '极简纯粹',
    vars: {
      '--accent': '#ffffff',
      '--accent-rgb': '255, 255, 255',
      '--card-bg': '#111111',
      '--card-border': '#222222',
      '--text': '#ffffff',
      '--text-dim': '#888888',
      '--bg': '#000000',
      '--glass-bg': 'rgba(255,255,255,0.04)',
    }
  },
  'pure-white': {
    name: '纯白',
    desc: '明亮简洁',
    vars: {
      '--accent': '#1a1a2e',
      '--accent-rgb': '26, 26, 46',
      '--card-bg': '#eeeeee',
      '--card-border': '#d0d0d8',
      '--text': '#1a1a2e',
      '--text-dim': '#808090',
      '--bg': '#ffffff',
      '--glass-bg': 'rgba(255,255,255,0.6)',
    }
  }
};

const STORAGE_KEY = 'wc_theme';

function getCurrentTheme() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && THEMES[saved]) return saved;
  } catch (e) {}
  return 'deep-blue';
}

function applyTheme(name) {
  const theme = THEMES[name];
  if (!theme) return;

  const root = document.documentElement;
  for (const [key, val] of Object.entries(theme.vars)) {
    root.style.setProperty(key, val);
  }

  try {
    localStorage.setItem(STORAGE_KEY, name);
  } catch (e) {}

  // 更新设置面板中的选中状态
  document.querySelectorAll('.theme-swatch').forEach(el => {
    el.classList.toggle('active', el.dataset.theme === name);
  });
}

function initThemes() {
  const name = getCurrentTheme();
  applyTheme(name);
}

// 暴露到全局
window.applyTheme = applyTheme;
window.initThemes = initThemes;
