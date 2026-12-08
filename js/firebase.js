import { WAGE_GROUPS } from './seed.js';
import { clone, num, stableStringify } from './utils.js';

export const DEFAULT_FIREBASE_URL = 'https://quanlytienluong-7d2f4-default-rtdb.asia-southeast1.firebasedatabase.app';

const asArr = (v) => (v ? (Array.isArray(v) ? v.filter(Boolean) : Object.values(v).filter(Boolean)) : []);

function objPaymentsToArr(payments) {
  if (!payments) return [];
  if (Array.isArray(payments)) return payments.filter(Boolean);
  return Object.entries(payments)
    .filter(([, p]) => p && typeof p === 'object')
    .map(([pid, p]) => ({ ...p, id: p.id || pid }));
}

function arrPaymentsToObj(arr) {
  const out = {};
  for (const p of arr || []) {
    if (!p) continue;
    const pid = String(p.id || `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    const copy = { ...p };
    delete copy.id;
    out[pid] = copy;
  }
  return out;
}

export function firebaseLuongToState(luong) {
  const l = luong || {};
  const meta = l.meta || {};
  const customGroups = Object.entries(meta.groups || {})
    .filter(([, g]) => g && g.name)
    .map(([id, g]) => ({ id, name: g.name, icon: g.icon || '📁', custom: true }));

  const workers = Object.entries(l.workers || {})
    .filter(([, w]) => w && w.name)
    .map(([id, w]) => ({
      id,
      name: w.name,
      group: w.group || 'may',
      createdAt: num(w.createdAt),
      payments: objPaymentsToArr(w.payments)
    }));

  const employees = Object.entries(l.employees || {})
    .filter(([, e]) => e && e.name)
    .map(([id, e]) => ({
      id,
      name: e.name,
      createdAt: num(e.createdAt),
      payments: objPaymentsToArr(e.payments)
    }));

  const payHistory = Object.entries(l.history || {})
    .filter(([, h]) => h && typeof h === 'object')
    .map(([id, h]) => ({ ...h, id }))
    .sort((a, b) => num(b.time) - num(a.time));

  return {
    workerGroups: [...WAGE_GROUPS, ...customGroups],
    workers,
    employees,
    payHistory,
    wageRates: meta.wageCalculatorRates || {}
  };
}

export function stateLuongToFirebase(state, prevLuongRaw = {}) {
  const workersObj = {};
  for (const w of state.workers || []) {
    const wid = String(w.id);
    workersObj[wid] = {
      name: w.name,
      group: w.group || 'may',
      createdAt: num(w.createdAt) || Date.now(),
      payments: arrPaymentsToObj(w.payments)
    };
  }

  const employeesObj = {};
  for (const e of state.employees || []) {
    const eid = String(e.id);
    employeesObj[eid] = {
      name: e.name,
      createdAt: num(e.createdAt) || Date.now(),
      payments: arrPaymentsToObj(e.payments)
    };
  }

  const historyObj = {};
  for (const h of state.payHistory || []) {
    const hid = String(h.id);
    const copy = { ...h };
    delete copy.id;
    historyObj[hid] = copy;
  }

  const prevMeta = (prevLuongRaw && prevLuongRaw.meta) || {};
  return {
    ...prevLuongRaw,
    workers: workersObj,
    employees: employeesObj,
    history: historyObj,
    meta: {
      ...prevMeta,
      wageCalculatorRates: state.wageRates || {}
    }
  };
}

export class FirebaseBridge {
  constructor(baseUrl = DEFAULT_FIREBASE_URL) {
    this.baseUrl = String(baseUrl || DEFAULT_FIREBASE_URL).replace(/\/+$/, '');
    this.es = null;
    this.rawKhoHang = null;
    this.status = 'connecting'; // 'ok' | 'connecting' | 'offline' | 'error'
    this.onStatus = null;
    this.onRemoteData = null;
    this.saveQueue = Promise.resolve();
    this.baseMaps = {};
  }

  setStatus(st, detail = '') {
    this.status = st;
    this.onStatus?.(st, detail);
  }

  url(subPath = '') {
    const clean = subPath ? `/${subPath.replace(/^\/+/, '')}` : '';
    return `${this.baseUrl}/kho_hang${clean}.json`;
  }

  async fetchKhoHang() {
    this.setStatus('connecting', 'Đang tải dữ liệu Firebase...');
    const res = await fetch(this.url(), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) || {};
    this.rawKhoHang = data;
    this.setStatus('ok', 'Đã kết nối Firebase');
    return data;
  }

  parseKhoHang(data, currentSettings) {
    const d = data || {};
    const luongPart = firebaseLuongToState(d.luong);
    return {
      products: asArr(d.products),
      customers: asArr(d.customers),
      categories: d.categories ? asArr(d.categories) : [],
      customerGroups: d.customerGroups ? asArr(d.customerGroups).map(String) : [],
      history: asArr(d.history),
      taxConfig: d.taxConfig || { configured: false, rate: 4.4, ids: [] },
      expenses: asArr(d.expenses),
      settings: { ...(currentSettings || {}), ...(d.settings || {}) },
      ...luongPart
    };
  }

  snapshotBase(state) {
    this.baseMaps = {
      products: new Map((state.products || []).map((p) => [String(p.id), stableStringify(p)])),
      customers: new Map((state.customers || []).map((c) => [String(c.id), stableStringify(c)])),
      history: new Map((state.history || []).map((h) => [`${h.id}|${h.timestamp || ''}`, stableStringify(h)])),
      categories: stableStringify(state.categories || []),
      customerGroups: stableStringify(state.customerGroups || []),
      taxConfig: stableStringify(state.taxConfig || {}),
      expenses: stableStringify(state.expenses || []),
      settings: stableStringify(state.settings || {}),
      luong: stableStringify({
        workers: state.workers || [],
        employees: state.employees || [],
        payHistory: state.payHistory || [],
        wageRates: state.wageRates || {}
      })
    };
  }

  // Merge local changes cleanly onto latest server arrays using ETag optimistic concurrency
  async syncArrayWithMerge(subPath, localArr, keyFn, prevMap, isFront = false, applyStockDelta = false) {
    const endpoint = this.url(subPath);
    for (let attempt = 0; attempt < 3; attempt++) {
      const getRes = await fetch(endpoint, { headers: { 'X-Firebase-ETag': 'true' }, cache: 'no-store' });
      if (!getRes.ok) throw new Error(`GET ${subPath}: HTTP ${getRes.status}`);
      const etag = getRes.headers.get('ETag');
      const serverArr = asArr(await getRes.json());

      // Compute diff ops from prevMap -> localArr
      const ops = [];
      const seen = new Set();
      for (const item of localArr) {
        const k = keyFn(item);
        if (seen.has(k)) continue;
        seen.add(k);
        const curJson = stableStringify(item);
        const prevJson = prevMap.get(k);
        if (prevJson === undefined) {
          ops.push({ t: 'add', k, v: clone(item) });
        } else if (prevJson !== curJson) {
          const prevObj = JSON.parse(prevJson);
          const set = {};
          const del = [];
          let stockDelta = null;
          const fields = new Set([...Object.keys(prevObj), ...Object.keys(item)]);
          for (const f of fields) {
            if (stableStringify(prevObj[f]) === stableStringify(item[f])) continue;
            if (applyStockDelta && f === 'stock') {
              stockDelta = num(item.stock) - num(prevObj.stock);
            } else if (item[f] === undefined) {
              del.push(f);
            } else {
              set[f] = clone(item[f]);
            }
          }
          ops.push({ t: 'set', k, set, del, stockDelta, name: item.name });
        }
      }
      prevMap.forEach((_, k) => {
        if (!seen.has(k)) ops.push({ t: 'del', k });
      });

      if (!ops.length) return serverArr;

      // Apply ops onto fresh serverArr
      const idxMap = new Map();
      serverArr.forEach((x, i) => idxMap.set(keyFn(x), i));
      const removed = new Set();
      const added = [];
      const addedKeys = new Set();

      for (const op of ops) {
        if (op.t === 'del') removed.add(op.k);
        else if (op.t === 'add') {
          if (!idxMap.has(op.k) && !addedKeys.has(op.k)) {
            added.push(op.v);
            addedKeys.add(op.k);
          }
        } else {
          const idx = idxMap.get(op.k);
          if (idx === undefined) continue;
          const merged = { ...serverArr[idx], ...op.set };
          op.del.forEach((f) => delete merged[f]);
          if (op.stockDelta !== null) {
            const nextStock = Math.round((num(merged.stock) + op.stockDelta) * 100) / 100;
            if (op.stockDelta < 0 && nextStock < 0) {
              throw new Error(`Tồn kho "${op.name || merged.name}" vừa thay đổi ở máy khác (còn ${num(merged.stock)}).`);
            }
            merged.stock = nextStock;
          }
          serverArr[idx] = merged;
        }
      }

      const finalArr = (isFront ? added.concat(serverArr) : serverArr.concat(added)).filter(
        (x) => !removed.has(keyFn(x))
      );

      const putHeaders = { 'Content-Type': 'application/json' };
      if (etag) putHeaders['if-match'] = etag;
      const putRes = await fetch(endpoint, {
        method: 'PUT',
        headers: putHeaders,
        body: JSON.stringify(finalArr)
      });
      if (putRes.status === 412) continue; // ETag mismatch -> retry against fresh server data
      if (!putRes.ok) throw new Error(`PUT ${subPath}: HTTP ${putRes.status}`);
      return finalArr;
    }
    throw new Error(`Xung đột đồng bộ tại ${subPath}, vui lòng thử lại.`);
  }

  async putJSON(subPath, value) {
    const res = await fetch(this.url(subPath), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value)
    });
    if (!res.ok) throw new Error(`PUT ${subPath}: HTTP ${res.status}`);
  }

  saveState(state) {
    const prev = this.baseMaps;
    const snap = clone(state);
    this.snapshotBase(state);

    const run = async () => {
      this.setStatus('connecting', 'Đang đồng bộ lên Firebase...');
      try {
        const keyProd = (p) => String(p.id);
        const keyHist = (h) => `${h.id}|${h.timestamp || ''}`;

        if (prev.products) {
          await this.syncArrayWithMerge('products', snap.products || [], keyProd, prev.products, false, true);
        }
        if (prev.customers) {
          await this.syncArrayWithMerge('customers', snap.customers || [], keyProd, prev.customers, false, false);
        }
        if (prev.history) {
          await this.syncArrayWithMerge('history', snap.history || [], keyHist, prev.history, true, false);
        }
        if (stableStringify(snap.categories || []) !== prev.categories) {
          await this.putJSON('categories', snap.categories || []);
        }
        if (stableStringify(snap.customerGroups || []) !== prev.customerGroups) {
          await this.putJSON('customerGroups', snap.customerGroups || []);
        }
        if (stableStringify(snap.taxConfig || {}) !== prev.taxConfig) {
          await this.putJSON('taxConfig', snap.taxConfig || {});
        }
        if (stableStringify(snap.expenses || []) !== prev.expenses) {
          await this.putJSON('expenses', snap.expenses || []);
        }
        if (stableStringify(snap.settings || {}) !== prev.settings) {
          await this.putJSON('settings', snap.settings || {});
        }

        const luongSig = stableStringify({
          workers: snap.workers || [],
          employees: snap.employees || [],
          payHistory: snap.payHistory || [],
          wageRates: snap.wageRates || {}
        });
        if (luongSig !== prev.luong) {
          const fbLuong = stateLuongToFirebase(snap, this.rawKhoHang?.luong || {});
          await this.putJSON('luong', fbLuong);
          if (this.rawKhoHang) this.rawKhoHang.luong = fbLuong;
        }

        this.setStatus('ok', 'Đã đồng bộ Firebase');
        return { ok: true };
      } catch (err) {
        console.error('Firebase sync error:', err);
        this.setStatus('error', err.message || 'Lỗi đồng bộ Firebase');
        return { ok: false, error: err.message || 'Lỗi đồng bộ Firebase' };
      }
    };

    const p = this.saveQueue.then(run);
    this.saveQueue = p.catch(() => {});
    return p;
  }

  startRealtime() {
    if (this.es) {
      this.es.close();
      this.es = null;
    }
    if (typeof EventSource === 'undefined') return;
    try {
      const es = new EventSource(this.url());
      this.es = es;
      let timer = null;
      const scheduleRefresh = () => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          try {
            const data = await this.fetchKhoHang();
            this.onRemoteData?.(data);
          } catch {}
        }, 350);
      };
      es.addEventListener('put', (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.path === '/' && msg.data) {
            this.rawKhoHang = msg.data;
            this.setStatus('ok', 'Đã kết nối Firebase');
            this.onRemoteData?.(msg.data);
          } else {
            scheduleRefresh();
          }
        } catch {}
      });
      es.addEventListener('patch', () => scheduleRefresh());
      es.onerror = () => {
        if (!navigator.onLine) this.setStatus('offline', 'Mất kết nối mạng');
      };
    } catch (err) {
      console.warn('EventSource unavailable:', err);
    }
  }
}
