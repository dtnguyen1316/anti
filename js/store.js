import { createSeedData, FABRIC_TYPES } from './seed.js';
import { FirebaseBridge, DEFAULT_FIREBASE_URL } from './firebase.js';
import { clone, stableStringify, num, uid, todayISO } from './utils.js';

const STORAGE_KEY = 'kbh_pro_state_v1';
const AUDIT_KEY = 'kbh_pro_audit_v1';
const HELD_CARTS_KEY = 'kbh_pro_held_carts_v1';
const BACKUP_META_KEY = 'kbh_pro_backup_meta_v1';

const AUDIT_COLS = ['products', 'customers', 'history', 'categories', 'customerGroups', 'expenses'];
const COL_LABELS = {
  products: 'sản phẩm',
  customers: 'khách hàng',
  history: 'phiếu/đơn',
  categories: 'danh mục',
  customerGroups: 'nhóm khách',
  expenses: 'khoản thu/chi'
};

function ensureFixedFabrics(state) {
  const list = state.products || (state.products = []);
  for (const t of FABRIC_TYPES) {
    if (!list.some((p) => String(p.id) === t.id)) {
      list.push({
        id: t.id,
        code: t.code,
        name: t.name,
        category: 'VẢI TỒN',
        importPrice: t.importPrice,
        sellPrice: t.sellPrice,
        stock: 0,
        minStock: 10,
        fabricStock: true,
        fabricTypeId: t.kind,
        fabricTypeName: t.name
      });
    }
  }
  if (!state.categories.includes('VẢI TỒN')) state.categories.push('VẢI TỒN');
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.history)) {
        const defaults = createSeedData();
        const merged = {
          ...defaults,
          ...parsed,
          settings: { ...defaults.settings, ...(parsed.settings || {}) },
          taxConfig: { ...defaults.taxConfig, ...(parsed.taxConfig || {}) }
        };
        ensureFixedFabrics(merged);
        return merged;
      }
    }
  } catch (err) {
    console.warn('Could not load saved state, falling back to seed:', err);
  }
  const seed = createSeedData();
  ensureFixedFabrics(seed);
  return seed;
}

function loadAuditLog() {
  try {
    const raw = JSON.parse(localStorage.getItem(AUDIT_KEY) || '[]');
    return Array.isArray(raw) ? raw.slice(-40) : [];
  } catch {
    return [];
  }
}

function loadHeldCarts() {
  try {
    const raw = JSON.parse(localStorage.getItem(HELD_CARTS_KEY) || '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

const keyOf = (x) => (x && typeof x === 'object' ? String(x.id ?? '') : String(x));

function snapshotAudit(st) {
  const out = {};
  for (const c of AUDIT_COLS) out[c] = clone(st[c] || []);
  return out;
}

function diffAudit(before, after) {
  const changes = [];
  for (const c of AUDIT_COLS) {
    const a = before[c] || [];
    const b = after[c] || [];
    const am = new Map();
    const bm = new Map();
    a.forEach((x, i) => am.set(keyOf(x), { x, i }));
    b.forEach((x, i) => bm.set(keyOf(x), { x, i }));
    for (const k of new Set([...am.keys(), ...bm.keys()])) {
      const av = am.get(k);
      const bv = bm.get(k);
      if (stableStringify(av?.x) === stableStringify(bv?.x)) continue;
      changes.push({
        collection: c,
        key: k,
        before: av ? av.x : null,
        after: bv ? bv.x : null,
        beforeIndex: av ? av.i : -1
      });
    }
  }
  return changes;
}

function describeChanges(changes) {
  const n = { add: 0, edit: 0, del: 0 };
  for (const c of changes) {
    if (c.before == null) n.add++;
    else if (c.after == null) n.del++;
    else n.edit++;
  }
  const parts = [];
  if (n.add) parts.push(`thêm ${n.add}`);
  if (n.edit) parts.push(`sửa ${n.edit}`);
  if (n.del) parts.push(`xóa ${n.del}`);
  const cols = [...new Set(changes.map((c) => COL_LABELS[c.collection]).filter(Boolean))];
  return `${parts.join(', ') || 'Cập nhật'} ${cols.join(', ')}`;
}

class AppStore {
  constructor() {
    this.state = loadInitialState();
    this.auditLog = loadAuditLog();
    this.heldCarts = loadHeldCarts();
    this.baseline = snapshotAudit(this.state);
    this.listeners = new Set();
    this.cloudReady = false;
    this.fbStatus = 'connecting';
    this.fbDetail = 'Đang kết nối Firebase...';
    this.firebase = new FirebaseBridge(DEFAULT_FIREBASE_URL);
    this.firebase.onStatus = (st, detail) => {
      this.fbStatus = st;
      this.fbDetail = detail || '';
      this.emit('status');
    };
    this.firebase.onRemoteData = (raw) => {
      this.applyRemoteData(raw);
    };
  }

  applyRemoteData(raw) {
    const parsed = this.firebase.parseKhoHang(raw, this.state.settings);
    this.state = {
      ...this.state,
      ...parsed
    };
    ensureFixedFabrics(this.state);
    this.firebase.snapshotBase(this.state);
    this.baseline = snapshotAudit(this.state);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {}
    this.emit('remote');
  }

  async initCloudSync() {
    try {
      const raw = await this.firebase.fetchKhoHang();
      this.applyRemoteData(raw);
      this.cloudReady = true;
      this.firebase.startRealtime();
      this.emit('cloud-ready');
      return { ok: true };
    } catch (err) {
      console.warn('Firebase init fallback to local cache:', err);
      this.firebase.setStatus('offline', 'Không kết nối được Firebase (dùng bản lưu tạm)');
      return { ok: false, error: err.message };
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(reason = 'update') {
    for (const fn of this.listeners) {
      try {
        fn(this.state, reason);
      } catch (err) {
        console.error(err);
      }
    }
  }

  persist({ recordAudit = true, reason = 'update', syncRemote = true } = {}) {
    if (recordAudit) {
      const after = snapshotAudit(this.state);
      const changes = diffAudit(this.baseline, after);
      if (changes.length) {
        this.auditLog.push({
          id: uid('log'),
          time: Date.now(),
          label: describeChanges(changes),
          changes: changes.length <= 250 ? changes : null,
          undoable: changes.length <= 250,
          undone: false
        });
        this.auditLog = this.auditLog.slice(-40);
        try {
          localStorage.setItem(AUDIT_KEY, JSON.stringify(this.auditLog));
        } catch {}
      }
      this.baseline = after;
    } else {
      this.baseline = snapshotAudit(this.state);
    }

    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch (err) {
      console.error('Failed to save to localStorage', err);
    }
    this.emit(reason);

    if (syncRemote && this.cloudReady) {
      return this.firebase.saveState(this.state);
    }
    return Promise.resolve({ ok: true, localOnly: true });
  }

  undoLog(logId) {
    const entry = this.auditLog.find((x) => x.id === logId);
    if (!entry || entry.undone || !entry.undoable || !Array.isArray(entry.changes)) {
      return { ok: false, msg: 'Thao tác này không thể hoàn tác.' };
    }
    const cur = snapshotAudit(this.state);
    for (const ch of entry.changes) {
      const arr = cur[ch.collection] || [];
      const found = arr.find((x) => keyOf(x) === ch.key);
      const matches = ch.after == null ? !found : Boolean(found) && stableStringify(found) === stableStringify(ch.after);
      if (!matches) {
        return { ok: false, msg: 'Dữ liệu đã thay đổi sau thao tác này, không thể hoàn tác tự động.' };
      }
    }
    for (const ch of entry.changes) {
      const arr = cur[ch.collection] || [];
      const idx = arr.findIndex((x) => keyOf(x) === ch.key);
      if (idx >= 0) arr.splice(idx, 1);
      if (ch.before != null) {
        arr.splice(Math.max(0, Math.min(ch.beforeIndex, arr.length)), 0, clone(ch.before));
      }
      cur[ch.collection] = arr;
    }
    for (const c of AUDIT_COLS) this.state[c] = cur[c];
    entry.undone = true;
    try {
      localStorage.setItem(AUDIT_KEY, JSON.stringify(this.auditLog));
    } catch {}
    this.persist({ recordAudit: false, reason: 'undo' });
    return { ok: true, label: entry.label };
  }

  saveHeldCarts(carts) {
    this.heldCarts = carts;
    try {
      localStorage.setItem(HELD_CARTS_KEY, JSON.stringify(carts));
    } catch {}
    this.emit('held-carts');
  }

  getBackupMeta() {
    try {
      return JSON.parse(localStorage.getItem(BACKUP_META_KEY) || '{}');
    } catch {
      return {};
    }
  }

  setBackupMeta(meta) {
    try {
      localStorage.setItem(BACKUP_META_KEY, JSON.stringify({ ...this.getBackupMeta(), ...meta }));
    } catch {}
  }

  resetDemoData() {
    this.state = createSeedData();
    ensureFixedFabrics(this.state);
    this.auditLog = [];
    this.heldCarts = [];
    try {
      localStorage.removeItem(AUDIT_KEY);
      localStorage.removeItem(HELD_CARTS_KEY);
    } catch {}
    this.persist({ recordAudit: false, reason: 'reset' });
  }

  // Domain helpers
  minStockOf(p) {
    const v = Number(p?.minStock);
    return p && p.minStock !== '' && p.minStock != null && Number.isFinite(v) ? v : 5;
  }

  generateTxId(prefix) {
    const d = new Date();
    const ymd = String(d.getFullYear()).slice(2) + todayISO(d).slice(5).replace('-', '');
    const base = `${prefix}${ymd}-`;
    const used = new Set(this.state.history.map((h) => h.id));
    let n = this.state.history.filter((h) => String(h.id || '').startsWith(base)).length + 1;
    let id;
    do {
      id = base + String(n).padStart(3, '0');
      n++;
    } while (used.has(id));
    return id;
  }

  ensureCategory(name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ');
    if (!clean) return { name: 'Khác', added: false };
    const existing = this.state.categories.find((c) => c.toLowerCase() === clean.toLowerCase());
    if (existing) return { name: existing, added: false };
    this.state.categories.push(clean);
    return { name: clean, added: true };
  }

  ensureCustomerGroup(name) {
    const clean = String(name || '').trim().replace(/\s+/g, ' ');
    if (!clean) return '';
    const existing = this.state.customerGroups.find((g) => g.toLowerCase() === clean.toLowerCase());
    if (existing) return existing;
    this.state.customerGroups.push(clean);
    return clean;
  }

  nextCustomerCode() {
    const max = this.state.customers.reduce(
      (m, c) => Math.max(m, parseInt(String(c.code || '').replace(/\D/g, ''), 10) || 0),
      0
    );
    return 'KH' + String(max + 1).padStart(3, '0');
  }

  findCustomerForOrder(o) {
    if (o.customerId) {
      const byId = this.state.customers.find((c) => String(c.id) === String(o.customerId));
      if (byId) return byId;
    }
    const nm = String(o.partner || '').trim().toLowerCase();
    if (!nm) return null;
    return this.state.customers.find((c) => String(c.name).trim().toLowerCase() === nm) || null;
  }

  calcOrderProfit(o) {
    let profit = 0;
    let estimated = false;
    for (const item of o.items || []) {
      let cost = item.cost;
      if (cost == null) {
        const p = this.state.products.find((x) => String(x.id) === String(item.id));
        cost = p ? num(p.importPrice) : 0;
        estimated = true;
      }
      profit += (num(item.price) - num(cost)) * num(item.qty);
    }
    const discount = num(o.orderDiscount);
    return { profit: profit - discount, estimated };
  }

  // Average daily sales velocity over last 30 days for smart restock forecasting
  salesVelocityMap(days = 30) {
    const since = Date.now() - days * 86400000;
    const totals = {};
    for (const o of this.state.history) {
      if (o.type !== 'EXPORT' || o.imported || o.adjust) continue;
      if (num(o.timestamp) < since) continue;
      for (const it of o.items || []) {
        const id = String(it.id);
        totals[id] = (totals[id] || 0) + num(it.qty);
      }
    }
    const map = {};
    for (const [id, total] of Object.entries(totals)) {
      map[id] = total / days;
    }
    return map;
  }

  logStockAdjustments(entries, reason, source) {
    const changed = entries.filter((e) => num(e.newStock) !== num(e.oldStock));
    if (!changed.length) return;
    this.state.history.unshift({
      id: this.generateTxId('DC'),
      timestamp: Date.now(),
      date: new Date().toLocaleString('vi-VN'),
      type: 'ADJUST',
      ...(source ? { source } : {}),
      partner: reason,
      items: changed.map((e) => ({
        id: e.id,
        code: e.code || '',
        name: e.name,
        oldStock: num(e.oldStock),
        newStock: num(e.newStock),
        qty: num(e.newStock) - num(e.oldStock)
      })),
      total: 0
    });
  }

  // Debt & order payment linking
  postDebt(customer, type, delta, note, extra = {}) {
    customer.debt = num(customer.debt) + delta;
    const log = Array.isArray(customer.debtLog) ? customer.debtLog.slice() : [];
    log.unshift({
      id: uid('dl'),
      t: Date.now(),
      type,
      amt: delta,
      bal: customer.debt,
      ...(note ? { note } : {}),
      ...extra
    });
    customer.debtLog = log.slice(0, 150);
  }

  payOrder(order, dry = false) {
    const c = order?.customerId ? this.state.customers.find((x) => String(x.id) === String(order.customerId)) : null;
    const on = Boolean(c && order.debtAdded);
    let amt = 0;
    const todo = [];
    if (on) {
      const lines = (c.debtLog || []).filter((l) => {
        const note = String(l.note);
        const matchesOrder = note === String(order.id) || note.startsWith(`${order.id} (trả hàng)`);
        return matchesOrder && (l.type === 'sale' || l.type === 'saleedit');
      });
      if (lines.length) {
        for (const l of lines) {
          if (!l.paid) {
            amt += num(l.amt);
            todo.push(l);
          }
        }
      } else {
        amt = num(order.total);
      }
      amt = Math.max(0, amt);
    }
    if (dry) return { amt, customer: c, on };
    if (on) {
      const paidLines = [];
      c.debtLog = (c.debtLog || []).map((l) => {
        if (todo.includes(l)) {
          const lid = l.id || uid('dl');
          paidLines.push(lid);
          return { ...l, id: lid, paid: true };
        }
        return l;
      });
      if (amt > 0) this.postDebt(c, 'pay', -amt, `Thanh toán ${order.id}`, { inv: order.id });
      order.paidLines = paidLines;
    }
    order.paid = true;
    order.paidAt = Date.now();
    order.paidAmt = amt;
    return { amt, customer: c, on };
  }

  unpayOrder(order) {
    const c = order?.customerId ? this.state.customers.find((x) => String(x.id) === String(order.customerId)) : null;
    const back = num(order.paidAmt);
    if (c && order.debtAdded) {
      if (back > 0) this.postDebt(c, 'pay', back, `Hủy thanh toán ${order.id}`, { inv: order.id, unpay: true, paid: true });
      c.debtLog = (c.debtLog || []).map((l) => {
        const note = String(l.note);
        const matchesOrder = note === String(order.id) || note.startsWith(`${order.id} (trả hàng)`);
        if (!matchesOrder || (l.type !== 'sale' && l.type !== 'saleedit') || !l.paid) return l;
        const copy = { ...l };
        delete copy.paid;
        return copy;
      });
    }
    delete order.paid;
    delete order.paidAt;
    delete order.paidAmt;
    delete order.paidLines;
    return { amt: back, customer: c };
  }

  getTaxConfig() {
    const tc = this.state.taxConfig || {};
    const rate = Number.isFinite(Number(tc.rate)) ? Number(tc.rate) : 4.4;
    const ids = Array.isArray(tc.ids) ? tc.ids : [];
    return { configured: Boolean(tc.configured), rate, ids, factor: 1 - rate / 100 };
  }

  netOrderRevenue(order) {
    const gross = num(order.total);
    if (num(order.tax) > 0) return gross - num(order.tax);
    const tc = this.getTaxConfig();
    const cust = this.findCustomerForOrder(order);
    if (cust && tc.ids.includes(cust.id)) return Math.round(gross * tc.factor);
    return gross;
  }
}

export const store = new AppStore();
