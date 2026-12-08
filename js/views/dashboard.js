import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, todayISO, pad2, fmtDate, compactVND, uid } from '../utils.js';
import { showToast, openModal, renderPager } from '../ui.js';
import { renderBarChart, exportBarChartPNG } from '../charts.js';
import { downloadCSV } from '../export.js';
import { FABRIC_TYPES } from '../seed.js';

let subTab = 'filter'; // 'filter' | 'compare' | 'pnl'
let mode = 'year'; // 'year' | 'month' | 'day' | 'range'
let year = new Date().getFullYear();
let month = new Date().getMonth();
let day = todayISO();
let fromDay = todayISO().slice(0, 8) + '01';
let toDay = todayISO();
let groupFilter = '';
let searchQ = '';
let detailPage = 1;
const openCusts = new Set();

function getPeriod() {
  if (mode === 'year') {
    return {
      from: new Date(year, 0, 1).getTime(),
      to: new Date(year + 1, 0, 1).getTime(),
      pFrom: new Date(year - 1, 0, 1).getTime(),
      pTo: new Date(year, 0, 1).getTime(),
      label: `năm ${year}`,
      pLabel: `năm ${year - 1}`
    };
  }
  if (mode === 'month') {
    const pm = month === 0 ? 11 : month - 1;
    const py = month === 0 ? year - 1 : year;
    return {
      from: new Date(year, month, 1).getTime(),
      to: new Date(year, month + 1, 1).getTime(),
      pFrom: new Date(py, pm, 1).getTime(),
      pTo: new Date(py, pm + 1, 1).getTime(),
      label: `tháng ${month + 1}/${year}`,
      pLabel: `tháng ${pm + 1}/${py}`
    };
  }
  if (mode === 'range') {
    const a = new Date(`${fromDay || todayISO()}T00:00:00`).getTime();
    const b = new Date(`${toDay || todayISO()}T23:59:59.999`).getTime() + 1;
    const len = Math.max(86400000, b - a);
    return {
      from: a,
      to: b,
      pFrom: a - len,
      pTo: a,
      label: `${fromDay.split('-').reverse().join('/')} → ${toDay.split('-').reverse().join('/')}`,
      pLabel: 'kỳ trước'
    };
  }
  const d = new Date(`${day || todayISO()}T00:00:00`).getTime();
  return {
    from: d,
    to: d + 86400000,
    pFrom: d - 86400000,
    pTo: d,
    label: `ngày ${(day || todayISO()).split('-').reverse().join('/')}`,
    pLabel: 'hôm qua'
  };
}

function openTaxConfigModal(onDone) {
  const tc = store.getTaxConfig();
  const selected = new Set(tc.ids);
  let q = '';

  const renderList = (el) => {
    const cs = store.state.customers
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
      .filter((c) => !q || fold(c.name).includes(fold(q)));
    el.querySelector('#tc-list').innerHTML = cs
      .map(
        (c) => `
      <label style="display:flex;align-items:center;gap:8px;padding:7px 8px;border-bottom:1px solid var(--line-soft);cursor:pointer">
        <input type="checkbox" data-tc-id="${esc(c.id)}" ${selected.has(c.id) ? 'checked' : ''}>
        <span style="flex:1">${esc(c.name)}</span>
        ${c.group ? `<span class="tag slate">${esc(c.group)}</span>` : ''}
      </label>`
      )
      .join('');
    el.querySelector('#tc-cnt').textContent = selected.size;
  };

  openModal({
    title: 'Cấu hình thuế doanh thu',
    subtitle: 'Doanh thu sau thuế = (Tổng khách chịu thuế × (1 − Thuế suất)) + Khách còn lại',
    size: 'sm',
    body: `
      <div class="stack">
        <div>
          <label class="field-label">Thuế suất (%)</label>
          <input id="tc-rate" type="number" step="0.1" min="0" max="99" class="input" value="${tc.rate}">
        </div>
        <div>
          <label class="field-label">Khách hàng chịu thuế (<span id="tc-cnt">${selected.size}</span>)</label>
          <input id="tc-q" type="search" class="input input-sm" placeholder="Tìm khách..." style="margin-bottom:6px">
          <div id="tc-list" style="max-height:220px;overflow-y:auto;border:1px solid var(--line);border-radius:10px"></div>
        </div>
      </div>
    `,
    foot: `
      <button type="button" class="btn btn-ghost" data-close>Hủy</button>
      <button type="button" class="btn btn-primary" id="tc-save">Lưu cấu hình</button>
    `,
    onMount: (el, close) => {
      renderList(el);
      el.querySelector('#tc-q').oninput = (e) => { q = e.target.value; renderList(el); };
      el.querySelector('#tc-list').onchange = (e) => {
        const id = e.target.dataset.tcId;
        if (!id) return;
        if (e.target.checked) selected.add(id);
        else selected.delete(id);
        el.querySelector('#tc-cnt').textContent = selected.size;
      };
      el.querySelector('#tc-save').onclick = () => {
        const rate = num(el.querySelector('#tc-rate').value, 4.4);
        if (rate < 0 || rate >= 100) return showToast('Thuế suất phải từ 0 đến 99%.', 'error');
        store.state.taxConfig = { configured: true, rate, ids: [...selected] };
        store.persist({ reason: 'tax-config' });
        close();
        onDone?.();
        showToast('Đã lưu cấu hình thuế.');
      };
    }
  });
}

function openAddExpenseModal(onDone) {
  openModal({
    title: 'Ghi khoản chi phí mới',
    subtitle: 'Dùng để tính Lợi nhuận ròng thực tế trong kỳ.',
    size: 'sm',
    body: `
      <form id="ex-form" class="stack-sm">
        <div><label class="field-label">Tên khoản chi *</label><input id="ex-title" class="input" required placeholder="VD: Tiền điện, băng keo, thuê mặt bằng..."></div>
        <div class="grid-2">
          <div>
            <label class="field-label">Phân loại</label>
            <select id="ex-cat" class="select">
              <option value="Vận hành">Vận hành</option>
              <option value="Vật tư">Vật tư</option>
              <option value="Vận chuyển">Vận chuyển</option>
              <option value="Khác">Khác</option>
            </select>
          </div>
          <div><label class="field-label">Số tiền (₫) *</label><input id="ex-amt" type="number" min="1" class="input" required></div>
        </div>
        <div><label class="field-label">Ngày chi</label><input id="ex-date" type="date" class="input" value="${todayISO()}"></div>
        <div><label class="field-label">Ghi chú</label><input id="ex-note" class="input" placeholder="Tùy chọn..."></div>
      </form>
    `,
    foot: `
      <button type="button" class="btn btn-ghost" data-close>Hủy</button>
      <button type="submit" form="ex-form" class="btn btn-primary">${icons.plus()} Lưu khoản chi</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#ex-form').onsubmit = (e) => {
        e.preventDefault();
        const title = el.querySelector('#ex-title').value.trim();
        const category = el.querySelector('#ex-cat').value;
        const amount = num(el.querySelector('#ex-amt').value);
        const dateStr = el.querySelector('#ex-date').value || todayISO();
        const note = el.querySelector('#ex-note').value.trim();
        if (!title || amount <= 0) return showToast('Vui lòng nhập tên và số tiền hợp lệ.', 'error');
        const ts = new Date(`${dateStr}T12:00:00`).getTime();
        store.state.expenses = store.state.expenses || [];
        store.state.expenses.unshift({ id: uid('ex'), title, category, amount, date: ts, note });
        store.persist({ reason: 'add-expense' });
        close();
        onDone?.();
        showToast('Đã ghi nhận khoản chi.');
      };
    }
  });
}

export function renderDashboard(container, { onNavigate } = {}) {
  const P = getPeriod();
  const orders = store.state.history.filter((o) => {
    if (o.type !== 'EXPORT') return false;
    if (groupFilter) {
      const c = store.findCustomerForOrder(o);
      if (groupFilter === '__none' && c?.group) return false;
      if (groupFilter !== '__none' && c?.group !== groupFilter) return false;
    }
    return true;
  });

  // Period KPIs & breakdown
  let grossRev = 0;
  let netRev = 0;
  let grossProfit = 0;
  let totalQty = 0;
  let prevNetRev = 0;
  const custAgg = new Map();
  const topProd = new Map();
  const matrixMap = new Map();
  const yearsSet = new Set([new Date().getFullYear(), year]);

  for (const o of orders) {
    const ts = num(o.timestamp);
    const y = new Date(ts).getFullYear();
    if (!Number.isNaN(y)) yearsSet.add(y);
    const net = store.netOrderRevenue(o);
    const gross = num(o.total);
    const cust = store.findCustomerForOrder(o);
    const cKey = cust ? cust.id : `n:${fold(o.partner || 'khách lẻ')}`;
    const cName = cust ? cust.name : o.partner || 'Khách lẻ';

    // Yearly matrix aggregation
    const mEntry = matrixMap.get(cKey) || { key: cKey, name: cName, byYear: {}, all: 0 };
    mEntry.byYear[y] = (mEntry.byYear[y] || 0) + net;
    mEntry.all += net;
    matrixMap.set(cKey, mEntry);

    if (ts >= P.pFrom && ts < P.pTo) prevNetRev += net;
    if (ts >= P.from && ts < P.to) {
      grossRev += gross;
      netRev += net;
      grossProfit += store.calcOrderProfit(o).profit;
      const oQty = num(o.totalQty) || (o.items || []).reduce((s, i) => s + num(i.qty), 0);
      totalQty += oQty;

      const ce = custAgg.get(cKey) || { key: cKey, name: cName, count: 0, qty: 0, net: 0, gross: 0, profit: 0, orders: [] };
      ce.count++;
      ce.qty += oQty;
      ce.net += net;
      ce.gross += gross;
      ce.profit += store.calcOrderProfit(o).profit;
      ce.orders.push(o);
      custAgg.set(cKey, ce);

      if (!o.adjust && !o.imported) {
        for (const it of o.items || []) {
          const pe = topProd.get(it.name) || { name: it.name, qty: 0, rev: 0 };
          pe.qty += num(it.qty);
          pe.rev += num(it.qty) * num(it.price);
          topProd.set(it.name, pe);
        }
      }
    }
  }

  // Inventory & Fabric value
  let stockSell = 0;
  let stockCost = 0;
  let fabSell = 0;
  for (const p of store.state.products) {
    const st = num(p.stock);
    stockSell += st * num(p.sellPrice);
    stockCost += st * num(p.importPrice);
    if (p.fabricStock || FABRIC_TYPES.some((t) => t.id === p.id)) fabSell += st * num(p.sellPrice);
  }
  const totalDebt = store.state.customers.reduce((s, c) => s + Math.max(0, num(c.debt)), 0);
  const debtCustCount = store.state.customers.filter((c) => num(c.debt) > 0).length;

  // Smart Operational Alerts
  const lowProducts = store.state.products.filter((p) => num(p.stock) <= store.minStockOf(p));
  const outProducts = store.state.products.filter((p) => num(p.stock) <= 0);
  const idleCustomers = store.state.customers.filter((c) => {
    const lastOrder = orders.filter((o) => store.findCustomerForOrder(o)?.id === c.id).reduce((m, o) => Math.max(m, num(o.timestamp)), 0);
    return lastOrder > 0 && Date.now() - lastOrder > 30 * 86400000;
  });

  // Chart buckets
  const buckets = [];
  const bucketLabels = [];
  let highlightIdx = -1;
  if (mode === 'year') {
    for (let m = 0; m < 12; m++) {
      bucketLabels.push(`T${m + 1}`);
      const a = new Date(year, m, 1).getTime();
      const b = new Date(year, m + 1, 1).getTime();
      buckets.push(orders.filter((o) => num(o.timestamp) >= a && num(o.timestamp) < b).reduce((s, o) => s + store.netOrderRevenue(o), 0));
    }
  } else {
    const startD = mode === 'range' ? new Date(P.from) : new Date(year, month, 1);
    const endD = mode === 'range' ? new Date(P.to) : new Date(year, month + 1, 1);
    const days = Math.min(62, Math.max(1, Math.round((endD - startD) / 86400000)));
    for (let i = 0; i < days; i++) {
      const d = new Date(startD.getTime() + i * 86400000);
      const iso = `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
      if (mode === 'day' && iso === day) highlightIdx = i;
      bucketLabels.push(mode === 'range' ? `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}` : String(d.getDate()));
      const a = d.getTime();
      const b = a + 86400000;
      buckets.push(orders.filter((o) => num(o.timestamp) >= a && num(o.timestamp) < b).reduce((s, o) => s + store.netOrderRevenue(o), 0));
    }
  }

  // Filtered customer list
  const q = fold(searchQ);
  const custRows = [...custAgg.values()]
    .sort((a, b) => b.net - a.net)
    .filter((r) => !q || fold(r.name).includes(q));

  const totalPages = Math.max(1, Math.ceil(custRows.length / 10));
  detailPage = Math.min(Math.max(1, detailPage), totalPages);
  const detailSlice = custRows.slice((detailPage - 1) * 10, detailPage * 10);

  const deltaPct = prevNetRev > 0 ? ((netRev - prevNetRev) / prevNetRev) * 100 : null;
  const topProds = [...topProd.values()].sort((a, b) => b.rev - a.rev).slice(0, 5);
  const maxProdRev = topProds[0]?.rev || 1;

  // P&L calculations for period
  const periodWages = (store.state.workers || []).reduce(
    (sum, w) =>
      sum +
      (w.payments || [])
        .filter((p) => num(p.createdAt) >= P.from && num(p.createdAt) < P.to)
        .reduce((s, p) => s + num(p.amount), 0),
    0
  );
  const periodExpenses = (store.state.expenses || []).filter((e) => num(e.date) >= P.from && num(e.date) < P.to);
  const totalExpenses = periodExpenses.reduce((s, e) => s + num(e.amount), 0);
  const netProfit = grossProfit - periodWages - totalExpenses;

  const yearList = [...yearsSet].sort((a, b) => b - a);
  const yearCols = [...yearsSet].sort((a, b) => a - b);

  container.innerHTML = `
    <div class="stack">
      <!-- Top Controls -->
      <div class="flex-between">
        <div class="flex-row" style="gap:6px">
          ${[['year', 'Năm'], ['month', 'Tháng'], ['day', 'Ngày'], ['range', 'Khoảng ngày']]
            .map(([m, lbl]) => `<button type="button" class="chip ${mode === m ? 'active' : ''}" data-dm-mode="${m}">${lbl}</button>`)
            .join('')}
          ${mode === 'year' || mode === 'month' ? `<select id="dm-year" class="select select-sm" style="width:116px">${yearList.map((y) => `<option value="${y}" ${y === year ? 'selected' : ''}>Năm ${y}</option>`).join('')}</select>` : ''}
          ${mode === 'month' ? `<select id="dm-month" class="select select-sm" style="width:114px">${Array.from({ length: 12 }, (_, i) => `<option value="${i}" ${i === month ? 'selected' : ''}>Tháng ${i + 1}</option>`).join('')}</select>` : ''}
          ${mode === 'day' ? `<input id="dm-day" type="date" class="input input-sm" style="width:140px" value="${esc(day)}">` : ''}
          ${mode === 'range' ? `<input id="dm-from" type="date" class="input input-sm" style="width:136px" value="${esc(fromDay)}"><span>→</span><input id="dm-to" type="date" class="input input-sm" style="width:136px" value="${esc(toDay)}">` : ''}
          <select id="dm-grp" class="select select-sm" style="width:140px">
            <option value="">Tất cả nhóm</option>
            ${store.state.customerGroups.map((g) => `<option value="${esc(g)}" ${groupFilter === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
          </select>
        </div>
        <div class="flex-row" style="gap:6px">
          <button type="button" class="btn btn-sm btn-ghost" id="dm-tax-btn">${icons.settings()} Cấu hình thuế (${store.getTaxConfig().rate}%)</button>
          <button type="button" class="btn btn-sm btn-ghost" id="dm-csv-btn">${icons.download()} Xuất CSV</button>
        </div>
      </div>

      <!-- Smart Alerts Strip -->
      ${
        lowProducts.length || idleCustomers.length
          ? `<div class="card card-pad" style="background:var(--accent-soft);border-color:rgba(217,119,6,0.28)">
              <div class="flex-between">
                <div class="flex-row" style="gap:10px;font-size:12.5px">
                  <span style="color:#b45309;display:flex">${icons.alert()}</span>
                  <div>
                    <b>Cảnh báo vận hành:</b>
                    ${outProducts.length ? `<span class="tag rose">${outProducts.length} hết hàng</span>` : ''}
                    ${lowProducts.length ? `<span class="tag amber">${lowProducts.length} sắp hết tồn</span>` : ''}
                    ${idleCustomers.length ? `<span class="tag blue">${idleCustomers.length} khách &gt;30 ngày chưa mua</span>` : ''}
                  </div>
                </div>
                <div class="flex-row" style="gap:6px">
                  ${lowProducts.length ? `<button type="button" class="btn btn-sm btn-amber" id="dm-go-import">Nhập bù ngay</button>` : ''}
                </div>
              </div>
            </div>`
          : ''
      }

      <!-- 6 Main KPIs -->
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Khách mua (${esc(P.label)})</div>
          <div class="kpi-val">${custAgg.size}</div>
          <div class="kpi-sub">${totalQty.toLocaleString('vi-VN')} sản phẩm xuất</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Tổng doanh số</div>
          <div class="kpi-val amber">${vnd(grossRev)}</div>
          <div class="kpi-sub">Lãi gộp: <b style="color:var(--indigo)">${vnd(grossProfit)}</b></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Doanh thu sau thuế</div>
          <div class="kpi-val emerald">${vnd(netRev)}</div>
          <div class="kpi-sub">Đã trừ thuế ${vnd(grossRev - netRev)}</div>
        </div>
        <div class="kpi-card clickable" id="dm-kpi-stock">
          <div class="kpi-label">Giá trị tồn kho</div>
          <div class="kpi-val indigo">${vnd(stockSell)}</div>
          <div class="kpi-sub">Giá vốn: ${vnd(stockCost)}</div>
        </div>
        <div class="kpi-card clickable" id="dm-kpi-fab">
          <div class="kpi-label">Giá trị vải tồn</div>
          <div class="kpi-val emerald">${vnd(fabSell)}</div>
          <div class="kpi-sub">3 loại vải (Nhung · Trai · Gái)</div>
        </div>
        <div class="kpi-card clickable" id="dm-kpi-debt">
          <div class="kpi-label">Tổng tiền gối đầu</div>
          <div class="kpi-val amber">${vnd(totalDebt)}</div>
          <div class="kpi-sub">${debtCustCount} khách còn tiền</div>
        </div>
      </div>

      <!-- Sub-tabs -->
      <div class="seg-tabs" style="max-width:520px">
        <button type="button" class="seg-tab ${subTab === 'filter' ? 'active' : ''}" data-dm-sub="filter">Phân tích doanh thu</button>
        <button type="button" class="seg-tab ${subTab === 'compare' ? 'active' : ''}" data-dm-sub="compare">Ma trận Khách × Năm</button>
        <button type="button" class="seg-tab ${subTab === 'pnl' ? 'active' : ''}" data-dm-sub="pnl">Lãi ròng &amp; Chi phí</button>
      </div>

      ${
        subTab === 'filter'
          ? `
            <div class="card card-pad stack-sm">
              <div class="flex-between">
                <h3 class="card-title">${icons.chart()} Biểu đồ doanh thu sau thuế · ${esc(P.label)}</h3>
                <button type="button" class="btn btn-sm btn-ghost" id="dm-png-btn">${icons.download()} Tải PNG</button>
              </div>
              <div id="dm-bar-chart"></div>
            </div>

            <div class="grid-1-2">
              <div class="stack">
                <div class="card card-pad">
                  <div class="muted" style="font-size:12px">So với ${esc(P.pLabel)}</div>
                  <div style="font-size:26px;font-weight:700;margin-top:6px;color:${deltaPct == null ? 'var(--muted)' : deltaPct >= 0 ? 'var(--brand)' : 'var(--danger)'}">
                    ${deltaPct == null ? '—' : `${deltaPct >= 0 ? '▲' : '▼'} ${Math.abs(deltaPct).toFixed(1)}%`}
                  </div>
                  <div class="muted" style="font-size:12px;margin-top:4px">Kỳ trước: ${vnd(prevNetRev)}</div>
                </div>

                <div class="card card-pad stack-sm">
                  <h3 class="card-title">${icons.sparkles()} Top sản phẩm bán chạy</h3>
                  ${
                    !topProds.length
                      ? `<p class="muted" style="font-size:12.5px">Chưa có dữ liệu bán hàng trong kỳ.</p>`
                      : topProds
                          .map(
                            (p, i) => `
                          <div>
                            <div class="flex-between" style="font-size:12.5px">
                              <span class="truncate"><b>${i + 1}.</b> ${esc(p.name)}</span>
                              <b style="color:var(--brand)">${vnd(p.rev)}</b>
                            </div>
                            <div style="height:5px;border-radius:99px;background:var(--line-soft);margin-top:4px;overflow:hidden">
                              <div style="height:100%;width:${Math.max(4, (p.rev / maxProdRev) * 100)}%;background:var(--accent);border-radius:99px"></div>
                            </div>
                            <div class="muted" style="font-size:11px;margin-top:2px">Đã bán ${p.qty.toLocaleString('vi-VN')} SP</div>
                          </div>`
                          )
                          .join('')
                  }
                </div>
              </div>

              <div class="card" style="overflow:hidden">
                <div class="card-head">
                  <h3 class="card-title">Chi tiết theo khách hàng · ${esc(P.label)}</h3>
                  <div class="input-wrap" style="width:190px">
                    ${icons.search('lead')}
                    <input id="dm-q" type="search" class="input input-sm" placeholder="Tìm khách..." value="${esc(searchQ)}">
                  </div>
                </div>
                <div class="stack-sm" style="padding:8px 14px">
                  ${
                    !detailSlice.length
                      ? `<p class="muted text-center" style="padding:28px">Chưa có doanh thu trong ${esc(P.label)}.</p>`
                      : detailSlice
                          .map((r, i) => {
                            const isOpen = openCusts.has(r.key);
                            const pct = netRev > 0 ? (r.net / netRev) * 100 : 0;
                            return `
                            <div style="border-bottom:1px solid var(--line-soft);padding:7px 0">
                              <div data-dm-tog="${esc(r.key)}" style="display:flex;align-items:center;gap:10px;cursor:pointer;font-size:13px">
                                <span class="muted" style="width:16px">${isOpen ? '▾' : '▸'}</span>
                                <span class="muted" style="width:20px">${(detailPage - 1) * 10 + i + 1}</span>
                                <b style="flex:1;min-width:0" class="truncate">${esc(r.name)}</b>
                                <span style="color:#d97706;font-size:11.5px">${pct.toFixed(1)}%</span>
                                <span class="muted" style="font-size:12px">${r.qty.toLocaleString('vi-VN')} SP</span>
                                <b style="color:var(--brand);min-width:110px;text-align:right">${vnd(r.net)}</b>
                              </div>
                              ${
                                isOpen
                                  ? `<div style="margin:6px 0 2px 36px;padding:8px 10px;background:var(--surface-2);border-radius:8px;font-size:12px" class="stack-sm">
                                      <div class="flex-between">
                                        <span>Số đơn: <b>${r.count}</b></span>
                                        <span>Lãi gộp: <b style="color:var(--indigo)">${vnd(r.profit)}</b></span>
                                        <span>TB/đơn: <b>${r.count ? vnd(r.net / r.count) : '—'}</b></span>
                                      </div>
                                      ${r.orders
                                        .slice(0, 6)
                                        .map(
                                          (o) => `
                                          <div class="flex-between" style="border-top:1px dashed var(--line-soft);padding-top:4px">
                                            <span class="muted">${fmtDate(o.timestamp)} · ${esc(o.id)}</span>
                                            <span><b>${vnd(store.netOrderRevenue(o))}</b></span>
                                          </div>`
                                        )
                                        .join('')}
                                    </div>`
                                  : ''
                              }
                            </div>`;
                          })
                          .join('')
                  }
                </div>
                ${renderPager(custRows.length, detailPage, 10, null, 'khách')}
              </div>
            </div>
          `
          : subTab === 'compare'
          ? `
            <div class="card" style="overflow:hidden">
              <div class="card-head">
                <h3 class="card-title">Doanh thu từng khách hàng qua các năm (sau thuế)</h3>
                <span class="muted" style="font-size:12px">▲ ▼ % tăng/giảm so với năm liền trước</span>
              </div>
              <div class="table-wrap">
                <table class="tbl">
                  <thead>
                    <tr>
                      <th>Khách hàng</th>
                      ${yearCols.map((y) => `<th class="text-right">${y}</th>`).join('')}
                      <th class="text-right">Tổng cộng</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${[...matrixMap.values()]
                      .sort((a, b) => b.all - a.all)
                      .map(
                        (r) => `
                        <tr>
                          <td><b>${esc(r.name)}</b></td>
                          ${yearCols
                            .map((y) => {
                              const cur = num(r.byYear[y]);
                              const prev = num(r.byYear[y - 1]);
                              const yoy = prev > 0 && cur > 0 ? ((cur - prev) / prev) * 100 : null;
                              return `<td class="text-right">
                                <div>${cur ? vnd(cur) : '<span class="muted">—</span>'}</div>
                                ${yoy !== null ? `<div style="font-size:10.5px;color:${yoy >= 0 ? 'var(--brand)' : 'var(--danger)'}">${yoy >= 0 ? '▲' : '▼'} ${Math.abs(yoy).toFixed(1)}%</div>` : ''}
                              </td>`;
                            })
                            .join('')}
                          <td class="text-right" style="font-weight:700;color:var(--brand)">${vnd(r.all)}</td>
                        </tr>`
                      )
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `
          : `
            <div class="grid-2-1">
              <div class="card card-pad stack">
                <div class="flex-between">
                  <h3 class="card-title">${icons.banknote()} Báo cáo Lãi / Lỗ (P&amp;L) · ${esc(P.label)}</h3>
                  <button type="button" class="btn btn-sm btn-primary" id="pnl-add-exp">${icons.plus()} Ghi chi phí</button>
                </div>
                <div class="stack-sm" style="font-size:13.5px">
                  <div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--line-soft)">
                    <span>Doanh thu thuần (sau thuế)</span>
                    <b style="color:var(--brand)">${vnd(netRev)}</b>
                  </div>
                  <div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--line-soft)">
                    <span>Lãi gộp bán hàng (Doanh thu − Giá vốn)</span>
                    <b style="color:var(--indigo)">${vnd(grossProfit)}</b>
                  </div>
                  <div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--line-soft)">
                    <span>Chi phí tiền công thợ trong kỳ</span>
                    <b style="color:#d97706">−${vnd(periodWages)}</b>
                  </div>
                  <div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--line-soft)">
                    <span>Chi phí vận hành / vật tư khác</span>
                    <b style="color:#d97706">−${vnd(totalExpenses)}</b>
                  </div>
                  <div class="flex-between" style="padding:10px 0;font-size:17px">
                    <b>Lợi nhuận ròng ước tính</b>
                    <b style="color:${netProfit >= 0 ? 'var(--brand)' : 'var(--danger)'}">${vnd(netProfit)}</b>
                  </div>
                </div>
              </div>

              <div class="card card-pad stack-sm">
                <h3 class="card-title">Sổ chi phí trong kỳ (${periodExpenses.length})</h3>
                ${
                  !periodExpenses.length
                    ? `<p class="muted" style="font-size:12.5px">Chưa có khoản chi phí nào trong ${esc(P.label)}.</p>`
                    : periodExpenses
                        .map(
                          (e) => `
                        <div class="flex-between" style="padding:7px 0;border-bottom:1px solid var(--line-soft);font-size:12.5px">
                          <div class="min-w-0">
                            <b>${esc(e.title)}</b>
                            <div class="muted" style="font-size:11px">${fmtDate(e.date)} · ${esc(e.category)} ${e.note ? '· ' + esc(e.note) : ''}</div>
                          </div>
                          <div class="flex-row" style="gap:6px">
                            <b style="color:var(--danger)">−${vnd(e.amount)}</b>
                            <button type="button" class="btn btn-icon-sm btn-danger" data-del-exp="${esc(e.id)}">${icons.trash()}</button>
                          </div>
                        </div>`
                        )
                        .join('')
                }
              </div>
            </div>
          `
      }
    </div>
  `;

  if (subTab === 'filter') {
    renderBarChart(container.querySelector('#dm-bar-chart'), {
      labels: bucketLabels,
      values: buckets,
      highlightIndex: highlightIdx
    });
    const pngBtn = container.querySelector('#dm-png-btn');
    if (pngBtn) {
      pngBtn.onclick = () => {
        exportBarChartPNG({
          title: `Doanh thu sau thuế - ${P.label}`,
          labels: bucketLabels,
          values: buckets,
          fileName: `doanh_thu_${todayISO()}.png`
        });
        showToast('Đã tải ảnh biểu đồ PNG.');
      };
    }
    const qEl = container.querySelector('#dm-q');
    if (qEl) {
      qEl.oninput = () => {
        searchQ = qEl.value;
        detailPage = 1;
        renderDashboard(container, { onNavigate });
        const nx = container.querySelector('#dm-q');
        nx.focus();
        nx.setSelectionRange(nx.value.length, nx.value.length);
      };
    }
    container.querySelectorAll('[data-dm-tog]').forEach((el) => {
      el.onclick = () => {
        const k = el.dataset.dmTog;
        if (openCusts.has(k)) openCusts.delete(k);
        else openCusts.add(k);
        renderDashboard(container, { onNavigate });
      };
    });
    container.querySelectorAll('[data-pg]').forEach((b) => {
      b.onclick = () => { detailPage = Number(b.dataset.pg); renderDashboard(container, { onNavigate }); };
    });
  }

  if (subTab === 'pnl') {
    const addExpBtn = container.querySelector('#pnl-add-exp');
    if (addExpBtn) addExpBtn.onclick = () => openAddExpenseModal(() => renderDashboard(container, { onNavigate }));
    container.querySelectorAll('[data-del-exp]').forEach((b) => {
      b.onclick = () => {
        store.state.expenses = (store.state.expenses || []).filter((e) => e.id !== b.dataset.delExp);
        store.persist({ reason: 'delete-expense' });
        renderDashboard(container, { onNavigate });
        showToast('Đã xóa khoản chi.');
      };
    });
  }

  container.querySelectorAll('[data-dm-mode]').forEach((b) => {
    b.onclick = () => { mode = b.dataset.dmMode; detailPage = 1; renderDashboard(container, { onNavigate }); };
  });
  container.querySelectorAll('[data-dm-sub]').forEach((b) => {
    b.onclick = () => { subTab = b.dataset.dmSub; renderDashboard(container, { onNavigate }); };
  });
  const yEl = container.querySelector('#dm-year');
  const mEl = container.querySelector('#dm-month');
  const dEl = container.querySelector('#dm-day');
  const fEl = container.querySelector('#dm-from');
  const tEl = container.querySelector('#dm-to');
  if (yEl) yEl.onchange = () => { year = Number(yEl.value); renderDashboard(container, { onNavigate }); };
  if (mEl) mEl.onchange = () => { month = Number(mEl.value); renderDashboard(container, { onNavigate }); };
  if (dEl) dEl.onchange = () => { day = dEl.value; renderDashboard(container, { onNavigate }); };
  if (fEl) fEl.onchange = () => { fromDay = fEl.value; renderDashboard(container, { onNavigate }); };
  if (tEl) tEl.onchange = () => { toDay = tEl.value; renderDashboard(container, { onNavigate }); };

  container.querySelector('#dm-grp').onchange = (e) => { groupFilter = e.target.value; renderDashboard(container, { onNavigate }); };
  container.querySelector('#dm-tax-btn').onclick = () => openTaxConfigModal(() => renderDashboard(container, { onNavigate }));
  container.querySelector('#dm-csv-btn').onclick = () => {
    downloadCSV(`doanh_thu_${todayISO()}.csv`, [
      ['Hạng', 'Khách hàng', 'Số đơn', 'Số lượng SP', 'Doanh thu sau thuế', 'Lãi gộp'],
      ...custRows.map((r, i) => [i + 1, r.name, r.count, r.qty, Math.round(r.net), Math.round(r.profit)])
    ]);
    showToast('Đã xuất báo cáo doanh thu CSV.');
  };

  const goImp = container.querySelector('#dm-go-import');
  if (goImp) goImp.onclick = () => onNavigate?.('import');
  container.querySelector('#dm-kpi-stock').onclick = () => onNavigate?.('products');
  container.querySelector('#dm-kpi-fab').onclick = () => onNavigate?.('import');
  container.querySelector('#dm-kpi-debt').onclick = () => onNavigate?.('debt');
}
