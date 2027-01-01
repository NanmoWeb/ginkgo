/* Ginkgo 前端公共脚本：API 封装、登录态、顶栏渲染、头像色块 */
(function () {
  'use strict';

  // ---- 基础工具 ----
  async function api(path, options) {
    const opt = Object.assign({ credentials: 'same-origin', headers: {} }, options || {});
    if (opt.json !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.body = JSON.stringify(opt.json);
      delete opt.json;
    }
    const res = await fetch(path, opt);
    let data;
    try { data = await res.json(); } catch (e) { data = { ok: false, error: '响应解析失败' }; }
    if (!res.ok || !data.ok) throw new Error(data.error || ('请求失败 ' + res.status));
    return data.data;
  }

  // SSO（南模学生 ID）配置，缓存一次，供顶栏与各登录入口复用
  let _ssoCfg = null;
  async function ssoConfig() {
    if (_ssoCfg) return _ssoCfg;
    try { _ssoCfg = await api('/api/sso/config'); } catch (e) { _ssoCfg = { enabled: false }; }
    return _ssoCfg;
  }

  function toast(msg) {
    let el = document.getElementById('toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(el._t);
    el._t = setTimeout(() => el.classList.remove('show'), 2200);
  }

  // ---- 弹窗：全站统一的遮罩、滚动锁定、Esc 与点遮罩关闭 ----
  let _modalKeyHandler = null;
  function openModal(html, opts) {
    opts = opts || {};
    let mask = document.getElementById('modalMask');
    if (!mask) {
      mask = document.createElement('div');
      mask.id = 'modalMask';
      mask.className = 'modal-mask';
      document.body.appendChild(mask);
    }
    mask.innerHTML = html;
    hydrateIcons(mask);
    mask.style.display = 'flex';
    document.body.style.overflow = 'hidden';
    mask.onclick = e => {
      if (e.target.closest('[data-close]') || (e.target === mask && opts.dismissable !== false)) closeModal();
    };
    if (opts.onClose) mask._onClose = opts.onClose;
    if (_modalKeyHandler) document.removeEventListener('keydown', _modalKeyHandler);
    _modalKeyHandler = e => {
      if (e.key === 'Escape' && document.getElementById('modalMask')?.style.display === 'flex') closeModal();
    };
    document.addEventListener('keydown', _modalKeyHandler);
    // 焦点进弹窗：优先确认按钮，其次第一个可聚焦元素
    const target = mask.querySelector('[data-autofocus]') || mask.querySelector('.modal-foot .btn.primary, .modal-foot button, .modal-close');
    if (target) setTimeout(() => target.focus(), 30);
    return mask;
  }
  function closeModal() {
    const mask = document.getElementById('modalMask');
    if (!mask || mask.style.display === 'none') return;
    mask.style.display = 'none';
    mask.innerHTML = '';
    document.body.style.overflow = '';
    const cb = mask._onClose;
    mask._onClose = null;
    if (_modalKeyHandler) { document.removeEventListener('keydown', _modalKeyHandler); _modalKeyHandler = null; }
    if (cb) cb();
  }

  // 确认框：不可逆操作前再问一次；确认返回 true，取消 / Esc / 点遮罩返回 false
  function confirmDialog(opts) {
    return new Promise(resolve => {
      const done = v => { closeModal(); resolve(v); };
      const html =
        '<div class="modal" role="alertdialog" aria-modal="true" style="max-width:400px">' +
          '<div class="modal-head"><h2>' + escapeHtml(opts.title || '确认操作') + '</h2>' +
            '<button class="modal-close" data-cancel aria-label="关闭">' + icon('x') + '</button></div>' +
          '<div class="modal-body"><p style="margin:0;color:var(--muted);font-size:13px;line-height:1.8">' +
            (opts.body || '') + '</p></div>' +
          '<div class="modal-foot">' +
            '<button class="btn sm" data-cancel>取消</button>' +
            '<button class="btn sm ' + (opts.danger ? 'danger' : 'primary') + '" data-ok data-autofocus>' +
              escapeHtml(opts.confirmText || '确认') + '</button>' +
          '</div>' +
        '</div>';
      const mask = openModal(html, { onClose: () => resolve(false) });
      // onClose 已 resolve(false)，这里确认时先移除 onClose 再关，避免双触发
      mask.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => { mask._onClose = null; done(true); });
      mask.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => { mask._onClose = null; done(false); });
      if (opts.dismissable === false) mask.onclick = null;
    });
  }

  // 页面里写死的静态弹窗（.modal-mask 结构）：绑定 Esc / 点遮罩关闭与焦点，返回 open / close
  function wireStaticModal(mask) {
    let keyHandler = null;
    const close = () => {
      mask.style.display = 'none';
      document.body.style.overflow = '';
      if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
    };
    const open = () => {
      mask.style.display = 'flex';
      document.body.style.overflow = 'hidden';
      mask.onclick = e => { if (e.target === mask) close(); };
      if (keyHandler) document.removeEventListener('keydown', keyHandler);
      keyHandler = e => { if (e.key === 'Escape') close(); };
      document.addEventListener('keydown', keyHandler);
      const target = mask.querySelector('[data-autofocus]') || mask.querySelector('.modal-foot .btn.primary, .modal-foot button, .modal-close');
      if (target) setTimeout(() => target.focus(), 30);
    };
    mask.querySelectorAll('[data-close-mask]').forEach(b => b.addEventListener('click', close));
    return { open, close };
  }

  // 按钮加载态：提交期间禁用并显示转圈，防止重复提交（label.btn 同样适用）
  function setBusy(btn, busy, label) {
    if (!btn) return;
    if (busy) {
      if (!btn.dataset.label) btn.dataset.label = btn.innerHTML;
      btn.innerHTML = '<span class="btn-spin" aria-hidden="true"></span>' + (label || '处理中…');
      btn.classList.add('busy');
      if (btn.disabled !== undefined) btn.disabled = true;
    } else {
      btn.innerHTML = btn.dataset.label || btn.innerHTML;
      btn.classList.remove('busy');
      if (btn.disabled !== undefined) btn.disabled = false;
      delete btn.dataset.label;
      hydrateIcons(btn); // 恢复内容后重新接管按钮里的图标实例
    }
  }

  // 把底层报错翻译成用户能懂、知道下一步怎么办的文案
  function friendlyError(msg) {
    const s = String(msg || '');
    if (/Failed to fetch|NetworkError|Load failed/i.test(s))
      return '网络连接失败，请检查网络后重试。';
    if (/\b5\d\d\b|Internal Server Error|Bad Gateway|Service Unavailable/i.test(s))
      return '服务暂时不可用，请稍后再试；若持续出现请联系管理员。';
    if (/\b4\d\d\b/i.test(s))
      return '请求未通过，请刷新页面后重新登录再试。';
    return s || '加载失败，请稍后再试。';
  }

  // 加载失败态：说明原因，提供重试按钮
  function errorHTML(msg, retryLabel) {
    return '<div class="error-box"><h3>加载失败</h3><p>' + escapeHtml(friendlyError(msg)) +
      '</p><div class="actions"><button class="btn sm" data-retry>' + icon('refresh') + escapeHtml(retryLabel || '重试') + '</button></div></div>';
  }
  function showError(el, msg, retryFn) {
    el.innerHTML = errorHTML(msg);
    hydrateIcons(el);
    const btn = el.querySelector('[data-retry]');
    if (btn && retryFn) btn.onclick = () => { btn.disabled = true; retryFn(); };
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // 头像：有图片显示图片，否则按名字首字生成色块（可跨页复用）
  function avatarHTML(user, size) {
    const cls = 'avatar' + (size === 'lg' ? ' lg' : '');
    if (user && user.avatar) {
      return '<img class="' + cls + '" src="/uploads/' + encodeURIComponent(user.avatar) + '" alt="">';
    }
    const ch = user && user.nickname ? Array.from(user.nickname)[0] : '?';
    return '<span class="' + cls + '">' + escapeHtml(ch) + '</span>';
  }

  // 背景图：有图片则用图片，否则返回空串（由页面 CSS 提供默认渐变）
  function bannerURL(user) {
    return user && user.banner ? '/uploads/' + encodeURIComponent(user.banner) : '';
  }

  // 等级进度条：满级时跳过进度条，只显示 MAX
  function levelBarHTML(user) {
    const start = user.levelStart || 0, target = user.levelTarget || 0;
    const pct = target > start ? Math.min(100, Math.round((user.xp - start) / (target - start) * 100)) : 100;
    const meta = target > start
      ? '<div class="level-meta"><span>' + user.xp + ' XP</span><span>距 Lv.' + (user.level + 1) + ' 还差 ' + (target - user.xp) + ' XP</span></div>'
      : '<div class="level-meta"><span>' + user.xp + ' XP</span><span>已满级</span></div>';
    return '<div class="level-bar"><i style="width:' + pct + '%"></i></div>' + meta;
  }

  // 加载态：细圆环 + 骨架屏，统一给异步页面用
  function loadingHTML(label) {
    return '<div class="loading"><span class="spinner"></span>' + escapeHtml(label || '加载中…') + '</div>';
  }
  // 骨架屏：Ant Design 结构化预设（头像圆 + 标题 + 段落），灰块与扫光交给 Tailwind
  function skeletonHTML(kind, n) {
    n = n || 3;
    const bar = cls => '<div class="bg-sk sk-sweep rounded ' + cls + '"></div>';
    const av = cls => '<div class="bg-sk sk-sweep rounded-full ' + cls + '"></div>';
    const repeat = (count, fn) => { let h = ''; for (let i = 0; i < count; i++) h += fn(i); return h; };
    switch (kind) {
      case 'profile':
        return bar('h-[200px] rounded-[10px]') + '<div class="sk-profile-body">' +
          av('w-16 h-16') + '<div class="sk-grow">' +
          bar('h-4 w-[38%]') + bar('h-3 w-full') + bar('h-3 w-[70%]') + bar('h-3 w-[61%]') +
          '</div></div>';
      case 'stats':
        return repeat(n, () => '<div class="stat">' + bar('h-3 w-[48%]') + bar('h-8 w-[62%] mt-3') + '</div>');
      case 'cards':
        return repeat(n, () => '<div class="user-card sk-row">' + av('w-10 h-10') +
          '<div class="sk-grow">' + bar('h-3.5 w-[38%]') + bar('h-3 w-full') + bar('h-3 w-[61%]') +
          '</div></div>');
      case 'list':
        return repeat(n, () => '<li class="row sk-row">' + av('w-[30px] h-[30px]') +
          '<div class="sk-grow">' + bar('h-3.5 w-[38%]') + bar('h-3 w-[61%]') + '</div></li>');
      case 'row':
        return '<div class="row sk-row">' + av('w-10 h-10') +
          '<div class="sk-grow">' + bar('h-3.5 w-[38%]') + bar('h-3 w-[61%]') + '</div></div>';
      case 'people':
        return repeat(n, () => '<div class="sk-person">' + av('w-[26px] h-[26px]') + bar('w-[56px] h-3') + '</div>');
      case 'blocks':
        return repeat(n, () => '<div class="sk-block">' +
          bar('h-3.5 w-[36%]') + bar('h-3 w-full') + bar('h-3 w-[61%]') + '</div>');
      case 'table':
        return repeat(n, () => '<tr>' + repeat(5, c =>
          '<td style="padding:11px 0">' + bar(['w-[70%]', 'w-[52%]', 'w-[62%]', 'w-[40%]', 'w-[40%]'][c] + ' h-3') +
          '</td>') + '</tr>');
      default:
        return '<div class="skeleton-card">' + repeat(typeof kind === 'number' ? kind : n,
          i => bar(i === 0 ? 'h-3 w-[92%]' : 'h-3 w-[61%]')) + '</div>';
    }
  }

  // ---- 登录态 ----
  async function currentUser() {
    try { return await api('/api/me'); } catch (e) { return null; }
  }

  // 需要登录的页面调用：未登录跳登录页
  async function requireLogin() {
    const u = await currentUser();
    if (!u) { location.href = '/login'; return null; }
    return u;
  }

  // 线性图标，stroke 跟随 currentColor，零依赖
  // ---- 图标：全站唯一来源（IconNode 数组，与 morphicons 同构）----
  // 静态渲染由 icon() 直接输出 SVG；app.js 加载后 hydrateIcons() 把全站图标接管为 morphicons 实例，
  // 有状态切换的图标可随时 morphTo 目标形态（主题、通知、签到、密码显隐、关闭钮等）。
  const ICONS = {
    dashboard: [
      ['rect', { x: '3', y: '3', width: '7', height: '7', rx: '1.5' }],
      ['rect', { x: '14', y: '3', width: '7', height: '7', rx: '1.5' }],
      ['rect', { x: '3', y: '14', width: '7', height: '7', rx: '1.5' }],
      ['rect', { x: '14', y: '14', width: '7', height: '7', rx: '1.5' }]
    ],
    users: [
      ['path', { d: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2' }],
      ['circle', { cx: '9', cy: '7', r: '4' }],
      ['path', { d: 'M22 21v-2a4 4 0 0 0-3-3.87' }],
      ['path', { d: 'M16 3.13a4 4 0 0 1 0 7.75' }]
    ],
    user: [
      ['path', { d: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2' }],
      ['circle', { cx: '12', cy: '7', r: '4' }]
    ],
    settings: [
      ['circle', { cx: '12', cy: '12', r: '3' }],
      ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }]
    ],
    files: [
      ['path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' }],
      ['path', { d: 'M14 2v6h6' }]
    ],
    shield: [['path', { d: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z' }]],
    bell: [
      ['path', { d: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9' }],
      ['path', { d: 'M13.73 21a2 2 0 0 1-3.46 0' }]
    ],
    bellCheck: [
      ['path', { d: 'M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9' }],
      ['path', { d: 'M13.73 21a2 2 0 0 1-3.46 0' }],
      ['path', { d: 'm9 11.5 2 2 4-4' }]
    ],
    ticket: [['path', { d: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z' }]],
    logout: [
      ['path', { d: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4' }],
      ['polyline', { points: '16 17 21 12 16 7' }],
      ['line', { x1: '21', y1: '12', x2: '9', y2: '12' }]
    ],
    sun: [
      ['circle', { cx: '12', cy: '12', r: '4' }],
      ['path', { d: 'M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41' }]
    ],
    moon: [['path', { d: 'M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z' }]],
    check: [['path', { d: 'M20 6 9 17l-5-5' }]],
    x: [['path', { d: 'M18 6 6 18M6 6l12 12' }]],
    zap: [['path', { d: 'M13 2 3 14h9l-1 8 10-12h-9l1-8z' }]],
    refresh: [
      ['path', { d: 'M21 12a9 9 0 1 1-2.64-6.36' }],
      ['path', { d: 'M21 3v6h-6' }]
    ],
    eye: [
      ['path', { d: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z' }],
      ['circle', { cx: '12', cy: '12', r: '3' }]
    ],
    eyeOff: [
      ['path', { d: 'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19' }],
      ['path', { d: 'M14.12 14.12a3 3 0 1 1-4.24-4.24' }],
      ['line', { x1: '1', y1: '1', x2: '23', y2: '23' }]
    ]
  };
  function nodesHTML(nodes) {
    return (nodes || []).map(function (n) {
      const attrs = n[1] || {};
      return '<' + n[0] + Object.keys(attrs).map(function (k) {
        return ' ' + k + '="' + escapeHtml(attrs[k]) + '"';
      }).join('') + '/>';
    }).join('');
  }
  function icon(name) {
    return '<svg data-icon="' + name + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + nodesHTML(ICONS[name]) + '</svg>';
  }

  // ---- 图标形变（morphicons 2.0.2，MIT，vendor 单文件按需加载）----
  // 全站图标统一由 morphicons 承载：静态外观不变，需要时 morphTo 到另一种形态。
  // 只在用户操作引发状态变化时形变，不做常驻装饰动画；跟随系统「减少动态效果」偏好，加载失败保持静态图标。
  let morphMod = null;
  let morphLoading = null;
  function loadMorph() {
    if (!morphLoading) {
      morphLoading = import('/assets/vendor/morphicons.dom.min.js')
        .then(function (m) { morphMod = m; return m; })
        .catch(function () { return null; });
    }
    return morphLoading;
  }
  // 把 root 内所有 svg[data-icon] 接管为 morphicons 实例（幂等，可反复调用）
  function hydrateIcons(root) {
    const scope = root && root.querySelectorAll ? root : document;
    const list = Array.from(scope.querySelectorAll('svg[data-icon]'));
    if (root && root.matches && root.matches('svg[data-icon]')) list.push(root);
    if (!list.length) return;
    const run = function (m) {
      for (const svg of list) {
        if (svg.__morph) continue;
        const nodes = ICONS[svg.dataset.icon];
        if (!nodes) continue;
        try {
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          const inst = m.createMorph(path, nodes, { reducedMotion: 'user', strokeWidth: 1.8 });
          svg.replaceChildren(path);
          svg.__morph = inst;
        } catch (e) { /* 保留静态图标 */ }
      }
    };
    if (morphMod) { run(morphMod); return; }
    loadMorph().then(function (m) { if (m) run(m); });
  }
  // 形变到同表的另一个图标（未接管时直接替换静态内容）
  function morphIcon(target, name) {
    const svg = typeof target === 'string' ? document.querySelector(target) : target;
    const nodes = ICONS[name];
    if (!svg || !nodes) return;
    svg.dataset.icon = name;
    if (svg.__morph) svg.__morph.morphTo(nodes);
    else svg.innerHTML = nodesHTML(nodes);
  }
  // 顶栏通知状态同步：未读 ↔ 已读时铃铛形变，徽标同步增减
  function syncNotifyBadge(unread) {
    const link = document.getElementById('notifyLink');
    if (!link) return;
    morphIcon(link.querySelector('svg[data-icon]'), unread > 0 ? 'bell' : 'bellCheck');
    let badge = link.querySelector('.notify-badge');
    if (unread > 0) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'notify-badge';
        link.appendChild(badge);
      }
      badge.textContent = String(unread);
    } else if (badge) {
      badge.remove();
    }
  }
  // 密码框显示/隐藏：自动给全站可用密码框加眼睛按钮，点击时 eye ↔ eyeOff 形变
  function enhancePasswords() {
    document.querySelectorAll('input[type="password"]').forEach(function (input) {
      if (input.disabled || input.closest('.pwd-wrap')) return;
      const wrap = document.createElement('span');
      wrap.className = 'pwd-wrap';
      input.parentNode.insertBefore(wrap, input);
      wrap.appendChild(input);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pwd-toggle';
      btn.setAttribute('aria-label', '显示密码');
      btn.innerHTML = icon('eye');
      wrap.appendChild(btn);
      btn.addEventListener('click', function () {
        const show = input.type === 'password';
        input.type = show ? 'text' : 'password';
        btn.setAttribute('aria-label', show ? '隐藏密码' : '显示密码');
        morphIcon(btn.querySelector('svg[data-icon]'), show ? 'eyeOff' : 'eye');
      });
      hydrateIcons(wrap);
    });
  }

  // 未手动选择主题时跟随系统变化（首次主题由 <head> 内联脚本在绘制前定好）
  if (window.matchMedia) {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener?.('change', e => {
      let saved = null;
      try { saved = localStorage.getItem('ginkgo_theme'); } catch (_) {}
      if (saved === 'light' || saved === 'dark') return;
      document.documentElement.dataset.theme = e.matches ? 'dark' : 'light';
      const tb = document.getElementById('themeBtn');
      if (tb) morphIcon(tb.querySelector('svg[data-icon]'), e.matches ? 'sun' : 'moon');
    });
  }

  // ---- 顶栏渲染 ----
  async function renderTopbar(active) {
    const el = document.getElementById('topbar');
    if (!el) return;
    const u = await currentUser();
    const nav = [
      ['dashboard', '仪表盘', 'dashboard'],
      ['users', '用户广场', 'users'],
      ['profile', '个人页', 'user'],
      ['settings', '设置', 'settings'],
      ['files', '文件', 'files'],
    ];
    if (u && u.role === 'admin') nav.push(['admin', '管理', 'shield']);
    const links = nav.map(([href, name, ic]) =>
      '<a href="/' + href + '"' + (href === active ? ' class="active"' : '') + '>' + icon(ic) + name + '</a>'
    ).join('');
    let right;
    if (u) {
      let unread = 0;
      try { unread = (await api('/api/notifications')).unread; } catch (e) {}
      const badge = unread > 0 ? '<span class="notify-badge">' + unread + '</span>' : '';
      // 有未读显示铃铛，全部已读显示带勾铃铛（读完后会在原地形变）
      const bellIcon = icon(unread > 0 ? 'bell' : 'bellCheck');
      const menu = [
        ['profile', '个人页', 'user'],
        ['settings', '设置', 'settings'],
        ['notifications', '通知中心', 'bell'],
        ['files', '我的文件', 'files'],
        ['ticket', '工单与反馈', 'ticket'],
      ];
      if (u.role === 'admin') menu.push(['admin', '管理', 'shield']);
      right = '<a class="notify-link" id="notifyLink" href="/notifications" title="通知" aria-label="通知">' + bellIcon + badge + '</a>' +
        '<div class="user-menu" id="userMenu">' +
          '<button class="user-menu-btn" id="userMenuBtn" aria-haspopup="true" aria-expanded="false">' +
            avatarHTML(u) + '<span class="caret"></span>' +
          '</button>' +
          '<div class="menu-pop" id="menuPop">' +
            '<div class="menu-head">' + avatarHTML(u) +
              '<div><div class="t">' + escapeHtml(u.nickname) + ' <span class="lv-badge">Lv.' + u.level + '</span></div>' +
              '<div class="b">@' + escapeHtml(u.handle || u.username) + '</div></div>' +
            '</div>' +
            '<div class="menu-items">' +
              menu.map(([href, name, ic]) =>
                '<a href="/' + href + '">' + icon(ic) + name + '</a>').join('') +
              '<button id="logoutBtn" class="danger">' + icon('logout') + '退出登录</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    } else {
      const cfg = await ssoConfig();
      const loginHref = cfg.enabled ? (cfg.authorizePath || '/api/sso/start') : '/login';
      const regHref = cfg.enabled ? 'https://user.nymf.top/register' : '/register';
      right = '<a href="' + loginHref + '">登录</a><a class="btn sm primary" href="' + regHref + '">注册</a>';
    }
    const isDark = document.documentElement.dataset.theme === 'dark';
    const themeBtn = '<button class="theme-btn" id="themeBtn" type="button" title="切换深浅色" aria-label="切换深浅色">' +
      icon(isDark ? 'sun' : 'moon') + '</button>';
    el.innerHTML =
      '<a class="brand" href="/"><span class="logo"><img src="/assets/nanmo-crest.svg" alt="南模校徽"></span>南苑银杏</a>' +
      '<nav class="nav">' + links + '</nav>' +
      '<div class="right">' + themeBtn + right + '</div>';
    hydrateIcons(el);
    const tb = document.getElementById('themeBtn');
    if (tb) {
      tb.onclick = () => {
        const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem('ginkgo_theme', next); } catch (e) {}
        morphIcon(tb.querySelector('svg[data-icon]'), next === 'dark' ? 'sun' : 'moon');
      };
    }
    // 移动端底部导航：复用同一份导航项，桌面由 CSS 隐藏
    let bottom = document.getElementById('bottomNav');
    if (u) {
      if (!bottom) {
        bottom = document.createElement('nav');
        bottom.id = 'bottomNav';
        bottom.className = 'bottom-nav';
        document.body.appendChild(bottom);
      }
      bottom.innerHTML = nav.map(([href, name, ic]) =>
        '<a href="/' + href + '"' + (href === active ? ' class="active"' : '') + '>' +
        icon(ic) + '<span>' + name + '</span></a>'
      ).join('');
      hydrateIcons(bottom);
    } else if (bottom) {
      bottom.remove();
    }
    const menuBtn = document.getElementById('userMenuBtn');
    const pop = document.getElementById('menuPop');
    if (menuBtn && pop) {
      const close = () => { pop.classList.remove('open'); menuBtn.setAttribute('aria-expanded', 'false'); };
      menuBtn.onclick = e => {
        e.stopPropagation();
        const open = pop.classList.toggle('open');
        menuBtn.setAttribute('aria-expanded', String(open));
      };
      document.addEventListener('click', close);
      pop.addEventListener('click', e => e.stopPropagation());
    }
    const lb = document.getElementById('logoutBtn');
    if (lb) lb.onclick = async () => {
      try { await api('/api/logout', { method: 'POST' }); } catch (e) {}
      location.href = '/';
    };
  }

  // 心跳：每 30 秒续一次在线，页面切到后台就停，省得一直写盘
  function startHeartbeat() {
    const beat = () => {
      if (document.hidden) return;
      api('/api/ping', { method: 'POST' }).catch(() => {});
    };
    setInterval(beat, 30000);
    // 后台待久了回来会超过 2 分钟窗口，切回可见先补一次，别等下个 30 秒
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) beat();
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startHeartbeat);
  } else {
    startHeartbeat();
  }

  // 图标接管：DOM 就绪后把全站静态图标换成 morphicons 实例，并自动增强密码框显隐
  function bootIcons() {
    hydrateIcons(document);
    enhancePasswords();
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootIcons);
  } else {
    bootIcons();
  }

  // 对外暴露
  window.Ginkgo = {
    api, toast, escapeHtml, avatarHTML, bannerURL, levelBarHTML,
    loadingHTML, skeletonHTML,
    openModal, closeModal, confirmDialog, wireStaticModal, setBusy, showError, friendlyError,
    icon, hydrateIcons, morphIcon, syncNotifyBadge,
    currentUser, requireLogin, renderTopbar, startHeartbeat
  };
})();
