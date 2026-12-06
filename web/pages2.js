'use strict';
/* ================= movements, vouchers, suppliers, reports, settings ================= */

/* ---------- movements page ---------- */
Pages.moves = async (el, params) => {
  const P = canPrice();
  const f = { type: params.get('type') || '', from: monthStart(), to: today(), wh: '', q: '', preset: 'month' };
  const types = [['', 'الكل'], ['in', 'إدخال'], ['out', 'إخراج'], ['ret_in', 'مرتجع وارد'], ['ret_out', 'مرتجع لمورد'], ['transfer', 'تحويل'], ['adj', 'تسويات']];
  el.innerHTML = `<div class="toolbar">
    <div class="seg" id="tp">${types.map(([k, t]) => `<button data-t="${k}" class="${f.type === k ? 'on' : ''}">${t}</button>`).join('')}</div><span class="grow"></span>
    ${can('moves.create') ? `<button class="btn primary" id="nv">${ic('plus')} حركة جديدة ${ic('chevron-down')}</button>` : ''}
  </div>
  <div class="toolbar">
    <div class="inp-wrap" style="width:280px">${ic('search')}<input class="inp" id="q" placeholder="رقم الإذن، الصنف، الجهة، المرجع…"></div>
    <div class="seg" id="pr"><button data-p="today">اليوم</button><button data-p="week">7 أيام</button><button data-p="month" class="on">هذا الشهر</button><button data-p="year">هذه السنة</button><button data-p="all">الكل</button></div>
    <input type="date" class="inp" id="from" style="width:150px" value="${f.from}"><span class="muted">إلى</span><input type="date" class="inp" id="to" style="width:150px" value="${f.to}">
    <select class="inp" id="wh" style="width:160px">${whOptions('', true)}</select><span class="grow"></span>
    <button class="btn" id="exp">${ic('file-spreadsheet')} تصدير</button><button class="btn" id="prn">${ic('printer')} طباعة</button>
  </div><div class="card" id="tbl"></div>`;
  const cols = [
    { k: 'no', t: 'رقم الإذن', render: r => `<span class="mono" style="color:var(--brand);font-weight:600">${esc(r.no)}</span>` },
    { k: 'date', t: 'التاريخ', render: r => `<span class="num">${shortDate(r.date)}</span>` },
    { k: 'type', t: 'النوع', render: r => typeBadge(r.type) },
    { k: 'itemName', t: 'الصنف', render: r => `<div class="name-cell"><b>${esc(r.itemName)}</b><small class="mono">${esc(r.itemCode)}</small></div>` },
    { k: 'qty', t: 'الكمية', cls: 'n', sortVal: r => r.qty * r.sign, render: r => `<span class="num ${r.sign > 0 ? 'qty-pos' : 'qty-neg'}">${r.sign > 0 ? '+' : '−'}${fmt(r.qty)}</span> <small class="muted">${esc(r.unit)}</small>` },
    { k: 'unitPrice', t: 'السعر', cls: 'n', hide: !P, render: r => nf2.format(r.unitPrice) },
    { k: 'total', t: 'الإجمالي', cls: 'n', hide: !P, render: r => `<b class="num">${nf2.format(r.total)}</b>` },
    { k: 'warehouseName', t: 'المخزن' },
    { k: 'party', t: 'المورد / الجهة', sortVal: r => r.supplierName || r.party, render: r => esc(r.supplierName || r.party || '') || '<span class="faint">—</span>' },
    { k: 'expiry', t: 'الصلاحية', render: r => r.expiry ? `<span class="num">${shortDate(r.expiry)}</span>` : '<span class="faint">—</span>' },
    { k: 'userName', t: 'بواسطة', render: r => `<span class="muted">${esc(r.userName)}</span>` },
    {
      t: '', actions: r => `<button class="btn xs icon ghost" data-act="print" title="طباعة الإذن">${ic('printer')}</button>${can('moves.delete') ? `<button class="btn xs icon ghost" data-act="del" title="حذف" style="color:var(--red)">${ic('trash-2')}</button>` : ''}`,
      onAction: async (a, r) => {
        if (a === 'print') { const v = await GET('/api/vouchers/' + encodeURIComponent(r.no)); printVoucher(v); }
        if (a === 'del') {
          const isTr = r.type === 'tr_in' || r.type === 'tr_out';
          if (!await confirmBox(isTr ? `حذف إذن التحويل <b class="mono">${esc(r.no)}</b> بالكامل؟` : `حذف حركة <b>${esc(r.itemName)}</b> (${fmt(r.qty)}) من الإذن <b class="mono">${esc(r.no)}</b>؟<br><small class="muted">سيتم تعديل الرصيد تلقائياً وتسجيل العملية في سجل النشاط.</small>`, { danger: true, ok: 'حذف' })) return;
          try { await (isTr ? DEL('/api/vouchers/' + encodeURIComponent(r.no)) : DEL('/api/movements/' + r.id)); toast('تم الحذف'); load(); App.dataChanged(true); } catch (e) { toastErr(e); }
        }
      }
    },
  ];
  const tbl = new DataTable($('#tbl'), {
    columns: cols, pageSize: 60, onRow: r => openVoucher(r.no),
    empty: { icon: 'arrow-left-right', title: 'لا توجد حركات في هذه الفترة', text: can('moves.create') ? 'سجّل إذن إدخال أو صرف من زر "حركة جديدة"' : '' },
    footer: (all, vc) => { const ins = all.filter(r => r.sign > 0).length, outs = all.length - ins; const tv = all.reduce((a, r) => a + (r.type === 'in' ? r.total : 0), 0); return `<td colspan="${vc.length}">${all.length} حركة — <span class="qty-pos">${ins} وارد</span> · <span class="qty-neg">${outs} صادر</span>${P ? ` — إجمالي المشتريات: <span class="num">${nf2.format(tv)} ${esc(cur())}</span>` : ''}</td>`; },
  });
  let rows = [];
  const filtered = () => { const q = norm(f.q); return q ? rows.filter(r => norm(`${r.no} ${r.itemCode} ${r.itemName} ${r.party} ${r.supplierName} ${r.refNo} ${r.notes}`).includes(q)) : rows; };
  const load = async () => {
    const qs = new URLSearchParams({ from: f.from, to: f.to, type: f.type, warehouseId: f.wh });
    try { rows = await GET('/api/movements?' + qs); tbl.setRows(filtered()); } catch (e) { toastErr(e); }
  };
  const presets = { today: [today(), today()], week: [isoAdd(-6), today()], month: [monthStart(), today()], year: [today().slice(0, 4) + '-01-01', today()], all: ['', ''] };
  $('#pr').onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('#pr button').forEach(x => x.classList.toggle('on', x === b)); [f.from, f.to] = presets[b.dataset.p]; $('#from').value = f.from; $('#to').value = f.to; load(); };
  $('#from').onchange = e => { f.from = e.target.value; $$('#pr button').forEach(x => x.classList.remove('on')); load(); };
  $('#to').onchange = e => { f.to = e.target.value; $$('#pr button').forEach(x => x.classList.remove('on')); load(); };
  $('#wh').onchange = e => { f.wh = e.target.value; load(); };
  $('#tp').onclick = e => { const b = e.target.closest('button'); if (!b) return; $$('#tp button').forEach(x => x.classList.toggle('on', x === b)); f.type = b.dataset.t; load(); };
  $('#q').oninput = debounce(e => { f.q = e.target.value; tbl.setRows(filtered()); }, 120);
  const nv = $('#nv'); if (nv) nv.onclick = () => menu(nv, ['in', 'out', 'ret_in', 'ret_out', 'transfer', 'adj_in', 'adj_out'].map(t => ({ label: TYPES[t].full, icon: TYPES[t].icon, action: () => voucherModal(t) })));
  const exportHeads = [{ t: 'رقم الإذن', k: 'no' }, { t: 'التاريخ', k: 'date' }, { t: 'النوع', v: r => TYPES[r.type]?.label }, { t: 'الكود', k: 'itemCode' }, { t: 'الصنف', k: 'itemName', w: 28 }, { t: 'الكمية', v: r => r.qty * r.sign }, { t: 'الوحدة', k: 'unit' }, ...(P ? [{ t: 'السعر', k: 'unitPrice' }, { t: 'الإجمالي', k: 'total' }] : []), { t: 'المخزن', k: 'warehouseName' }, { t: 'المورد / الجهة', v: r => r.supplierName || r.party }, { t: 'المرجع', k: 'refNo' }, { t: 'الصلاحية', k: 'expiry' }, { t: 'بواسطة', k: 'userName' }, { t: 'ملاحظات', k: 'notes' }];
  $('#exp').onclick = () => exportExcel('حركة-المخزون-' + today(), 'الحركات', exportHeads, tbl.all());
  $('#prn').onclick = () => printTable('دفتر حركة المخزون', `الفترة: ${f.from ? shortDate(f.from) : 'البداية'} — ${f.to ? shortDate(f.to) : 'اليوم'}`, [{ t: 'رقم الإذن', k: 'no' }, { t: 'التاريخ', v: r => shortDate(r.date) }, { t: 'النوع', v: r => TYPES[r.type]?.label }, { t: 'الصنف', v: r => r.itemCode + ' — ' + r.itemName }, { t: 'الكمية', v: r => (r.sign > 0 ? '+' : '−') + fmt(r.qty) + ' ' + r.unit, n: 1 }, ...(P ? [{ t: 'الإجمالي', v: r => nf2.format(r.total), n: 1 }] : []), { t: 'المخزن', k: 'warehouseName' }, { t: 'المورد / الجهة', v: r => r.supplierName || r.party }], tbl.all(), { landscape: true });
  App.onDataChanged = load;
  load();
};

/* ---------- voucher entry ---------- */
async function voucherModal(type = 'in', { item } = {}) {
  if (!S.items.length) await loadItems();
  const P = canPrice();
  const v = { type, date: today(), warehouseId: (item && item.warehouseId) || S.meta.warehouses[0].id, toWarehouseId: '', supplierId: '', party: '', refNo: '', notes: '', updatePrices: false, lines: [] };
  if (S.meta.warehouses.length > 1) v.toWarehouseId = S.meta.warehouses.find(w => w.id != v.warehouseId).id;
  const defPrice = it => (v.type === 'out' || v.type === 'ret_in') ? it.salePrice : it.purchasePrice;
  const incoming = () => ['in', 'ret_in', 'adj_in', 'transfer'].includes(v.type);
  const outgoing = () => ['out', 'ret_out', 'adj_out', 'transfer'].includes(v.type);
  let renderLines = () => { };
  const addLine = it => {
    const ex = v.lines.find(l => l.item.id === it.id && !it.trackExpiry);
    if (ex) { ex.qty = +(ex.qty + 1).toFixed(3); renderLines(ex); return; }
    const l = { item: it, qty: 1, unitPrice: defPrice(it), expiry: '' };
    v.lines.push(l); renderLines(l, true);
  };
  if (item) v.lines.push({ item, qty: 1, unitPrice: defPrice(item), expiry: '' });
  const typeBtns = ['in', 'out', 'ret_in', 'ret_out', 'transfer', 'adj_in', 'adj_out'].map(t => `<button type="button" data-t="${t}" style="--vc:${TYPES[t].color}">${ic(TYPES[t].icon)}${TYPES[t].label}</button>`).join('');
  modal({
    title: TYPES[type].full, sub: 'سجّل الأصناف وكمياتها — يتم تحديث الأرصدة فوراً', icon: TYPES[type].icon, iconColor: TYPES[type].color, size: 'xl', dismissable: false,
    body: `<div class="vtype">${typeBtns}</div><div class="grid g4" id="hdr"></div><div style="margin-top:18px" class="lines"><table><thead id="lh"></thead><tbody id="lb"></tbody></table>
      <div class="add-line"><div class="inp-wrap" style="max-width:520px">${ic('scan-line')}<input class="inp" id="pick" placeholder="أضف صنفاً: اكتب الكود أو الاسم أو امسح الباركود ثم Enter…"></div></div></div>
      <div class="totals" id="tot"></div>`,
    footer: `<span class="muted" style="font-size:12.5px">${ic('keyboard')} <kbd>Ctrl</kbd>+<kbd>Enter</kbd> للحفظ</span><span class="sp"></span><button class="btn" data-close>إلغاء</button><button class="btn" data-save="print">${ic('printer')} حفظ وطباعة</button><button class="btn primary" data-save="close">${ic('check')} حفظ الإذن</button>`,
    onMount: (m, close) => {
      const hdr = $('#hdr', m), lb = $('#lb', m), lh = $('#lh', m);
      const setType = t => {
        v.type = t;
        $$('.vtype button', m).forEach(b => b.classList.toggle('on', b.dataset.t === t));
        $('.modal-h h3', m).textContent = TYPES[t].full;
        const mi = $('.modal-h .mi', m); mi.innerHTML = ic(TYPES[t].icon); mi.style.cssText = `background:color-mix(in srgb,${TYPES[t].color} 12%,transparent);color:${TYPES[t].color}`;
        v.lines.forEach(l => l.unitPrice = defPrice(l.item));
        renderHeader(); renderLines();
      };
      const renderHeader = () => {
        const t = v.type;
        const partyLabel = { out: 'الجهة المستلمة / القسم', ret_in: 'مُرجَع من (الجهة)', adj_in: 'السبب', adj_out: 'السبب (تالف، فاقد، جرد…)' }[t];
        hdr.innerHTML = `${field('التاريخ', `<input class="inp" type="date" name="date" value="${v.date}">`)}
          ${field(t === 'transfer' ? 'من مخزن' : 'المخزن', `<select class="inp" name="warehouseId">${whOptions(v.warehouseId)}</select>`)}
          ${t === 'transfer' ? field('إلى مخزن', `<select class="inp" name="toWarehouseId">${S.meta.warehouses.length > 1 ? whOptions(v.toWarehouseId) : '<option value="">أضف مخزناً ثانياً من الإعدادات</option>'}</select>`) : ''}
          ${['in', 'ret_out'].includes(t) ? field('المورد', `<select class="inp" name="supplierId">${supOptions(v.supplierId, '— اختر المورد —')}</select>`) : ''}
          ${partyLabel ? field(partyLabel, `<input class="inp" name="party" value="${esc(v.party)}">`) : ''}
          ${field(t === 'in' ? 'رقم فاتورة المورد' : 'رقم المرجع', `<input class="inp" name="refNo" value="${esc(v.refNo)}" placeholder="اختياري">`)}
          ${field('ملاحظات', `<input class="inp" name="notes" value="${esc(v.notes)}" placeholder="اختياري">`, { cls: t === 'transfer' || t === 'in' ? '' : 'span2' })}
          ${t === 'in' && P ? `<div class="field" style="justify-content:flex-end">${sw('updatePrices', 'تحديث سعر الشراء في بطاقة الصنف', v.updatePrices)}</div>` : ''}`;
        $$('[name]', hdr).forEach(x => x.oninput = x.onchange = () => {
          v[x.name] = x.type === 'checkbox' ? x.checked : x.value;
          if (x.name === 'warehouseId') { v.warehouseId = +x.value; renderLines(); }
        });
      };
      const showExp = () => incoming() && v.lines.some(l => l.item.trackExpiry);
      renderLines = (focusLine, isNew) => {
        const exp = showExp();
        lh.innerHTML = `<tr><th style="width:36px">#</th><th>الصنف</th><th style="width:120px">المتاح</th><th style="width:130px">الكمية</th>${P ? '<th style="width:130px">سعر الوحدة</th>' : ''}${exp ? '<th style="width:160px">تاريخ الصلاحية</th>' : ''}${P ? '<th style="width:130px" class="n">الإجمالي</th>' : ''}<th style="width:44px"></th></tr>`;
        lb.innerHTML = v.lines.length ? v.lines.map((l, i) => {
          const avail = l.item.wh[v.warehouseId] || 0;
          return `<tr data-i="${i}" class="${l === focusLine && isNew ? 'new-line' : ''}"><td class="muted num">${i + 1}</td>
            <td><div class="name-cell"><b>${esc(l.item.name)}</b><small><span class="mono">${esc(l.item.code)}</span> · ${esc(l.item.unit)}</small></div></td>
            <td><span class="avail num" data-av>${fmt(avail)}</span></td>
            <td><input class="inp num" type="number" step="any" min="0" data-f="qty" value="${l.qty}"></td>
            ${P ? `<td><input class="inp num" type="number" step="any" min="0" data-f="unitPrice" value="${l.unitPrice}"></td>` : ''}
            ${exp ? `<td>${l.item.trackExpiry ? `<input class="inp" type="date" data-f="expiry" value="${l.expiry}">` : '<span class="faint">—</span>'}</td>` : ''}
            ${P ? `<td class="n"><b class="num" data-lt>${nf2.format(l.qty * l.unitPrice)}</b></td>` : ''}
            <td><button class="btn xs icon ghost" data-rm style="color:var(--red)">${ic('x')}</button></td></tr>`;
        }).join('') : `<tr><td colspan="8"><div class="empty" style="padding:28px">${ic('package')} <div style="margin-top:6px">لم تتم إضافة أصناف بعد — ابدأ بالبحث في الأسفل</div></div></td></tr>`;
        $$('tr[data-i]', lb).forEach(tr => {
          const l = v.lines[+tr.dataset.i];
          $$('[data-f]', tr).forEach(inp => inp.oninput = () => { l[inp.dataset.f] = inp.dataset.f === 'expiry' ? inp.value : +inp.value; updRow(tr, l); updTotals(); });
          $('[data-rm]', tr).onclick = () => { tr.style.transition = 'opacity .2s,transform .2s'; tr.style.opacity = 0; tr.style.transform = 'translateX(-20px)'; setTimeout(() => { v.lines.splice(v.lines.indexOf(l), 1); renderLines(); }, 180); };
          updRow(tr, l);
        });
        updTotals();
        if (focusLine) { const tr = lb.children[v.lines.indexOf(focusLine)]; const q = tr && $('[data-f=qty]', tr); if (q) { q.focus(); q.select(); } }
      };
      const updRow = (tr, l) => {
        const avail = l.item.wh[v.warehouseId] || 0;
        const av = $('[data-av]', tr);
        const need = v.lines.filter(x => x.item.id === l.item.id).reduce((a, x) => a + x.qty, 0);
        const bad = outgoing() && need > avail + 1e-6 && !S.meta.settings.allowNegative;
        av.style.color = bad ? 'var(--red)' : avail <= 0 ? 'var(--muted)' : 'var(--green)';
        av.title = bad ? 'الكمية أكبر من الرصيد المتاح' : '';
        av.innerHTML = fmt(avail) + (bad ? ' ' + ic('triangle-alert') : '');
        const lt = $('[data-lt]', tr); if (lt) lt.textContent = nf2.format(l.qty * l.unitPrice);
      };
      const updTotals = () => {
        const tq = v.lines.reduce((a, l) => a + (+l.qty || 0), 0), tv = v.lines.reduce((a, l) => a + l.qty * l.unitPrice, 0);
        $('#tot', m).innerHTML = `<span>عدد الأصناف: <b class="num">${v.lines.length}</b></span><span>إجمالي الكميات: <b class="num">${fmt(tq)}</b></span>${P ? `<span>إجمالي القيمة: <b class="num" style="color:var(--brand)">${nf2.format(tv)}</b> ${esc(cur())}</span>` : ''}`;
      };
      $('.vtype', m).onclick = e => { const b = e.target.closest('button'); if (b) setType(b.dataset.t); };
      const pick = $('#pick', m);
      itemPicker(pick, { onPick: it => { addLine(it); pick.value = ''; }, extra: it => `${fmt(it.wh[v.warehouseId] || 0)} ${esc(it.unit)}` });
      setType(type);
      const save = async (mode, btn) => {
        if (!v.lines.length) { pick.focus(); return toast('أضف صنفاً واحداً على الأقل', 'error'); }
        const bad = v.lines.find(l => !(l.qty > 0)); if (bad) return toast(`أدخل كمية صحيحة للصنف: ${bad.item.name}`, 'error');
        const noExp = incoming() && v.type !== 'transfer' && v.lines.find(l => l.item.trackExpiry && !l.expiry);
        if (noExp && !await confirmBox(`الصنف <b>${esc(noExp.item.name)}</b> يتطلب تتبع الصلاحية ولم يتم إدخال تاريخ. هل تريد المتابعة بدون تاريخ؟`, { ok: 'متابعة' })) return;
        setLoading(btn, true);
        try {
          const body = { type: v.type, date: v.date, warehouseId: +v.warehouseId, toWarehouseId: +v.toWarehouseId || 0, supplierId: +v.supplierId || 0, party: v.party, refNo: v.refNo, notes: v.notes, updatePrices: !!v.updatePrices, lines: v.lines.map(l => ({ itemId: l.item.id, qty: +l.qty, unitPrice: +l.unitPrice || 0, expiry: l.expiry || '' })) };
          const r = await POST('/api/vouchers', body);
          toast(`تم حفظ ${TYPES[v.type].full} رقم ${r.no}`);
          close(); App.dataChanged(true);
          if (mode === 'print') { const vv = await GET('/api/vouchers/' + encodeURIComponent(r.no)); printVoucher(vv); }
        } catch (e) { toastErr(e); setLoading(btn, false); }
      };
      $$('[data-save]', m).forEach(b => b.onclick = () => save(b.dataset.save, b));
      m.addEventListener('keydown', e => { if (e.key === 'Enter' && e.ctrlKey) { e.preventDefault(); save('close', $('[data-save=close]', m)); } });
      setTimeout(() => (v.lines.length ? $('[data-f=qty]', lb) : pick).focus(), 80);
      // confirm before discarding
      const xBtn = $('.modal-h .x', m), cBtn = $('.modal-f [data-close]', m);
      [xBtn, cBtn].forEach(b => { b.onclick = async () => { if (v.lines.length && !await confirmBox('إغلاق الإذن بدون حفظ؟ ستفقد الأصناف المضافة.', { ok: 'إغلاق', danger: true })) return; close(); }; });
    }
  });
}

async function openVoucher(no) {
  let d;
  try { d = await GET('/api/vouchers/' + encodeURIComponent(no)); } catch (e) { return toastErr(e); }
  const P = canPrice();
  const h = d.lines[0];
  const t = h.type.startsWith('tr_') ? 'transfer' : h.type;
  const lines = t === 'transfer' ? d.lines.filter(l => l.type === 'tr_out') : d.lines;
  const toWh = t === 'transfer' ? (d.lines.find(l => l.type === 'tr_in') || {}).warehouseName : '';
  const total = lines.reduce((a, l) => a + l.total, 0);
  modal({
    title: (TYPES[t] || {}).full || 'إذن', sub: `رقم ${no} — ${shortDate(h.date)}`, icon: (TYPES[t] || {}).icon, iconColor: (TYPES[t] || {}).color, size: 'lg',
    body: `<div class="detail-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:16px">
      <div><span>رقم الإذن</span><b class="mono">${esc(no)}</b></div><div><span>التاريخ</span><b class="num">${shortDate(h.date)}</b></div><div><span>${t === 'transfer' ? 'من مخزن' : 'المخزن'}</span><b>${esc(h.warehouseName)}</b></div>
      ${t === 'transfer' ? `<div><span>إلى مخزن</span><b>${esc(toWh)}</b></div>` : ''}${h.supplierName ? `<div><span>المورد</span><b>${esc(h.supplierName)}</b></div>` : ''}${h.party ? `<div><span>الجهة</span><b>${esc(h.party)}</b></div>` : ''}
      ${h.refNo ? `<div><span>المرجع</span><b>${esc(h.refNo)}</b></div>` : ''}<div><span>بواسطة</span><b>${esc(h.userName)}</b></div><div><span>وقت التسجيل</span><b class="num">${esc(h.createdAt)}</b></div></div>
      <div class="card"><table class="tbl"><thead><tr><th>#</th><th>الكود</th><th>الصنف</th><th class="n">الكمية</th>${P ? '<th class="n">السعر</th><th class="n">الإجمالي</th>' : ''}<th>الصلاحية</th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr><td>${i + 1}</td><td class="mono">${esc(l.itemCode)}</td><td>${esc(l.itemName)}</td><td class="n"><b>${fmt(l.qty)}</b> <small class="muted">${esc(l.unit)}</small></td>${P ? `<td class="n">${nf2.format(l.unitPrice)}</td><td class="n">${nf2.format(l.total)}</td>` : ''}<td class="num">${l.expiry ? shortDate(l.expiry) : (d.lines.find(x => x.type === 'tr_in' && x.itemId === l.itemId)?.expiry ? shortDate(d.lines.find(x => x.type === 'tr_in' && x.itemId === l.itemId).expiry) : '—')}</td></tr>`).join('')}
      </tbody>${P ? `<tfoot><tr><td colspan="5">الإجمالي</td><td class="n">${nf2.format(total)} ${esc(cur())}</td><td></td></tr></tfoot>` : ''}</table></div>
      ${h.notes ? `<p class="muted" style="margin:14px 0 0">${ic('file-text')} ${esc(h.notes)}</p>` : ''}`,
    footer: `${can('moves.delete') ? `<button class="btn ghost" style="color:var(--red)" data-del>${ic('trash-2')} حذف الإذن</button>` : ''}<span class="sp"></span><button class="btn" data-close>إغلاق</button><button class="btn primary" data-print>${ic('printer')} طباعة</button>`,
    onMount: (m, close) => {
      $('[data-print]', m).onclick = () => printVoucher(d);
      const del = $('[data-del]', m);
      if (del) del.onclick = async () => {
        if (!await confirmBox(`حذف الإذن <b class="mono">${esc(no)}</b> بكل أسطره (${lines.length})؟<br><small class="muted">سيتم عكس تأثيره على الأرصدة.</small>`, { danger: true, ok: 'حذف الإذن' })) return;
        try { await DEL('/api/vouchers/' + encodeURIComponent(no)); toast('تم حذف الإذن'); close(); App.dataChanged(true); } catch (e) { toastErr(e); }
      };
    }
  });
}

function printVoucher(d) {
  const P = canPrice();
  const h = d.lines[0];
  const t = h.type.startsWith('tr_') ? 'transfer' : h.type;
  const lines = t === 'transfer' ? d.lines.filter(l => l.type === 'tr_out') : d.lines;
  const toWh = t === 'transfer' ? (d.lines.find(l => l.type === 'tr_in') || {}).warehouseName : '';
  const total = lines.reduce((a, l) => a + l.total, 0);
  const sigs = { in: ['أمين المخزن', 'المورد / المسلّم', 'المدير'], out: ['أمين المخزن', 'المستلم', 'المدير'], transfer: ['أمين المخزن المحوِّل', 'أمين المخزن المستلم', 'المدير'] }[t] || ['أمين المخزن', 'المراجع', 'المدير'];
  printHTML(TYPES[t].full + ' ' + d.no, `<div style="display:flex;align-items:center;gap:12px"><h1 style="margin:0">${TYPES[t].full}</h1><span class="tag" style="font-size:11pt;font-weight:700">رقم: ${esc(d.no)}</span></div><div style="height:10px"></div>
    <div class="info"><div><span>التاريخ: </span><b>${shortDate(h.date)}</b></div><div><span>${t === 'transfer' ? 'من مخزن' : 'المخزن'}: </span><b>${esc(h.warehouseName)}</b></div>
    ${t === 'transfer' ? `<div><span>إلى مخزن: </span><b>${esc(toWh)}</b></div>` : ''}${h.supplierName ? `<div><span>المورد: </span><b>${esc(h.supplierName)}</b></div>` : ''}${h.party ? `<div><span>الجهة: </span><b>${esc(h.party)}</b></div>` : ''}${h.refNo ? `<div><span>المرجع: </span><b>${esc(h.refNo)}</b></div>` : ''}<div><span>حرر بواسطة: </span><b>${esc(h.userName)}</b></div></div>
    <table><thead><tr><th style="width:30px">#</th><th>الكود</th><th>اسم الصنف</th><th>الوحدة</th><th class="n">الكمية</th>${P ? '<th class="n">سعر الوحدة</th><th class="n">الإجمالي</th>' : ''}<th>الصلاحية</th></tr></thead><tbody>
    ${lines.map((l, i) => `<tr><td>${i + 1}</td><td>${esc(l.itemCode)}</td><td>${esc(l.itemName)}</td><td>${esc(l.unit)}</td><td class="n"><b>${fmt(l.qty)}</b></td>${P ? `<td class="n">${nf2.format(l.unitPrice)}</td><td class="n">${nf2.format(l.total)}</td>` : ''}<td>${l.expiry ? shortDate(l.expiry) : ''}</td></tr>`).join('')}</tbody>
    ${P ? `<tfoot><tr><td colspan="6">الإجمالي</td><td class="n">${nf2.format(total)} ${esc(cur())}</td><td></td></tr></tfoot>` : ''}</table>
    ${h.notes ? `<p style="margin-top:10px"><b>ملاحظات:</b> ${esc(h.notes)}</p>` : ''}
    <div class="sign">${sigs.map(s => `<div>${s}<br><br>التوقيع: ...................</div>`).join('')}</div>`);
}

/* ---------- suppliers ---------- */
Pages.suppliers = async el => {
  const P = canPrice();
  el.innerHTML = `<div class="toolbar"><div class="inp-wrap" style="width:300px">${ic('search')}<input class="inp" id="q" placeholder="بحث باسم المورد أو الهاتف…"></div><span class="grow"></span>
    <button class="btn" id="exp">${ic('file-spreadsheet')} تصدير</button>${can('suppliers.edit') ? `<button class="btn primary" id="add">${ic('plus')} مورد جديد</button>` : ''}</div><div class="card" id="tbl"></div>`;
  let rows = [];
  const tbl = new DataTable($('#tbl'), {
    columns: [
      { k: 'code', t: 'الكود', render: r => `<span class="mono" style="color:var(--brand);font-weight:600">${esc(r.code)}</span>` },
      { k: 'name', t: 'اسم المورد', render: r => `<div class="row" style="gap:10px;flex-wrap:nowrap"><div class="avatar" style="width:34px;height:34px;font-size:12px;border-radius:10px;background:linear-gradient(135deg,#6D5BD0,#2F6FDB)">${esc(initials(r.name))}</div><div class="name-cell"><b>${esc(r.name)}</b>${r.email ? `<small>${esc(r.email)}</small>` : ''}</div></div>` },
      { k: 'phone', t: 'الهاتف', render: r => r.phone ? `<span class="num" dir="ltr">${esc(r.phone)}</span>` : '<span class="faint">—</span>' },
      { k: 'address', t: 'العنوان' },
      { k: 'vouchers', t: 'أذونات التوريد', cls: 'n' },
      { k: 'itemCount', t: 'عدد الأصناف', cls: 'n' },
      { k: 'total', t: 'إجمالي المشتريات', cls: 'n', hide: !P, render: r => `<b class="num">${nf2.format(r.total)}</b>` },
      { k: 'lastDate', t: 'آخر توريد', render: r => r.lastDate ? `<span class="num">${shortDate(r.lastDate)}</span>` : '<span class="faint">—</span>' },
      { t: '', actions: r => `${can('reports.view') ? `<button class="btn xs ghost" data-act="rep">${ic('file-text')} المشتريات</button>` : ''}${can('suppliers.edit') ? `<button class="btn xs icon ghost" data-act="edit">${ic('pencil')}</button><button class="btn xs icon ghost" data-act="del" style="color:var(--red)">${ic('trash-2')}</button>` : ''}`, onAction: async (a, r) => {
          if (a === 'edit') supplierModal(r, load);
          if (a === 'rep') location.hash = '#/reports/purchases?supplier=' + r.id;
          if (a === 'del') { if (!await confirmBox(`حذف المورد <b>${esc(r.name)}</b>؟`, { danger: true, ok: 'حذف' })) return; try { await DEL('/api/suppliers/' + r.id); toast('تم حذف المورد'); load(); App.refreshMeta(); } catch (e) { toastErr(e); } }
        }
      },
    ], onRow: can('suppliers.edit') ? r => supplierModal(r, load) : null,
    empty: { icon: 'truck', title: 'لا يوجد موردين بعد', text: 'أضف الموردين لربطهم بأذونات الإدخال' },
  });
  const filtered = () => { const q = norm($('#q').value); return q ? rows.filter(r => norm(r.name + ' ' + r.code + ' ' + r.phone + ' ' + r.address).includes(q)) : rows; };
  const load = async () => { rows = await GET('/api/suppliers'); tbl.setRows(filtered()); };
  $('#q').oninput = debounce(() => tbl.setRows(filtered()), 120);
  const add = $('#add'); if (add) add.onclick = () => supplierModal(null, load);
  $('#exp').onclick = () => exportExcel('الموردين', 'الموردين', [{ t: 'الكود', k: 'code' }, { t: 'الاسم', k: 'name', w: 26 }, { t: 'الهاتف', k: 'phone' }, { t: 'البريد', k: 'email' }, { t: 'العنوان', k: 'address', w: 24 }, { t: 'أذونات التوريد', k: 'vouchers' }, ...(P ? [{ t: 'إجمالي المشتريات', k: 'total' }] : []), { t: 'آخر توريد', k: 'lastDate' }, { t: 'ملاحظات', k: 'notes', w: 30 }], tbl.all());
  App.onDataChanged = load;
  load();
};

function supplierModal(s, after) {
  const isNew = !s; s = s || {};
  modal({
    title: isNew ? 'إضافة مورد' : 'تعديل مورد', icon: 'truck', size: 'lg',
    body: `<form class="grid g2" id="sf">${field('كود المورد', `<input class="inp mono" name="code" value="${esc(s.code || '')}" placeholder="تلقائي">`)}${field('اسم المورد', `<input class="inp" name="name" value="${esc(s.name || '')}" autofocus>`, { req: 1 })}
      ${field('الهاتف', `<div class="inp-wrap">${ic('phone')}<input class="inp" name="phone" dir="ltr" style="text-align:right" value="${esc(s.phone || '')}"></div>`)}${field('البريد الإلكتروني', `<input class="inp" name="email" dir="ltr" style="text-align:right" value="${esc(s.email || '')}">`)}
      ${field('العنوان', `<div class="inp-wrap">${ic('map-pin')}<input class="inp" name="address" value="${esc(s.address || '')}"></div>`, { cls: 'spanall' })}${field('ملاحظات', `<textarea class="inp" name="notes">${esc(s.notes || '')}</textarea>`, { cls: 'spanall' })}</form>`,
    footer: `<span class="sp"></span><button class="btn" data-close>إلغاء</button><button class="btn primary" data-save>${ic('check')} حفظ</button>`,
    onMount: (m, close) => {
      const save = async () => {
        const d = formData($('#sf', m)); if (!d.name) return toast('اسم المورد مطلوب', 'error');
        const b = $('[data-save]', m); setLoading(b, true);
        try { isNew ? await POST('/api/suppliers', d) : await PUT('/api/suppliers/' + s.id, d); toast('تم حفظ المورد'); close(); await App.refreshMeta(); after && after(); }
        catch (e) { toastErr(e); setLoading(b, false); }
      };
      $('[data-save]', m).onclick = save; $('#sf', m).onsubmit = e => { e.preventDefault(); save(); };
    }
  });
}

/* ---------- reports ---------- */
const money$ = { money: 1, n: 1 };
const PERIOD_COLS = [{ t: 'الكود', k: 'code', mono: 1 }, { t: 'الصنف', k: 'name' }, { t: 'الوحدة', k: 'unit' }, { t: 'أول الفترة', k: 'opening', n: 1 }, { t: 'الوارد', k: 'in', n: 1, pos: 1, sum: 1 }, { t: 'مرتجع وارد', k: 'retIn', n: 1, pos: 1, sum: 1 }, { t: 'المنصرف', k: 'out', n: 1, neg: 1, sum: 1 }, { t: 'مرتجع لمورد', k: 'retOut', n: 1, neg: 1, sum: 1 }, { t: 'تسويات', k: 'adj', n: 1, dash: 1 }, { t: 'آخر الفترة', k: 'closing', n: 1, bold: 1 }, { t: 'الرصيد', k: 'value', ...money$, sum: 1 }, { t: 'قيمة الوارد', k: 'inValue', ...money$, sum: 1 }, { t: 'قيمة المنصرف', k: 'outValue', ...money$, sum: 1 }];
const AR_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const AR_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
// الأسبوع من الأحد إلى السبت، والشهر من أول يوم لآخر يوم
function periodRange(kind, anchor) {
  const a = parseYmd(anchor);
  if (kind === 'week') { const st = new Date(a.getFullYear(), a.getMonth(), a.getDate() - a.getDay()); const en = new Date(st.getFullYear(), st.getMonth(), st.getDate() + 6); return { from: ymd(st), to: ymd(en), label: `من ${AR_DAYS[0]} ${shortDate(ymd(st))} إلى ${AR_DAYS[6]} ${shortDate(ymd(en))}` }; }
  const st = new Date(a.getFullYear(), a.getMonth(), 1), en = new Date(a.getFullYear(), a.getMonth() + 1, 0);
  return { from: ymd(st), to: ymd(en), label: `شهر ${AR_MONTHS[a.getMonth()]} ${a.getFullYear()}` };
}
function shiftPeriod(kind, anchor, dir) {
  const a = parseYmd(anchor);
  return ymd(kind === 'week' ? new Date(a.getFullYear(), a.getMonth(), a.getDate() + 7 * dir) : new Date(a.getFullYear(), a.getMonth() + dir, 1));
}
const REPORTS = {
  stock: { t: 'تقرير المخزون الحالي', d: 'كميات جميع الأصناف ورصيدها بسعر الشراء', icon: 'boxes', c: 'var(--brand)', bg: 'var(--brand-50)', f: ['wh', 'cat'],
    cols: [{ t: 'الكود', k: 'code', mono: 1 }, { t: 'الصنف', k: 'name' }, { t: 'التصنيف', k: 'category' }, { t: 'الوحدة', k: 'unit' }, { t: 'الكمية', k: 'balance', n: 1, sum: 1 }, { t: 'الرصيد', k: 'value', ...money$, sum: 1 }, { t: 'الحد الأدنى', k: 'minStock', n: 1 }, { t: 'سعر الشراء', k: 'purchasePrice', ...money$ }, { t: 'قيمة البيع', k: 'saleValue', ...money$, sum: 1 }, { t: 'الموقع', k: 'location' }] },
  low: { t: 'الأصناف الناقصة', d: 'أصناف وصلت أو نزلت عن الحد الأدنى — جاهزة للطلب', icon: 'triangle-alert', c: 'var(--amber)', bg: 'var(--amber-50)', f: ['wh', 'cat'],
    cols: [{ t: 'الكود', k: 'code', mono: 1 }, { t: 'الصنف', k: 'name' }, { t: 'الوحدة', k: 'unit' }, { t: 'الكمية', k: 'balance', n: 1 }, { t: 'الحد الأدنى', k: 'minStock', n: 1 }, { t: 'الكمية المقترحة للطلب', k: 'need', n: 1 }, { t: 'المورد', k: 'supplier' }, { t: 'هاتف المورد', k: 'supplierPhone' }] },
  summary: { t: 'كشف حركة الأصناف', d: 'رصيد أول المدة، الوارد، الصادر، ورصيد آخر المدة', icon: 'clipboard-list', c: 'var(--blue)', bg: 'var(--blue-50)', f: ['from', 'to', 'wh', 'cat'],
    cols: [{ t: 'الكود', k: 'code', mono: 1 }, { t: 'الصنف', k: 'name' }, { t: 'الوحدة', k: 'unit' }, { t: 'أول المدة', k: 'opening', n: 1 }, { t: 'الوارد', k: 'in', n: 1, pos: 1 }, { t: 'الصادر', k: 'out', n: 1, neg: 1 }, { t: 'آخر المدة', k: 'closing', n: 1, bold: 1 }, { t: 'القيمة', k: 'value', ...money$, sum: 1 }] },
  weekly: { t: 'التقرير الأسبوعي', d: 'حركة الأصناف خلال أسبوع: الوارد والمنصرف والمرتجعات والرصيد', icon: 'calendar', c: '#2F9E44', bg: 'color-mix(in srgb,#2F9E44 12%,transparent)', f: ['period', 'wh', 'cat', 'moved'], period: 'week', cols: PERIOD_COLS },
  monthly: { t: 'التقرير الشهري', d: 'حركة الأصناف خلال شهر: الوارد والمنصرف والمرتجعات والرصيد', icon: 'chart-column', c: '#6D5BD0', bg: 'color-mix(in srgb,#6D5BD0 12%,transparent)', f: ['period', 'wh', 'cat', 'moved'], period: 'month', cols: PERIOD_COLS },
  ledger: { t: 'كرت الصنف', d: 'كل حركات صنف معيّن مع الرصيد التراكمي', icon: 'file-text', c: 'var(--violet)', bg: 'var(--violet-50)', f: ['item', 'from', 'to', 'wh'],
    cols: [{ t: 'التاريخ', k: 'date', date: 1 }, { t: 'رقم الإذن', k: 'no', mono: 1 }, { t: 'البيان', k: 'type', type: 1 }, { t: 'المورد / الجهة', k: 'party' }, { t: 'المخزن', k: 'warehouse' }, { t: 'وارد', k: 'in', n: 1, pos: 1, sum: 1 }, { t: 'صادر', k: 'out', n: 1, neg: 1, sum: 1 }, { t: 'الرصيد', k: 'balance', n: 1, bold: 1 }, { t: 'الصلاحية', k: 'expiry', date: 1 }] },
  purchases: { t: 'تقرير المشتريات (الوارد)', d: 'أذونات الإدخال حسب الفترة والمورد', icon: 'arrow-down-to-line', c: 'var(--green)', bg: 'var(--green-50)', f: ['from', 'to', 'supplier', 'wh', 'cat'],
    cols: [{ t: 'التاريخ', k: 'date', date: 1 }, { t: 'رقم الإذن', k: 'no', mono: 1 }, { t: 'المورد', k: 'supplierName' }, { t: 'رقم الفاتورة', k: 'refNo' }, { t: 'الكود', k: 'itemCode', mono: 1 }, { t: 'الصنف', k: 'itemName' }, { t: 'الكمية', k: 'qty', n: 1 }, { t: 'الوحدة', k: 'unit' }, { t: 'السعر', k: 'unitPrice', ...money$ }, { t: 'الإجمالي', k: 'total', ...money$, sum: 1 }] },
  issues: { t: 'تقرير الصرف / المبيعات', d: 'أذونات الصرف حسب الفترة والجهة', icon: 'arrow-up-from-line', c: 'var(--red)', bg: 'var(--red-50)', f: ['from', 'to', 'wh', 'cat'],
    cols: [{ t: 'التاريخ', k: 'date', date: 1 }, { t: 'رقم الإذن', k: 'no', mono: 1 }, { t: 'الجهة المستلمة', k: 'party' }, { t: 'الكود', k: 'itemCode', mono: 1 }, { t: 'الصنف', k: 'itemName' }, { t: 'الكمية', k: 'qty', n: 1 }, { t: 'الوحدة', k: 'unit' }, { t: 'السعر', k: 'unitPrice', ...money$ }, { t: 'الإجمالي', k: 'total', ...money$, sum: 1 }] },
  suppliers: { t: 'تقرير الموردين', d: 'إجمالي التوريدات والمرتجعات لكل مورد', icon: 'truck', c: '#8A5A44', bg: 'color-mix(in srgb,#8A5A44 12%,transparent)', f: ['from', 'to'],
    cols: [{ t: 'الكود', k: 'code', mono: 1 }, { t: 'المورد', k: 'name' }, { t: 'الهاتف', k: 'phone' }, { t: 'عدد الأذونات', k: 'vouchers', n: 1, sum: 1 }, { t: 'الكميات', k: 'qty', n: 1 }, { t: 'قيمة التوريد', k: 'value', ...money$, sum: 1 }, { t: 'المرتجعات', k: 'returns', ...money$, sum: 1 }, { t: 'الصافي', k: 'net', ...money$, sum: 1 }, { t: 'آخر توريد', k: 'lastDate', date: 1 }] },
  value: { t: 'قيمة المخزون', d: 'قيمة المخزون والربح المتوقع حسب التصنيف', icon: 'wallet', c: 'var(--violet)', bg: 'var(--violet-50)', f: ['wh'], price: 1,
    cols: [{ t: 'التصنيف', k: 'category' }, { t: 'عدد الأصناف', k: 'count', n: 1, sum: 1 }, { t: 'الكميات', k: 'qty', n: 1, sum: 1 }, { t: 'القيمة بسعر الشراء', k: 'value', ...money$, sum: 1 }, { t: 'القيمة بسعر البيع', k: 'saleValue', ...money$, sum: 1 }, { t: 'الربح المتوقع', k: 'profit', ...money$, sum: 1 }] },
  expiry: { t: 'تقرير الصلاحية', d: 'الدفعات المنتهية والقريبة من الانتهاء', icon: 'calendar-clock', c: 'var(--red)', bg: 'var(--red-50)', f: ['days', 'wh', 'cat'],
    cols: [{ t: 'الكود', k: 'code', mono: 1 }, { t: 'الصنف', k: 'name' }, { t: 'المخزن', k: 'warehouse' }, { t: 'الدفعة (الإذن)', k: 'batch', mono: 1 }, { t: 'تاريخ الصلاحية', k: 'expiry', date: 1 }, { t: 'المتبقي (يوم)', k: 'days', n: 1, exp: 1 }, { t: 'الكمية المتبقية', k: 'qty', n: 1 }, { t: 'الوحدة', k: 'unit' }, { t: 'القيمة', k: 'value', ...money$, sum: 1 }] },
  moves: { t: 'دفتر الحركات الشامل', d: 'جميع الحركات بكل أنواعها خلال فترة', icon: 'arrow-left-right', c: 'var(--brand)', bg: 'var(--brand-50)', f: ['from', 'to', 'wh', 'cat'],
    cols: [{ t: 'التاريخ', k: 'date', date: 1 }, { t: 'رقم الإذن', k: 'no', mono: 1 }, { t: 'النوع', k: 'type', type: 1 }, { t: 'الكود', k: 'itemCode', mono: 1 }, { t: 'الصنف', k: 'itemName' }, { t: 'الكمية', k: 'qty', n: 1, signed: 1 }, { t: 'المخزن', k: 'warehouseName' }, { t: 'المورد / الجهة', k: 'party' }, { t: 'الإجمالي', k: 'total', ...money$ }, { t: 'بواسطة', k: 'userName' }] },
};

Pages.reports = async (el, params, sub) => {
  if (sub && REPORTS[sub]) return reportView(el, sub, params);
  const list = Object.entries(REPORTS).filter(([, r]) => !r.price || canPrice());
  el.innerHTML = `<div class="hero"><div><h2>التقارير</h2><p>اختر التقرير — كل التقارير قابلة للطباعة والتصدير إلى Excel</p></div></div>
    <div class="report-cards stagger">${list.map(([k, r], i) => `<div class="card rcard" style="--i:${i}" data-r="${k}"><span class="go">${ic('chevron-left')}</span><div class="ic" style="background:${r.bg};color:${r.c}">${ic(r.icon)}</div><h4>${r.t}</h4><p>${r.d}</p></div>`).join('')}</div>`;
  $$('[data-r]', el).forEach(c => c.onclick = () => location.hash = '#/reports/' + c.dataset.r);
};

async function reportView(el, key, params) {
  const R = REPORTS[key];
  const P = canPrice();
  const cols = R.cols.filter(c => !c.money || P);
  const f = { from: params.get('from') || (key === 'ledger' ? '' : monthStart()), to: params.get('to') || today(), warehouseId: '', categoryId: '', supplierId: params.get('supplier') || '', itemId: params.get('item') || '', days: S.meta.settings.expiryWarnDays };
  let anchor = params.get('at') || today(), pr = null;
  if (R.period) { f.moved = ''; pr = periodRange(R.period, anchor); f.from = pr.from; f.to = pr.to; }
  if (!S.items.length) await loadItems();
  const fld = {
    from: () => field('من تاريخ', `<input type="date" class="inp sm" data-fk="from" value="${f.from}">`),
    to: () => field('إلى تاريخ', `<input type="date" class="inp sm" data-fk="to" value="${f.to}">`),
    wh: () => field('المخزن', `<select class="inp sm" data-fk="warehouseId">${whOptions('', true)}</select>`),
    cat: () => field('التصنيف', `<select class="inp sm" data-fk="categoryId">${catOptions('')}</select>`),
    supplier: () => field('المورد', `<select class="inp sm" data-fk="supplierId">${supOptions(f.supplierId, 'كل الموردين')}</select>`),
    period: () => field(R.period === 'week' ? 'الأسبوع' : 'الشهر', `<div class="pnav"><button class="btn sm icon" data-pv="-1" title="${R.period === 'week' ? 'الأسبوع السابق' : 'الشهر السابق'}">${ic('arrow-right')}</button><b id="plabel">${esc(pr.label)}</b><button class="btn sm icon" data-pv="1" title="${R.period === 'week' ? 'الأسبوع التالي' : 'الشهر التالي'}">${ic('chevron-left')}</button><input type="${R.period === 'week' ? 'date' : 'month'}" class="inp sm" id="pjump" title="اختيار ${R.period === 'week' ? 'يوم من الأسبوع' : 'الشهر'}" value="${R.period === 'week' ? anchor : anchor.slice(0, 7)}"></div>`),
    moved: () => field('الأصناف', `<select class="inp sm" data-fk="moved"><option value="">كل الأصناف</option><option value="1">اللي فيها حركة بس</option></select>`),
    days: () => field('خلال (يوم)', `<input type="number" class="inp sm num" data-fk="days" value="${f.days}" min="1" style="width:110px">`),
    item: () => field('الصنف', `<div class="inp-wrap" style="width:300px">${ic('search')}<input class="inp sm" id="ritem" placeholder="ابحث عن الصنف…" value="${esc((S.items.find(i => i.id == f.itemId) || {}).name || '')}"></div>`),
  };
  el.innerHTML = `<div class="toolbar"><a href="#/reports" class="btn ghost sm">${ic('arrow-right')} التقارير</a><div class="row" style="gap:10px"><div class="li-ic" style="background:${R.bg};color:${R.c}">${ic(R.icon)}</div><div><b style="font-size:16px">${R.t}</b><div class="muted" style="font-size:12.5px">${R.d}</div></div></div><span class="grow"></span>
    <button class="btn" id="exp">${ic('file-spreadsheet')} Excel</button><button class="btn primary" id="prn">${ic('printer')} طباعة</button></div>
    <div class="card${R.period ? ' rep-wide' : ''}"><div class="filters">${R.f.map(k => fld[k]()).join('')}</div><div id="rsum"></div><div id="tbl"></div></div>`;
  const cell = (c, r) => {
    const v = r[c.k];
    if (r._opening) { if (c.k === 'type') return '<b>رصيد أول المدة</b>'; if (c.k === 'balance') return `<b class="num">${fmt(v)}</b>`; return ''; }
    if (c.type) return typeBadge(v);
    if (c.date) return v ? `<span class="num">${shortDate(v)}</span>` : '<span class="faint">—</span>';
    if (c.mono) return `<span class="mono" style="color:var(--brand)">${esc(v)}</span>`;
    if (c.money) return `<span class="num">${nf2.format(v || 0)}</span>`;
    if (c.signed) return `<span class="num ${r.sign > 0 ? 'qty-pos' : 'qty-neg'}">${r.sign > 0 ? '+' : '−'}${fmt(v)}</span>`;
    if (c.exp) return `<span class="badge ${r.expired ? 'b-red' : v <= 7 ? 'b-amber' : 'b-gray'}">${r.expired ? 'منتهي منذ ' + Math.abs(v) : v} يوم</span>`;
    if (c.n) { const s = `<span class="num">${v ? fmt(v) : (c.pos || c.neg || c.dash ? '<span class="faint">—</span>' : '0')}</span>`; return c.pos && v ? `<span class="qty-pos">${s}</span>` : c.neg && v ? `<span class="qty-neg">${s}</span>` : c.bold ? `<b>${s}</b>` : s; }
    if (c.k === 'party') return esc(r.supplierName || r.party || '');
    return esc(v ?? '');
  };
  const tbl = new DataTable($('#tbl'), {
    columns: cols.map(c => ({ k: c.k, t: c.t, cls: c.n ? 'n' : '', render: r => cell(c, r), sort: key !== 'ledger' })), pageSize: 200,
    empty: { icon: R.icon, title: key === 'ledger' && !f.itemId ? 'اختر صنفاً لعرض كرت الصنف' : 'لا توجد بيانات لهذه الفلاتر' },
    footer: (all, vc) => { const has = cols.some(c => c.sum); if (!has) return `<td colspan="${vc.length}">${all.filter(r => !r._opening).length} سجل</td>`; return cols.map((c, i) => `<td class="${c.n ? 'n' : ''}">${i === 0 ? 'الإجمالي' : c.sum ? (c.money ? nf2.format(all.reduce((a, r) => a + (+r[c.k] || 0), 0)) : fmt(all.reduce((a, r) => a + (+r[c.k] || 0), 0))) : ''}</td>`).join(''); },
  });
  let data = [], meta = null;
  const load = async () => {
    if (key === 'ledger' && !f.itemId) { tbl.setRows([]); $('#rsum').innerHTML = ''; return; }
    const qs = new URLSearchParams(); Object.entries(f).forEach(([k, v]) => v !== '' && qs.set(k, v));
    try {
      const r = await GET(`/api/reports/${key}?` + qs);
      if (key === 'ledger') {
        meta = r;
        data = [{ _opening: 1, balance: r.opening, date: f.from }, ...r.rows];
        $('#rsum').innerHTML = `<div class="kpis" style="padding:16px 18px 0;grid-template-columns:repeat(4,1fr)">${[['رصيد أول المدة', r.opening, 'var(--muted)'], ['إجمالي الوارد', r.totalIn, 'var(--green)'], ['إجمالي الصادر', r.totalOut, 'var(--red)'], ['الرصيد الختامي', r.closing, 'var(--brand)']].map(([t, v, c]) => `<div class="card" style="padding:12px 14px;box-shadow:none"><div class="muted" style="font-size:12px">${t}</div><b class="num" style="font-size:20px;color:${c}">${fmt(v)}</b> <small class="muted">${esc(r.item.unit)}</small></div>`).join('')}</div>`;
      } else if (R.period) {
        meta = r; data = r.rows;
        const k = r.kpi, cards = [['عدد الأذونات', fmt(k.vouchers), 'var(--muted)'], ['أصناف تحركت', fmt(k.movedItems), 'var(--blue)'], ['حركات وارد / منصرف', fmt(k.inCount) + ' / ' + fmt(k.outCount), 'var(--violet)']];
        if (P) cards.push(['قيمة الوارد', nf2.format(k.inValue) + ' ' + esc(cur()), 'var(--green)'], ['قيمة المنصرف', nf2.format(k.outValue) + ' ' + esc(cur()), 'var(--red)'], ['الرصيد آخر الفترة', nf2.format(k.value) + ' ' + esc(cur()), 'var(--brand)']);
        $('#rsum').innerHTML = `<div class="kpis" style="padding:16px 18px 0;grid-template-columns:repeat(${cards.length},1fr)">${cards.map(([t, v, c]) => `<div class="card" style="padding:12px 14px;box-shadow:none"><div class="muted" style="font-size:12px">${t}</div><b class="num" style="font-size:18px;color:${c}">${v}</b></div>`).join('')}</div>`;
      } else data = r;
      tbl.setRows(data);
    } catch (e) { toastErr(e); }
  };
  $$('[data-fk]', el).forEach(x => x.onchange = () => { f[x.dataset.fk] = x.value; load(); });
  if (R.period) {
    const setAnchor = a => { anchor = a; pr = periodRange(R.period, anchor); f.from = pr.from; f.to = pr.to; $('#plabel', el).textContent = pr.label; const j = $('#pjump', el); j.value = R.period === 'week' ? anchor : anchor.slice(0, 7); history.replaceState(null, '', `#/reports/${key}?at=${anchor}`); load(); };
    $$('[data-pv]', el).forEach(b => b.onclick = () => setAnchor(shiftPeriod(R.period, anchor, +b.dataset.pv)));
    $('#pjump', el).onchange = e => { const v = e.target.value; if (v) setAnchor(R.period === 'week' ? v : v + '-01'); };
  }
  const ri = $('#ritem', el);
  if (ri) itemPicker(ri, { items: () => S.items, onPick: it => { ri.value = it.name; f.itemId = it.id; load(); } });
  const filterTxt = () => [R.period ? `${pr.label} (${shortDate(f.from)} — ${shortDate(f.to)})` : '', f.from || f.to ? (R.f.includes('from') ? `الفترة: ${f.from ? shortDate(f.from) : 'البداية'} — ${shortDate(f.to)}` : '') : '', f.moved ? 'الأصناف اللي فيها حركة بس' : '', f.warehouseId ? 'المخزن: ' + (S.meta.warehouses.find(w => w.id == f.warehouseId) || {}).name : '', f.categoryId ? 'التصنيف: ' + (S.meta.categories.find(c => c.id == f.categoryId) || {}).name : '', f.supplierId ? 'المورد: ' + (S.meta.suppliers.find(s => s.id == f.supplierId) || {}).name : '', key === 'expiry' ? `خلال ${f.days} يوم` : ''].filter(Boolean).map(esc).join(' — ');
  const plain = (c, r) => { const v = r[c.k]; if (r._opening) return c.k === 'type' ? 'رصيد أول المدة' : c.k === 'balance' ? fmt(v) : ''; if (c.type) return TYPES[v]?.label || v; if (c.date) return v ? shortDate(v) : ''; if (c.money) return nf2.format(v || 0); if (c.signed) return (r.sign > 0 ? '+' : '−') + fmt(v); if (c.k === 'party') return r.supplierName || r.party || ''; if (c.n) return fmt(v); return v ?? ''; };
  $('#prn').onclick = () => {
    const rows = tbl.all();
    if (!rows.length) return toast('لا توجد بيانات للطباعة', 'warn');
    const foot = cols.some(c => c.sum) ? cols.map((c, i) => `<td class="${c.n ? 'n' : ''}">${i === 0 ? 'الإجمالي' : c.sum ? (c.money ? nf2.format(rows.reduce((a, r) => a + (+r[c.k] || 0), 0)) : fmt(rows.reduce((a, r) => a + (+r[c.k] || 0), 0))) : ''}</td>`).join('') : '';
    const title = key === 'ledger' && meta ? `${R.t}: ${meta.item.code} — ${meta.item.name}` : R.period ? `${R.t} — ${pr.label}` : R.t;
    printTable(title, filterTxt(), cols.map(c => ({ t: c.t, n: c.n, v: r => plain(c, r) })), rows, { footer: foot, landscape: cols.length > 7 });
  };
  $('#exp').onclick = () => { const rows = tbl.all(); exportExcel(R.t + '-' + (R.period ? f.from + '_' + f.to : today()), R.t, cols.map(c => ({ t: c.t, w: c.k === 'name' || c.k === 'itemName' ? 28 : 14, v: r => { const v = r[c.k]; if (r._opening) return c.k === 'type' ? 'رصيد أول المدة' : c.k === 'balance' ? v : ''; if (c.type) return TYPES[v]?.label || v; if (c.k === 'party') return r.supplierName || r.party || ''; if (c.signed) return v * r.sign; return v; } })), rows); };
  load();
}

/* ---------- settings ---------- */
const SWATCHES = ['#0E7C86', '#2F6FDB', '#6D5BD0', '#C2255C', '#E8590C', '#2F9E44', '#F59F00', '#8A5A44', '#495057', '#0B7285'];
Pages.settings = async (el, params, sub) => {
  await App.refreshMeta();
  const tabs = [
    ['company', 'بيانات المؤسسة', 'building-2', 'settings.edit'], ['codes', 'الأصناف والأكواد', 'hash', 'settings.edit'], ['categories', 'التصنيفات', 'tag', 'settings.edit'],
    ['warehouses', 'المخازن', 'warehouse', 'settings.edit'], ['users', 'المستخدمين والصلاحيات', 'users', 'users.manage'], ['security', 'الأمان', 'shield-check', ''],
    ['backup', 'النسخ الاحتياطي', 'database', 'backup.manage'], ['network', 'الشبكة والإنترنت', 'wifi', 'settings.edit'], ['logs', 'سجل النشاط', 'history', 'logs.view'], ['about', 'حول المنظومة', 'info', ''],
  ].filter(t => !t[3] || can(t[3]));
  let tab = tabs.find(t => t[0] === sub) ? sub : tabs[0][0];
  el.innerHTML = `<div class="settings"><div class="card stabs">${tabs.map(t => `<button data-t="${t[0]}">${ic(t[2])}${t[1]}</button>`).join('')}</div><div class="card" style="padding:24px;min-height:420px" id="sp"></div></div>`;
  const show = t => { tab = t; $$('.stabs button', el).forEach(b => b.classList.toggle('on', b.dataset.t === t)); history.replaceState(null, '', '#/settings/' + t); const sp = $('#sp', el); sp.innerHTML = '<div class="spanel"></div>'; SettingsTabs[t]($('.spanel', sp)); };
  $('.stabs', el).onclick = e => { const b = e.target.closest('button'); if (b) show(b.dataset.t); };
  show(tab);
};

const SettingsTabs = {};
const saveBar = (label = 'حفظ التغييرات') => `<div class="row" style="margin-top:22px;padding-top:16px;border-top:1px solid var(--line)"><span class="grow"></span><button class="btn primary" data-save>${ic('check')} ${label}</button></div>`;
async function saveSettings(patch, btn) {
  setLoading(btn, true);
  try { const r = await PUT('/api/settings', { ...S.meta.settings, ...patch }); await App.refreshMeta(); App.renderShell(true); toast('تم حفظ الإعدادات'); if (r.restartNeeded) toast('أعد تشغيل البرنامج لتطبيق إعدادات الشبكة', 'warn', 6000); }
  catch (e) { toastErr(e); } finally { setLoading(btn, false); }
}

SettingsTabs.company = p => {
  const s = S.meta.settings;
  let logo = s.logo || '';
  p.innerHTML = `<h3 class="section-t">بيانات المؤسسة</h3><p class="section-d">تظهر في الواجهة وفي رأس كل التقارير والأذونات المطبوعة.</p>
    <div class="row" style="gap:18px;margin-bottom:20px;align-items:center"><div class="brand-mark" id="lp" style="width:76px;height:76px;border-radius:20px">${logo ? `<img src="${logo}">` : ic('package')}</div>
    <div><label class="btn sm">${ic('upload')} رفع شعار<input type="file" accept="image/*" hidden id="lf"></label> <button class="btn sm ghost" id="lr">${ic('trash-2')} إزالة</button><div class="hint muted" style="font-size:12px;margin-top:6px">PNG أو JPG — يفضل مربع وحجم صغير</div></div></div>
    <form class="grid g2" id="cf">${field('اسم المؤسسة', `<input class="inp" name="companyName" value="${esc(s.companyName)}">`)}${field('النشاط / الفرع', `<input class="inp" name="companySub" value="${esc(s.companySub)}">`)}
    ${field('الهاتف', `<input class="inp" name="phone" value="${esc(s.phone)}" dir="ltr" style="text-align:right">`)}${field('العملة', `<input class="inp" name="currency" value="${esc(s.currency)}">`, { hint: 'مثال: د.ل' })}
    ${field('العنوان', `<input class="inp" name="address" value="${esc(s.address)}">`, { cls: 'spanall' })}</form>${saveBar()}`;
  $('#lf', p).onchange = e => {
    const file = e.target.files[0]; if (!file) return;
    const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); const k = Math.min(1, 256 / Math.max(img.width, img.height)); c.width = img.width * k; c.height = img.height * k; c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); logo = c.toDataURL('image/png'); $('#lp', p).innerHTML = `<img src="${logo}">`; };
    img.src = URL.createObjectURL(file);
  };
  $('#lr', p).onclick = () => { logo = ''; $('#lp', p).innerHTML = ic('package'); };
  $('[data-save]', p).onclick = e => saveSettings({ ...formData($('#cf', p)), logo }, e.currentTarget);
};

SettingsTabs.codes = p => {
  const s = S.meta.settings;
  let units = [...s.units], mode = s.codeMode;
  const preview = () => { const d = +$('[name=codeDigits]', p).value || 4; $('#pv', p).textContent = mode === 'numeric' ? `${$('[name=numericStart]', p).value || 100001}، ${(+$('[name=numericStart]', p).value || 100001) + 1}…` : S.meta.categories.slice(0, 3).map(c => `${c.prefix}-${'1'.padStart(d, '0')}`).join('  ·  '); };
  p.innerHTML = `<h3 class="section-t">نظام ترقيم الأكواد</h3><p class="section-d">يُولَّد كود كل صنف جديد تلقائياً حسب النظام المختار.</p>
    <div class="grid g2" id="modes"><div class="opt-card" data-m="prefix"><span class="r"></span><div><b>بادئة حسب التصنيف</b><div class="muted" style="font-size:12.5px">ELC-0001 أجهزة كهربائية · OFF-0001 أدوات مكتبية</div></div></div>
    <div class="opt-card" data-m="numeric"><span class="r"></span><div><b>ترقيم رقمي متسلسل</b><div class="muted" style="font-size:12.5px">100001، 100002، 100003…</div></div></div></div>
    <div class="grid g3" style="margin-top:16px">${field('عدد خانات الرقم', `<input class="inp num" type="number" min="2" max="8" name="codeDigits" value="${s.codeDigits}">`)}${field('بداية الترقيم الرقمي', `<input class="inp num" type="number" name="numericStart" value="${s.numericStart}">`)}${field('معاينة', `<div class="inp mono" id="pv" style="display:flex;align-items:center;color:var(--brand);font-weight:600"></div>`)}</div>
    <h3 class="section-t" style="margin-top:28px">وحدات القياس</h3><p class="section-d">تظهر في قائمة الوحدات عند إضافة صنف.</p>
    <div class="row" id="units"></div><div class="row" style="margin-top:10px"><input class="inp" id="nu" placeholder="وحدة جديدة…" style="width:220px"><button class="btn" id="au">${ic('plus')} إضافة</button></div>
    <h3 class="section-t" style="margin-top:28px">التنبيهات والقيود</h3><p class="section-d"></p>
    <div class="grid g2">${field('التنبيه قبل انتهاء الصلاحية بـ (يوم)', `<input class="inp num" type="number" min="1" name="expiryWarnDays" value="${s.expiryWarnDays}">`)}<div class="field" style="justify-content:flex-end">${sw('allowNegative', 'السماح بالصرف بأكثر من الرصيد المتاح (رصيد سالب)', s.allowNegative)}</div></div>${saveBar()}`;
  const rUnits = () => { $('#units', p).innerHTML = units.map((u, i) => `<span class="unit-chip">${esc(u)}<button data-i="${i}">${ic('x')}</button></span>`).join(''); };
  const rModes = () => $$('#modes .opt-card', p).forEach(c => c.classList.toggle('on', c.dataset.m === mode));
  $('#modes', p).onclick = e => { const c = e.target.closest('.opt-card'); if (c) { mode = c.dataset.m; rModes(); preview(); } };
  $('#units', p).onclick = e => { const b = e.target.closest('button'); if (b) { units.splice(+b.dataset.i, 1); rUnits(); } };
  const addU = () => { const v = $('#nu', p).value.trim(); if (v && !units.includes(v)) { units.push(v); rUnits(); } $('#nu', p).value = ''; $('#nu', p).focus(); };
  $('#au', p).onclick = addU; $('#nu', p).onkeydown = e => { if (e.key === 'Enter') addU(); };
  $$('input[name]', p).forEach(i => i.oninput = preview);
  rUnits(); rModes(); preview();
  $('[data-save]', p).onclick = e => saveSettings({ codeMode: mode, codeDigits: +$('[name=codeDigits]', p).value, numericStart: +$('[name=numericStart]', p).value, expiryWarnDays: +$('[name=expiryWarnDays]', p).value, allowNegative: $('[name=allowNegative]', p).checked, units }, e.currentTarget);
};

function crudTab(p, { title, desc, rows, cols, form, url, after }) {
  p.innerHTML = `<div class="row" style="margin-bottom:16px"><div><h3 class="section-t">${title}</h3><p class="section-d" style="margin:0">${desc}</p></div><span class="grow"></span><button class="btn primary" id="add">${ic('plus')} إضافة</button></div><div class="card" id="ct"></div>`;
  const edit = (r) => {
    const isNew = !r; r = r || {};
    modal({
      title: isNew ? 'إضافة' : 'تعديل', icon: 'pencil', body: `<form class="grid" id="cf">${form(r)}</form>`,
      footer: `${!isNew ? `<button class="btn ghost" style="color:var(--red)" data-del>${ic('trash-2')} حذف</button>` : ''}<span class="sp"></span><button class="btn" data-close>إلغاء</button><button class="btn primary" data-save>${ic('check')} حفظ</button>`,
      onMount: (m, close) => {
        m.formState = { ...r };
        after && after.mount && after.mount(m, r);
        const save = async () => { const b = $('[data-save]', m); setLoading(b, true); try { const d = { ...formData($('#cf', m)), ...(m.extra || {}) }; isNew ? await POST(url, d) : await PUT(url + '/' + r.id, d); toast('تم الحفظ'); close(); await App.refreshMeta(); after.reload(); } catch (e) { toastErr(e); setLoading(b, false); } };
        $('[data-save]', m).onclick = save; $('#cf', m).onsubmit = e => { e.preventDefault(); save(); };
        const del = $('[data-del]', m); if (del) del.onclick = async () => { if (!await confirmBox('تأكيد الحذف؟', { danger: true, ok: 'حذف' })) return; try { await DEL(url + '/' + r.id); toast('تم الحذف'); close(); await App.refreshMeta(); after.reload(); } catch (e) { toastErr(e); } };
      }
    });
  };
  new DataTable($('#ct', p), { columns: [...cols, { t: '', actions: () => `<button class="btn xs icon ghost" data-act="e">${ic('pencil')}</button>`, onAction: (a, r) => edit(r) }], rows, onRow: edit }).render();
  $('#add', p).onclick = () => edit(null);
}

SettingsTabs.categories = p => {
  const counts = {}; S.items.forEach(i => counts[i.categoryId] = (counts[i.categoryId] || 0) + 1);
  crudTab(p, {
    title: 'التصنيفات', desc: 'لكل تصنيف رمز إنجليزي يُستخدم كبادئة لأكواد أصنافه.', url: '/api/categories', rows: S.meta.categories,
    cols: [{ k: 'name', t: 'التصنيف', render: r => `<span class="row" style="gap:8px"><span class="cat-dot" style="background:${esc(r.color)};width:12px;height:12px"></span><b>${esc(r.name)}</b></span>` }, { k: 'prefix', t: 'رمز الكود', render: r => `<span class="mono" style="color:var(--brand);font-weight:600">${esc(r.prefix)}-0001</span>` }, { t: 'عدد الأصناف', cls: 'n', render: r => fmt(counts[r.id] || 0) }],
    form: r => `${field('اسم التصنيف', `<input class="inp" name="name" value="${esc(r.name || '')}" autofocus>`, { req: 1 })}${field('رمز الكود (حروف إنجليزية)', `<input class="inp mono" name="prefix" value="${esc(r.prefix || '')}" maxlength="5" style="text-transform:uppercase" placeholder="ELC">`, { req: 1, hint: 'من 2 إلى 5 حروف، مثل: ELC، OFF، CLN' })}${field('اللون', `<div class="swatches" id="sws">${SWATCHES.map(c => `<button type="button" data-c="${c}" style="background:${c}" class="${(r.color || SWATCHES[0]) === c ? 'on' : ''}"></button>`).join('')}</div>`)}`,
    after: { reload: () => SettingsTabs.categories(p), mount: (m, r) => { m.extra = { color: r.color || SWATCHES[0] }; $('#sws', m).onclick = e => { const b = e.target.closest('button'); if (!b) return; m.extra.color = b.dataset.c; $$('#sws button', m).forEach(x => x.classList.toggle('on', x === b)); }; } },
  });
};

SettingsTabs.warehouses = p => crudTab(p, {
  title: 'المخازن', desc: 'يمكنك إدارة أكثر من مخزن ومتابعة رصيد كل صنف في كل مخزن.', url: '/api/warehouses', rows: S.meta.warehouses,
  cols: [{ k: 'name', t: 'المخزن', render: r => `<b>${esc(r.name)}</b>` }, { k: 'location', t: 'الموقع' }, { k: 'keeper', t: 'أمين المخزن' }],
  form: r => `${field('اسم المخزن', `<input class="inp" name="name" value="${esc(r.name || '')}" autofocus>`, { req: 1 })}${field('الموقع / العنوان', `<input class="inp" name="location" value="${esc(r.location || '')}">`)}${field('أمين المخزن', `<input class="inp" name="keeper" value="${esc(r.keeper || '')}">`)}${field('ملاحظات', `<input class="inp" name="notes" value="${esc(r.notes || '')}">`)}`,
  after: { reload: () => SettingsTabs.warehouses(p) },
});

SettingsTabs.users = async p => {
  const users = await GET('/api/users');
  p.innerHTML = `<div class="row" style="margin-bottom:16px"><div><h3 class="section-t">المستخدمين والصلاحيات</h3><p class="section-d" style="margin:0">كل مستخدم يدخل باسمه ورقمه السري، وتتحكم في ما يمكنه رؤيته وتنفيذه.</p></div><span class="grow"></span><button class="btn primary" id="add">${ic('plus')} مستخدم جديد</button></div><div class="card" id="ut"></div>`;
  new DataTable($('#ut', p), {
    rows: users, onRow: r => userModal(r, () => SettingsTabs.users(p)), columns: [
      { k: 'fullName', t: 'المستخدم', render: r => `<div class="row" style="gap:10px;flex-wrap:nowrap"><div class="avatar" style="width:34px;height:34px;font-size:12px;border-radius:10px">${esc(initials(r.fullName))}</div><div class="name-cell"><b>${esc(r.fullName)}</b><small class="mono">@${esc(r.username)}</small></div></div>` },
      { k: 'roleLabel', t: 'الدور', render: r => `<span class="badge ${r.role === 'admin' ? 'b-violet' : r.role === 'keeper' ? 'b-brand' : r.role === 'accountant' ? 'b-blue' : 'b-gray'}">${ic(r.role === 'admin' ? 'shield-check' : 'user')}${esc(r.roleLabel)}</span>` },
      { t: 'الصلاحيات', render: r => r.role === 'admin' ? '<span class="muted">كل الصلاحيات</span>' : `<span class="muted">${r.perms.length} من ${S.meta.perms.length}</span>` },
      { k: 'active', t: 'الحالة', render: r => r.active ? '<span class="badge b-green"><span class="dot"></span>نشط</span>' : '<span class="badge b-gray"><span class="dot"></span>موقوف</span>' },
      { k: 'lastLogin', t: 'آخر دخول', render: r => `<span class="num muted">${esc(r.lastLogin || '—')}</span>` },
      { t: '', actions: r => `<button class="btn xs icon ghost" data-act="e">${ic('pencil')}</button>${r.id !== S.me.id ? `<button class="btn xs icon ghost" data-act="d" style="color:var(--red)">${ic('trash-2')}</button>` : ''}`, onAction: async (a, r) => { if (a === 'e') userModal(r, () => SettingsTabs.users(p)); else { if (!await confirmBox(`حذف المستخدم <b>${esc(r.fullName)}</b>؟<br><small class="muted">إذا كان له حركات مسجلة سيتم إيقافه فقط.</small>`, { danger: true, ok: 'حذف' })) return; try { await DEL('/api/users/' + r.id); toast('تم'); SettingsTabs.users(p); } catch (e) { toastErr(e); } } } },
    ]
  }).render();
  $('#add', p).onclick = () => userModal(null, () => SettingsTabs.users(p));
};

function userModal(u, after) {
  const isNew = !u; u = u || { role: 'keeper', perms: S.meta.presets.keeper, active: true };
  const groups = {}; S.meta.perms.forEach(x => (groups[x.group] = groups[x.group] || []).push(x));
  modal({
    title: isNew ? 'مستخدم جديد' : 'تعديل مستخدم', sub: isNew ? '' : '@' + u.username, icon: 'user', size: 'lg',
    body: `<form id="uf"><div class="grid g2">${field('الاسم الكامل', `<input class="inp" name="fullName" value="${esc(u.fullName || '')}" autofocus>`)}${field('اسم المستخدم (للدخول)', `<input class="inp" name="username" value="${esc(u.username || '')}" autocomplete="off">`, { req: 1 })}
      ${pwField('password', isNew ? 'الرقم السري' : 'رقم سري جديد', isNew ? '4 خانات على الأقل' : 'اتركه فارغاً لعدم التغيير', 'new-password')}
      ${field('الدور', `<select class="inp" name="role">${Object.entries(S.meta.roles).map(([k, v]) => opt(k, v, u.role)).join('')}</select>`)}</div>
      <div class="row" style="gap:26px;margin:16px 0">${sw('mustChange', 'إلزامه بتغيير الرقم السري عند الدخول', u.mustChange)}${!isNew ? sw('active', 'الحساب نشط', u.active) : ''}</div>
      <h4 style="margin:4px 0 10px">الصلاحيات <small class="muted" id="ph" style="font-weight:400"></small></h4><div class="grid g2" id="perms">${Object.entries(groups).map(([g, ps]) => `<div class="perm-group"><h5>${g}</h5>${ps.map(x => `<label class="chk"><input type="checkbox" data-p="${x.key}" ${u.perms.includes(x.key) ? 'checked' : ''}>${x.label}</label>`).join('')}</div>`).join('')}</div></form>`,
    footer: `<span class="sp"></span><button class="btn" data-close>إلغاء</button><button class="btn primary" data-save>${ic('check')} حفظ</button>`,
    onMount: (m, close) => {
      bindPwToggles(m);
      const role = $('[name=role]', m);
      const sync = (fromRole) => {
        const admin = role.value === 'admin';
        if (fromRole && !admin) { const pr = S.meta.presets[role.value] || []; $$('[data-p]', m).forEach(c => c.checked = pr.includes(c.dataset.p)); }
        $$('[data-p]', m).forEach(c => { c.disabled = admin; if (admin) c.checked = true; });
        $('#ph', m).textContent = admin ? '— مدير النظام لديه كل الصلاحيات' : '— يمكنك تخصيصها حسب الحاجة';
      };
      role.onchange = () => sync(true); sync(false);
      $('[data-save]', m).onclick = async e => {
        const d = formData($('#uf', m)); d.perms = $$('[data-p]:checked', m).map(c => c.dataset.p); if (isNew) d.active = true;
        const b = e.currentTarget; setLoading(b, true);
        try { isNew ? await POST('/api/users', d) : await PUT('/api/users/' + u.id, d); toast('تم حفظ المستخدم'); close(); after(); } catch (err) { toastErr(err); setLoading(b, false); }
      };
    }
  });
}

SettingsTabs.security = p => {
  const s = S.meta.settings;
  p.innerHTML = `<h3 class="section-t">الأمان</h3><p class="section-d">المنظومة محمية برقم سري لكل مستخدم، وتُقفل تلقائياً عند عدم الاستخدام.</p>
    <div class="card" style="padding:16px;display:flex;align-items:center;gap:14px;margin-bottom:18px"><div class="li-ic" style="background:var(--brand-50);color:var(--brand)">${ic('key-round')}</div><div class="grow"><b>الرقم السري الخاص بك</b><div class="muted" style="font-size:12.5px">${esc(S.me.fullName)} — @${esc(S.me.username)}</div></div><button class="btn" id="cp">تغيير الرقم السري</button></div>
    ${can('settings.edit') ? `<div class="grid g2">${field('القفل التلقائي بعد (دقيقة) من عدم النشاط', `<input class="inp num" type="number" min="0" name="sessionMinutes" value="${s.sessionMinutes}">`, { hint: '0 = بدون قفل تلقائي' })}</div>
    <div class="notice" style="margin-top:14px">${ic('shield')}<div>الأرقام السرية مخزنة بتشفير قوي (PBKDF2-SHA256) ولا يمكن لأحد قراءتها. بعد 5 محاولات دخول خاطئة يتم تجميد الحساب مؤقتاً.</div></div>${saveBar()}` : ''}`;
  $('#cp', p).onclick = () => changePasswordModal();
  const sv = $('[data-save]', p); if (sv) sv.onclick = e => saveSettings({ sessionMinutes: +$('[name=sessionMinutes]', p).value }, e.currentTarget);
};

SettingsTabs.backup = async p => {
  const r = await GET('/api/backups');
  p.innerHTML = `<h3 class="section-t">النسخ الاحتياطي والاستعادة</h3><p class="section-d">تُنشأ نسخة تلقائية يومياً. ننصح بتحميل نسخة دورياً وحفظها على فلاشة أو قوقل درايف.</p>
    <div class="grid g3" style="margin-bottom:20px">
      <div class="card kpi" style="cursor:pointer" id="bn"><div class="ic" style="background:var(--brand-50);color:var(--brand)">${ic('database')}</div><b>نسخة احتياطية الآن</b><div class="muted" style="font-size:12.5px">حفظ نسخة في مجلد النسخ</div></div>
      <div class="card kpi" style="cursor:pointer" id="bd"><div class="ic" style="background:var(--green-50);color:var(--green)">${ic('download')}</div><b>تحميل نسخة</b><div class="muted" style="font-size:12.5px">ملف لحفظه خارج الجهاز</div></div>
      <label class="card kpi" style="cursor:pointer"><input type="file" accept=".json" hidden id="bf"><div class="ic" style="background:var(--amber-50);color:var(--amber)">${ic('upload')}</div><b>استعادة من ملف</b><div class="muted" style="font-size:12.5px">استبدال البيانات الحالية</div></label></div>
    <div class="notice" style="margin-bottom:14px">${ic('info')}<div>آخر نسخة: <b class="num">${esc(S.meta.settings.lastBackup || '—')}</b><br>مجلد البيانات: <span class="mono" dir="ltr">${esc(S.meta.dataDir)}</span></div></div>
    <div class="card" id="bl"></div>`;
  new DataTable($('#bl', p), {
    rows: r.backups, pageSize: 15, empty: { icon: 'database', title: 'لا توجد نسخ بعد' }, columns: [
      { k: 'name', t: 'الملف', render: x => `<span class="mono">${esc(x.name)}</span> ${x.name.includes('auto') ? '<span class="badge b-gray">تلقائي</span>' : x.name.includes('before-restore') ? '<span class="badge b-amber">قبل الاستعادة</span>' : '<span class="badge b-brand">يدوي</span>'}` },
      { k: 'time', t: 'التاريخ', render: x => `<span class="num">${esc(x.time)}</span>` }, { k: 'size', t: 'الحجم', cls: 'n', render: x => `<span class="num">${(x.size / 1024).toFixed(1)} KB</span>` },
      { t: '', actions: () => `<button class="btn xs" data-act="r">${ic('rotate-ccw')} استعادة</button>`, onAction: async (a, x) => { if (!await confirmBox(`استعادة النسخة <b class="mono">${esc(x.name)}</b>؟<br><small class="muted">ستُستبدل البيانات الحالية (يتم أخذ نسخة منها أولاً) وسيُطلب تسجيل الدخول مجدداً.</small>`, { danger: true, ok: 'استعادة' })) return; try { await POST('/api/backups/restore/' + encodeURIComponent(x.name)); toast('تمت الاستعادة'); setTimeout(() => location.reload(), 800); } catch (e) { toastErr(e); } } },
    ]
  }).render();
  $('#bn', p).onclick = async () => { try { const x = await POST('/api/backups'); toast('تم إنشاء النسخة: ' + x.name); await App.refreshMeta(); SettingsTabs.backup(p); } catch (e) { toastErr(e); } };
  $('#bd', p).onclick = () => { const a = document.createElement('a'); a.href = '/api/backups/download'; a.click(); };
  $('#bf', p).onchange = async e => {
    const file = e.target.files[0]; if (!file) return;
    if (!await confirmBox(`استعادة البيانات من الملف <b>${esc(file.name)}</b>؟<br><small class="muted">ستُستبدل كل البيانات الحالية (يتم أخذ نسخة منها أولاً).</small>`, { danger: true, ok: 'استعادة' })) return;
    try { await api('POST', '/api/backups/restore', await file.text(), { raw: true }); toast('تمت الاستعادة بنجاح'); setTimeout(() => location.reload(), 800); } catch (err) { toastErr(err); }
  };
};

SettingsTabs.network = async p => {
  const n = await GET('/api/network');
  const s = S.meta.settings;
  p.innerHTML = `<h3 class="section-t">الشبكة والإنترنت</h3><p class="section-d">المنظومة تعمل محلياً على هذا الجهاز. يمكنك فتحها لأجهزة أخرى على نفس الشبكة، ولاحقاً على الإنترنت.</p>
    <div class="card" style="padding:18px;margin-bottom:16px">${sw('lanEnabled', '<b>السماح بالدخول من أجهزة الشبكة المحلية</b> (واي فاي / كابل)', s.lanEnabled)}
    <div class="muted" style="font-size:12.5px;margin-top:8px;margin-inline-start:50px">عند التفعيل يبقى البرنامج يعمل في الخلفية لخدمة الأجهزة الأخرى، ويتم إيقافه من قائمة المستخدم ← خروج وإيقاف.</div></div>
    <div class="grid g2">${field('رقم المنفذ (Port)', `<input class="inp num" type="number" name="port" value="${s.port}">`)}<div class="field"><label>الحالة الحالية</label><div class="inp" style="display:flex;align-items:center;gap:8px">${n.activeLan ? '<span class="badge b-green"><span class="dot"></span>مفتوح للشبكة</span>' : '<span class="badge b-gray"><span class="dot"></span>محلي فقط</span>'} <span class="mono">:${n.activePort}</span></div></div></div>
    ${n.activeLan ? `<div class="notice" style="margin-top:16px">${ic('wifi')}<div>من أي جهاز على نفس الشبكة افتح المتصفح واكتب:<br>${n.ips.map(ip => `<b class="mono" dir="ltr" style="font-size:15px">http://${ip}:${n.activePort}</b>`).join('<br>')}</div></div>` : ''}
    <div class="notice warn" style="margin-top:16px">${ic('sparkles')}<div><b>الدخول عبر الإنترنت لاحقاً:</b> فعّل خيار الشبكة ثم استخدم <b>Cloudflare Tunnel</b> (مجاني ولا يحتاج IP ثابت) لربط المنظومة بدومين آمن. هذا يُجهّز في خطوة منفصلة عند الحاجة.</div></div>${saveBar('حفظ (يتطلب إعادة تشغيل)')}`;
  $('[data-save]', p).onclick = e => saveSettings({ lanEnabled: $('[name=lanEnabled]', p).checked, port: +$('[name=port]', p).value }, e.currentTarget);
};

SettingsTabs.logs = async p => {
  const logs = await GET('/api/logs');
  p.innerHTML = `<div class="row" style="margin-bottom:14px"><div><h3 class="section-t">سجل النشاط</h3><p class="section-d" style="margin:0">كل عملية إضافة أو تعديل أو حذف مسجلة باسم المستخدم ووقتها.</p></div><span class="grow"></span><div class="inp-wrap" style="width:240px">${ic('search')}<input class="inp sm" id="lq" placeholder="بحث…"></div></div><div class="card" id="lt"></div>`;
  const t = new DataTable($('#lt', p), { rows: logs, pageSize: 40, columns: [{ k: 'time', t: 'الوقت', render: r => `<span class="num muted">${esc(r.time)}</span>` }, { k: 'username', t: 'المستخدم', render: r => `<b>${esc(r.username || 'النظام')}</b>` }, { k: 'action', t: 'العملية', render: r => `<span class="badge ${/حذف|إيقاف/.test(r.action) ? 'b-red' : /إضافة|إدخال/.test(r.action) ? 'b-green' : /دخول/.test(r.action) ? 'b-gray' : 'b-brand'}">${esc(r.action)}</span>` }, { k: 'details', t: 'التفاصيل', render: r => `<span style="white-space:normal">${esc(r.details)}</span>` }] });
  t.render();
  $('#lq', p).oninput = debounce(e => { const q = norm(e.target.value); t.setRows(q ? logs.filter(l => norm(l.username + ' ' + l.action + ' ' + l.details).includes(q)) : logs); }, 150);
};

SettingsTabs.about = p => {
  p.innerHTML = `<div class="about-hero"><div class="brand-mark">${ic('package')}</div><h2 style="margin:0">منظومة مخازن</h2><div class="muted">Makhazen — نظام محلي لإدارة المخازن</div><div style="margin-top:14px"><span class="badge b-brand">الإصدار ${esc(S.meta.version)}</span></div>
    <div style="margin-top:26px;padding:18px;border-radius:16px;background:linear-gradient(135deg,var(--brand-50),var(--violet-50));display:inline-block;min-width:300px"><div class="muted" style="font-size:12.5px">إعداد وتطوير</div><b style="font-size:20px;color:var(--brand)">م. منصف أبوبكر</b></div></div>
    <div style="max-width:560px;margin:0 auto">
    <div class="info-row"><span>المؤسسة</span><b>${esc(S.meta.settings.companyName || '—')}</b></div>
    <div class="info-row"><span>مجلد البيانات</span><b class="mono" dir="ltr" style="font-size:12px">${esc(S.meta.dataDir)}</b></div>
    <div class="info-row"><span>اختصارات لوحة المفاتيح</span><div><kbd>Ctrl</kbd>+<kbd>K</kbd> بحث سريع · <kbd>F2</kbd> إذن إدخال · <kbd>F3</kbd> إذن صرف · <kbd>F4</kbd> صنف جديد · <kbd>Ctrl</kbd>+<kbd>L</kbd> قفل</div></div></div>`;
};
