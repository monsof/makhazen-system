'use strict';
/* ================= core utilities & UI kit ================= */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const S = { me: null, meta: null, items: [], route: 'dashboard', charts: [] };

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = (n, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24">${(window.ICONS || {})[n] || ''}</svg>`;
const can = p => !!S.me && (S.me.role === 'admin' || (S.me.perms || []).includes(p));
const canPrice = () => can('prices.view');
const cur = () => (S.meta && S.meta.settings.currency) || 'د.ل';

const nf3 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmt = n => nf3.format(+n || 0);
const money = (n, withCur = true) => nf2.format(+n || 0) + (withCur ? ` <small class="muted">${esc(cur())}</small>` : '');
const moneyTxt = n => nf2.format(+n || 0) + ' ' + cur();
const today = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const isoAdd = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const monthStart = () => today().slice(0, 8) + '01';
const longDate = (d = new Date()) => new Intl.DateTimeFormat('ar-LY-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d);
const shortDate = iso => { if (!iso) return ''; const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const initials = name => { const w = (name || '?').trim().split(/\s+/).map(x => x.replace(/^ال(?=..)/, '')); return (w.length > 1 ? [w[0][0], w[w.length - 1][0]] : [w[0][0]]).join('\u200c'); };
const debounce = (fn, ms = 200) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
const norm = s => String(s || '').toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[ً-ْ]/g, '');

const TYPES = {
  in: { label: 'إدخال', full: 'إذن إدخال مخزني', icon: 'arrow-down-to-line', color: '#1E9E5A', badge: 'b-green', sign: 1 },
  out: { label: 'إخراج', full: 'إذن صرف مخزني', icon: 'arrow-up-from-line', color: '#D93A3A', badge: 'b-red', sign: -1 },
  ret_in: { label: 'مرتجع وارد', full: 'إذن مرتجع وارد', icon: 'undo-2', color: '#2F6FDB', badge: 'b-blue', sign: 1 },
  ret_out: { label: 'مرتجع لمورد', full: 'إذن مرتجع إلى مورد', icon: 'rotate-ccw', color: '#D98A00', badge: 'b-amber', sign: -1 },
  transfer: { label: 'تحويل', full: 'إذن تحويل بين المخازن', icon: 'arrow-left-right', color: '#6D5BD0', badge: 'b-violet', sign: 0 },
  adj_in: { label: 'تسوية زيادة', full: 'تسوية جرد بالزيادة', icon: 'package-plus', color: '#0E7C86', badge: 'b-brand', sign: 1 },
  adj_out: { label: 'تسوية عجز', full: 'تسوية جرد بالعجز / تالف', icon: 'package-minus', color: '#8A5A44', badge: 'b-gray', sign: -1 },
  tr_in: { label: 'تحويل وارد', icon: 'arrow-left-right', badge: 'b-violet', sign: 1 },
  tr_out: { label: 'تحويل صادر', icon: 'arrow-left-right', badge: 'b-violet', sign: -1 },
};
const typeBadge = t => { const x = TYPES[t] || { label: t, badge: 'b-gray', icon: 'hash' }; return `<span class="badge ${x.badge}">${ic(x.icon)}${esc(x.label)}</span>`; };

/* ---------- API ---------- */
async function api(method, url, body, opts = {}) {
  const init = { method, headers: { 'X-Requested-With': 'makhazen' }, credentials: 'same-origin' };
  if (body !== undefined) {
    if (opts.raw) { init.body = body; } else { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
  }
  let res;
  try { res = await fetch(url, init); }
  catch (e) { throw new Error('تعذّر الاتصال بالمنظومة. تأكد أن البرنامج يعمل.'); }
  if (res.status === 401 && !opts.allow401) {
    if (window.App && S.me) App.sessionExpired();
    const j = await res.json().catch(() => ({}));
    const err = new Error(j.error || 'انتهت الجلسة'); err.status = 401; throw err;
  }
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) { const err = new Error((data && data.error) || 'حدث خطأ غير متوقع'); err.status = res.status; throw err; }
  return data;
}
const GET = (u) => api('GET', u);
const POST = (u, b) => api('POST', u, b ?? {});
const PUT = (u, b) => api('PUT', u, b);
const DEL = (u) => api('DELETE', u);

/* ---------- toasts ---------- */
function toast(msg, type = 'success', ms = 3200) {
  const icons = { success: 'circle-check', error: 'circle-alert', info: 'info', warn: 'triangle-alert' };
  const colors = { success: ['var(--green-50)', 'var(--green)'], error: ['var(--red-50)', 'var(--red)'], info: ['var(--blue-50)', 'var(--blue)'], warn: ['var(--amber-50)', 'var(--amber)'] };
  const el = document.createElement('div');
  el.className = 'toast';
  el.style.setProperty('--d', ms + 'ms');
  el.style.color = colors[type][1];
  el.innerHTML = `<div class="ti" style="background:${colors[type][0]};color:${colors[type][1]}">${ic(icons[type])}</div><div style="color:var(--ink);font-weight:500">${esc(msg)}</div>`;
  $('#toasts').appendChild(el);
  const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  setTimeout(kill, ms); el.onclick = kill;
}
const toastErr = e => toast(e && e.message ? e.message : String(e), 'error', 5000);

/* ---------- modal ---------- */
function modal({ title, sub = '', icon = 'package', size = '', body = '', footer = null, onMount, onClose, dismissable = true, iconColor }) {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true">
    <div class="modal-h"><div class="mi" ${iconColor ? `style="background:color-mix(in srgb,${iconColor} 12%,transparent);color:${iconColor}"` : ''}>${ic(icon)}</div><div><h3>${esc(title)}</h3>${sub ? `<p>${esc(sub)}</p>` : ''}</div>
    <button class="btn ghost icon x" data-close>${ic('x')}</button></div>
    <div class="modal-b">${body}</div>
    ${footer !== null ? `<div class="modal-f">${footer}</div>` : ''}</div>`;
  document.body.appendChild(ov);
  let closed = false;
  const close = (val) => {
    if (closed) return; closed = true;
    ov.classList.add('closing');
    document.removeEventListener('keydown', onKey, true);
    setTimeout(() => ov.remove(), 200);
    onClose && onClose(val);
  };
  const onKey = e => { if (e.key === 'Escape' && dismissable && ov === $$('.overlay').pop()) { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  ov.addEventListener('mousedown', e => { if (e.target === ov && dismissable) close(); });
  $$('[data-close]', ov).forEach(b => b.onclick = () => close());
  const m = $('.modal', ov);
  onMount && onMount(m, close);
  setTimeout(() => { const f = $('[autofocus]', m) || $('input:not([type=hidden]):not([readonly]),select,textarea', $('.modal-b', m)); f && f.focus(); }, 60);
  return { el: m, close };
}

function drawer({ title, sub = '', body = '', onMount }) {
  const ov = document.createElement('div');
  ov.className = 'overlay drawer-ov';
  ov.innerHTML = `<div class="drawer"><div class="modal-h"><div><h3>${esc(title)}</h3>${sub ? `<p>${sub}</p>` : ''}</div><button class="btn ghost icon x" data-close>${ic('x')}</button></div><div class="modal-b" style="flex:1">${body}</div></div>`;
  document.body.appendChild(ov);
  const close = () => { ov.classList.add('closing'); document.removeEventListener('keydown', onKey, true); setTimeout(() => ov.remove(), 240); };
  const onKey = e => { if (e.key === 'Escape' && ov === $$('.overlay').pop()) { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  $('[data-close]', ov).onclick = close;
  onMount && onMount($('.drawer', ov), close);
  return { el: $('.drawer', ov), close };
}

function confirmBox(msg, { title = 'تأكيد', ok = 'تأكيد', danger = false, icon } = {}) {
  return new Promise(resolve => {
    let result = false;
    modal({
      title, size: 'sm', icon: icon || (danger ? 'triangle-alert' : 'info'), iconColor: danger ? 'var(--red)' : undefined,
      body: `<p style="margin:0;line-height:1.8">${msg}</p>`,
      footer: `<span class="sp"></span><button class="btn" data-close>إلغاء</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(ok)}</button>`,
      onMount: (m, close) => { const b = $('[data-ok]', m); b.onclick = () => { result = true; close(); }; setTimeout(() => b.focus(), 80); },
      onClose: () => resolve(result),
    });
  });
}

function menu(anchor, items) {
  $$('.menu').forEach(m => m.remove());
  const el = document.createElement('div');
  el.className = 'menu';
  el.innerHTML = items.map((it, i) => it === '-' ? '<hr>' : it.header ? `<div class="mh">${it.header}</div>` : `<button data-i="${i}" class="${it.danger ? 'danger' : ''}">${ic(it.icon || 'chevron-left')}<span>${esc(it.label)}</span></button>`).join('');
  document.body.appendChild(el);
  const r = anchor.getBoundingClientRect();
  const w = el.offsetWidth, h = el.offsetHeight;
  let left = r.left; if (left + w > innerWidth - 8) left = innerWidth - w - 8; if (left < 8) left = 8;
  let top = r.bottom + 6; if (top + h > innerHeight - 8) top = r.top - h - 6;
  el.style.left = left + 'px'; el.style.top = top + 'px';
  const off = e => { if (!el.contains(e.target)) { el.remove(); document.removeEventListener('mousedown', off, true); } };
  setTimeout(() => document.addEventListener('mousedown', off, true));
  el.onclick = e => { const b = e.target.closest('button[data-i]'); if (!b) return; el.remove(); document.removeEventListener('mousedown', off, true); items[+b.dataset.i].action(); };
}

function setLoading(btn, on) { if (!btn) return; btn.classList.toggle('loading', on); btn.disabled = on; }

/* ---------- forms ---------- */
function formData(root) {
  const o = {};
  $$('[name]', root).forEach(el => {
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'number' || el.dataset.num !== undefined) o[el.name] = el.value === '' ? 0 : +el.value;
    else o[el.name] = el.value.trim();
  });
  return o;
}
const opt = (v, label, sel) => `<option value="${esc(v)}" ${String(v) === String(sel) ? 'selected' : ''}>${esc(label)}</option>`;
const field = (label, inner, { req, hint, cls = '' } = {}) => `<div class="field ${cls}"><label>${label}${req ? ' <span class="req">*</span>' : ''}</label>${inner}${hint ? `<span class="hint">${hint}</span>` : ''}</div>`;
const sw = (name, label, checked) => `<label class="switch"><input type="checkbox" name="${name}" ${checked ? 'checked' : ''}><span class="track"></span><span>${label}</span></label>`;
const whOptions = (sel, all) => (all ? opt('', 'كل المخازن', sel) : '') + S.meta.warehouses.map(w => opt(w.id, w.name, sel)).join('');
const catOptions = (sel, all = true) => (all ? opt('', 'كل التصنيفات', sel) : opt(0, 'بدون تصنيف', sel)) + S.meta.categories.map(c => opt(c.id, c.name, sel)).join('');
const supOptions = (sel, label = 'بدون مورد') => opt('', label, sel) + S.meta.suppliers.map(s => opt(s.id, s.name, sel)).join('');

/* ---------- count-up ---------- */
function countUp(el, to, { money: isMoney = false, dur = 900 } = {}) {
  const start = performance.now();
  const f = isMoney ? nf2 : nf3;
  const step = t => {
    const p = Math.min(1, (t - start) / dur);
    const e = 1 - Math.pow(1 - p, 4);
    el.textContent = f.format(to * e);
    if (p < 1) requestAnimationFrame(step); else el.textContent = f.format(to);
  };
  requestAnimationFrame(step);
}

/* ---------- data table ---------- */
class DataTable {
  constructor(host, { columns, rows = [], pageSize = 50, onRow, empty, rowClass, footer, key = 'id', initialSort }) {
    Object.assign(this, { host, columns, rows, pageSize, onRow, empty, rowClass, footer, key });
    this.page = 0; this.sort = initialSort || null; this.animate = true;
    host.addEventListener('click', e => {
      const th = e.target.closest('th[data-k]');
      if (th) { const k = th.dataset.k; this.sort = this.sort && this.sort.k === k ? { k, dir: -this.sort.dir } : { k, dir: 1 }; this.render(); return; }
      const pg = e.target.closest('[data-pg]');
      if (pg) { this.page += +pg.dataset.pg; this.render(true); return; }
      const act = e.target.closest('[data-act]');
      if (act) { e.stopPropagation(); const row = this.view[+act.closest('tr').dataset.idx]; const col = this.columns.find(c => c.actions); col && col.onAction && col.onAction(act.dataset.act, row, act); return; }
      const tr = e.target.closest('tbody tr[data-idx]');
      if (tr && this.onRow) this.onRow(this.view[+tr.dataset.idx]);
    });
  }
  setRows(rows) { this.rows = rows; this.page = 0; this.animate = true; this.render(); }
  sorted() {
    const r = [...this.rows];
    if (!this.sort) return r;
    const col = this.columns.find(c => c.k === this.sort.k);
    const val = col && col.sortVal ? col.sortVal : (x => x[this.sort.k]);
    return r.sort((a, b) => { const va = val(a), vb = val(b); return (typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va ?? '').localeCompare(String(vb ?? ''), 'ar')) * this.sort.dir; });
  }
  render(keepScroll) {
    const all = this.sorted();
    const pages = Math.max(1, Math.ceil(all.length / this.pageSize));
    if (this.page >= pages) this.page = pages - 1; if (this.page < 0) this.page = 0;
    this.view = all.slice(this.page * this.pageSize, (this.page + 1) * this.pageSize);
    const cols = this.columns.filter(c => !c.hide);
    const head = cols.map(c => `<th class="${c.cls || ''} ${c.k && c.sort !== false ? 'sortable' : ''} ${this.sort && this.sort.k === c.k ? 'sorted' : ''}" ${c.k && c.sort !== false ? `data-k="${c.k}"` : ''} ${c.w ? `style="width:${c.w}"` : ''}>${c.t || ''}${c.k && c.sort !== false ? `<span class="arr">${this.sort && this.sort.k === c.k ? (this.sort.dir > 0 ? '▲' : '▼') : '⇅'}</span>` : ''}</th>`).join('');
    let body;
    if (!this.view.length) {
      const e = this.empty || {};
      body = `<tr><td colspan="${cols.length}"><div class="empty"><div class="em-ic">${ic(e.icon || 'package')}</div><h4>${e.title || 'لا توجد بيانات'}</h4><div>${e.text || ''}</div></div></td></tr>`;
    } else {
      body = this.view.map((r, i) => `<tr data-idx="${i}" class="${this.onRow ? 'clickable' : ''} ${this.animate ? 'fade-in' : ''} ${this.rowClass ? this.rowClass(r) : ''}" style="--i:${Math.min(i, 30)}">${cols.map(c => `<td class="${c.cls || ''}">${c.actions ? `<div class="acts">${c.actions(r)}</div>` : c.render ? c.render(r) : esc(r[c.k])}</td>`).join('')}</tr>`).join('');
    }
    const foot = this.footer && all.length ? `<tfoot><tr>${this.footer(all, cols)}</tr></tfoot>` : '';
    const pager = all.length > this.pageSize ? `<div class="pager"><span>عرض ${this.page * this.pageSize + 1} - ${Math.min(all.length, (this.page + 1) * this.pageSize)} من ${all.length}</span><span class="sp"></span>
      <button class="btn sm" data-pg="-1" ${this.page === 0 ? 'disabled' : ''}>${ic('arrow-right')} السابق</button><span>${this.page + 1} / ${pages}</span><button class="btn sm" data-pg="1" ${this.page >= pages - 1 ? 'disabled' : ''}>التالي ${ic('chevron-left')}</button></div>` : (all.length ? `<div class="pager"><span>${all.length} سجل</span></div>` : '');
    this.host.innerHTML = `<div class="tbl-wrap"><table class="tbl"><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table></div>${pager}`;
    this.animate = false;
    if (keepScroll) this.host.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }
  all() { return this.sorted(); }
}

/* ---------- combobox (item picker) ---------- */
function itemPicker(input, { onPick, items = () => S.items.filter(i => i.active), extra }) {
  let list = null, hits = [], on = 0;
  const close = () => { list && list.remove(); list = null; };
  const show = () => {
    const q = norm(input.value.trim());
    const src = items();
    hits = (q ? src.filter(it => norm(it.code).includes(q) || norm(it.name).includes(q) || (it.barcode && it.barcode === input.value.trim())) : src).slice(0, 60);
    // exact code/barcode first
    hits.sort((a, b) => (norm(b.code) === q || b.barcode === input.value.trim()) - (norm(a.code) === q || a.barcode === input.value.trim()));
    on = 0;
    if (!list) { list = document.createElement('div'); list.className = 'combo-list'; document.body.appendChild(list); list.addEventListener('mousedown', e => { e.preventDefault(); const o = e.target.closest('.opt'); if (o) pick(+o.dataset.i); }); }
    const r = input.getBoundingClientRect();
    list.style.width = Math.max(r.width, 380) + 'px';
    list.style.left = Math.max(8, r.right - Math.max(r.width, 380)) + 'px';
    const below = innerHeight - r.bottom;
    if (below < 240 && r.top > below) { list.style.top = ''; list.style.bottom = (innerHeight - r.top + 4) + 'px'; } else { list.style.bottom = ''; list.style.top = (r.bottom + 4) + 'px'; }
    list.innerHTML = hits.length ? hits.map((it, i) => `<div class="opt ${i === on ? 'on' : ''}" data-i="${i}"><span class="mono">${esc(it.code)}</span><span>${esc(it.name)}</span><small>${extra ? extra(it) : fmt(it.balance) + ' ' + esc(it.unit)}</small></div>`).join('') : `<div class="none">لا توجد نتائج</div>`;
  };
  const hl = () => { if (!list) return; $$('.opt', list).forEach((o, i) => o.classList.toggle('on', i === on)); const o = $$('.opt', list)[on]; o && o.scrollIntoView({ block: 'nearest' }); };
  const pick = i => { const it = hits[i]; if (!it) return; close(); onPick(it); };
  input.addEventListener('input', show);
  input.addEventListener('focus', () => { if (input.value.trim()) show(); });
  input.addEventListener('blur', () => setTimeout(close, 120));
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!list) show(); on = Math.min(on + 1, hits.length - 1); hl(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); on = Math.max(on - 1, 0); hl(); }
    else if (e.key === 'Enter') { if (list && hits.length) { e.preventDefault(); pick(on); } }
    else if (e.key === 'Escape') { if (list) { e.stopPropagation(); close(); } }
  });
  return { close };
}

/* ---------- lazy script ---------- */
const loaded = {};
function loadScript(src) {
  if (!loaded[src]) loaded[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('تعذّر تحميل ' + src)); document.head.appendChild(s); });
  return loaded[src];
}

/* ---------- excel export / import ---------- */
async function exportExcel(filename, sheetName, headers, rows) {
  await loadScript('vendor/xlsx.js');
  const data = [headers.map(h => h.t), ...rows.map(r => headers.map(h => { const v = h.v ? h.v(r) : r[h.k]; return v ?? ''; }))];
  const ws = XLSX.utils.aoa_to_sheet(data);
  ws['!cols'] = headers.map(h => ({ wch: h.w || Math.max(10, h.t.length + 4) }));
  const wb = XLSX.utils.book_new();
  wb.Workbook = { Views: [{ RTL: true }] };
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 30));
  XLSX.writeFile(wb, filename + '.xlsx');
  toast('تم تصدير الملف إلى مجلد التنزيلات');
}

/* ---------- printing ---------- */
function printHTML(title, inner, { landscape = false, size = 'A4' } = {}) {
  const st = S.meta.settings;
  const logo = st.logo ? `<img src="${st.logo}" style="height:58px;max-width:140px;object-fit:contain">` : '';
  const doc = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(title)}</title>
  <style>
  @font-face{font-family:Plex;src:url(fonts/plex-ar-400.woff2);font-weight:400}@font-face{font-family:Plex;src:url(fonts/plex-ar-600.woff2);font-weight:600}@font-face{font-family:Plex;src:url(fonts/plex-ar-700.woff2);font-weight:700}
  @font-face{font-family:Plex;src:url(fonts/plex-lat-400.woff2);font-weight:400;unicode-range:U+0000-00FF}@font-face{font-family:Plex;src:url(fonts/plex-lat-600.woff2);font-weight:600;unicode-range:U+0000-00FF}@font-face{font-family:Plex;src:url(fonts/plex-lat-700.woff2);font-weight:700;unicode-range:U+0000-00FF}
  @page{size:${size} ${landscape ? 'landscape' : 'portrait'};margin:12mm 10mm 14mm;@bottom-center{content:"صفحة " counter(page) " من " counter(pages);font-family:Plex;font-size:8.5pt;color:#777}@bottom-left{content:"إعداد م. منصف أبوبكر";font-family:Plex;font-size:8pt;color:#888}@bottom-right{content:"منظومة مخازن — إدارة المخازن";font-family:Plex;font-size:8pt;color:#888}}
  *{box-sizing:border-box}body{font-family:Plex,Tahoma,sans-serif;color:#0C1B22;font-size:10.5pt;margin:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .ph{display:flex;align-items:center;gap:14px;border-bottom:2.5px solid #0E7C86;padding-bottom:10px;margin-bottom:14px}
  .ph .co b{font-size:15pt;display:block}.ph .co span{color:#555;font-size:9.5pt}
  .ph .meta{margin-right:auto;text-align:left;font-size:9pt;color:#555;line-height:1.7}
  h1{font-size:15pt;margin:0 0 4px;color:#0A6870}.subt{color:#555;font-size:9.5pt;margin-bottom:12px}
  table{width:100%;border-collapse:collapse;margin-top:6px}thead{display:table-header-group}tr{break-inside:avoid}th{background:#E6F4F5;color:#08565D;font-weight:600;font-size:9.5pt;padding:7px 8px;border:1px solid #C8DCDE;text-align:right}
  td{padding:6px 8px;border:1px solid #DCE4E7;font-size:9.5pt}tr:nth-child(even) td{background:#F8FAFB}td.n,th.n{text-align:left;font-variant-numeric:tabular-nums}
  tfoot td{font-weight:700;background:#EEF4F5!important}
  .info{display:grid;grid-template-columns:repeat(3,1fr);gap:6px 18px;border:1px solid #DCE4E7;border-radius:8px;padding:10px 12px;margin-bottom:10px;font-size:9.5pt}.info span{color:#666}
  .sign{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;margin-top:40px;text-align:center;font-size:10pt}.sign div{border-top:1px dashed #888;padding-top:6px}
  .pf{position:fixed;bottom:0;left:0;right:0;font-size:8pt;color:#888;display:flex;justify-content:space-between;border-top:1px solid #ddd;padding-top:3px}
  .tag{display:inline-block;padding:1px 8px;border-radius:10px;background:#eee;font-size:8.5pt}
  .tot{display:flex;gap:30px;justify-content:flex-start;margin-top:10px;font-size:10.5pt}.tot b{font-size:12pt}
  </style></head><body>
  <div class="ph">${logo}<div class="co"><b>${esc(st.companyName || 'منظومة إدارة المخازن')}</b><span>${esc(st.companySub || '')}${st.phone ? ' — هاتف: ' + esc(st.phone) : ''}${st.address ? ' — ' + esc(st.address) : ''}</span></div>
  <div class="meta">تاريخ الطباعة: ${shortDate(today())} ${new Date().toTimeString().slice(0, 5)}<br>بواسطة: ${esc(S.me.fullName)}</div></div>
  ${inner}
  </body></html>`;
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px';
  document.body.appendChild(fr);
  fr.contentDocument.open(); fr.contentDocument.write(doc); fr.contentDocument.close();
  const go = () => { fr.contentWindow.focus(); fr.contentWindow.print(); setTimeout(() => fr.remove(), 2000); };
  fr.contentWindow.document.fonts ? fr.contentWindow.document.fonts.ready.then(() => setTimeout(go, 150)) : setTimeout(go, 500);
}

function printTable(title, subtitle, headers, rows, { footer, landscape } = {}) {
  const th = headers.map(h => `<th class="${h.n ? 'n' : ''}">${esc(h.t)}</th>`).join('');
  const tb = rows.map((r, i) => `<tr>${headers.map(h => { const v = h.p ? h.p(r, i) : h.v ? h.v(r, i) : r[h.k]; return `<td class="${h.n ? 'n' : ''}">${h.html ? v : esc(typeof v === 'number' ? fmt(v) : v ?? '')}</td>`; }).join('')}</tr>`).join('');
  const tf = footer ? `<tfoot><tr>${footer}</tr></tfoot>` : '';
  printHTML(title, `<h1>${esc(title)}</h1><div class="subt">${subtitle || ''}</div><table><thead><tr>${th}</tr></thead><tbody>${tb}</tbody>${tf}</table>`, { landscape });
}
