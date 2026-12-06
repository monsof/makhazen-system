'use strict';
/* ================= auth screens, dashboard, items ================= */
const Pages = {};
const LOGO = `<div class="brand-mark logo">${ic('package')}</div>`;
const CREDIT = 'إعداد م. منصف أبوبكر';

/* ---------- auth ---------- */
function authArt() {
  return `<div class="auth-art"><div class="gridbg"></div>
    <div class="orb" style="width:260px;height:260px;background:radial-gradient(circle,#26C6D0 0,transparent 70%);top:12%;left:8%"></div>
    <div class="orb" style="width:200px;height:200px;background:radial-gradient(circle,#5B8DEF 0,transparent 70%);bottom:16%;right:12%;animation-delay:-5s"></div>
    <div class="row" style="position:relative;gap:12px"><div class="brand-mark">${ic('package')}</div><div><b style="font-size:17px">منظومة مخازن</b><div style="font-size:12px;color:rgba(255,255,255,.65)">Makhazen</div></div></div>
    <div class="boxes3d">
      <div class="cube" style="--s:150px;--r:-6deg;--d:0s;transform:translate(-90px,-40px)">${ic('boxes')}</div>
      <div class="cube" style="--s:110px;--r:8deg;--d:-2s;top:58%;left:22%">${ic('package')}</div>
      <div class="cube" style="--s:90px;--r:-10deg;--d:-4s;top:20%;right:16%">${ic('barcode')}</div>
      <div class="cube" style="--s:70px;--r:12deg;--d:-1s;bottom:12%;right:28%">${ic('truck')}</div>
    </div>
    <h1>كل مخزونك… تحت السيطرة</h1>
    <p>أصناف وأكواد، أذونات إدخال وصرف، تتبع الصلاحية، تنبيهات النواقص، وتقارير جاهزة للطباعة. كل هذا في منظومة واحدة تعمل على جهازك.</p>
    <div class="feat"><span>${ic('shield-check')}محمية برقم سري</span><span>${ic('calendar-clock')}تتبع الصلاحية</span><span>${ic('chart-column')}تقارير فورية</span><span>${ic('database')}نسخ احتياطي تلقائي</span></div>
  </div>`;
}
const pwField = (name, label, ph = '', ac = 'current-password') => field(label, `<div class="inp-wrap">${ic('lock')}<input class="inp" type="password" name="${name}" placeholder="${ph}" autocomplete="${ac}"><button type="button" class="pw-toggle" tabindex="-1">${ic('eye')}</button></div>`);
function bindPwToggles(root) {
  $$('.pw-toggle', root).forEach(b => b.onclick = () => { const i = b.parentElement.querySelector('input'); const show = i.type === 'password'; i.type = show ? 'text' : 'password'; b.innerHTML = ic(show ? 'eye-off' : 'eye'); });
}

Pages.login = (state) => {
  const logo = state.logo ? `<div class="brand-mark logo"><img src="${state.logo}"></div>` : LOGO;
  $('#app').innerHTML = `<div class="auth">${authArt()}<div class="auth-form"><form class="auth-box" autocomplete="on">
    ${logo}<h2>مرحباً بك 👋</h2><p>${esc(state.company || 'منظومة إدارة المخازن')} — سجّل دخولك للمتابعة</p>
    <div id="err"></div>
    ${field('اسم المستخدم', `<div class="inp-wrap">${ic('user')}<input class="inp" name="username" autocomplete="username" autofocus value="${esc(store.get('mk-last-user', ''))}"></div>`)}
    ${pwField('password', 'الرقم السري', '••••••')}
    <button class="btn primary" type="submit">${ic('log-out')} دخول</button>
  </form><div class="auth-foot">منظومة مخازن ${esc(state.version || '')} — ${CREDIT.replace('م. منصف أبوبكر', '<b>م. منصف أبوبكر</b>')}</div></div></div>`;
  const f = $('.auth-box'); bindPwToggles(f);
  const u = $('[name=username]', f), p = $('[name=password]', f);
  (u.value ? p : u).focus();
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = $('button[type=submit]', f); setLoading(btn, true);
    try {
      const r = await api('POST', '/api/login', { username: u.value.trim(), password: p.value }, { allow401: true });
      store.set('mk-last-user', u.value.trim());
      App.start(r.user);
    } catch (err) {
      $('#err').innerHTML = `<div class="err-msg">${ic('circle-alert')}${esc(err.message)}</div>`; p.select(); setLoading(btn, false);
    }
  };
};

Pages.setup = (state = {}) => {
  const logo = state.logo ? `<div class="brand-mark logo"><img src="${state.logo}"></div>` : LOGO;
  $('#app').innerHTML = `<div class="auth">${authArt()}<div class="auth-form"><form class="auth-box" style="width:min(440px,100%)">
    ${logo}<h2>تهيئة المنظومة</h2><p>أول تشغيل: أدخل بيانات مؤسستك وأنشئ حساب مدير النظام.</p><div id="err"></div>
    <div class="grid g2">${field('اسم المؤسسة / الشركة', `<input class="inp" name="company" placeholder="مثال: شركة النور للتجارة" value="${esc(state.company || '')}" autofocus>`, { cls: 'spanall' })}
    ${field('النشاط أو الفرع', `<input class="inp" name="companySub" placeholder="اختياري" value="${esc(state.companySub || '')}">`, { cls: 'spanall' })}
    ${field('الاسم الكامل', `<input class="inp" name="fullName" placeholder="اسم المدير">`)}
    ${field('اسم المستخدم', `<input class="inp" name="username" value="admin" autocomplete="username">`, { req: 1 })}
    ${pwField('password', 'الرقم السري', '4 خانات على الأقل', 'new-password')}
    ${pwField('password2', 'تأكيد الرقم السري', '', 'new-password')}</div>
    <button class="btn primary" type="submit" style="margin-top:18px">${ic('shield-check')} إنشاء الحساب والبدء</button>
  </form><div class="auth-foot">منظومة مخازن — <b>${CREDIT}</b></div></div></div>`;
  const f = $('.auth-box'); bindPwToggles(f);
  f.onsubmit = async e => {
    e.preventDefault();
    const d = formData(f);
    const showErr = m => $('#err').innerHTML = `<div class="err-msg">${ic('circle-alert')}${esc(m)}</div>`;
    if (d.password !== d.password2) return showErr('الرقمان السريان غير متطابقين');
    const btn = $('button[type=submit]', f); setLoading(btn, true);
    try { const r = await POST('/api/setup', d); store.set('mk-last-user', d.username); App.start(r.user, true); }
    catch (err) { showErr(err.message); setLoading(btn, false); }
  };
};

function showLock() {
  if ($('.lock-ov') || !S.me) return;
  const ov = document.createElement('div');
  ov.className = 'lock-ov';
  ov.innerHTML = `<form class="lock-card"><div class="avatar">${esc(initials(S.me.fullName))}</div><h3 style="margin:0">${esc(S.me.fullName)}</h3>
    <div class="clock">${ic('lock')} تم قفل المنظومة لعدم النشاط</div><div id="lerr"></div>
    <div class="inp-wrap" style="margin-bottom:12px">${ic('key-round')}<input class="inp" type="password" placeholder="الرقم السري" style="height:46px" autofocus></div>
    <button class="btn primary" style="width:100%;height:44px">${ic('lock')} فتح القفل</button>
    <button type="button" class="btn ghost sm" style="margin-top:10px" data-out>تسجيل الدخول بحساب آخر</button></form>`;
  document.body.appendChild(ov);
  const inp = $('input', ov); setTimeout(() => inp.focus(), 100);
  $('[data-out]', ov).onclick = () => { ov.remove(); App.logout(); };
  $('form', ov).onsubmit = async e => {
    e.preventDefault();
    const btn = $('button', ov); setLoading(btn, true);
    try {
      await api('POST', '/api/login', { username: S.me.username, password: inp.value }, { allow401: true });
      ov.style.animation = 'fadeOut .25s ease both'; setTimeout(() => ov.remove(), 250); App.touch();
    } catch (err) { $('#lerr').innerHTML = `<div class="err-msg">${ic('circle-alert')}${esc(err.message)}</div>`; inp.select(); setLoading(btn, false); }
  };
}

function changePasswordModal(forced = false) {
  modal({
    title: forced ? 'تغيير الرقم السري (مطلوب)' : 'تغيير الرقم السري', icon: 'key-round', size: 'sm', dismissable: !forced,
    body: `<form class="grid" id="pwf">${forced ? `<div class="notice warn">${ic('triangle-alert')}<div>طلب مدير النظام تغيير الرقم السري قبل المتابعة.</div></div>` : ''}${pwField('current', 'الرقم السري الحالي')}${pwField('new', 'الرقم السري الجديد', '4 خانات على الأقل', 'new-password')}${pwField('new2', 'تأكيد الرقم الجديد', '', 'new-password')}</form>`,
    footer: `<span class="sp"></span>${forced ? '' : '<button class="btn" data-close>إلغاء</button>'}<button class="btn primary" data-save>${ic('check')} حفظ</button>`,
    onMount: (m, close) => {
      bindPwToggles(m);
      const save = async () => {
        const d = formData($('#pwf', m));
        if (d.new !== d.new2) return toast('الرقمان الجديدان غير متطابقين', 'error');
        const b = $('[data-save]', m); setLoading(b, true);
        try { await POST('/api/me/password', { current: d.current, new: d.new }); S.me.mustChange = false; toast('تم تغيير الرقم السري'); close(); }
        catch (e) { toastErr(e); setLoading(b, false); }
      };
      $('[data-save]', m).onclick = save; $('#pwf', m).onsubmit = e => { e.preventDefault(); save(); };
    }
  });
}

/* ---------- dashboard ---------- */
function greet() { const h = new Date().getHours(); return h < 12 ? 'صباح الخير' : h < 17 ? 'نهارك سعيد' : 'مساء الخير'; }

Pages.dashboard = async (el) => {
  el.innerHTML = `<div class="hero"><div><h2>${greet()}، ${esc(S.me.fullName.split(' ')[0])}</h2><p>${longDate()} — هذه نظرة سريعة على حالة المخزون اليوم</p></div><span class="grow"></span>
    ${can('moves.create') ? `<button class="btn soft" data-v="in">${ic('arrow-down-to-line')} إذن إدخال</button><button class="btn soft" data-v="out" style="color:var(--red);background:var(--red-50)">${ic('arrow-up-from-line')} إذن صرف</button>` : ''}
    ${can('items.edit') ? `<button class="btn primary" data-new-item>${ic('plus')} صنف جديد</button>` : ''}</div>
    <div class="kpis">${Array(5).fill('<div class="card kpi"><div class="sk" style="width:42px;height:42px;border-radius:12px"></div><div class="sk" style="height:14px;width:60%;margin-top:14px"></div><div class="sk" style="height:26px;width:40%;margin-top:8px"></div></div>').join('')}</div>`;
  $$('[data-v]', el).forEach(b => b.onclick = () => voucherModal(b.dataset.v));
  const ni = $('[data-new-item]', el); if (ni) ni.onclick = () => itemModal();
  let d;
  try { d = await GET('/api/dashboard'); } catch (e) { return toastErr(e); }
  if (S.route !== 'dashboard') return;
  const P = canPrice();
  const kpi = (i, icon, color, bg, label, val, foot, opts = {}) => `<div class="card kpi ${opts.go ? 'clickable' : ''}" style="--i:${i};--glow:${bg}" ${opts.go ? `data-go="${opts.go}"` : ''}><div class="ic" style="background:${bg};color:${color}">${ic(icon)}</div><div class="lbl">${label}</div><div class="val"><span data-count="${val}" ${opts.money ? 'data-money' : ''}>0</span>${opts.unit ? `<small>${opts.unit}</small>` : ''}</div><div class="foot">${foot}</div></div>`;
  const kpis = [
    kpi(0, 'boxes', 'var(--brand)', 'var(--brand-50)', 'إجمالي الأصناف', d.itemsCount, `${d.warehousesCount} مخزن · ${d.suppliersCount} مورد`, { go: 'items' }),
    P ? kpi(1, 'wallet', 'var(--violet)', 'var(--violet-50)', 'قيمة المخزون (بسعر الشراء)', d.stockValue, `قيمة البيع المتوقعة ${nf2.format(d.saleValue)}`, { money: 1, unit: esc(cur()) }) : '',
    kpi(2, 'triangle-alert', 'var(--amber)', 'var(--amber-50)', 'تحت الحد الأدنى', d.lowCount, `<span class="badge b-red" style="height:20px">${d.outCount} نفد رصيده</span>`, { go: 'items?f=low' }),
    kpi(3, 'calendar-clock', 'var(--red)', 'var(--red-50)', 'صلاحية قريبة الانتهاء', d.expiringCount, `<span class="badge b-gray" style="height:20px">${d.expiredCount} دفعة منتهية</span>`, { go: 'reports/expiry' }),
    kpi(4, 'arrow-left-right', 'var(--blue)', 'var(--blue-50)', 'حركات اليوم', d.todayIn + d.todayOut, `<span class="qty-pos">${d.todayIn} وارد</span> · <span class="qty-neg">${d.todayOut} صادر</span>`, { go: 'moves' }),
  ].filter(Boolean);
  el.innerHTML = el.innerHTML.replace(/<div class="kpis">[\s\S]*$/, '') + `<div class="kpis stagger">${kpis.join('')}</div>
  <div class="dash-grid stagger">
    <div class="card" style="--i:2"><div class="card-h"><h3>حركة المخزون</h3><span class="sub">آخر 14 يوماً</span><span class="sp"></span><div class="seg" id="chartMode"><button class="${P ? 'on' : ''}" data-m="val" ${P ? '' : 'hidden'}>بالقيمة</button><button class="${P ? '' : 'on'}" data-m="cnt">بعدد الحركات</button></div></div><div class="card-b"><div class="chart-box"><canvas id="ch1"></canvas></div></div></div>
    <div class="card" style="--i:3"><div class="card-h"><h3>توزيع المخزون</h3><span class="sub">${P ? 'بالقيمة' : 'بعدد الأصناف'} حسب التصنيف</span></div><div class="card-b"><div class="chart-box" style="height:200px"><canvas id="ch2"></canvas></div><div id="catLegend" class="list" style="margin-top:10px"></div></div></div>
  </div>
  <div class="dash-grid three stagger">
    <div class="card" style="--i:4"><div class="card-h"><h3>${ic('triangle-alert')} نواقص تحتاج طلب</h3><span class="sp"></span><a href="#/items?f=low" class="btn xs ghost">الكل</a></div><div class="card-b list" id="lowList"></div></div>
    <div class="card" style="--i:5"><div class="card-h"><h3>${ic('calendar-clock')} الصلاحية</h3><span class="sp"></span><a href="#/reports/expiry" class="btn xs ghost">التقرير</a></div><div class="card-b list" id="expList"></div></div>
    <div class="card" style="--i:6"><div class="card-h"><h3>${ic('history')} آخر الحركات</h3><span class="sp"></span><a href="#/moves" class="btn xs ghost">الكل</a></div><div class="card-b list" id="recentList"></div></div>
  </div>`;
  $$('[data-v]', el).forEach(b => b.onclick = () => voucherModal(b.dataset.v));
  const ni2 = $('[data-new-item]', el); if (ni2) ni2.onclick = () => itemModal();
  $$('[data-count]', el).forEach(x => countUp(x, +x.dataset.count, { money: x.hasAttribute('data-money') }));
  $$('[data-go]', el).forEach(x => x.onclick = () => location.hash = '#/' + x.dataset.go);

  const emptyLi = (icon, t) => `<div class="empty" style="padding:26px 10px"><div class="em-ic" style="width:48px;height:48px">${ic(icon)}</div><div>${t}</div></div>`;
  $('#lowList').innerHTML = d.lowItems.length ? d.lowItems.map(it => {
    const pct = it.minStock > 0 ? Math.max(4, Math.min(100, it.balance / it.minStock * 100)) : 4;
    return `<div class="li" data-item="${it.id}" style="cursor:pointer"><div class="li-ic" style="background:${it.status === 'out' ? 'var(--red-50)' : 'var(--amber-50)'};color:${it.status === 'out' ? 'var(--red)' : 'var(--amber)'}">${ic('package')}</div><div class="t"><b>${esc(it.name)}</b><small class="mono">${esc(it.code)}</small><div class="bar"><i style="width:${pct}%;background:${it.status === 'out' ? 'var(--red)' : 'var(--amber)'}"></i></div></div><div style="text-align:left"><b class="num">${fmt(it.balance)}</b><small class="muted" style="display:block;font-size:11.5px">الحد ${fmt(it.minStock)}</small></div></div>`;
  }).join('') : emptyLi('circle-check', 'كل الأصناف فوق الحد الأدنى');
  $('#expList').innerHTML = d.expiring.length ? d.expiring.map(x => `<div class="li"><div class="li-ic" style="background:${x.expired ? 'var(--red-50)' : 'var(--amber-50)'};color:${x.expired ? 'var(--red)' : 'var(--amber)'}">${ic('hourglass')}</div><div class="t"><b>${esc(x.name)}</b><small>${fmt(x.qty)} ${esc(x.unit)} · ${esc(x.warehouse || '')}</small></div><div style="text-align:left"><span class="badge ${x.expired ? 'b-red' : 'b-amber'}">${x.expired ? 'منتهي' : 'بعد ' + x.days + ' يوم'}</span><small class="muted num" style="display:block;font-size:11.5px;margin-top:3px">${shortDate(x.expiry)}</small></div></div>`).join('') : emptyLi('calendar', 'لا توجد أصناف قريبة الانتهاء');
  $('#recentList').innerHTML = d.recent.length ? d.recent.map(m => { const t = TYPES[m.type] || {}; return `<div class="li" data-vno="${esc(m.no)}" style="cursor:pointer"><div class="li-ic" style="background:color-mix(in srgb,${t.color || '#6D5BD0'} 12%,transparent);color:${t.color || '#6D5BD0'}">${ic(t.icon || 'hash')}</div><div class="t"><b>${esc(m.itemName)}</b><small>${esc(t.label || '')} · <span class="mono">${esc(m.no)}</span></small></div><div style="text-align:left"><b class="num ${m.sign > 0 ? 'qty-pos' : 'qty-neg'}">${m.sign > 0 ? '+' : '−'}${fmt(m.qty)}</b><small class="muted" style="display:block;font-size:11.5px">${shortDate(m.date)}</small></div></div>`; }).join('') : emptyLi('arrow-left-right', 'لم تُسجل أي حركة بعد');
  $$('[data-item]', el).forEach(x => x.onclick = () => openItem(+x.dataset.item));
  $$('[data-vno]', el).forEach(x => x.onclick = () => openVoucher(x.dataset.vno));

  // charts
  const css = getComputedStyle(document.documentElement);
  const ink = css.getPropertyValue('--muted').trim(), line = css.getPropertyValue('--line-2').trim();
  Chart.defaults.font.family = 'Plex'; Chart.defaults.color = ink;
  const labels = d.series.map(s => s.date.slice(8) + '/' + s.date.slice(5, 7));
  const mk = mode => {
    const valMode = mode === 'val';
    return {
      type: 'bar',
      data: {
        labels, datasets: [
          { label: 'وارد', data: d.series.map(s => valMode ? s.inVal : s.inCount), backgroundColor: '#1E9E5A', borderRadius: 6, maxBarThickness: 18 },
          { label: 'صادر', data: d.series.map(s => valMode ? s.outVal : s.outCount), backgroundColor: '#E8677A', borderRadius: 6, maxBarThickness: 18 }]
      },
      options: {
        maintainAspectRatio: false, animation: { duration: 900, easing: 'easeOutQuart' }, interaction: { mode: 'index', intersect: false },
        plugins: { legend: { position: 'top', align: 'end', rtl: true, labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 10 } }, tooltip: { rtl: true, padding: 10, callbacks: { label: c => ` ${c.dataset.label}: ${valMode ? nf2.format(c.raw) + ' ' + cur() : c.raw}` } } },
        scales: { x: { grid: { display: false }, reverse: true }, y: { grid: { color: line }, border: { display: false }, beginAtZero: true, ticks: { precision: 0 } } }
      }
    };
  };
  S.charts.forEach(c => c.destroy()); S.charts = [];
  let ch1 = new Chart($('#ch1'), mk(P ? 'val' : 'cnt')); S.charts.push(ch1);
  $('#chartMode').onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('#chartMode button').forEach(x => x.classList.toggle('on', x === b)); const n = mk(b.dataset.m); ch1.data = n.data; ch1.options = n.options; ch1.update(); };
  const cats = d.categories.filter(c => (P ? c.value : c.count) > 0);
  const total = cats.reduce((a, c) => a + (P ? c.value : c.count), 0);
  if (cats.length) {
    S.charts.push(new Chart($('#ch2'), { type: 'doughnut', data: { labels: cats.map(c => c.name), datasets: [{ data: cats.map(c => P ? c.value : c.count), backgroundColor: cats.map(c => c.color), borderWidth: 3, borderColor: css.getPropertyValue('--card').trim(), hoverOffset: 8 }] }, options: { maintainAspectRatio: false, cutout: '68%', animation: { animateRotate: true, duration: 1100 }, plugins: { legend: { display: false }, tooltip: { rtl: true } } } }));
    $('#catLegend').innerHTML = cats.map(c => `<div class="li" style="padding:6px 2px"><span class="cat-dot" style="background:${c.color}"></span><div class="t"><b style="font-weight:500">${esc(c.name)}</b></div><b class="num">${total ? Math.round((P ? c.value : c.count) / total * 100) : 0}%</b></div>`).join('');
  } else { $('#ch2').parentElement.innerHTML = emptyLi('chart-column', 'أضف أصنافاً ليظهر التوزيع'); }
};

/* ---------- items ---------- */
async function loadItems() { S.items = await GET('/api/items'); return S.items; }

Pages.items = async (el, params) => {
  const P = canPrice();
  const f = { q: '', cat: '', status: params.get('f') || 'all', wh: '' };
  el.innerHTML = `<div class="toolbar">
      <div class="inp-wrap" style="width:300px">${ic('search')}<input class="inp" id="q" placeholder="بحث بالكود أو الاسم أو الباركود…"></div>
      <select class="inp" id="cat" style="width:180px">${catOptions('')}</select>
      <select class="inp" id="wh" style="width:170px">${whOptions('', true)}</select>
      <div class="seg" id="stseg"></div><span class="grow"></span>
      <button class="btn" id="exp">${ic('file-spreadsheet')} تصدير</button>
      <button class="btn" id="prn">${ic('printer')} طباعة</button>
      ${can('items.edit') ? `<button class="btn" id="imp">${ic('upload')} استيراد</button><button class="btn primary" id="add">${ic('plus')} صنف جديد</button>` : ''}
    </div><div class="card" id="tbl"><div style="padding:18px">${Array(6).fill('<div class="sk" style="height:34px;margin-bottom:10px"></div>').join('')}</div></div>`;
  await Promise.all([loadItems(), App.refreshMeta()]);
  if (S.route !== 'items') return;
  const bal = it => f.wh ? (it.wh[f.wh] || 0) : it.balance;
  const val = it => +(Math.max(0, bal(it)) * (it.purchasePrice || 0)).toFixed(3); // الرصيد = الكمية × سعر الشراء
  const statusOf = it => { const b = bal(it); return !it.active ? 'off' : b <= 0 ? 'out' : (it.minStock > 0 && b <= it.minStock) ? 'low' : 'ok'; };
  const stBadge = it => {
    const s = statusOf(it);
    const m = { ok: ['b-green', 'متوفر'], low: ['b-amber', 'تحت الحد'], out: ['b-red', 'نفد'], off: ['b-gray', 'موقوف'] }[s];
    let x = `<span class="badge ${m[0]}"><span class="dot"></span>${m[1]}</span>`;
    if (it.expired) x += ` <span class="badge b-red" title="يوجد رصيد منتهي الصلاحية">${ic('hourglass')}منتهي</span>`;
    else if (it.expiringSoon) x += ` <span class="badge b-amber">${ic('hourglass')}قريب</span>`;
    return x;
  };
  const filtered = () => {
    const q = norm(f.q);
    return S.items.filter(it => {
      if (f.status !== 'off' && !it.active && f.status !== 'all') return false;
      if (f.status === 'all' && !it.active) return false;
      if (f.cat && it.categoryId != f.cat) return false;
      if (q && !(norm(it.code).includes(q) || norm(it.name).includes(q) || (it.barcode || '').includes(f.q.trim()) || norm(it.location).includes(q))) return false;
      const s = statusOf(it);
      if (f.status === 'low') return s === 'low' || s === 'out';
      if (f.status === 'out') return s === 'out';
      if (f.status === 'ok') return s === 'ok';
      if (f.status === 'exp') return it.expired || it.expiringSoon;
      if (f.status === 'off') return !it.active;
      return true;
    });
  };
  const counts = () => {
    const act = S.items.filter(i => i.active);
    return { all: act.length, ok: act.filter(i => statusOf(i) === 'ok').length, low: act.filter(i => ['low', 'out'].includes(statusOf(i))).length, exp: act.filter(i => i.expired || i.expiringSoon).length, off: S.items.length - act.length };
  };
  const renderSeg = () => {
    const c = counts();
    const segs = [['all', 'الكل'], ['ok', 'متوفر'], ['low', 'نواقص'], ['exp', 'الصلاحية'], ...(c.off ? [['off', 'موقوف']] : [])];
    $('#stseg').innerHTML = segs.map(([k, t]) => `<button data-s="${k}" class="${f.status === k ? 'on' : ''}">${t}<span class="cnt">${c[k]}</span></button>`).join('');
  };
  const cols = [
    { k: 'code', t: 'الكود', render: r => `<span class="mono" style="color:var(--brand);font-weight:600">${esc(r.code)}</span>` },
    { k: 'name', t: 'اسم الصنف', render: r => `<div class="name-cell"><b>${esc(r.name)}</b>${r.location ? `<small>${ic('map-pin', '')} ${esc(r.location)}</small>` : ''}</div>` },
    { k: 'categoryName', t: 'التصنيف', render: r => r.categoryName ? `<span class="chip"><span class="cat-dot" style="background:${esc(r.categoryColor)}"></span>${esc(r.categoryName)}</span>` : '<span class="faint">—</span>' },
    { k: 'unit', t: 'الوحدة' },
    { k: 'qty', t: 'الكمية', cls: 'n', sortVal: bal, render: r => `<b class="num" style="font-size:14.5px;color:${statusOf(r) === 'out' ? 'var(--red)' : statusOf(r) === 'low' ? 'var(--amber)' : 'inherit'}">${fmt(bal(r))}</b>` },
    { k: 'value', t: 'الرصيد', cls: 'n', hide: !P, sortVal: val, render: r => `<b class="num" style="color:var(--brand)">${nf2.format(val(r))}</b>` },
    { k: 'minStock', t: 'الحد الأدنى', cls: 'n', render: r => r.minStock ? fmt(r.minStock) : '<span class="faint">—</span>' },
    { k: 'purchasePrice', t: 'سعر الشراء', cls: 'n', hide: !P, render: r => nf2.format(r.purchasePrice) },
    { k: 'salePrice', t: 'سعر البيع', cls: 'n', hide: !P, render: r => nf2.format(r.salePrice) },
    { k: 'nearestExpiry', t: 'أقرب صلاحية', render: r => r.nearestExpiry ? `<span class="num ${r.expired ? 'qty-neg' : r.expiringSoon ? '' : 'muted'}" style="${r.expiringSoon ? 'color:var(--amber);font-weight:600' : ''}">${shortDate(r.nearestExpiry)}</span>` : '<span class="faint">—</span>' },
    { k: 'status', t: 'الحالة', sortVal: r => ({ out: 0, low: 1, ok: 2, off: 3 })[statusOf(r)], render: stBadge },
    {
      t: '', actions: r => `${can('moves.create') ? `<button class="btn xs icon ghost" data-act="in" title="إدخال">${ic('arrow-down-to-line')}</button><button class="btn xs icon ghost" data-act="out" title="صرف">${ic('arrow-up-from-line')}</button>` : ''}${can('items.edit') ? `<button class="btn xs icon ghost" data-act="edit" title="تعديل">${ic('pencil')}</button>` : ''}`,
      onAction: (a, r) => { if (a === 'edit') itemModal(r); else voucherModal(a, { item: r }); }
    },
  ];
  const tbl = new DataTable($('#tbl'), {
    columns: cols, pageSize: 60, onRow: r => openItem(r.id), initialSort: { k: 'code', dir: 1 },
    empty: { icon: 'package', title: S.items.length ? 'لا توجد نتائج مطابقة' : 'لا توجد أصناف بعد', text: S.items.length ? 'جرّب تغيير البحث أو الفلاتر' : (can('items.edit') ? 'ابدأ بإضافة أول صنف أو استورد قائمة من Excel' : '') },
    footer: P ? (all, vc) => { const tv = all.reduce((a, r) => a + val(r), 0); const vi = vc.findIndex(c => c.k === 'value'); return `<td colspan="${vi}">إجمالي ${all.length} صنف — إجمالي الرصيد (الكمية × سعر الشراء)</td><td class="n"><b class="num">${nf2.format(tv)} ${esc(cur())}</b></td><td colspan="${vc.length - vi - 1}"></td>`; } : null,
  });
  const refresh = () => { renderSeg(); tbl.setRows(filtered()); };
  refresh();
  $('#q').oninput = debounce(e => { f.q = e.target.value; tbl.setRows(filtered()); }, 120);
  $('#cat').onchange = e => { f.cat = e.target.value; refresh(); };
  $('#wh').onchange = e => { f.wh = e.target.value; refresh(); };
  $('#stseg').onclick = e => { const b = e.target.closest('button'); if (!b) return; f.status = b.dataset.s; refresh(); };
  const add = $('#add'); if (add) add.onclick = () => itemModal();
  const imp = $('#imp'); if (imp) imp.onclick = importItemsModal;
  const exportCols = () => [{ t: 'الكود', k: 'code' }, { t: 'اسم الصنف', k: 'name', w: 30 }, { t: 'التصنيف', k: 'categoryName', w: 16 }, { t: 'الوحدة', k: 'unit' }, { t: 'الكمية', v: bal }, ...(P ? [{ t: 'الرصيد', v: r => +val(r).toFixed(2) }] : []), { t: 'الحد الأدنى', k: 'minStock' }, ...(P ? [{ t: 'سعر الشراء', k: 'purchasePrice' }, { t: 'سعر البيع', k: 'salePrice' }] : []), { t: 'الموقع', k: 'location' }, { t: 'الباركود', k: 'barcode' }, { t: 'أقرب صلاحية', k: 'nearestExpiry' }];
  $('#exp').onclick = () => exportExcel('الأصناف-' + today(), 'الأصناف', exportCols(), tbl.all());
  $('#prn').onclick = () => {
    const rows = tbl.all();
    const hs = [{ t: '#', v: (r, i) => i + 1 }, { t: 'الكود', k: 'code' }, { t: 'اسم الصنف', k: 'name' }, { t: 'التصنيف', k: 'categoryName' }, { t: 'الوحدة', k: 'unit' }, { t: 'الكمية', v: bal, n: 1 }, ...(P ? [{ t: 'الرصيد', v: r => nf2.format(val(r)), n: 1 }] : []), { t: 'الحد الأدنى', k: 'minStock', n: 1 }, ...(P ? [{ t: 'سعر الشراء', v: r => nf2.format(r.purchasePrice), n: 1 }] : []), { t: 'الموقع', k: 'location' }];
    const tv = rows.reduce((a, r) => a + val(r), 0);
    printTable('قائمة الأصناف والأرصدة', `${f.wh ? 'المخزن: ' + esc(S.meta.warehouses.find(w => w.id == f.wh)?.name) + ' — ' : ''}عدد الأصناف: ${rows.length}`, hs, rows, { footer: P ? `<td colspan="6">الإجمالي</td><td class="n">${nf2.format(tv)}</td><td colspan="${hs.length - 7}"></td>` : '', landscape: true });
  };
  App.onDataChanged = async () => { await loadItems(); refresh(); };
};

async function itemModal(item = null) {
  const isNew = !item;
  const st = S.meta.settings;
  const P = canPrice();
  const it = item || { categoryId: S.meta.categories[0]?.id || 0, unit: st.units[0], warehouseId: S.meta.warehouses[0].id, active: true };
  const canOpen = isNew && can('moves.create');
  modal({
    title: isNew ? 'إضافة صنف جديد' : 'تعديل صنف', sub: isNew ? 'سيتم توليد الكود تلقائياً حسب التصنيف' : it.code + ' — ' + it.name, icon: isNew ? 'package-plus' : 'pencil', size: 'lg',
    body: `<form id="itf" class="grid g3">
      ${field('التصنيف', `<select class="inp" name="categoryId" data-num>${catOptions(it.categoryId, false)}</select>`)}
      ${field('كود الصنف', `<div class="inp-wrap"><input class="inp mono" name="code" value="${esc(it.code || '')}" ${isNew ? 'readonly' : ''} style="font-weight:600;color:var(--brand)"><div class="suffix"><button type="button" class="btn xs ghost" id="unlock" title="تعديل يدوي">${ic(isNew ? 'pencil' : 'refresh-cw')}</button></div></div>`, { hint: isNew ? 'تلقائي — اضغط القلم للتعديل اليدوي' : '' })}
      ${field('الباركود', `<div class="inp-wrap">${ic('scan-line')}<input class="inp mono" name="barcode" value="${esc(it.barcode || '')}" placeholder="اختياري"></div>`)}
      ${field('اسم الصنف', `<input class="inp" name="name" value="${esc(it.name || '')}" autofocus>`, { req: 1, cls: 'span2' })}
      ${field('الوحدة', `<select class="inp" name="unit">${st.units.map(u => opt(u, u, it.unit)).join('')}${it.unit && !st.units.includes(it.unit) ? opt(it.unit, it.unit, it.unit) : ''}</select>`)}
      ${field('الحد الأدنى للمخزون', `<input class="inp num" type="number" step="any" min="0" name="minStock" value="${it.minStock || ''}" placeholder="0">`, { hint: 'يظهر تنبيه "إعادة طلب" عند الوصول إليه' })}
      ${P ? field('سعر الشراء', `<input class="inp num" type="number" step="any" min="0" name="purchasePrice" value="${it.purchasePrice || ''}" placeholder="0.00">`) : ''}
      ${P ? field('سعر البيع', `<input class="inp num" type="number" step="any" min="0" name="salePrice" value="${it.salePrice || ''}" placeholder="0.00">`) : ''}
      ${field('المخزن الافتراضي', `<select class="inp" name="warehouseId" data-num>${whOptions(it.warehouseId)}</select>`)}
      ${field('الموقع داخل المخزن', `<div class="inp-wrap">${ic('map-pin')}<input class="inp" name="location" value="${esc(it.location || '')}" placeholder="مثال: رف A3 - صف 2"></div>`)}
      ${field('المورد الافتراضي', `<select class="inp" name="supplierId" data-num>${supOptions(it.supplierId)}</select>`)}
      <div class="field spanall" style="flex-direction:row;gap:26px;align-items:center;padding:6px 0">${sw('trackExpiry', 'تتبع تاريخ الصلاحية لهذا الصنف', it.trackExpiry)}${!isNew ? sw('active', 'الصنف نشط', it.active) : ''}</div>
      ${canOpen ? `<div class="spanall" style="border:1px dashed var(--line);border-radius:12px;padding:14px"><div class="row" style="margin-bottom:10px"><b>${ic('package-plus')} رصيد افتتاحي</b><span class="muted" style="font-size:12.5px">اختياري — يُسجَّل كتسوية بالزيادة</span></div><div class="grid g3">
        ${field('الكمية', `<input class="inp num" type="number" step="any" min="0" id="openQty" placeholder="0">`)}
        ${field('تاريخ الصلاحية', `<input class="inp" type="date" id="openExp">`)}
        ${field('في مخزن', `<select class="inp" id="openWh">${whOptions(it.warehouseId)}</select>`)}</div></div>` : ''}
      ${field('ملاحظات', `<textarea class="inp" name="notes" rows="2">${esc(it.notes || '')}</textarea>`, { cls: 'spanall' })}
    </form>`,
    footer: `${!isNew && can('items.delete') ? `<button class="btn ghost" style="color:var(--red)" data-del>${ic('trash-2')} حذف</button>` : ''}<span class="sp"></span><button class="btn" data-close>إلغاء</button>${isNew ? `<button class="btn" data-save="again">${ic('plus')} حفظ وإضافة آخر</button>` : ''}<button class="btn primary" data-save="close">${ic('check')} حفظ</button>`,
    onMount: (m, close) => {
      const form = $('#itf', m);
      const code = $('[name=code]', form), cat = $('[name=categoryId]', form);
      let manual = !isNew;
      const gen = async () => { if (manual) return; try { const r = await GET('/api/items/nextcode?categoryId=' + cat.value); code.value = r.code; code.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 300 }); } catch (e) { } };
      if (isNew) gen();
      cat.onchange = gen;
      $('#unlock', m).onclick = () => {
        if (isNew) { manual = !manual; code.readOnly = !manual; if (manual) code.focus(); else gen(); }
        else { manual = false; gen(); manual = true; }
      };
      const ow = $('#openWh', m), dw = $('[name=warehouseId]', form);
      if (ow) dw.onchange = () => ow.value = dw.value;
      const del = $('[data-del]', m);
      if (del) del.onclick = async () => {
        if (!await confirmBox(`حذف الصنف <b>${esc(it.name)}</b>؟<br><small class="muted">إذا كان للصنف حركات سابقة سيتم إيقافه بدلاً من الحذف للحفاظ على السجلات.</small>`, { danger: true, ok: 'حذف' })) return;
        try { const r = await DEL('/api/items/' + it.id); toast(r.deactivated ? 'تم إيقاف الصنف (له حركات سابقة)' : 'تم حذف الصنف'); close(); App.dataChanged(); } catch (e) { toastErr(e); }
      };
      const save = async (mode, btn) => {
        const d = formData(form);
        if (!d.name) { $('[name=name]', form).classList.add('err'); $('[name=name]', form).focus(); return toast('اسم الصنف مطلوب', 'error'); }
        if (isNew) { d.active = true; if (!manual) d.code = ''; }
        if (!P) { d.purchasePrice = it.purchasePrice || 0; d.salePrice = it.salePrice || 0; }
        setLoading(btn, true);
        try {
          const saved = isNew ? await POST('/api/items', d) : await PUT('/api/items/' + it.id, d);
          const oq = $('#openQty', m);
          if (oq && +oq.value > 0) {
            await POST('/api/vouchers', { type: 'adj_in', warehouseId: +ow.value, notes: 'رصيد افتتاحي', lines: [{ itemId: saved.id, qty: +oq.value, unitPrice: saved.purchasePrice, expiry: $('#openExp', m).value }] });
          }
          toast(isNew ? `تمت إضافة الصنف ${saved.code}` : 'تم حفظ التعديلات');
          App.dataChanged();
          if (mode === 'again') {
            $('[name=name]', form).value = ''; $('[name=barcode]', form).value = ''; if (oq) { oq.value = ''; $('#openExp', m).value = ''; }
            ['minStock', 'purchasePrice', 'salePrice', 'location', 'notes'].forEach(n => { const x = $(`[name=${n}]`, form); if (x) x.value = ''; });
            manual = false; code.readOnly = true; await gen(); $('[name=name]', form).focus(); setLoading(btn, false);
          } else close();
        } catch (e) { toastErr(e); setLoading(btn, false); }
      };
      $$('[data-save]', m).forEach(b => b.onclick = () => save(b.dataset.save, b));
      form.onsubmit = e => { e.preventDefault(); save('close', $('[data-save=close]', m)); };
      m.addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) save('close', $('[data-save=close]', m)); });
    }
  });
}

async function openItem(id) {
  if (!S.items.length) await loadItems();
  let it = S.items.find(x => x.id === id);
  if (!it) return;
  const P = canPrice();
  drawer({
    title: it.name, sub: `<span class="mono" style="color:var(--brand);font-weight:600">${esc(it.code)}</span>${it.categoryName ? ' · ' + esc(it.categoryName) : ''}`,
    body: `<div class="big-stock"><b class="num" id="dBal">0</b><span class="muted">${esc(it.unit)} — الكمية الحالية</span><span class="grow"></span>${it.status === 'out' ? '<span class="badge b-red">نفد</span>' : it.status === 'low' ? '<span class="badge b-amber">تحت الحد الأدنى</span>' : '<span class="badge b-green">متوفر</span>'}</div>
      <div class="row" style="margin-bottom:16px">${can('moves.create') ? `<button class="btn soft sm" data-v="in">${ic('arrow-down-to-line')} إدخال</button><button class="btn sm" data-v="out">${ic('arrow-up-from-line')} صرف</button>` : ''}${can('items.edit') ? `<button class="btn sm" data-edit>${ic('pencil')} تعديل</button>` : ''}${can('reports.view') ? `<button class="btn sm" data-ledger>${ic('file-text')} كرت الصنف</button>` : ''}<button class="btn sm" data-label>${ic('barcode')} ملصق</button></div>
      <div class="detail-grid" style="margin-bottom:16px">
        <div><span>الوحدة</span><b>${esc(it.unit)}</b></div><div><span>الحد الأدنى</span><b class="num">${fmt(it.minStock)}</b></div>
        ${P ? `<div><span>سعر الشراء</span><b class="num">${nf2.format(it.purchasePrice)} ${esc(cur())}</b></div><div><span>سعر البيع</span><b class="num">${nf2.format(it.salePrice)} ${esc(cur())}</b></div><div><span>الرصيد (الكمية × سعر الشراء)</span><b class="num">${nf2.format(it.value)} ${esc(cur())}</b></div>` : ''}
        <div><span>الموقع</span><b>${esc(it.location || '—')}</b></div><div><span>الباركود</span><b class="mono">${esc(it.barcode || '—')}</b></div>
        <div><span>أقرب صلاحية</span><b class="num">${it.nearestExpiry ? shortDate(it.nearestExpiry) : '—'}</b></div><div><span>تتبع الصلاحية</span><b>${it.trackExpiry ? 'نعم' : 'لا'}</b></div>
      </div>
      <h4 style="margin:0 0 8px">الكمية حسب المخزن</h4><div class="list" style="margin-bottom:18px">${S.meta.warehouses.map(w => `<div class="li"><div class="li-ic" style="background:var(--brand-50);color:var(--brand)">${ic('warehouse')}</div><div class="t"><b>${esc(w.name)}</b></div><b class="num">${fmt(it.wh[w.id] || 0)}</b></div>`).join('')}</div>
      <h4 style="margin:0 0 8px">آخر الحركات</h4><div class="list" id="dMoves"><div class="sk" style="height:40px"></div></div>
      ${it.notes ? `<h4 style="margin:18px 0 6px">ملاحظات</h4><p class="muted" style="margin:0;white-space:pre-wrap">${esc(it.notes)}</p>` : ''}`,
    onMount: async (d, close) => {
      countUp($('#dBal', d), it.balance);
      $$('[data-v]', d).forEach(b => b.onclick = () => { close(); voucherModal(b.dataset.v, { item: it }); });
      const e = $('[data-edit]', d); if (e) e.onclick = () => { close(); itemModal(it); };
      const l = $('[data-ledger]', d); if (l) l.onclick = () => { close(); location.hash = '#/reports/ledger?item=' + it.id; };
      $('[data-label]', d).onclick = () => printLabels([it]);
      try {
        const mv = await GET('/api/movements?itemId=' + it.id + '&limit=12');
        $('#dMoves', d).innerHTML = mv.length ? mv.map(m => `<div class="li" style="cursor:pointer" data-vno="${esc(m.no)}"><div class="t"><b>${typeBadge(m.type)} <span class="mono muted" style="font-size:12px">${esc(m.no)}</span></b><small>${shortDate(m.date)} · ${esc(m.warehouseName)}${m.supplierName || m.party ? ' · ' + esc(m.supplierName || m.party) : ''}</small></div><b class="num ${m.sign > 0 ? 'qty-pos' : 'qty-neg'}">${m.sign > 0 ? '+' : '−'}${fmt(m.qty)}</b></div>`).join('') : '<div class="muted" style="padding:10px 0">لا توجد حركات لهذا الصنف</div>';
        $$('[data-vno]', d).forEach(x => x.onclick = () => openVoucher(x.dataset.vno));
      } catch (err) { }
    }
  });
}

async function printLabels(items) {
  await loadScript('vendor/barcode.js');
  const cells = items.map(it => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    try { JsBarcode(svg, it.barcode || it.code, { format: 'CODE128', width: 1.6, height: 46, fontSize: 13, margin: 0, displayValue: true }); } catch (e) { }
    return `<div style="border:1px dashed #bbb;border-radius:8px;padding:10px;text-align:center;break-inside:avoid"><b style="font-size:11pt;display:block;margin-bottom:6px">${esc(it.name)}</b>${svg.outerHTML}${canPrice() && it.salePrice ? `<div style="margin-top:4px;font-weight:700">${nf2.format(it.salePrice)} ${esc(cur())}</div>` : ''}</div>`;
  }).join('');
  printHTML('ملصقات الأصناف', `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px">${cells}</div>`);
}

function importItemsModal() {
  let rows = [];
  modal({
    title: 'استيراد أصناف من Excel', icon: 'upload', size: 'lg',
    body: `<div class="notice" style="margin-bottom:14px">${ic('info')}<div>حمّل النموذج، املأه بالأصناف، ثم ارفعه هنا. الأعمدة المعتمدة: <b>الكود، اسم الصنف، التصنيف، الوحدة، الحد الأدنى، سعر الشراء، سعر البيع، الموقع، الباركود، الرصيد الافتتاحي، تاريخ الصلاحية</b>. إذا تُرك الكود فارغاً يتم توليده تلقائياً.</div></div>
      <div class="row" style="margin-bottom:14px"><button class="btn" id="tpl">${ic('download')} تحميل النموذج</button><span class="grow"></span>${field('الرصيد الافتتاحي في مخزن', `<select class="inp sm" id="iwh">${whOptions()}</select>`)}</div>
      <label class="dropzone" id="dz"><input type="file" accept=".xlsx,.xls,.csv" hidden><div class="em-ic" style="width:56px;height:56px;border-radius:16px;background:var(--brand-50);color:var(--brand);display:grid;place-items:center;margin:0 auto 10px">${ic('file-spreadsheet')}</div><b>اسحب الملف هنا أو اضغط للاختيار</b><div class="muted" style="font-size:12.5px">xlsx / xls / csv</div></label>
      <div id="prev" style="margin-top:14px"></div>`,
    footer: `<span class="sp"></span><button class="btn" data-close>إلغاء</button><button class="btn primary" id="go" disabled>${ic('upload')} استيراد</button>`,
    onMount: (m, close) => {
      $('#tpl', m).onclick = () => {
        const heads = ['الكود', 'اسم الصنف', 'التصنيف', 'الوحدة', 'الحد الأدنى', 'سعر الشراء', 'سعر البيع', 'الموقع', 'الباركود', 'الرصيد الافتتاحي', 'تاريخ الصلاحية'].map((t, i) => ({ t, k: i, w: i === 1 ? 28 : 15 }));
        const sample = ['', 'مثال: قلم حبر أزرق', S.meta.categories[1]?.name || '', 'علبة', 10, 5, 7.5, 'رف B1', '', 50, ''];
        exportExcel('نموذج-استيراد-الأصناف', 'الأصناف', heads, [Object.fromEntries(sample.map((v, i) => [i, v]))]).catch(toastErr);
      };
      const dz = $('#dz', m), fi = $('input', dz);
      const handle = async file => {
        try {
          await loadScript('vendor/xlsx.js');
          const wb = XLSX.read(await file.arrayBuffer(), { cellDates: true });
          const data = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '' });
          const pick = (r, ...ks) => { for (const k of ks) for (const key of Object.keys(r)) if (key.trim() === k) return r[key]; return ''; };
          const dt = v => v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : String(v || '').trim();
          rows = data.map(r => ({ code: String(pick(r, 'الكود', 'كود الصنف', 'code')).trim(), name: String(pick(r, 'اسم الصنف', 'الاسم', 'name')).trim(), category: String(pick(r, 'التصنيف', 'category')).trim(), unit: String(pick(r, 'الوحدة', 'unit')).trim(), minStock: +pick(r, 'الحد الأدنى') || 0, purchasePrice: +pick(r, 'سعر الشراء') || 0, salePrice: +pick(r, 'سعر البيع') || 0, location: String(pick(r, 'الموقع')).trim(), barcode: String(pick(r, 'الباركود')).trim(), openingQty: +pick(r, 'الرصيد الافتتاحي', 'الرصيد') || 0, expiry: dt(pick(r, 'تاريخ الصلاحية', 'الصلاحية')) })).filter(r => r.name && !r.name.startsWith('مثال'));
          $('#prev', m).innerHTML = rows.length ? `<div class="notice">${ic('circle-check')}<div>تمت قراءة <b>${rows.length}</b> صنف من الملف <b>${esc(file.name)}</b>. الأصناف المكررة (نفس الكود أو الاسم) سيتم تجاهلها.</div></div><div class="card" style="margin-top:10px;max-height:240px;overflow:auto"><table class="tbl"><thead><tr><th>الكود</th><th>الاسم</th><th>التصنيف</th><th>الوحدة</th><th class="n">افتتاحي</th></tr></thead><tbody>${rows.slice(0, 50).map(r => `<tr><td class="mono">${esc(r.code || 'تلقائي')}</td><td>${esc(r.name)}</td><td>${esc(r.category)}</td><td>${esc(r.unit)}</td><td class="n">${fmt(r.openingQty)}</td></tr>`).join('')}</tbody></table></div>` : `<div class="notice warn">${ic('triangle-alert')}<div>لم يتم العثور على أصناف. تأكد أن الصف الأول يحتوي على عناوين الأعمدة.</div></div>`;
          $('#go', m).disabled = !rows.length;
        } catch (e) { toastErr(e); }
      };
      fi.onchange = () => fi.files[0] && handle(fi.files[0]);
      dz.ondragover = e => { e.preventDefault(); dz.classList.add('drag'); };
      dz.ondragleave = () => dz.classList.remove('drag');
      dz.ondrop = e => { e.preventDefault(); dz.classList.remove('drag'); e.dataTransfer.files[0] && handle(e.dataTransfer.files[0]); };
      $('#go', m).onclick = async () => {
        const b = $('#go', m); setLoading(b, true);
        try { const r = await POST('/api/items/import', { items: rows, warehouseId: +$('#iwh', m).value }); toast(`تمت إضافة ${r.added} صنف${r.skipped ? ` وتجاهل ${r.skipped}` : ''}`); close(); await App.refreshMeta(); App.dataChanged(); }
        catch (e) { toastErr(e); setLoading(b, false); }
      };
    }
  });
}
