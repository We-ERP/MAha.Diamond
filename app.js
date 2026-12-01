/* Maha Diamond — front-end logic (live auto-sync, desktop + mobile) */
const CFG = window.MAHA_CONFIG;
const SESSION_KEY = 'maha_session';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const CATS = { Rings: 'خواتم', Necklaces: 'سلاسل', Bracelets: 'أساور', Earrings: 'حلقان', Sets: 'أطقم', Diamonds: 'ألماس' };
const KARATS = ['18K', '21K', '24K', 'Diamond'];
const PAYMENTS = ['Cash', 'Card', 'Bank Transfer', 'InstaPay', 'Installments'];
const PERMS = [
  ['can_sell', 'إنشاء الفواتير · Sell'],
  ['can_edit_stock', 'تعديل المخزون · Edit stock'],
  ['can_view_financials', 'الإجماليات المالية · Financials'],
  ['can_edit_invoices', 'تعديل الفواتير · Edit invoices'],
  ['can_delete_invoices', 'حذف الفواتير · Delete invoices'],
  ['can_manage_users', 'إدارة المستخدمين · Manage users']
];

const S = { user: null, data: null, cart: [], editId: null, origQty: {}, mirror: 'inventory', cat: 'all', timer: null, syncing: false };

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const num = v => Number(v) || 0;
const money = v => (v === null || v === undefined) ? '—' : `${num(v).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${CFG.CURRENCY}`;
const can = p => !!S.user && (S.user.role === 'Admin' || S.user.permissions.includes(p));
const fmtDate = d => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
const emptyRow = n => `<tr><td colspan="${n}" class="empty">لا توجد بيانات · No data</td></tr>`;
const lineTotal = l => Math.max(0, l.qty * l.unitPrice - Math.min(l.discount, l.qty * l.unitPrice));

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

/* Automatic sync: runs on a timer, when the tab regains focus, and after every change. */
async function sync(silent = true) {
  if (S.syncing) return;
  S.syncing = true;
  const dot = $('#syncStatus');
  dot.className = 'sync-dot busy';
  try {
    S.data = await api('getData');
    dot.className = 'sync-dot ok';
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
  $$('[data-perm]').forEach(b => b.classList.toggle('hidden', !can(b.dataset.perm)));
  showPage('dashboard');
}

function showPage(p) {
  $$('.page').forEach(s => s.classList.toggle('hidden', s.id !== 'page-' + p));
  $$('.nav-btn').forEach(b => b.classList.toggle('active', b.dataset.page === p));
  $('.app').classList.remove('menu-open');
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
  renderAdmin();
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

function renderInventory() {
  const q = $('#invSearch').value.trim().toLowerCase();
  const rows = S.data.inventory.filter(i => (S.cat === 'all' || i.Category === S.cat) && JSON.stringify(i).toLowerCase().includes(q));
  const edit = can('can_edit_stock');
  $('#addItemBtn').classList.toggle('hidden', !edit);
  $('#invTable').innerHTML = `<table>
    <thead><tr><th>ID</th><th>التصنيف</th><th>الصنف</th><th>العيار</th><th>الوزن</th><th>الكمية</th><th>السعر</th>${edit ? '<th></th>' : ''}</tr></thead>
    <tbody>${rows.map(i => `<tr class="${i.Quantity <= S.data.lowStockLimit ? 'low' : ''}">
      <td>${esc(i.ItemID)}</td><td>${esc(CATS[i.Category] || i.Category)}</td><td><b>${esc(i.ItemName)}</b></td>
      <td>${esc(i['Karat/Purity'])}</td><td>${num(i.Weight_g)} g</td>
      <td><span class="qty ${i.Quantity <= S.data.lowStockLimit ? 'warn' : ''}">${i.Quantity}</span></td>
      <td>${money(i.UnitPrice)}</td>
      ${edit ? `<td class="actions"><button class="btn ghost sm" data-edit="${esc(i.ItemID)}">تعديل</button>
        <button class="btn danger sm" data-del="${esc(i.ItemID)}">حذف</button></td>` : ''}</tr>`).join('') || emptyRow(edit ? 8 : 7)}</tbody></table>`;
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

function renderInvoices() {
  const q = $('#invoiceSearch').value.trim().toLowerCase();
  const fin = can('can_view_financials'), edit = can('can_edit_invoices'), del = can('can_delete_invoices');
  const rows = S.data.sales.filter(s => JSON.stringify(s).toLowerCase().includes(q)).slice().reverse();
  $('#invoiceTable').innerHTML = `<table>
    <thead><tr><th>الفاتورة</th><th>التاريخ</th><th>البائع</th><th>العميل</th><th>الإجمالي</th><th>الدفع</th><th></th></tr></thead>
    <tbody>${rows.map(s => `<tr>
      <td><b>${esc(s.InvoiceID)}</b></td><td>${fmtDate(s.DateTime)}</td><td>${esc(s.SalespersonName)}</td>
      <td>${esc(s.CustomerName)}<br><small class="muted">${esc(s.CustomerPhone)}</small></td>
      <td>${fin ? money(s.TotalAmount) : '—'}</td><td>${esc(s.PaymentMethod)}</td>
      <td class="actions">
        <button class="btn ghost sm" data-print="${esc(s.InvoiceID)}">🖨️</button>
        ${edit ? `<button class="btn sm" data-editinv="${esc(s.InvoiceID)}">✎</button>` : ''}
        ${del ? `<button class="btn danger sm" data-delinv="${esc(s.InvoiceID)}">🗑</button>` : ''}
      </td></tr>`).join('') || emptyRow(7)}</tbody></table>`;
}

function renderAdmin() {
  if (!S.data.users) return;
  $('#usersTable').innerHTML = `<table>
    <thead><tr><th>المستخدم</th><th>الاسم</th><th>الدور</th><th>الصلاحيات</th><th></th></tr></thead>
    <tbody>${S.data.users.map(u => {
      const list = u.role === 'Admin' ? ['كل الصلاحيات · All'] : u.permissions.split(',').filter(Boolean);
      return `<tr>
        <td><b>${esc(u.username)}</b></td><td>${esc(u.fullName)}</td>
        <td><span class="badge ${u.role === 'Admin' ? 'gold' : ''}">${esc(u.role)}</span></td>
        <td>${list.map(x => `<span class="tag">${esc(x)}</span>`).join('')}</td>
        <td class="actions">
          <button class="btn ghost sm" data-edituser="${esc(u.username)}">تعديل</button>
          <button class="btn danger sm" data-deluser="${esc(u.username)}">حذف</button>
        </td></tr>`;
    }).join('')}</tbody></table>`;
}

/* ---------- Inventory actions ---------- */
function openItemModal(item) {
  const f = $('#itemForm');
  f.reset();
  $('#itemTitle').textContent = item ? 'تعديل صنف · Edit item' : 'صنف جديد · New item';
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
  .sub{text-align:center;color:#8a6d1d;font-size:12px;margin-bottom:14px}
  table{width:100%;border-collapse:collapse;font-size:13px;margin-top:10px}
  th{background:#4A0E17;color:#F3E5AB;padding:6px}
  td{padding:6px;border-bottom:1px solid #e5d3a0;text-align:center}
  .meta{font-size:13px;line-height:1.9}
  .tot{font-size:18px;font-weight:700;color:#4A0E17;text-align:end;margin-top:12px;border-top:2px solid #D4AF37;padding-top:8px}
  .foot{text-align:center;font-size:11px;color:#8a6d1d;margin-top:16px}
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
  f.password.placeholder = u ? 'اتركه فارغاً للإبقاء · leave blank to keep' : '';
  const have = u ? u.permissions.split(',') : ['can_sell'];
  $('#permBoxes').innerHTML = PERMS.map(([k, l]) =>
    `<label class="perm"><input type="checkbox" name="perm" value="${k}" ${have.includes(k) ? 'checked' : ''}> ${l}</label>`).join('');
  $('#userTitle').textContent = u ? 'تعديل مستخدم · Edit user' : 'مستخدم جديد · New user';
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
  // Populate selects
  $('#itemForm [name=Category]').innerHTML = Object.entries(CATS).map(([k, v]) => `<option value="${k}">${v} · ${k}</option>`).join('');
  $('#itemForm [name=Karat]').innerHTML = KARATS.map(k => `<option>${k}</option>`).join('');
  $('#payMethod').innerHTML = PAYMENTS.map(p => `<option>${p}</option>`).join('');

  // Navigation
  $$('.nav-btn').forEach(b => b.addEventListener('click', () => showPage(b.dataset.page)));
  $$('[data-mirror]').forEach(b => b.addEventListener('click', () => { S.mirror = b.dataset.mirror; renderMirror(); }));
  $$('[data-close]').forEach(b => b.addEventListener('click', () => $('#' + b.dataset.close).classList.add('hidden')));
  $('#menuBtn').addEventListener('click', () => $('.app').classList.toggle('menu-open'));
  $('#navOverlay').addEventListener('click', () => $('.app').classList.remove('menu-open'));
  $('#logoutBtn').addEventListener('click', logout);
  $('#loginForm').addEventListener('submit', handleLogin);

  // Search inputs
  ['#mirrorSearch', '#posSearch', '#invoiceSearch', '#invSearch'].forEach(sel => $(sel).addEventListener('input', () => {
    renderMirror(); renderPOS(); renderInvoices(); renderInventory();
  }));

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
    if (b.dataset.editinv) editInvoice(b.dataset.editinv);
    if (b.dataset.delinv) deleteInvoice(b.dataset.delinv);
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

  // 3D tilt on dashboard/POS cards only (login card stays fixed)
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
