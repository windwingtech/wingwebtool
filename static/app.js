(() => {
  'use strict';

  const THEME_KEY = 'toolbox-theme';
  const WINDOW_KEY = 'toolbox-window-mode';
  const LANG_KEY = 'toolbox-lang';

  const i18n = window.__I18N__ && typeof window.__I18N__ === 'object' ? window.__I18N__ : {};
  const STRINGS = i18n.messages && typeof i18n.messages.strings === 'object'
    ? i18n.messages.strings
    : {};
  const GROUPS = i18n.messages && typeof i18n.messages.groups === 'object'
    ? i18n.messages.groups
    : {};

  // 主题与语言参数只用于首帧渲染，读取后即从地址栏移除，所以先保存下来。
  const initialParams = new URLSearchParams(window.location.search);

  const state = {
    plugins: [],
    groups: [],
    query: '',
    selected: new Set(),
    theme: 'dark',
    lang: typeof i18n.lang === 'string' ? i18n.lang : 'zh-CN',
    independentWindow: false,
  };

  const els = {
    search: document.getElementById('search'),
    filters: document.getElementById('filters'),
    grid: document.getElementById('grid'),
    count: document.getElementById('result-count'),
    themeToggle: document.getElementById('theme-toggle'),
    windowToggle: document.getElementById('window-toggle'),
    langSelect: document.getElementById('lang-select'),
  };

  function lookup(key) {
    return key
      .split('.')
      .reduce((node, part) => (node && typeof node === 'object' ? node[part] : undefined), STRINGS);
  }

  function t(key, vars) {
    const value = lookup(key);
    const template = typeof value === 'string' ? value : key;
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (match, name) =>
      (Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match));
  }

  // 分组名由 plugins/ 目录名决定，语言文件里可以用 groups 字段覆盖显示名。
  function groupLabel(name) {
    return typeof GROUPS[name] === 'string' ? GROUPS[name] : name;
  }

  const escapeHtml = (value) =>
    String(value).replace(/[&<>"']/g, (ch) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }[ch]));

  const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  const getTokens = () =>
    state.query.trim().toLowerCase().split(/\s+/).filter(Boolean);

  function highlight(text, tokens) {
    if (!tokens.length) return escapeHtml(text);
    const pattern = new RegExp(`(${tokens.map(escapeRegExp).join('|')})`, 'gi');
    return String(text)
      .split(pattern)
      .map((part, index) =>
        index % 2 === 1 ? `<mark>${escapeHtml(part)}</mark>` : escapeHtml(part))
      .join('');
  }

  function matches(plugin, tokens) {
    if (state.selected.size > 0 && !state.selected.has(plugin.group)) return false;
    if (!tokens.length) return true;
    const haystack =
      `${plugin.name} ${plugin.description} ${plugin.group} ${groupLabel(plugin.group)}`
        .toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  }

  function syncChips() {
    els.filters.querySelectorAll('.chip').forEach((chip) => {
      const group = chip.dataset.group;
      const active = group ? state.selected.has(group) : state.selected.size === 0;
      chip.classList.toggle('is-active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
  }

  function renderGroups() {
    const allChip = `
      <button class="chip" type="button" data-group="" aria-pressed="true">
        ${escapeHtml(t('filters.all'))}<span class="chip-count">${state.plugins.length}</span>
      </button>`;

    const groupChips = state.groups
      .map((group) => `
        <button class="chip" type="button" data-group="${escapeHtml(group.name)}">
          ${escapeHtml(groupLabel(group.name))}<span class="chip-count">${group.count}</span>
        </button>`)
      .join('');

    els.filters.innerHTML = allChip + groupChips;
    syncChips();
  }

  const ICON_FALLBACK = `
    <svg class="card-icon card-icon-fallback" viewBox="0 0 24 24" fill="none"
         stroke="currentColor" stroke-width="1.7" stroke-linecap="round"
         stroke-linejoin="round" aria-hidden="true">
      <rect x="3.5" y="3.5" width="17" height="17" rx="4"></rect>
      <path d="M8 12h8M12 8v8"></path>
    </svg>`;

  function cardHtml(plugin, tokens, index) {
    const description = plugin.description
      ? highlight(plugin.description, tokens)
      : `<span class="card-muted">${escapeHtml(t('card.noDescription'))}</span>`;

    const hasIcon = Boolean(plugin.icon_url);
    const icon = hasIcon
      ? `<img class="card-icon" src="${escapeHtml(plugin.icon_url)}" alt=""
              loading="lazy" decoding="async"
              onerror="this.parentNode.classList.add('is-missing')">`
      : '';

    return `
      <article class="card" style="--delay:${Math.min(index, 12) * 25}ms">
        <div class="card-head">
          <span class="badge">${escapeHtml(groupLabel(plugin.group))}</span>
        </div>
        <h3 class="card-title">
          <span class="card-icon-wrap${hasIcon ? '' : ' is-missing'}">
            ${icon}${ICON_FALLBACK}
          </span>
          <span class="card-title-text">${highlight(plugin.name, tokens)}</span>
        </h3>
        <p class="card-desc">${description}</p>
        <div class="card-foot">
          <button class="launch" type="button" data-url="${escapeHtml(plugin.url)}">
            ${escapeHtml(t('card.launch'))}
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                 stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M7 17 17 7"></path>
              <path d="M9 7h8v8"></path>
            </svg>
          </button>
        </div>
      </article>`;
  }

  function emptyHtml({ title, message, retry = false }) {
    return `
      <div class="empty">
        <svg class="empty-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
             stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="3.5" y="3.5" width="7" height="7" rx="2"></rect>
          <rect x="13.5" y="3.5" width="7" height="7" rx="2"></rect>
          <rect x="3.5" y="13.5" width="7" height="7" rx="2"></rect>
          <path d="M13.5 17h7M17 13.5v7"></path>
        </svg>
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(message)}</p>
        ${retry ? `<button class="btn" type="button" data-retry>${escapeHtml(t('empty.retry'))}</button>` : ''}
      </div>`;
  }

  let hasRendered = false;

  function render() {
    const tokens = getTokens();
    const visible = state.plugins.filter((plugin) => matches(plugin, tokens));
    const total = state.plugins.length;

    if (total === 0) {
      els.count.textContent = t('status.none');
      els.grid.classList.remove('animate-in');
      els.grid.innerHTML = emptyHtml({
        title: t('empty.noPluginsTitle'),
        message: t('empty.noPluginsMessage'),
      });
      hasRendered = true;
      return;
    }

    els.count.textContent = visible.length === total
      ? t('status.total', { total })
      : t('status.filtered', { visible: visible.length, total });

    if (visible.length === 0) {
      els.grid.classList.remove('animate-in');
      els.grid.innerHTML = emptyHtml({
        title: t('empty.noMatchTitle'),
        message: t('empty.noMatchMessage'),
      });
      hasRendered = true;
      return;
    }

    if (!hasRendered) {
      els.grid.classList.add('animate-in');
    } else {
      els.grid.classList.remove('animate-in');
    }

    els.grid.innerHTML = visible.map((plugin, index) => cardHtml(plugin, tokens, index)).join('');
    hasRendered = true;
  }

  async function loadPlugins() {
    els.count.textContent = t('status.loading');
    els.grid.classList.remove('animate-in');
    els.grid.innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton"></div>').join('');

    try {
      const response = await fetch('/api/plugins', { cache: 'no-store' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);

      const data = await response.json();
      state.plugins = Array.isArray(data.plugins) ? data.plugins : [];
      state.groups = Array.isArray(data.groups) ? data.groups : [];

      const availableGroups = new Set(state.groups.map((group) => group.name));
      [...state.selected].forEach((name) => {
        if (!availableGroups.has(name)) state.selected.delete(name);
      });

      renderGroups();
      hasRendered = false;
      render();
    } catch (error) {
      els.count.textContent = t('status.failed');
      els.grid.innerHTML = emptyHtml({
        title: t('empty.errorTitle'),
        message: t('empty.errorMessage'),
        retry: true,
      });
    }
  }

  function readStoredTheme() {
    try {
      return localStorage.getItem(THEME_KEY);
    } catch {
      return null;
    }
  }

  function persistTheme(theme) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      /* 隐私模式下忽略存储失败 */
    }
    try {
      document.cookie = `${THEME_KEY}=${theme}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      /* Cookie 被禁用时忽略 */
    }
  }

  function setTheme(theme, persist = true) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = state.theme;

    const label = state.theme === 'dark' ? t('theme.toLight') : t('theme.toDark');
    els.themeToggle.setAttribute('aria-label', label);
    els.themeToggle.setAttribute('title', label);

    if (persist) persistTheme(state.theme);
  }

  function resolveInitialTheme() {
    const param = initialParams.get('theme');
    if (param === 'light' || param === 'dark') return param;
    return readStoredTheme() === 'light' ? 'light' : 'dark';
  }

  function persistLanguage(lang) {
    try {
      document.cookie = `${LANG_KEY}=${lang}; path=/; max-age=31536000; SameSite=Lax`;
    } catch {
      /* Cookie 被禁用时忽略 */
    }
  }

  function resolveInitialLanguage() {
    // 语言已在服务端按 URL 参数渲染好，这里只需记住选择。
    if (!initialParams.get('lang')) return;
    persistLanguage(state.lang);
  }

  function clearUrlParams() {
    if (!initialParams.get('theme') && !initialParams.get('lang')) return;
    window.history.replaceState(null, '', window.location.pathname + window.location.hash);
  }

  function initLanguageSelect() {
    const select = els.langSelect;
    if (!select) return;

    select.value = state.lang;
    select.addEventListener('change', () => {
      const next = select.value;
      if (!next || next === state.lang) return;

      persistLanguage(next);
      const url = new URL(window.location.href);
      url.searchParams.set('lang', next);
      window.location.assign(url.toString());
    });
  }

  function launchPlugin(url) {
    const separator = url.includes('?') ? '&' : '?';
    const target = `${url}${separator}theme=${state.theme}`;

    if (state.independentWindow) {
      // 在当前浏览器窗口的新标签页中打开，而不是弹出独立窗口
      window.open(target, '_blank', 'noopener');
    } else {
      window.location.assign(target);
    }
  }

  function readWindowMode() {
    try {
      return localStorage.getItem(WINDOW_KEY) === '1';
    } catch {
      return false;
    }
  }

  function setIndependentWindow(active, persist = true) {
    state.independentWindow = active;
    els.windowToggle.classList.toggle('is-active', active);
    els.windowToggle.setAttribute('aria-pressed', String(active));
    const label = active ? t('actions.windowOn') : t('actions.windowOff');
    els.windowToggle.title = label;
    els.windowToggle.setAttribute('aria-label', t('actions.window'));

    if (persist) {
      try {
        localStorage.setItem(WINDOW_KEY, active ? '1' : '0');
      } catch {
        /* 隐私模式下忽略存储失败 */
      }
    }
  }

  els.search.addEventListener('input', () => {
    state.query = els.search.value;
    render();
  });

  els.filters.addEventListener('click', (event) => {
    const chip = event.target.closest('.chip');
    if (!chip) return;

    const group = chip.dataset.group;
    if (!group) {
      state.selected.clear();
    } else if (state.selected.has(group)) {
      state.selected.delete(group);
    } else {
      state.selected.add(group);
    }

    syncChips();
    render();
  });

  els.grid.addEventListener('click', (event) => {
    const launch = event.target.closest('[data-url]');
    if (launch) {
      launchPlugin(launch.dataset.url);
      return;
    }
    if (event.target.closest('[data-retry]')) loadPlugins();
  });

  els.themeToggle.addEventListener('click', () => {
    setTheme(state.theme === 'dark' ? 'light' : 'dark');
  });

  els.windowToggle.addEventListener('click', () => {
    setIndependentWindow(!state.independentWindow);
  });

  window.addEventListener('storage', (event) => {
    if (event.key !== THEME_KEY) return;
    setTheme(event.newValue === 'light' ? 'light' : 'dark', false);
  });

  // 浏览器前进/后退可能从 bfcache 恢复页面而不重新执行脚本，这里重新对齐主题。
  window.addEventListener('pageshow', (event) => {
    if (!event.persisted) return;
    setTheme(readStoredTheme() === 'light' ? 'light' : 'dark', false);
  });

  document.addEventListener('keydown', (event) => {
    const tag = document.activeElement ? document.activeElement.tagName : '';
    const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

    if (event.key === '/' && !typing) {
      event.preventDefault();
      els.search.focus();
    } else if (event.key === 'Escape' && document.activeElement === els.search) {
      els.search.value = '';
      state.query = '';
      render();
      els.search.blur();
    }
  });

  setTheme(resolveInitialTheme());
  setIndependentWindow(readWindowMode(), false);
  resolveInitialLanguage();
  initLanguageSelect();
  clearUrlParams();
  loadPlugins();
})();
