/* Maha Diamond — front-end logic v5 (live auto-sync, desktop + mobile, Excel export) */
const CFG = window.MAHA_CONFIG;
const SESSION_KEY = 'maha_session';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const CATS = { Rings: 'خواتم', Necklaces: 'سلاسل', Bracelets: 'أساور', Earrings: 'حلقان', Sets: 'أطقم', Diamonds: 'ألماس' };
const KARATS = ['18K', '21K', '24K', 'Diamond'];
const PAYMENTS = ['Cash', 'Card', 'Bank Transfer', 'InstaPay', 'Installments'];
const EXP_CATS = {
  Rent: 'إيجار', Electricity: 'كهرباء', Salaries: 'رواتب', Transport: 'نقل',
  Maintenance: 'صيانة', SupplierPayment: 'دفعة مورد', Other: 'أخرى'
};
const RET_STATUS = { Pending: 'قيد المراجعة', Approved: 'مقبول', Rejected: 'مرفوض' };
const LEDGER_TYPES = { sale: 'بيع', supply: 'توريد', supplier: 'دفعة مورد', expense: 'مصروف', refund: 'مرتجع' };
const PERMS = [
  ['can_sell', 'إنشاء الفواتير'],
  ['can_edit_stock', 'تعديل المخزون'],
  ['can_view_financials', 'الإجماليات المالية'],
  ['can_edit_invoices', 'تعديل الفواتير'],
  ['can_delete_invoices', 'حذف الفواتير'],
  ['can_manage_users', 'إدارة المستخدمين'],
  ['can_record_purchases', 'تسجيل التوريد والموردين'],
  ['can_record_expenses', 'تسجيل المصاريف'],
  ['can_request_returns', 'طلب مرتجع'],
  ['can_approve_returns', 'الموافقة على المرتجعات']
];

const ICONS = {
  dashboard: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
  pos: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.5 12h11L21 7H6"/>',
  invoices: '<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>',
  inventory: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  purchases: '<path d="M1 6h13v10H1zM14 10h4l3 3v3h-7"/><circle cx="6" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  suppliers: '<circle cx="9" cy="8" r="4"/><path d="M2 21c0-4 3-6 7-6s7 2 7 6"/><path d="M16 4a4 4 0 010 8M22 21c0-3-2-5-5-6"/>',
  expenses: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M2 10h20M16 15h2"/>',
  returns: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 010 10h-3"/>',
  ledger: '<path d="M4 4h12a4 4 0 014 4v12H8a4 4 0 01-4-4z"/><path d="M4 16a4 4 0 014-4h12"/>',
  admin: '<path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5z"/>',
  more: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  logout: '<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>',
  export: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'
};

const S = {
  user: null, data: null, cart: [], editId: null, origQty: {},
  mirror: 'inventory', cat: 'all', timer: null, syncing: false,
  purLines: [{ ItemID: '', qty: 1, unitCost: 0 }], supplierSel: '', retFilter: 'all', returnInvoice: null
};

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => Number(v) || 0;
const money = v => (v === null || v === undefined) ? '—' : `${num(v).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${CFG.CURRENCY}`;
const can = p => !!S.user && (S.user.role === 'Admin' || S.user.permissions.includes(p));
const canAny = list => list.split(',').some(p => can(p));
const fmtDate = d => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
const fmtDay = d => new Date(d).toLocaleDateString('ar-EG', { dateStyle: 'medium' });
const emptyRow = n => `<tr><td colspan="${n}" class="empty">لا توجد بيانات · No data</td></tr>`;
const lineTotal = l => Math.max(0, l.qty * l.unitPrice - Math.min(l.discount, l.qty * l.unitPrice));
const ico = n => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;
const catLabel = k => EXP_CATS[k] || k;

function toast(msg, ok = true) {
  const el = document.createElement('div');
  el.className = ok ? 'ok' : 'bad';
  el.textContent = msg;
  $('#toasts').append(el);
  setTimeout(() => el.remove(), 3800);
}

async function run(fn) {
  try { await fn(); }
  catch (err) { toast(err.message, false); }
}

/* ---------- API ---------- */
async function api(action, payload = {}) {
  const creds = JSON.parse(sessionStorage.getItem(SESSION_KEY) || '{}');
  const res = await fetch(CFG.API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action, username: creds.username, password: creds.password, ...payload })
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || 'Request failed');
  return json.data;
}

/* Automatic sync: timer, tab focus, and after every change. */
async function sync(silent = true) {
  if (S.syncing) return;
  S.syncing = true;
  const dot = $('#syncStatus');
  dot.className = 'sync-dot busy';
  try {
    S.data = await api('getData');
    dot.className = 'sync-dot ok';
    dot.title = 'Live';
    renderAll();
  } catch (err) {
    dot.className = 'sync-dot err';
    dot.title = err.message;
    if (/Invalid username/.test(err.message)) return logout();
    if (!silent) toast(err.message, false);
  } finally {
    S.syncing = false;
  }
}

function startSync() {
  clearInterval(S.timer);
  S.timer = setInterval(() => sync(true), CFG.AUTO_REFRESH_SECONDS * 1000);
}

/* ---------- Session & navigation ---------- */
function enterApp() {
  $('#login-screen').classList.add('hidden');
  $('#app').classList.remove('hidden');
  $('#uName').textContent = S.user.fullName;
  $('#uRole').textContent = S.user.role === 'Admin' ? 'مدير · Admin' : 'موظف · Staff';
  $$('[data-perm]').forEach(b => b.classList.toggle('hidden', !canAny(b.dataset.perm)));
  showPage('dashboard');
}

function showPage(p) {
  $$('.page').forEach(s => s.classList.toggle('hidden', s.id !== 'page-' + p));
  $$('[data-page]').forEach(b => b.classList.toggle('active', b.dataset.page === p));
  $('.app').classList.remove('menu-open');
  if (p === 'purchases') renderPurLines();
  if (p === 'suppliers') renderSupplierDetail();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function logout() {
  sessionStorage.removeItem(SESSION_KEY);
  clearInterval(S.timer);
  location.reload();
}

/* ---------- Rendering ---------- */
function renderAll() {
  renderKPIs();
  renderMirror();
  renderCategories();
  renderInventory();
  renderPOS();
  renderInvoices();
  renderPurchases();
  renderSuppliers();
  renderExpenses();
  renderReturns();
  renderLedger();
  renderAdmin();
  renderSupplierDetail();
}

function renderKPIs() {
  const inv = S.data.inventory, sales = S.data.sales, now = new Date();
  const fin = can('can_view_financials');
  const sameDay = d => new Date(d).toDateString() === now.toDateString();
  const sameMonth = d => { const x = new Date(d); return x.getMonth() === now.getMonth() && x.getFullYear() === now.getFullYear(); };
  const sumOf = arr => arr.reduce((a, s) => a + num(s.TotalAmount), 0);
  $('#kToday').textContent = fin ? money(sumOf(sales.filter(s => sameDay(s.DateTime)))) : '—';
  $('#kMonth').textContent = fin ? money(sumOf(sales.filter(s => sameMonth(s.DateTime)))) : '—';
  $('#kPieces').textContent = inv.reduce((a, i) => a + i.Quantity, 0).toLocaleString('en-US');
  const low = inv.filter(i => i.Quantity <= S.data.lowStockLimit);
  $('#kLow').textContent = low.length;
  $('#kLowHint').textContent = low.length ? low.slice(0, 2).map(i => i.ItemName).join(' · ') : 'كل الأصناف متوفرة';
}

function renderMirror() {
  const q = $('#mirrorSearch').value.trim().toLowerCase();
  const match = o => JSON.stringify(o).toLowerCase().includes(q);
  $$('[data-mirror]').forEach(b => b.classList.toggle('active', b.dataset.mirror === S.mirror));
  if (S.mirror === 'inventory') {
    const rows = S.data.inventory.filter(match);
    $('#mirrorTable').innerHTML = `<table>
      <thead><tr><th>ID</th><th>التصنيف</th><th>الصنف</th><th>العيار</th><th>الكمية</th><th>السعر</th></tr></thead>
      <tbody>${rows.map(i => `<tr class="${i.Quantity <= S.data.lowStockLimit ? 'low' : ''}">
        <td>${esc(i.ItemID)}</td><td>${esc(CATS[i.Category] || i.Category)}</td><td><b>${esc(i.ItemName)}</b></td>
        <td>${esc(i['Karat/Purity'])}</td><td><span class="qty ${i.Quantity <= S.data.lowStockLimit ? 'warn' : ''}">${i.Quantity}</span></td>
        <td>${money(i.UnitPrice)}</td></tr>`).join('') || emptyRow(6)}</tbody></table>`;
  } else {
    const fin = can('can_view_financials');
    const rows = S.data.sales.filter(match).slice().reverse();
    $('#mirrorTable').innerHTML = `<table>
      <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>البائع</th><th>العميل</th><th>الإجمالي</th></tr></thead>
      <tbody>${rows.map(s => `<tr>
        <td><b>${esc(s.InvoiceID)}</b></td><td>${fmtDate(s.DateTime)}</td><td>${esc(s.SalespersonName)}</td>
        <td>${esc(s.CustomerName)}</td><td>${fin ? money(s.TotalAmount) : '—'}</td></tr>`).join('') || emptyRow(5)}</tbody></table>`;
  }
}

function renderCategories() {
  const counts = {};
  S.data.inventory.forEach(i => { counts[i.Category] = (counts[i.Category] || 0) + i.Quantity; });
  const total = S.data.inventory.reduce((a, i) => a + i.Quantity, 0);
  const chip = (key, label, n) => `<button class="chip ${S.cat === key ? 'active' : ''}" data-cat="${esc(key)}">${label}<b>${n}</b></button>`;
  $('#catChips').innerHTML = chip('all', 'الكل · All', total) +
    Object.keys(CATS).map(k => chip(k, `${CATS[k]} · ${k}`, counts[k] || 0)).join('');
}

/* Latest unit cost per item, from the supply records (only for financial users) */
function lastCostMap() {
  const map = {};
  S.data.purchases.slice().sort((a, b) => new Date(a.DateTime) - new Date(b.DateTime))
    .forEach(p => p.ItemsBought.forEach(l => { map[l.ItemID] = l.unitCost; }));
  return map;
}

function renderInventory() {
  const q = $('#invSearch').value.trim().toLowerCase();
  const rows = S.data.inventory.filter(i => (S.cat === 'all' || i.Category === S.cat) && JSON.stringify(i).toLowerCase().includes(q));
  const edit = can('can_edit_stock'), fin = can('can_view_financials');
  const costs = fin ? lastCostMap() : {};
  $('#addItemBtn').classList.toggle('hidden', !edit);
  $('#invTable').innerHTML = `<table>
    <thead><tr><th>ID</th><th>التصنيف</th><th>الصنف</th><th>العيار</th><th>الوزن</th><th>الكمية</th><th>السعر</th>${fin ? '<th>آخر تكلفة</th>' : ''}${edit ? '<th></th>' : ''}</tr></thead>
    <tbody>${rows.map(i => `<tr class="${i.Quantity <= S.data.lowStockLimit ? 'low' : ''}">
      <td>${esc(i.ItemID)}</td><td>${esc(CATS[i.Category] || i.Category)}</td><td><b>${esc(i.ItemName)}</b></td>
      <td>${esc(i['Karat/Purity'])}</td><td>${num(i.Weight_g)} g</td>
      <td><span class="qty ${i.Quantity <= S.data.lowStockLimit ? 'warn' : ''}">${i.Quantity}</span></td>
      <td>${money(i.UnitPrice)}</td>
      ${fin ? `<td>${costs[i.ItemID] !== undefined ? money(costs[i.ItemID]) : '—'}</td>` : ''}
      ${edit ? `<td class="actions"><button class="btn ghost sm" data-edit="${esc(i.ItemID)}">تعديل</button>
        <button class="btn danger sm" data-del="${esc(i.ItemID)}">حذف</button></td>` : ''}</tr>`).join('') || emptyRow(edit ? 9 : 8)}</tbody></table>`;
}

function renderPOS() {
  const q = $('#posSearch').value.trim().toLowerCase();
  const items = S.data.inventory.filter(i => i.Quantity > 0 && JSON.stringify(i).toLowerCase().includes(q));
  $('#posResults').innerHTML = items.map(i => `<button class="item-card tilt" data-add="${esc(i.ItemID)}">
      <span class="ic-cat">${esc(CATS[i.Category] || i.Category)}</span>
      <b>${esc(i.ItemName)}</b>
      <small>${esc(i['Karat/Purity'])} · ${num(i.Weight_g)} g</small>
      <span class="ic-price">${money(i.UnitPrice)}</span>
      <span class="ic-stock">متاح · ${i.Quantity}</span></button>`).join('') || '<p class="muted">لا توجد أصناف متاحة · No items available</p>';
  renderCart();
}

function renderCart() {
  $('#cartBody').innerHTML = S.cart.map((l, idx) => `<tr>
      <td><b>${esc(l.ItemName)}</b><br><small>${money(l.unitPrice)}</small></td>
      <td><input type="number" class="mini" min="1" max="${l.max}" value="${l.qty}" data-qty="${idx}"></td>
      <td><input type="number" class="mini" min="0" value="${l.discount}" data-disc="${idx}"></td>
      <td>${money(lineTotal(l))}</td>
      <td><button class="btn danger sm" data-rm="${idx}">✕</button></td></tr>`).join('')
    || '<tr><td colspan="5" class="empty">السلة فارغة · Cart is empty</td></tr>';
  const sub = S.cart.reduce((a, l) => a + l.qty * l.unitPrice, 0);
  const disc = S.cart.reduce((a, l) => a + Math.min(l.discount, l.qty * l.unitPrice), 0);
  $('#subTotal').textContent = money(sub);
  $('#discTotal').textContent = money(disc);
  $('#grandTotal').textContent = money(sub - disc);
  $('#checkoutBtn').textContent = S.editId ? 'حفظ التعديلات · Save changes' : 'إتمام البيع · Checkout';
  $('#cancelEditBtn').classList.toggle('hidden', !S.editId);
}

function returnedQty(invoiceId, itemId) {
  return S.data.returns
    .filter(r => r.InvoiceID === invoiceId && r.Status !== 'Rejected')
    .reduce((a, r) => a + r.ItemsReturned.filter(l => l.ItemID === itemId).reduce((b, l) => b + num(l.qty), 0), 0);
}

function renderInvoices() {
  const q = $('#invoiceSearch').value.trim().toLowerCase();
  const fin = can('can_view_financials'), edit = can('can_edit_invoices'), del = can('can_delete_invoices'), ret = can('can_request_returns');
  const rows = S.data.sales.filter(s => JSON.stringify(s).toLowerCase().includes(q)).slice().reverse();
  $('#invoiceTable').innerHTML = `<table>
    <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>البائع</th><th>العميل</th><th>الإجمالي</th><th>الدفع</th><th></th></tr></thead>
    <tbody>${rows.map(s => `<tr>
      <td><b>${esc(s.InvoiceID)}</b></td><td>${fmtDate(s.DateTime)}</td><td>${esc(s.SalespersonName)}</td>
      <td>${esc(s.CustomerName)}<br><small class="muted">${esc(s.CustomerPhone)}</small></td>
      <td>${fin ? money(s.TotalAmount) : '—'}</td><td>${esc(s.PaymentMethod)}</td>
      <td class="actions">
        <button class="btn ghost sm" data-print="${esc(s.InvoiceID)}">طباعة</button>
        ${ret ? `<button class="btn ghost sm" data-return="${esc(s.InvoiceID)}">مرتجع</button>` : ''}
        ${edit ? `<button class="btn sm" data-editinv="${esc(s.InvoiceID)}">تعديل</button>` : ''}
        ${del ? `<button class="btn danger sm" data-delinv="${esc(s.InvoiceID)}">حذف</button>` : ''}
      </td></tr>`).join('') || emptyRow(7)}</tbody></table>`;
}

/* ---------- Purchases (التوريد) ---------- */
function renderPurLines() {
  const items = S.data ? S.data.inventory : [];
  $('#purLines').innerHTML = S.purLines.map((l, i) => `<div class="pl-row">
      <select data-pl="${i}" data-f="ItemID"><option value="">اختر صنف</option>${items.map(it =>
        `<option value="${esc(it.ItemID)}" ${it.ItemID === l.ItemID ? 'selected' : ''}>${esc(it.ItemName)} · ${esc(it['Karat/Purity'])}</option>`).join('')}</select>
      <input type="number" min="1" step="1" value="${l.qty}" data-pl="${i}" data-f="qty" placeholder="الكمية">
      <input type="number" min="0" step="0.01" value="${l.unitCost}" data-pl="${i}" data-f="unitCost" placeholder="سعر التكلفة">
      <button type="button" class="btn danger sm" data-plrm="${i}">✕</button>
    </div>`).join('');
  updatePurTotal();
}

function updatePurTotal() {
  const total = S.purLines.reduce((a, l) => a + num(l.qty) * num(l.unitCost), 0);
  $('#purTotal').textContent = money(total);
}

function renderPurchases() {
  const q = $('#purSearch').value.trim().toLowerCase();
  const fin = can('can_view_financials');
  const rows = S.data.purchases.filter(p => JSON.stringify(p).toLowerCase().includes(q)).slice().reverse();
  $('#purTable').innerHTML = `<table>
    <thead><tr><th>التاريخ</th><th>المورد</th><th>الأصناف</th><th>الإجمالي</th><th>المدفوع</th><th>المتبقي</th><th>بواسطة</th></tr></thead>
    <tbody>${rows.map(p => `<tr>
      <td>${fmtDate(p.DateTime)}</td><td><b>${esc(p.SupplierName)}</b></td>
      <td>${p.ItemsBought.map(l => `<span class="tag">${esc(l.ItemName)} × ${num(l.qty)} @ ${fin ? money(l.unitCost) : '—'}</span>`).join('')}</td>
      <td>${fin ? money(p.TotalCost) : '—'}</td><td>${fin ? money(p.PaidAmount) : '—'}</td>
      <td>${fin ? `<span class="amt-out">${money(num(p.TotalCost) - num(p.PaidAmount))}</span>` : '—'}</td>
      <td>${esc(p.RecordedBy)}</td></tr>`).join('') || emptyRow(7)}</tbody></table>`;
}

/* ---------- Suppliers (الموردين) ---------- */
function supplierStats(name) {
  const k = String(name).toLowerCase();
  const purch = S.data.purchases.filter(p => String(p.SupplierName).toLowerCase() === k);
  const pays = S.data.expenses.filter(e => e.SupplierName && String(e.SupplierName).toLowerCase() === k);
  const total = purch.reduce((a, p) => a + num(p.TotalCost), 0);
  const paid = purch.reduce((a, p) => a + num(p.PaidAmount), 0);
  const paidOut = pays.reduce((a, e) => a + num(e.Amount), 0);
  return { purch, pays, total, paid: paid + paidOut, owed: total - paid - paidOut };
}

function renderSuppliers() {
  const q = $('#supSearch').value.trim().toLowerCase();
  const fin = can('can_view_financials');
  const rows = S.data.suppliers.filter(s => JSON.stringify(s).toLowerCase().includes(q));
  $('#supTable').innerHTML = `<table>
    <thead><tr><th>المورد</th><th>الهاتف</th><th>عدد التوريدات</th><th>إجمالي التوريد</th><th>المدفوع</th><th>المستحق</th><th></th></tr></thead>
    <tbody>${rows.map(s => {
      const st = supplierStats(s.Name);
      return `<tr>
        <td><b>${esc(s.Name)}</b></td><td>${esc(s.Phone)}</td><td>${st.purch.length}</td>
        <td>${fin ? money(st.total) : '—'}</td><td>${fin ? money(st.paid) : '—'}</td>
        <td>${fin ? `<span class="${st.owed > 0 ? 'amt-out' : 'amt-in'}">${money(st.owed)}</span>` : '—'}</td>
        <td class="actions"><button class="btn ghost sm" data-sup="${esc(s.Name)}">تفاصيل</button></td></tr>`;
    }).join('') || emptyRow(7)}</tbody></table>`;
}

function renderSupplierDetail() {
  const card = $('#supDetailCard');
  if (!S.supplierSel || !S.data) { card.classList.add('hidden'); return; }
  card.classList.remove('hidden');
  const fin = can('can_view_financials');
  const st = supplierStats(S.supplierSel);
  $('#supDetailTitle').textContent = `تفاصيل المورد · ${S.supplierSel}`;
  const lines = [];
  st.purch.forEach(p => p.ItemsBought.forEach(l => lines.push({ date: p.DateTime, item: l.ItemName, qty: l.qty, unitCost: l.unitCost, total: l.lineTotal, id: p.PurchaseID })));
  lines.sort((a, b) => new Date(b.date) - new Date(a.date));
  $('#supDetail').innerHTML = `
    <div class="form-grid" style="margin-bottom:14px">
      <div class="total-pill">إجمالي التوريد <b>${fin ? money(st.total) : '—'}</b></div>
      <div class="total-pill">المستحق <b>${fin ? money(st.owed) : '—'}</b></div>
    </div>
    <table><thead><tr><th>التاريخ</th><th>الصنف</th><th>الكمية</th><th>سعر الوحدة</th><th>الإجمالي</th><th>رقم التوريد</th></tr></thead>
    <tbody>${lines.map(l => `<tr>
      <td>${fmtDate(l.date)}</td><td><b>${esc(l.item)}</b></td><td>${l.qty}</td>
      <td>${fin ? money(l.unitCost) : '—'}</td><td>${fin ? money(l.total) : '—'}</td><td>${esc(l.id)}</td></tr>`).join('') || emptyRow(6)}</tbody></table>`;
}

/* ---------- Expenses (المصاريف) ---------- */
function renderExpenses() {
  const fin = can('can_view_financials'), del = can('can_record_expenses');
  const rows = S.data.expenses.slice().reverse();
  const total = S.data.expenses.reduce((a, e) => a + num(e.Amount), 0);
  $('#expTotal').textContent = fin ? money(total) : '—';
  $('#expTable').innerHTML = `<table>
    <thead><tr><th>التاريخ</th><th>البند</th><th>الوصف</th><th>المورد</th><th>المبلغ</th><th>بواسطة</th><th></th></tr></thead>
    <tbody>${rows.map(e => `<tr>
      <td>${fmtDate(e.DateTime)}</td><td><span class="tag">${esc(catLabel(e.Category))}</span></td>
      <td>${esc(e.Description)}</td><td>${esc(e.SupplierName)}</td>
      <td>${fin ? `<span class="amt-out">${money(e.Amount)}</span>` : '—'}</td>
      <td>${esc(e.RecordedBy)}</td>
      <td class="actions">${del ? `<button class="btn danger sm" data-delexp="${esc(e.ExpenseID)}">حذف</button>` : ''}</td></tr>`).join('') || emptyRow(7)}</tbody></table>`;
}

/* ---------- Returns (المرتجعات) ---------- */
function renderReturns() {
  const fin = can('can_view_financials'), review = can('can_approve_returns');
  $$('[data-rf]').forEach(b => b.classList.toggle('active', b.dataset.rf === S.retFilter));
  const rows = S.data.returns.filter(r => S.retFilter === 'all' || r.Status === S.retFilter).slice().reverse();
  $('#retTable').innerHTML = `<table>
    <thead><tr><th>التاريخ</th><th>الفاتورة</th><th>العميل</th><th>الأصناف</th><th>المبلغ</th><th>الحالة</th><th>طلب بواسطة</th><th></th></tr></thead>
    <tbody>${rows.map(r => `<tr>
      <td>${fmtDate(r.DateTime)}</td><td><b>${esc(r.InvoiceID)}</b></td><td>${esc(r.CustomerName)}</td>
      <td>${r.ItemsReturned.map(l => `<span class="tag">${esc(l.ItemName)} × ${num(l.qty)}</span>`).join('')}
        ${r.Reason ? `<br><small class="muted">${esc(r.Reason)}</small>` : ''}</td>
      <td>${fin ? money(r.RefundAmount) : '—'}</td>
      <td><span class="status ${r.Status}">${RET_STATUS[r.Status] || r.Status}</span></td>
      <td>${esc(r.RequestedBy)}${r.ReviewedBy ? `<br><small class="muted">بواسطة ${esc(r.ReviewedBy)}</small>` : ''}</td>
      <td class="actions">${review && r.Status === 'Pending'
        ? `<button class="btn sm" data-rv="${esc(r.ReturnID)}" data-dec="Approve">موافقة</button>
           <button class="btn danger sm" data-rv="${esc(r.ReturnID)}" data-dec="Reject">رفض</button>` : ''}</td></tr>`).join('') || emptyRow(8)}</tbody></table>`;
}

function openReturnModal(invoiceId) {
  const s = S.data.sales.find(x => x.InvoiceID === invoiceId);
  if (!s) return;
  S.returnInvoice = invoiceId;
  const f = $('#retForm');
  f.reset();
  $('#retTitle').textContent = `طلب مرتجع · ${invoiceId}`;
  const rows = (s.ItemsSold || []).map(l => {
    const left = Math.max(0, num(l.qty) - returnedQty(invoiceId, l.ItemID));
    return `<tr><td><b>${esc(l.ItemName)}</b></td><td>${left}</td>
      <td><input type="number" min="0" max="${left}" value="0" class="mini" data-ret="${esc(l.ItemID)}" ${left ? '' : 'disabled'}></td></tr>`;
  }).join('');
  $('#retItems').innerHTML = `<table><thead><tr><th>الصنف</th><th>المتاح للإرجاع</th><th>الكمية</th></tr></thead><tbody>${rows}</tbody></table>`;
  $('#returnModal').classList.remove('hidden');
}

/* ---------- Statement (كشف الحساب) ---------- */
function buildLedger() {
  const rows = [];
  S.data.sales.forEach(s => rows.push({
    date: new Date(s.DateTime), type: 'sale', desc: `${s.InvoiceID} · ${s.CustomerName || 'عميل نقدي'}`,
    inAmt: num(s.TotalAmount), outAmt: 0
  }));
  S.data.purchases.forEach(p => {
    if (num(p.PaidAmount) > 0) rows.push({
      date: new Date(p.DateTime), type: 'supply', desc: `${p.SupplierName} · ${p.PurchaseID}`,
      inAmt: 0, outAmt: num(p.PaidAmount)
    });
  });
  S.data.expenses.forEach(e => rows.push({
    date: new Date(e.DateTime), type: e.Category === 'SupplierPayment' ? 'supplier' : 'expense',
    desc: `${catLabel(e.Category)}${e.Description ? ' · ' + e.Description : ''}${e.SupplierName ? ' · ' + e.SupplierName : ''}`,
    inAmt: 0, outAmt: num(e.Amount)
  }));
  S.data.returns.filter(r => r.Status === 'Approved').forEach(r => rows.push({
    date: new Date(r.ReviewedAt || r.DateTime), type: 'refund', desc: `${r.InvoiceID} · ${r.CustomerName || ''}`,
    inAmt: 0, outAmt: num(r.RefundAmount)
  }));
  rows.sort((a, b) => a.date - b.date);
  let bal = 0;
  rows.forEach(r => { bal += r.inAmt - r.outAmt; r.balance = bal; });
  return rows;
}

function ledgerFiltered() {
  const all = buildLedger();
  const from = $('#ledFrom').value ? new Date($('#ledFrom').value + 'T00:00:00') : null;
  const to = $('#ledTo').value ? new Date($('#ledTo').value + 'T23:59:59') : null;
  const type = $('#ledType').value;
  const rows = all.filter(r => (!from || r.date >= from) && (!to || r.date <= to) && (type === 'all' || r.type === type));
  return { all, rows };
}

function renderLedger() {
  if (!S.data) return;
  if (!can('can_view_financials')) {
    $('#ledTable').innerHTML = '<p class="muted">لا تملك صلاحية الإجماليات</p>';
    return;
  }
  const { all, rows } = ledgerFiltered();
  const inT = rows.reduce((a, r) => a + r.inAmt, 0), outT = rows.reduce((a, r) => a + r.outAmt, 0);
  $('#ledIn').textContent = money(inT);
  $('#ledOut').textContent = money(outT);
  $('#ledBal').textContent = money(all.length ? all[all.length - 1].balance : 0);
  $('#ledTable').innerHTML = `<table>
    <thead><tr><th>التاريخ</th><th>النوع</th><th>البيان</th><th>وارد</th><th>صادر</th><th>الرصيد</th></tr></thead>
    <tbody>${rows.map(r => `<tr>
      <td>${fmtDay(r.date)}</td><td><span class="tag">${LEDGER_TYPES[r.type]}</span></td><td>${esc(r.desc)}</td>
      <td>${r.inAmt ? `<span class="amt-in">${money(r.inAmt)}</span>` : '—'}</td>
      <td>${r.outAmt ? `<span class="amt-out">${money(r.outAmt)}</span>` : '—'}</td>
      <td><span class="amt-bal">${money(r.balance)}</span></td></tr>`).join('') || emptyRow(6)}</tbody></table>`;
}

/* ---------- Admin ---------- */
function renderAdmin() {
  if (!S.data.users) return;
  $('#usersTable').innerHTML = `<table>
    <thead><tr><th>المستخدم</th><th>الاسم</th><th>الدور</th><th>الصلاحيات</th><th></th></tr></thead>
    <tbody>${S.data.users.map(u => {
      const list = u.role === 'Admin' ? ['كل الصلاحيات'] : u.permissions.split(',').filter(Boolean);
      return `<tr>
        <td><b>${esc(u.username)}</b></td><td>${esc(u.fullName)}</td>
        <td><span class="badge ${u.role === 'Admin' ? 'gold' : ''}">${esc(u.role)}</span></td>
        <td>${list.map(x => `<span class="tag">${esc(PERMS.find(p => p[0] === x)?.[1] || x)}</span>`).join('')}</td>
        <td class="actions">
          <button class="btn ghost sm" data-edituser="${esc(u.username)}">تعديل</button>
          <button class="btn danger sm" data-deluser="${esc(u.username)}">حذف</button>
        </td></tr>`;
    }).join('')}</tbody></table>`;
}

/* ---------- Excel export (one file per page) ---------- */
function rowsFor(key) {
  const fin = can('can_view_financials');
  const m = v => fin ? num(v) : '';
  switch (key) {
    case 'mirror':
      return S.mirror === 'inventory'
        ? S.data.inventory.map(i => ({ 'ID': i.ItemID, 'التصنيف': CATS[i.Category] || i.Category, 'الصنف': i.ItemName, 'العيار': i['Karat/Purity'], 'الوزن': i.Weight_g, 'الكمية': i.Quantity, 'السعر': i.UnitPrice }))
        : S.data.sales.map(s => ({ 'الفاتورة': s.InvoiceID, 'التاريخ': fmtDate(s.DateTime), 'البائع': s.SalespersonName, 'العميل': s.CustomerName, 'الإجمالي': m(s.TotalAmount) }));
    case 'inventory':
      return S.data.inventory.map(i => ({ 'ID': i.ItemID, 'التصنيف': CATS[i.Category] || i.Category, 'الصنف': i.ItemName, 'العيار': i['Karat/Purity'], 'الوزن': i.Weight_g, 'الكمية': i.Quantity, 'السعر': i.UnitPrice }));
    case 'invoices':
      return S.data.sales.map(s => ({ 'الفاتورة': s.InvoiceID, 'التاريخ': fmtDate(s.DateTime), 'البائع': s.SalespersonName, 'العميل': s.CustomerName, 'الهاتف': s.CustomerPhone, 'الإجمالي': m(s.TotalAmount), 'الدفع': s.PaymentMethod, 'ملاحظات': s.Notes }));
    case 'purchases':
      return S.data.purchases.map(p => ({ 'التاريخ': fmtDate(p.DateTime), 'المورد': p.SupplierName, 'الأصناف': p.ItemsBought.map(l => `${l.ItemName} x${l.qty} @${l.unitCost}`).join(' | '), 'الإجمالي': m(p.TotalCost), 'المدفوع': m(p.PaidAmount), 'المتبقي': fin ? num(p.TotalCost) - num(p.PaidAmount) : '', 'بواسطة': p.RecordedBy }));
    case 'suppliers':
      return S.data.suppliers.map(s => { const st = supplierStats(s.Name); return { 'المورد': s.Name, 'الهاتف': s.Phone, 'عدد التوريدات': st.purch.length, 'إجمالي التوريد': fin ? st.total : '', 'المدفوع': fin ? st.paid : '', 'المستحق': fin ? st.owed : '' }; });
    case 'supplier': {
      if (!S.supplierSel) return [];
      const st = supplierStats(S.supplierSel);
      const out = [];
      st.purch.forEach(p => p.ItemsBought.forEach(l => out.push({ 'التاريخ': fmtDate(p.DateTime), 'الصنف': l.ItemName, 'الكمية': l.qty, 'سعر الوحدة': fin ? l.unitCost : '', 'الإجمالي': fin ? l.lineTotal : '', 'رقم التوريد': p.PurchaseID })));
      return out;
    }
    case 'expenses':
      return S.data.expenses.map(e => ({ 'التاريخ': fmtDate(e.DateTime), 'البند': catLabel(e.Category), 'الوصف': e.Description, 'المورد': e.SupplierName, 'المبلغ': m(e.Amount), 'بواسطة': e.RecordedBy }));
    case 'returns':
      return S.data.returns.map(r => ({ 'التاريخ': fmtDate(r.DateTime), 'الفاتورة': r.InvoiceID, 'العميل': r.CustomerName, 'الأصناف': r.ItemsReturned.map(l => `${l.ItemName} x${l.qty}`).join(' | '), 'المبلغ': m(r.RefundAmount), 'الحالة': RET_STATUS[r.Status] || r.Status, 'طلب بواسطة': r.RequestedBy, 'راجع بواسطة': r.ReviewedBy }));
    case 'ledger':
      return ledgerFiltered().rows.map(r => ({ 'التاريخ': fmtDay(r.date), 'النوع': LEDGER_TYPES[r.type], 'البيان': r.desc, 'وارد': r.inAmt, 'صادر': r.outAmt, 'الرصيد': r.balance }));
    default: return [];
  }
}

function exportPage(key) {
  if (!window.XLSX) return toast('مكتبة الإكسيل مش متحملة · Excel library not loaded', false);
  const rows = rowsFor(key);
  if (!rows.length) return toast('لا توجد بيانات للتصدير · Nothing to export', false);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), key.slice(0, 31));
  XLSX.writeFile(wb, `Maha-${key}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/* ---------- Inventory actions ---------- */
function openItemModal(item) {
  const f = $('#itemForm');
  f.reset();
  $('#itemTitle').textContent = item ? 'تعديل صنف' : 'صنف جديد';
  f.ItemID.value = item?.ItemID || '';
  f.Category.value = item?.Category || 'Rings';
  f.ItemName.value = item?.ItemName || '';
  f.Karat.value = item?.['Karat/Purity'] || '18K';
  f.Weight_g.value = item?.Weight_g ?? '';
  f.Quantity.value = item?.Quantity ?? 1;
  f.UnitPrice.value = item?.UnitPrice ?? '';
  $('#itemModal').classList.remove('hidden');
}

async function deleteItem(id) {
  if (!confirm('حذف هذا الصنف؟ · Delete this item?')) return;
  await run(async () => {
    await api('deleteItem', { itemId: id });
    toast('تم الحذف · Deleted');
    await sync();
  });
}

/* ---------- POS actions ---------- */
function addToCart(id) {
  const item = S.data.inventory.find(i => i.ItemID === id);
  if (!item) return;
  const max = item.Quantity + (S.origQty[id] || 0);
  const line = S.cart.find(l => l.ItemID === id);
  if (line) {
    if (line.qty >= max) return toast('الكمية غير متاحة · Out of stock', false);
    line.qty++;
  } else {
    S.cart.push({ ItemID: id, ItemName: item.ItemName, unitPrice: item.UnitPrice, max, qty: 1, discount: 0 });
  }
  renderCart();
}

function resetPOS() {
  S.cart = [];
  S.editId = null;
  S.origQty = {};
  ['custName', 'custPhone', 'custNotes'].forEach(id => $('#' + id).value = '');
  $('#payMethod').value = 'Cash';
  $('#editBanner').classList.add('hidden');
  renderPOS();
}

function editInvoice(id) {
  const s = S.data.sales.find(x => x.InvoiceID === id);
  if (!s) return;
  S.cart = [];
  S.origQty = {};
  (s.ItemsSold || []).forEach(l => {
    const inv = S.data.inventory.find(i => i.ItemID === l.ItemID);
    const orig = num(l.qty);
    S.origQty[l.ItemID] = orig;
    S.cart.push({
      ItemID: l.ItemID,
      ItemName: l.ItemName,
      unitPrice: inv ? inv.UnitPrice : num(l.unitPrice),
      max: (inv ? inv.Quantity : 0) + orig,
      qty: orig,
      discount: num(l.discount)
    });
  });
  S.editId = id;
  $('#custName').value = s.CustomerName || '';
  $('#custPhone').value = s.CustomerPhone || '';
  $('#payMethod').value = s.PaymentMethod || 'Cash';
  $('#custNotes').value = s.Notes || '';
  $('#editBanner').textContent = `وضع التعديل · Editing invoice ${id}`;
  $('#editBanner').classList.remove('hidden');
  showPage('pos');
  renderPOS();
}

async function deleteInvoice(id) {
  if (!confirm('حذف الفاتورة واسترجاع المخزون؟ · Delete invoice and restore stock?')) return;
  await run(async () => {
    await api('deleteSale', { invoiceId: id });
    toast('تم الحذف واسترجاع المخزون · Deleted & stock restored');
    await sync();
  });
}

function printSaved(id) {
  const s = S.data.sales.find(x => x.InvoiceID === id);
  if (!s) return;
  printReceipt({
    InvoiceID: s.InvoiceID, date: s.DateTime, salesperson: s.SalespersonName,
    customerName: s.CustomerName, customerPhone: s.CustomerPhone, paymentMethod: s.PaymentMethod,
    notes: s.Notes, total: s.TotalAmount,
    items: s.ItemsSold.map(l => ({ ItemName: l.ItemName, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, lineTotal: l.lineTotal }))
  });
}

function printReceipt(r) {
  const rows = r.items.map(i => `<tr><td>${esc(i.ItemName)}</td><td>${i.qty}</td><td>${money(i.unitPrice)}</td><td>${money(i.lineTotal)}</td></tr>`).join('');
  const disc = r.items.reduce((a, i) => a + num(i.discount), 0);
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(r.InvoiceID)}</title>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;700&family=Playfair+Display:wght@700&display=swap" rel="stylesheet">
<style>
  body{font-family:Cairo,sans-serif;color:#2D060C;margin:0;padding:24px;background:#fff}
  .r{max-width:440px;margin:auto;padding:26px;border:3px double #D4AF37;border-radius:14px;background:linear-gradient(160deg,#fffdf6,#f5ebcf)}
  .logo{width:78px;display:block;margin:0 auto 6px}
  h1{font-family:'Playfair Display',serif;color:#4A0E17;text-align:center;margin:0;letter-spacing:3px}
  .sub{text-align:center;color:#7a5414;font-size:12px;margin-bottom:14px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}
  th{background:#4A0E17;color:#F8EDC4;padding:6px}
  td{padding:6px;border-bottom:1px solid #e5d3a0;text-align:center}
  .meta{font-size:13px;line-height:1.9}
  .tot{font-size:18px;font-weight:700;color:#4A0E17;text-align:end;margin-top:12px;border-top:2px solid #D4AF37;padding-top:8px}
  .foot{text-align:center;font-size:11px;color:#7a5414;margin-top:16px}
  @media print{body{padding:0}}
</style></head><body><div class="r">
  <img class="logo" src="${window.MAHA_LOGO}" alt="">
  <h1>MAHA DIAMOND</h1>
  <div class="sub">Luxury Jewelry · مجوهرات فاخرة</div>
  <div class="meta">رقم الفاتورة: <b>${esc(r.InvoiceID)}</b><br>
    التاريخ: ${new Date(r.date).toLocaleString('ar-EG')}<br>
    البائع: ${esc(r.salesperson)}<br>
    العميل: ${esc(r.customerName || '-')} ${esc(r.customerPhone || '')}<br>
    الدفع: ${esc(r.paymentMethod || '-')}</div>
  <table><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>${rows}</tbody></table>
  ${disc ? `<div class="meta" style="text-align:end">الخصم: ${money(disc)}</div>` : ''}
  <div class="tot">الإجمالي · Total: ${money(r.total)}</div>
  ${r.notes ? `<div class="meta">ملاحظات: ${esc(r.notes)}</div>` : ''}
  <div class="foot">شكراً لاختياركم Maha Diamond ✦</div>
</div>
<script>window.onload=function(){setTimeout(function(){window.print()},500)};<\/script>
</body></html>`;
  const w = window.open('', '_blank');
  if (!w) return toast('فعّل النوافذ المنبثقة للطباعة · Allow pop-ups', false);
  w.document.open();
  w.document.write(html);
  w.document.close();
}

/* ---------- Users ---------- */
function openUserModal(u) {
  const f = $('#userForm');
  f.reset();
  f.username.value = u?.username || '';
  f.username.readOnly = !!u;
  f.fullName.value = u?.fullName || '';
  f.role.value = u?.role || 'Staff';
  f.password.required = !u;
  f.password.placeholder = u ? 'اتركه فارغاً للإبقاء' : '';
  const have = u ? u.permissions.split(',') : ['can_sell'];
  $('#permBoxes').innerHTML = PERMS.map(([k, l]) =>
    `<label class="perm"><input type="checkbox" name="perm" value="${k}" ${have.includes(k) ? 'checked' : ''}> ${l}</label>`).join('');
  $('#userTitle').textContent = u ? 'تعديل مستخدم' : 'مستخدم جديد';
  $('#userModal').classList.remove('hidden');
}

async function deleteUser(username) {
  if (!confirm(`حذف المستخدم ${username}؟ · Delete user?`)) return;
  await run(async () => {
    await api('deleteUser', { username });
    toast('تم الحذف · Deleted');
    await sync();
  });
}

/* ---------- Login ---------- */
async function handleLogin(e) {
  e.preventDefault();
  const f = e.target;
  const username = f.username.value.trim();
  const password = f.password.value;
  const btn = f.querySelector('button');
  btn.disabled = true;
  $('#loginError').textContent = '';
  try {
    const { user } = await api('login', { username, password });
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ username, password }));
    S.user = user;
    enterApp();
    await sync();
    startSync();
  } catch (err) {
    $('#loginError').textContent = err.message;
  } finally {
    btn.disabled = false;
  }
}

/* ---------- Init ---------- */
document.addEventListener('DOMContentLoaded', async () => {
  // Icons
  $$('[data-ico]').forEach(el => { el.innerHTML = ico(el.dataset.ico); });

  // Populate selects
  $('#itemForm [name=Category]').innerHTML = Object.entries(CATS).map(([k, v]) => `<option value="${k}">${v} · ${k}</option>`).join('');
  $('#itemForm [name=Karat]').innerHTML = KARATS.map(k => `<option>${k}</option>`).join('');
  $('#payMethod').innerHTML = PAYMENTS.map(p => `<option>${p}</option>`).join('');
  $('#expCat').innerHTML = Object.entries(EXP_CATS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');

  // Navigation (sidebar + bottom bar share data-page)
  $$('[data-page]').forEach(b => b.addEventListener('click', () => showPage(b.dataset.page)));
  $('#moreBtn').addEventListener('click', () => $('.app').classList.toggle('menu-open'));
  $('#menuBtn').addEventListener('click', () => $('.app').classList.toggle('menu-open'));
  $('#navOverlay').addEventListener('click', () => $('.app').classList.remove('menu-open'));
  $$('[data-mirror]').forEach(b => b.addEventListener('click', () => { S.mirror = b.dataset.mirror; renderMirror(); }));
  $$('[data-close]').forEach(b => b.addEventListener('click', () => $('#' + b.dataset.close).classList.add('hidden')));
  $('#logoutBtn').addEventListener('click', logout);
  $('#loginForm').addEventListener('submit', handleLogin);

  // Excel export buttons
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-export]');
    if (b) exportPage(b.dataset.export);
  });

  // Search & filter inputs
  const reRender = () => { renderMirror(); renderPOS(); renderInvoices(); renderInventory(); renderPurchases(); renderSuppliers(); };
  ['#mirrorSearch', '#posSearch', '#invoiceSearch', '#invSearch', '#purSearch', '#supSearch'].forEach(sel =>
    $(sel).addEventListener('input', reRender));
  ['#ledFrom', '#ledTo', '#ledType'].forEach(sel => $(sel).addEventListener('change', renderLedger));
  $$('[data-rf]').forEach(b => b.addEventListener('click', () => { S.retFilter = b.dataset.rf; renderReturns(); }));

  // Inventory
  $('#addItemBtn').addEventListener('click', () => openItemModal(null));
  $('#catChips').addEventListener('click', e => {
    const b = e.target.closest('[data-cat]');
    if (b) { S.cat = b.dataset.cat; renderCategories(); renderInventory(); }
  });
  $('#invTable').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.edit) openItemModal(S.data.inventory.find(i => i.ItemID === b.dataset.edit));
    if (b.dataset.del) deleteItem(b.dataset.del);
  });
  $('#itemForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const item = {
      ItemID: f.ItemID.value, Category: f.Category.value, ItemName: f.ItemName.value, Karat: f.Karat.value,
      Weight_g: f.Weight_g.value, Quantity: f.Quantity.value, UnitPrice: f.UnitPrice.value
    };
    await run(async () => {
      await api('saveItem', { item });
      toast('تم الحفظ · Saved');
      $('#itemModal').classList.add('hidden');
      await sync();
    });
  });

  // POS
  $('#posResults').addEventListener('click', e => {
    const b = e.target.closest('[data-add]');
    if (b) addToCart(b.dataset.add);
  });
  $('#cartBody').addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.qty !== undefined) {
      const l = S.cart[+t.dataset.qty];
      l.qty = Math.min(Math.max(1, Math.floor(num(t.value))), l.max);
    }
    if (t.dataset.disc !== undefined) S.cart[+t.dataset.disc].discount = Math.max(0, num(t.value));
    renderCart();
  });
  $('#cartBody').addEventListener('click', e => {
    const b = e.target.closest('[data-rm]');
    if (b) { S.cart.splice(+b.dataset.rm, 1); renderCart(); }
  });
  $('#cancelEditBtn').addEventListener('click', resetPOS);
  $('#checkoutBtn').addEventListener('click', async () => {
    if (!S.cart.length) return toast('السلة فارغة · Cart is empty', false);
    const payload = {
      items: S.cart.map(l => ({ ItemID: l.ItemID, qty: l.qty, discount: l.discount })),
      customerName: $('#custName').value.trim(),
      customerPhone: $('#custPhone').value.trim(),
      paymentMethod: $('#payMethod').value,
      notes: $('#custNotes').value.trim()
    };
    const receiptItems = S.cart.map(l => ({ ItemName: l.ItemName, qty: l.qty, unitPrice: l.unitPrice, discount: l.discount, lineTotal: lineTotal(l) }));
    const btn = $('#checkoutBtn');
    btn.disabled = true;
    await run(async () => {
      const res = S.editId
        ? await api('updateSale', { invoice: { invoiceId: S.editId, ...payload } })
        : await api('createSale', { invoice: payload });
      toast(`تم · Done: ${res.InvoiceID}`);
      printReceipt({
        ...payload, items: receiptItems, InvoiceID: res.InvoiceID, total: res.TotalAmount,
        salesperson: S.user.fullName, date: new Date()
      });
      resetPOS();
      await sync();
    });
    btn.disabled = false;
  });

  // Invoices
  $('#invoiceTable').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.print) printSaved(b.dataset.print);
    if (b.dataset.return) openReturnModal(b.dataset.return);
    if (b.dataset.editinv) editInvoice(b.dataset.editinv);
    if (b.dataset.delinv) deleteInvoice(b.dataset.delinv);
  });
  $('#retForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const items = $$('[data-ret]', f).map(i => ({ ItemID: i.dataset.ret, qty: num(i.value) })).filter(x => x.qty > 0);
    await run(async () => {
      const res = await api('createReturn', { request: { invoiceId: S.returnInvoice, items, reason: f.reason.value.trim() } });
      toast(`تم إرسال طلب المرتجع · ${money(res.RefundAmount)}`);
      $('#returnModal').classList.add('hidden');
      await sync();
    });
  });

  // Returns review (admin)
  $('#retTable').addEventListener('click', async e => {
    const b = e.target.closest('[data-rv]'); if (!b) return;
    const decision = b.dataset.dec;
    if (!confirm(decision === 'Approve' ? 'الموافقة على المرتجع وإرجاع الكميات للمخزون؟' : 'رفض طلب المرتجع؟')) return;
    await run(async () => {
      await api('reviewReturn', { returnId: b.dataset.rv, decision });
      toast(decision === 'Approve' ? 'تمت الموافقة وتم تحديث المخزون' : 'تم الرفض');
      await sync();
    });
  });

  // Purchases (التوريد)
  $('#purAdd').addEventListener('click', () => { S.purLines.push({ ItemID: '', qty: 1, unitCost: 0 }); renderPurLines(); });
  const onPurInput = e => {
    const t = e.target, i = +t.dataset.pl;
    if (Number.isNaN(i) || !S.purLines[i]) return;
    const f = t.dataset.f;
    S.purLines[i][f] = f === 'ItemID' ? t.value : num(t.value);
    updatePurTotal();
  };
  $('#purLines').addEventListener('input', onPurInput);
  $('#purLines').addEventListener('change', onPurInput);
  $('#purLines').addEventListener('click', e => {
    const b = e.target.closest('[data-plrm]');
    if (!b) return;
    S.purLines.splice(+b.dataset.plrm, 1);
    if (!S.purLines.length) S.purLines.push({ ItemID: '', qty: 1, unitCost: 0 });
    renderPurLines();
  });
  $('#purSave').addEventListener('click', async () => {
    const supplierName = $('#purSupplier').value.trim();
    const items = S.purLines.filter(l => l.ItemID).map(l => ({ ItemID: l.ItemID, qty: num(l.qty), unitCost: num(l.unitCost) }));
    if (!supplierName) return toast('اكتب اسم المورد · Enter supplier name', false);
    if (!items.length) return toast('أضف صنف واحد على الأقل · Add at least one item', false);
    await run(async () => {
      const res = await api('createPurchase', { purchase: { supplierName, items, paidAmount: num($('#purPaid').value), notes: $('#purNotes').value.trim() } });
      toast(`تم تسجيل التوريد · ${res.PurchaseID}`);
      S.purLines = [{ ItemID: '', qty: 1, unitCost: 0 }];
      $('#purSupplier').value = '';
      $('#purPaid').value = '';
      $('#purNotes').value = '';
      renderPurLines();
      await sync();
    });
  });

  // Suppliers
  $('#supSave').addEventListener('click', async () => {
    const name = $('#supName').value.trim();
    if (!name) return toast('اكتب اسم المورد · Enter name', false);
    await run(async () => {
      await api('saveSupplier', { supplier: { name, phone: $('#supPhone').value.trim(), notes: $('#supNotes').value.trim() } });
      toast('تم حفظ المورد · Supplier saved');
      ['#supName', '#supPhone', '#supNotes'].forEach(s => $(s).value = '');
      await sync();
    });
  });
  $('#supTable').addEventListener('click', e => {
    const b = e.target.closest('[data-sup]'); if (!b) return;
    S.supplierSel = b.dataset.sup;
    renderSupplierDetail();
    $('#supDetailCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // Expenses
  $('#expSave').addEventListener('click', async () => {
    const category = $('#expCat').value;
    const amount = num($('#expAmount').value);
    if (amount <= 0) return toast('اكتب المبلغ · Enter amount', false);
    await run(async () => {
      await api('createExpense', { expense: {
        category, amount, description: $('#expDesc').value.trim(), supplierName: $('#expSupplier').value.trim()
      } });
      toast('تم تسجيل المصروف · Expense saved');
      ['#expAmount', '#expDesc', '#expSupplier'].forEach(s => $(s).value = '');
      await sync();
    });
  });
  $('#expTable').addEventListener('click', async e => {
    const b = e.target.closest('[data-delexp]'); if (!b) return;
    if (!confirm('حذف هذا المصروف؟ · Delete expense?')) return;
    await run(async () => {
      await api('deleteExpense', { expenseId: b.dataset.delexp });
      toast('تم الحذف · Deleted');
      await sync();
    });
  });

  // Admin
  $('#addUserBtn').addEventListener('click', () => openUserModal(null));
  $('#usersTable').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.edituser) openUserModal(S.data.users.find(u => u.username === b.dataset.edituser));
    if (b.dataset.deluser) deleteUser(b.dataset.deluser);
  });
  $('#userForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = e.target;
    const user = {
      username: f.username.value.trim(),
      password: f.password.value,
      fullName: f.fullName.value.trim(),
      role: f.role.value,
      permissions: $$('input[name=perm]:checked', f).map(c => c.value)
    };
    await run(async () => {
      await api('saveUser', { user });
      toast('تم حفظ المستخدم · User saved');
      $('#userModal').classList.add('hidden');
      await sync();
    });
  });

  // Auto-sync when the user returns to the tab/app
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && S.user) sync();
  });

  // 3D tilt on cards (not on the login card, and not on touch screens)
  document.addEventListener('mousemove', e => {
    const el = e.target.closest('.tilt');
    if (!el || window.matchMedia('(hover: none)').matches) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty('--ry', (x * 10) + 'deg');
    el.style.setProperty('--rx', (-y * 10) + 'deg');
  });
  document.addEventListener('mouseout', e => {
    const el = e.target.closest && e.target.closest('.tilt');
    if (el && !el.contains(e.relatedTarget)) {
      el.style.setProperty('--rx', '0deg');
      el.style.setProperty('--ry', '0deg');
    }
  });

  // Restore session
  const saved = sessionStorage.getItem(SESSION_KEY);
  if (saved) {
    try {
      const { user } = await api('login', JSON.parse(saved));
      S.user = user;
      enterApp();
      await sync();
      startSync();
    } catch (err) {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }
});
