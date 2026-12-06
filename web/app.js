'use strict';
/* ================= app shell, router, palette ================= */
const NAV = [
  { k: 'dashboard', t: 'لوحة التحكم', icon: 'layout-dashboard', crumb: 'نظرة عامة على المخزون' },
  { k: 'items', t: 'الأصناف', icon: 'boxes', crumb: 'إدارة الأصناف والأكواد والأرصدة' },
  { k: 'moves', t: 'حركة المخزون', icon: 'arrow-left-right', crumb: 'أذونات الإدخال والصرف والتحويل' },
  { k: 'suppliers', t: 'الموردين', icon: 'truck', crumb: 'بيانات الموردين وتوريداتهم' },
  { k: 'reports', t: 'التقارير', icon: 'chart-column', crumb: 'تقارير جاهزة للطباعة والتصدير', perm: 'reports.view' },
  { k: 'settings', t: 'الإعدادات', icon: 'settings', crumb: 'إعدادات المنظومة والمستخدمين', group: 'النظام' },
];

const App = {
  onDataChanged: null,
  lastActivity: Date.now(),

  async boot() {
    let st;
    try { st = await GET('/api/state'); }
    catch (e) { $('#app').innerHTML = `<div class="boot"><div style="text-align:center"><div class="brand-mark" style="margin:0 auto 14px">${ic('package')}</div><b>تعذّر الاتصال بالمنظومة</b><p class="muted">${esc(e.message)}</p><button class="btn primary" onclick="location.reload()">إعادة المحاولة</button></div></div>`; return; }
    S.state = st;
    if (st.setupNeeded) return Pages.setup(st);
    if (!st.user) return Pages.login(st);
    this.start(st.user);
  },

  async start(user, fresh) {
    S.me = user;
    await this.refreshMeta();
    this.renderShell();
    if (!this._wired) this.wireGlobal();
    if (!location.hash || location.hash === '#/' || fresh) location.hash = '#/dashboard';
    this.route();
    if (user.mustChange) setTimeout(() => changePasswordModal(true), 400);
    if (fresh) setTimeout(() => toast('أهلاً بك! تم تجهيز المنظومة — ابدأ بإضافة الأصناف', 'success', 5000), 600);
    loadItems().then(() => this.updateBadges()).catch(() => { });
  },

  async refreshMeta() { S.meta = await GET('/api/meta'); S.me = S.meta.me; return S.meta; },

  renderShell(keep) {
    const st = S.meta.settings;
    const collapsed = store.get('mk-collapsed', false);
    const navHtml = NAV.filter(n => !n.perm || can(n.perm)).map(n => `${n.group ? `<div class="nav-label">${n.group}</div>` : ''}<a href="#/${n.k}" data-nav="${n.k}" title="${n.t}">${ic(n.icon)}<span>${n.t}</span>${n.k === 'items' ? '<em class="badge" id="lowBadge" hidden></em>' : ''}</a>`).join('');
    const html = `<div class="shell ${collapsed ? 'collapsed' : ''}">
      <aside class="side"><div class="brand"><div class="brand-mark">${st.logo ? `<img src="${st.logo}">` : ic('package')}</div><div class="brand-txt"><b>${esc(st.companyName || 'منظومة مخازن')}</b><small>${esc(st.companySub || 'إدارة المخازن')}</small></div></div>
        <nav class="nav"><div class="nav-label">القائمة الرئيسية</div>${navHtml}</nav>
        <div class="side-foot"><button class="collapse-btn" id="col">${ic('chevrons-left')}<span class="nav-label" style="padding:0">طي القائمة</span></button><div class="credit">إعداد <b>م. منصف أبوبكر</b></div></div></aside>
      <main class="main"><header class="top"><div><h1 id="pt"></h1><div class="crumb" id="pc"></div></div><span class="sp"></span>
        <div class="search-trigger" id="st">${ic('search')}<span>بحث سريع عن صنف أو صفحة…</span><kbd>Ctrl K</kbd></div>
        ${can('moves.create') ? `<button class="icon-btn" id="qa" title="حركة سريعة">${ic('plus')}</button>` : ''}
        <button class="icon-btn" id="th" title="الوضع الليلي">${ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
        <div class="user-chip" id="uc"><div class="meta"><b>${esc(S.me.fullName)}</b><small>${esc(S.me.roleLabel)}</small></div><div class="avatar">${esc(initials(S.me.fullName))}</div></div>
      </header><div class="content" id="content"></div></main></div>`;
    if (keep && $('.shell')) {
      // refresh brand/user only, keep page
      const tmp = document.createElement('div'); tmp.innerHTML = html;
      $('.side').replaceWith($('.side', tmp)); $('#uc').replaceWith($('#uc', tmp));
    } else $('#app').innerHTML = html;
    $('#col').onclick = () => { const s = $('.shell'); s.classList.toggle('collapsed'); store.set('mk-collapsed', s.classList.contains('collapsed')); };
    if (!keep) {
      $('#st').onclick = () => this.palette();
      $('#th').onclick = () => this.toggleTheme();
      const qa = $('#qa'); if (qa) qa.onclick = () => menu(qa, ['in', 'out', 'ret_in', 'ret_out', 'transfer', 'adj_in', 'adj_out'].map(t => ({ label: TYPES[t].full, icon: TYPES[t].icon, action: () => voucherModal(t) })));
    }
    $('#uc').onclick = () => menu($('#uc'), [
      { header: `${esc(S.me.fullName)} — @${esc(S.me.username)}` },
      { label: 'تغيير الرقم السري', icon: 'key-round', action: () => changePasswordModal() },
      { label: 'قفل الشاشة', icon: 'lock', action: () => showLock() },
      '-',
      { label: 'تسجيل الخروج', icon: 'log-out', action: () => this.logout() },
      { label: 'خروج وإيقاف المنظومة', icon: 'power', danger: true, action: () => this.quit() },
    ]);
    this.markNav();
    this.updateBadges();
  },

  markNav() { $$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === S.route)); },
  updateBadges() {
    const b = $('#lowBadge'); if (!b) return;
    const n = S.items.filter(i => i.active && (i.status === 'low' || (i.status === 'out' && (i.minStock > 0 || i.hasMoves)))).length;
    b.hidden = !n; b.textContent = n;
  },

  route() {
    if (!S.me || !$('.shell')) return;
    const raw = location.hash.replace(/^#\/?/, '') || 'dashboard';
    const [path, qs] = raw.split('?');
    const [page, sub] = path.split('/');
    const n = NAV.find(x => x.k === page) || NAV[0];
    if (n.perm && !can(n.perm)) { location.hash = '#/dashboard'; return; }
    S.route = n.k;
    this.onDataChanged = null;
    S.charts.forEach(c => c.destroy()); S.charts = [];
    $$('.combo-list,.menu').forEach(x => x.remove());
    this.markNav();
    $('#pt').textContent = sub && n.k === 'reports' && REPORTS[sub] ? REPORTS[sub].t : n.t;
    $('#pc').textContent = n.crumb;
    const c = $('#content');
    c.innerHTML = '<div class="page"></div>';
    c.scrollTop = 0;
    document.title = n.t + ' — منظومة مخازن';
    Promise.resolve(Pages[n.k]($('.page', c), new URLSearchParams(qs || ''), sub)).catch(toastErr);
  },

  async dataChanged(reloadItems) {
    try { await loadItems(); } catch (e) { }
    this.updateBadges();
    if (this.onDataChanged) this.onDataChanged();
    else if (S.route === 'dashboard') this.route();
  },

  toggleTheme() {
    const d = document.documentElement;
    const next = d.dataset.theme === 'dark' ? 'light' : 'dark';
    d.style.transition = 'none';
    document.body.animate([{ opacity: .6 }, { opacity: 1 }], { duration: 350, easing: 'ease-out' });
    d.dataset.theme = next; store.set('mk-theme', next); try { localStorage.setItem('mk-theme', next); } catch (e) { }
    $('#th').innerHTML = ic(next === 'dark' ? 'sun' : 'moon');
    if (S.route === 'dashboard') this.route();
  },

  async logout() { try { await POST('/api/logout'); } catch (e) { } S.me = null; $$('.overlay,.lock-ov').forEach(x => x.remove()); this.boot(); },
  async quit() {
    if (!await confirmBox('إغلاق المنظومة وإيقاف الخادم؟<br><small class="muted">البيانات محفوظة تلقائياً.</small>', { ok: 'خروج', icon: 'power' })) return;
    try { await POST('/api/quit'); } catch (e) { }
    $('#app').innerHTML = `<div class="boot"><div style="text-align:center"><div class="brand-mark" style="margin:0 auto 16px">${ic('package')}</div><h3 style="margin:0 0 6px">تم إيقاف المنظومة</h3><p class="muted">يمكنك إغلاق هذه النافذة الآن.</p></div></div>`;
    setTimeout(() => window.close(), 600);
  },
  sessionExpired() { if (!$('.lock-ov')) showLock(); },
  touch() { this.lastActivity = Date.now(); },

  wireGlobal() {
    this._wired = true;
    addEventListener('hashchange', () => this.route());
    ['mousemove', 'keydown', 'mousedown', 'wheel'].forEach(ev => addEventListener(ev, () => this.touch(), { passive: true }));
    setInterval(() => {
      const mins = S.meta && S.meta.settings.sessionMinutes;
      if (S.me && mins > 0 && Date.now() - this.lastActivity > mins * 60000) showLock();
    }, 15000);
    const ping = () => fetch('/api/ping', { method: 'POST', headers: { 'X-Requested-With': 'makhazen' } }).catch(() => { });
    ping(); setInterval(ping, 10000);
    addEventListener('keydown', e => {
      if (!S.me || $('.lock-ov')) return;
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && k === 'k') { e.preventDefault(); this.palette(); }
      else if ((e.ctrlKey || e.metaKey) && k === 'l') { e.preventDefault(); showLock(); }
      else if (e.key === 'F2' && can('moves.create')) { e.preventDefault(); voucherModal('in'); }
      else if (e.key === 'F3' && can('moves.create')) { e.preventDefault(); voucherModal('out'); }
      else if (e.key === 'F4' && can('items.edit')) { e.preventDefault(); itemModal(); }
    });
  },

  palette() {
    if ($('.palette')) return;
    const ov = document.createElement('div');
    ov.className = 'overlay';
    ov.innerHTML = `<div class="palette"><div class="ph">${ic('search')}<input placeholder="ابحث عن صنف بالاسم أو الكود، أو اكتب اسم صفحة أو إجراء…"><kbd>Esc</kbd></div><div class="pl"></div><div class="pf"><span><kbd>↑</kbd><kbd>↓</kbd> تنقل</span><span><kbd>Enter</kbd> فتح</span><span><kbd>Esc</kbd> إغلاق</span></div></div>`;
    document.body.appendChild(ov);
    const inp = $('input', ov), pl = $('.pl', ov);
    let items = [], on = 0;
    const close = () => { ov.classList.add('closing'); setTimeout(() => ov.remove(), 200); };
    const actions = [
      ...NAV.filter(n => !n.perm || can(n.perm)).map(n => ({ g: 'الصفحات', icon: n.icon, t: n.t, run: () => location.hash = '#/' + n.k })),
      ...(can('moves.create') ? ['in', 'out', 'transfer', 'ret_in', 'ret_out', 'adj_in', 'adj_out'].map(t => ({ g: 'إجراءات', icon: TYPES[t].icon, t: TYPES[t].full + ' جديد', run: () => voucherModal(t) })) : []),
      ...(can('items.edit') ? [{ g: 'إجراءات', icon: 'package-plus', t: 'إضافة صنف جديد', run: () => itemModal() }] : []),
      ...(can('reports.view') ? Object.entries(REPORTS).filter(([, r]) => !r.price || canPrice()).map(([k, r]) => ({ g: 'التقارير', icon: r.icon, t: r.t, run: () => location.hash = '#/reports/' + k })) : []),
      { g: 'إجراءات', icon: 'moon', t: 'تبديل الوضع الليلي', run: () => this.toggleTheme() },
      { g: 'إجراءات', icon: 'lock', t: 'قفل الشاشة', run: () => showLock() },
    ];
    const render = () => {
      const q = norm(inp.value.trim());
      const its = q ? S.items.filter(i => norm(i.name).includes(q) || norm(i.code).includes(q) || i.barcode === inp.value.trim()).slice(0, 8).map(i => ({ g: 'الأصناف', icon: 'package', t: i.name, sub: `${i.code} · ${fmt(i.balance)} ${i.unit}`, run: () => openItem(i.id) })) : [];
      const acts = actions.filter(a => !q || norm(a.t).includes(q)).slice(0, q ? 8 : 12);
      items = [...its, ...acts]; on = 0;
      let g = '';
      pl.innerHTML = items.length ? items.map((it, i) => { const h = it.g !== g ? `<div class="pg">${it.g}</div>` : ''; g = it.g; return `${h}<div class="pi ${i === 0 ? 'on' : ''}" data-i="${i}">${ic(it.icon)}<span>${esc(it.t)}</span>${it.sub ? `<small class="mono">${esc(it.sub)}</small>` : ''}</div>`; }).join('') : `<div class="empty" style="padding:30px">لا توجد نتائج لـ "${esc(inp.value)}"</div>`;
    };
    const hl = () => $$('.pi', pl).forEach((x, i) => { x.classList.toggle('on', i === on); if (i === on) x.scrollIntoView({ block: 'nearest' }); });
    const run = i => { const it = items[i]; if (!it) return; close(); setTimeout(it.run, 60); };
    inp.oninput = render;
    inp.onkeydown = e => {
      if (e.key === 'ArrowDown') { e.preventDefault(); on = Math.min(on + 1, items.length - 1); hl(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); on = Math.max(on - 1, 0); hl(); }
      else if (e.key === 'Enter') { e.preventDefault(); run(on); }
      else if (e.key === 'Escape') { e.stopPropagation(); close(); }
    };
    pl.onclick = e => { const x = e.target.closest('.pi'); if (x) run(+x.dataset.i); };
    pl.onmousemove = e => { const x = e.target.closest('.pi'); if (x && +x.dataset.i !== on) { on = +x.dataset.i; hl(); } };
    ov.onmousedown = e => { if (e.target === ov) close(); };
    render(); inp.focus();
    if (!S.items.length) loadItems().then(render).catch(() => { });
  },
};

App.boot();
