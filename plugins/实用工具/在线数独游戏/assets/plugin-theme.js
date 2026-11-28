(() => {
  'use strict';

  const THEME_KEY = 'toolbox-theme';

  const normalize = (value) =>
    value === 'light' || value === 'dark' ? value : null;

  const readStored = () => {
    try {
      return normalize(localStorage.getItem(THEME_KEY));
    } catch {
      return null;
    }
  };

  // 主题由服务端按 URL 参数 / Cookie 直接写入 HTML，脚本只在后续变化时同步，
  // 避免本地存储中的旧值把正确的主题覆盖掉。
  function syncBackLink() {
    const link = document.querySelector('a.back');
    if (!link) return;
    const current = normalize(document.documentElement.dataset.theme) || 'dark';
    link.setAttribute('href', `/?theme=${current}`);
  }

  function applyStoredTheme() {
    const stored = readStored();
    if (!stored) return;
    document.documentElement.dataset.theme = stored;
    syncBackLink();
  }

  syncBackLink();

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', syncBackLink);
  } else {
    syncBackLink();
  }

  window.addEventListener('storage', (event) => {
    if (event.key === THEME_KEY) applyStoredTheme();
  });

  // 从 bfcache 恢复时脚本不会重新执行，需要按最新存储值重新对齐。
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) applyStoredTheme();
  });
})();
