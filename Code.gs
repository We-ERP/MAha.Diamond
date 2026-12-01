/*** Maha Diamond — Backend (Google Apps Script) ***/
const SCHEMA = {
  Users: ['Username', 'Password', 'FullName', 'Role', 'Permissions'],
  Inventory: ['ItemID', 'Category', 'ItemName', 'Karat/Purity', 'Weight_g', 'Quantity', 'UnitPrice', 'LastUpdated'],
  Sales: ['InvoiceID', 'DateTime', 'SalespersonName', 'CustomerName', 'CustomerPhone', 'ItemsSold', 'TotalAmount', 'PaymentMethod', 'Notes']
};
const ALL_PERMS = ['can_sell', 'can_edit_stock', 'can_view_financials', 'can_edit_invoices', 'can_delete_invoices', 'can_manage_users'];
const LOW_STOCK_LIMIT = 2;

/* ---------- Setup (شغّلها مرة واحدة من المحرر) ---------- */
function setup() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SCHEMA).forEach(name => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, SCHEMA[name].length).setValues([SCHEMA[name]]).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  const users = ss.getSheetByName('Users');
  users.getRange('B:B').setNumberFormat('@');
  if (users.getLastRow() === 1) users.appendRow(['admin', 'admin123', 'Administrator', 'Admin', '']);
  ss.getSheetByName('Sales').getRange('E:E').setNumberFormat('@');
}

/* ---------- Web entry points ---------- */
function doGet(e) { return handle_(e && e.parameter ? e.parameter : {}); }

function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents || '{}'); }
  catch (err) { return json_({ ok: false, error: 'Bad request' }); }
  return handle_(body);
}

function handle_(req) {
  if (!req.action) return json_({ ok: true, status: 'Maha Diamond API running' });
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const handler = ACTIONS[req.action];
    if (!handler) throw new Error('Unknown action');
    const user = authenticate_(req.username, req.password);
    return json_({ ok: true, data: handler(user, req) });
  } catch (err) {
    return json_({ ok: false, error: err.message || String(err) });
  } finally {
    try { lock.releaseLock(); } catch (_) {}
  }
}

const ACTIONS = {
  login: u => ({ user: pub_(u) }),
  getData: u => getData_(u),
  saveItem: (u, r) => { need_(u, 'can_edit_stock'); return saveItem_(r.item); },
  deleteItem: (u, r) => { need_(u, 'can_edit_stock'); return deleteItem_(r.itemId); },
  createSale: (u, r) => { need_(u, 'can_sell'); return createSale_(u, r.invoice); },
  updateSale: (u, r) => { need_(u, 'can_edit_invoices'); return updateSale_(r.invoice); },
  deleteSale: (u, r) => { need_(u, 'can_delete_invoices'); return deleteSale_(r.invoiceId); },
  saveUser: (u, r) => { need_(u, 'can_manage_users'); return saveUser_(r.user); },
  deleteUser: (u, r) => { need_(u, 'can_manage_users'); return deleteUser_(u, r.username); }
};

/* ---------- Helpers ---------- */
const ss_ = () => SpreadsheetApp.getActiveSpreadsheet();
const json_ = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
const sumLines_ = lines => lines.reduce((a, l) => a + l.lineTotal, 0);
const toArr_ = (headers, obj) => headers.map(h => (obj[h] === undefined || obj[h] === null) ? '' : obj[h]);

function table_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('Missing sheet: ' + name + '. Run setup() first.');
  const values = sh.getDataRange().getValues();
  const headers = values.shift();
  const rows = values
    .map((r, i) => { const o = { _row: i + 2 }; headers.forEach((h, j) => o[h] = r[j]); return o; })
    .filter(o => String(o[headers[0]]).trim() !== '');
  return { sheet: sh, headers, rows };
}

function writeRow_(t, row, obj) {
  t.sheet.getRange(row, 1, 1, t.headers.length).setValues([toArr_(t.headers, obj)]);
}

function parseItems_(s) {
  try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; }
  catch (e) { return []; }
}

/* ---------- Auth & permissions ---------- */
function authenticate_(username, password) {
  const key = String(username || '').trim().toLowerCase();
  const u = table_('Users').rows.find(r => String(r.Username).trim().toLowerCase() === key);
  if (!u || String(u.Password) !== String(password == null ? '' : password)) {
    throw new Error('Invalid username or password');
  }
  return u;
}
const perms_ = u => u.Role === 'Admin' ? ALL_PERMS : String(u.Permissions || '').split(',').map(s => s.trim()).filter(Boolean);
const can_ = (u, p) => u.Role === 'Admin' || perms_(u).includes(p);
const need_ = (u, p) => { if (!can_(u, p)) throw new Error('Permission denied'); };
const pub_ = u => ({ username: String(u.Username), fullName: String(u.FullName), role: u.Role, permissions: perms_(u) });

/* ---------- Read ---------- */
function getData_(u) {
  const inventory = table_('Inventory').rows.map(r => ({
    ...r,
    Quantity: Number(r.Quantity) || 0,
    UnitPrice: Number(r.UnitPrice) || 0,
    Weight_g: Number(r.Weight_g) || 0
  }));
  let sales = table_('Sales').rows.map(r => ({
    ...r,
    ItemsSold: parseItems_(r.ItemsSold),
    TotalAmount: Number(r.TotalAmount) || 0
  }));
  if (!can_(u, 'can_view_financials')) sales = sales.map(s => ({ ...s, TotalAmount: null }));
  const out = { user: pub_(u), inventory, sales, lowStockLimit: LOW_STOCK_LIMIT };
  if (can_(u, 'can_manage_users')) {
    out.users = table_('Users').rows.map(r => ({
      username: String(r.Username), fullName: String(r.FullName), role: r.Role, permissions: String(r.Permissions || '')
    }));
  }
  return out;
}

/* ---------- Inventory ---------- */
function saveItem_(it) {
  const name = String(it.ItemName || '').trim();
  if (!name) throw new Error('Item name is required');
  const t = table_('Inventory');
  const existing = it.ItemID ? t.rows.find(r => r.ItemID === it.ItemID) : null;
  const id = existing ? existing.ItemID : 'ITM-' + Utilities.getUuid().slice(0, 6).toUpperCase();
  const obj = {
    ItemID: id,
    Category: it.Category || '',
    ItemName: name,
    'Karat/Purity': it.Karat || '',
    Weight_g: Number(it.Weight_g) || 0,
    Quantity: Math.max(0, Math.floor(Number(it.Quantity) || 0)),
    UnitPrice: Math.max(0, Number(it.UnitPrice) || 0),
    LastUpdated: new Date()
  };
  if (existing) writeRow_(t, existing._row, obj);
  else t.sheet.appendRow(toArr_(t.headers, obj));
  return { ItemID: id };
}

function deleteItem_(id) {
  const t = table_('Inventory');
  const r = t.rows.find(x => x.ItemID === id);
  if (!r) throw new Error('Item not found');
  t.sheet.deleteRow(r._row);
  return { deleted: id };
}

/* Stock engine: deltas = units to DEDUCT (negative = restore). Validates everything before writing. */
function applyStock_(t, deltas) {
  const qtyCol = t.headers.indexOf('Quantity') + 1;
  const luCol = t.headers.indexOf('LastUpdated') + 1;
  const plan = Object.keys(deltas).filter(id => deltas[id] !== 0).map(id => {
    const r = t.rows.find(x => x.ItemID === id);
    if (!r) {
      if (deltas[id] > 0) throw new Error('Item not found: ' + id);
      return null;
    }
    const next = Number(r.Quantity) - deltas[id];
    if (next < 0) throw new Error('Insufficient stock for "' + r.ItemName + '" (available: ' + r.Quantity + ')');
    return { row: r._row, next };
  }).filter(Boolean);
  plan.forEach(p => {
    t.sheet.getRange(p.row, qtyCol).setValue(p.next);
    t.sheet.getRange(p.row, luCol).setValue(new Date());
  });
}

const deltaMap_ = (lines, sign) => {
  const m = {};
  lines.forEach(l => { m[l.ItemID] = (m[l.ItemID] || 0) + sign * l.qty; });
  return m;
};
const mergeDelta_ = (a, b) => {
  const m = { ...a };
  Object.keys(b).forEach(k => { m[k] = (m[k] || 0) + b[k]; });
  return m;
};

/* Builds invoice lines with prices read from the Inventory sheet (never trusted from the client). */
function buildLines_(items, t) {
  if (!Array.isArray(items) || !items.length) throw new Error('Cart is empty');
  return items.map(it => {
    const inv = t.rows.find(r => r.ItemID === it.ItemID);
    if (!inv) throw new Error('Item not found: ' + it.ItemID);
    const qty = Math.floor(Number(it.qty) || 0);
    if (qty <= 0) throw new Error('Invalid quantity for ' + inv.ItemName);
    const price = Number(inv.UnitPrice) || 0;
    const discount = Math.min(Math.max(0, Number(it.discount) || 0), qty * price);
    return { ItemID: inv.ItemID, ItemName: inv.ItemName, qty, unitPrice: price, discount, lineTotal: qty * price - discount };
  });
}

/* ---------- Sales ---------- */
function createSale_(u, inv) {
  const inventory = table_('Inventory');
  const lines = buildLines_(inv.items, inventory);
  applyStock_(inventory, deltaMap_(lines, 1));
  const total = sumLines_(lines);
  const id = 'INV-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd') + '-' + Utilities.getUuid().slice(0, 4).toUpperCase();
  const t = table_('Sales');
  t.sheet.appendRow(toArr_(t.headers, {
    InvoiceID: id,
    DateTime: new Date(),
    SalespersonName: u.FullName,
    CustomerName: inv.customerName || '',
    CustomerPhone: String(inv.customerPhone || ''),
    ItemsSold: JSON.stringify(lines),
    TotalAmount: total,
    PaymentMethod: inv.paymentMethod || 'Cash',
    Notes: inv.notes || ''
  }));
  return { InvoiceID: id, TotalAmount: total };
}

function updateSale_(inv) {
  const sales = table_('Sales');
  const row = sales.rows.find(r => r.InvoiceID === inv.invoiceId);
  if (!row) throw new Error('Invoice not found');
  const inventory = table_('Inventory');
  const oldLines = parseItems_(row.ItemsSold);
  const newLines = buildLines_(inv.items, inventory);
  applyStock_(inventory, mergeDelta_(deltaMap_(oldLines, -1), deltaMap_(newLines, 1)));
  const total = sumLines_(newLines);
  writeRow_(sales, row._row, {
    ...row,
    CustomerName: inv.customerName || '',
    CustomerPhone: String(inv.customerPhone || ''),
    ItemsSold: JSON.stringify(newLines),
    TotalAmount: total,
    PaymentMethod: inv.paymentMethod || 'Cash',
    Notes: inv.notes || ''
  });
  return { InvoiceID: row.InvoiceID, TotalAmount: total };
}

function deleteSale_(invoiceId) {
  const sales = table_('Sales');
  const row = sales.rows.find(r => r.InvoiceID === invoiceId);
  if (!row) throw new Error('Invoice not found');
  applyStock_(table_('Inventory'), deltaMap_(parseItems_(row.ItemsSold), -1));
  sales.sheet.deleteRow(row._row);
  return { deleted: invoiceId };
}

/* ---------- Users ---------- */
function saveUser_(x) {
  const username = String(x.username || '').trim();
  if (!username) throw new Error('Username is required');
  const t = table_('Users');
  const existing = t.rows.find(r => String(r.Username).trim().toLowerCase() === username.toLowerCase());
  const password = x.password ? String(x.password) : (existing ? String(existing.Password) : '');
  if (!password) throw new Error('Password is required');
  const obj = {
    Username: username,
    Password: password,
    FullName: String(x.fullName || ''),
    Role: x.role === 'Admin' ? 'Admin' : 'Staff',
    Permissions: (x.permissions || []).filter(p => ALL_PERMS.includes(p)).join(',')
  };
  if (existing) writeRow_(t, existing._row, obj);
  else t.sheet.appendRow(toArr_(t.headers, obj));
  return { username };
}

function deleteUser_(actor, username) {
  if (String(username).toLowerCase() === String(actor.Username).toLowerCase()) {
    throw new Error('You cannot delete your own account');
  }
  const t = table_('Users');
  const r = t.rows.find(x => String(x.Username).toLowerCase() === String(username).toLowerCase());
  if (!r) throw new Error('User not found');
  t.sheet.deleteRow(r._row);
  return { deleted: username };
}
