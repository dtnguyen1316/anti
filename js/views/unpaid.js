import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, todayISO, fmtDateTime } from '../utils.js';
import { showToast, confirmDialog, openInvoiceModal, renderPager } from '../ui.js';
import { downloadCSV } from '../export.js';

let timeMode = 'all'; // 'all' | 'year' | 'month' | 'day' | 'range'
let year = new Date().getFullYear();
let month = new Date().getMonth();
let day = todayISO();
let fromDay = todayISO().slice(0, 8) + '01';
let toDay = todayISO();
let custFilter = '';
let groupFilter = '';
let statusFilter = ''; // '' | 'debt' | 'nodebt'
let searchQ = '';
let viewMode = 'toa'; // 'toa' | 'cust'
let page = 1;
const PAGE_SIZE = 15;
const openCusts = new Set();

export function getUnpaidOrders() {
  return store.state.history.filter(
    (o) =>
      o &&
      o.type === 'EXPORT' &&
      !o.paid &&
      !o.upHidden &&
      !o.adjust &&
      !o.imported &&
      !String(o.id || '').startsWith('ADJQ-') &&
      num(o.total) > 0
  );
}

export function renderUnpaid(container) {
  const base = getUnpaidOrders();
  const hiddenCount = store.state.history.filter((o) => o && o.type === 'EXPORT' && !o.paid && o.upHidden).length;

  const custMap = new Map();
  const enriched = base.map((o) => {
    const c = store.findCustomerForOrder(o);
    const info = c
      ? { key: String(c.id), name: c.name, group: c.group || '' }
      : { key: `n:${fold(o.partner || 'khách lẻ')}`, name: o.partner || 'Khách lẻ', group: '' };
    const e = custMap.get(info.key) || { name: info.name, count: 0 };
    e.count++;
    custMap.set(info.key, e);
    return { o, c: info, t: num(o.timestamp), total: num(o.total) };
  });

  // Time window
  let minT = 0;
  let maxT = Infinity;
  if (timeMode === 'year') {
    minT = new Date(year, 0, 1).getTime();
    maxT = new Date(year + 1, 0, 1).getTime();
  } else if (timeMode === 'month') {
    minT = new Date(year, month, 1).getTime();
    maxT = new Date(year, month + 1, 1).getTime();
  } else if (timeMode === 'day' && day) {
    minT = new Date(`${day}T00:00:00`).getTime();
    maxT = minT + 86400000;
  } else if (timeMode === 'range') {
    if (fromDay) minT = new Date(`${fromDay}T00:00:00`).getTime();
    if (toDay) maxT = new Date(`${toDay}T23:59:59.999`).getTime() + 1;
  }

  const q = fold(searchQ);
  const rows = enriched
    .filter((x) => {
      if (x.t < minT || x.t >= maxT) return false;
      if (custFilter && x.c.key !== custFilter) return false;
      if (groupFilter === '__none' && x.c.group) return false;
      if (groupFilter && groupFilter !== '__none' && x.c.group !== groupFilter) return false;
      if (statusFilter === 'debt' && !x.o.debtAdded) return false;
      if (statusFilter === 'nodebt' && x.o.debtAdded) return false;
      if (q && !fold(`${x.o.id} ${x.c.name} ${(x.o.items || []).map((i) => i.name).join(' ')}`).includes(q)) return false;
      return true;
    })
    .sort((a, b) => b.t - a.t);

  const sumAmt = rows.reduce((s, x) => s + x.total, 0);
  const uniqCust = new Set(rows.map((x) => x.c.key)).size;

  let displayItems = rows;
  if (viewMode === 'cust') {
    const grp = new Map();
    for (const x of rows) {
      const e = grp.get(x.c.key) || { key: x.c.key, name: x.c.name, group: x.c.group, sum: 0, list: [] };
      e.sum += x.total;
      e.list.push(x);
      grp.set(x.c.key, e);
    }
    displayItems = [...grp.values()].sort((a, b) => b.sum - a.sum || a.name.localeCompare(b.name, 'vi'));
  }

  const totalPages = Math.max(1, Math.ceil(displayItems.length / PAGE_SIZE));
  page = Math.min(Math.max(1, page), totalPages);
  const slice = displayItems.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const rowHtml = (x, showCust = true) => `
    <tr>
      <td>
        <div style="font-weight:700">${esc(x.o.id)}</div>
        <div class="flex-row" style="gap:5px;margin-top:2px">
          <span class="muted" style="font-size:11.5px">${esc(fmtDateTime(x.t))}</span>
          ${x.o.debtAdded ? `<span class="tag amber">Trong gối đầu</span>` : ''}
        </div>
      </td>
      ${showCust ? `<td><b>${esc(x.c.name)}</b> ${x.c.group ? `<span class="tag emerald">${esc(x.c.group)}</span>` : ''}</td>` : ''}
      <td class="muted" style="font-size:12.5px">${(x.o.items || []).length} mặt hàng · ${num(x.o.totalQty)} SP</td>
      <td class="text-right" style="font-weight:700;color:#d97706">${vnd(x.total)}</td>
      <td class="text-center">
        <div class="flex-row" style="justify-content:center;gap:4px">
          <button type="button" class="btn btn-icon-sm btn-ghost" data-up-view="${esc(x.o.id)}" title="Xem chi tiết">${icons.eye()}</button>
          <button type="button" class="btn btn-icon-sm btn-soft" data-up-pay="${esc(x.o.id)}" title="Thanh toán">${icons.banknote()}</button>
          <button type="button" class="btn btn-icon-sm btn-danger" data-up-hide="${esc(x.o.id)}" title="Ẩn khỏi danh sách">${icons.trash()}</button>
        </div>
      </td>
    </tr>`;

  container.innerHTML = `
    <div class="stack">
      <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
        <div class="kpi-card">
          <div class="kpi-label">Số toa chưa thanh toán</div>
          <div class="kpi-val">${rows.length}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Tổng tiền chưa thu</div>
          <div class="kpi-val amber">${vnd(sumAmt)}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Số khách hàng</div>
          <div class="kpi-val">${uniqCust}</div>
        </div>
      </div>

      <div class="card card-pad stack-sm">
        <div class="flex-row" style="gap:6px">
          <span class="muted" style="font-size:12px">Thời gian:</span>
          ${[['all', 'Tất cả'], ['year', 'Năm'], ['month', 'Tháng'], ['day', 'Ngày'], ['range', 'Khoảng ngày']]
            .map(([k, lbl]) => `<button type="button" class="chip ${timeMode === k ? 'active' : ''}" data-up-mode="${k}">${lbl}</button>`)
            .join('')}
          ${timeMode === 'month' ? `<select id="up-month" class="select select-sm" style="width:105px">${Array.from({ length: 12 }, (_, i) => `<option value="${i}" ${month === i ? 'selected' : ''}>Tháng ${i + 1}</option>`).join('')}</select>` : ''}
          ${timeMode === 'year' || timeMode === 'month' ? `<input id="up-year" type="number" class="input input-sm" style="width:82px" value="${year}">` : ''}
          ${timeMode === 'day' ? `<input id="up-day" type="date" class="input input-sm" style="width:140px" value="${esc(day)}">` : ''}
          ${timeMode === 'range' ? `<input id="up-from" type="date" class="input input-sm" style="width:136px" value="${esc(fromDay)}"><span>→</span><input id="up-to" type="date" class="input input-sm" style="width:136px" value="${esc(toDay)}">` : ''}
        </div>
        <div class="flex-row" style="gap:8px">
          <select id="up-cust" class="select select-sm" style="width:185px">
            <option value="">Tất cả khách (${custMap.size})</option>
            ${[...custMap.entries()]
              .sort((a, b) => a[1].name.localeCompare(b[1].name, 'vi'))
              .map(([k, v]) => `<option value="${esc(k)}" ${custFilter === k ? 'selected' : ''}>${esc(v.name)} (${v.count})</option>`)
              .join('')}
          </select>
          <select id="up-grp" class="select select-sm" style="width:145px">
            <option value="">Tất cả nhóm</option>
            ${store.state.customerGroups.map((g) => `<option value="${esc(g)}" ${groupFilter === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            <option value="__none" ${groupFilter === '__none' ? 'selected' : ''}>Chưa phân nhóm</option>
          </select>
          <select id="up-status" class="select select-sm" style="width:170px">
            <option value="">Mọi trạng thái</option>
            <option value="debt" ${statusFilter === 'debt' ? 'selected' : ''}>Trong Tiền Gối Đầu</option>
            <option value="nodebt" ${statusFilter === 'nodebt' ? 'selected' : ''}>Ngoài Tiền Gối Đầu</option>
          </select>
          <div class="input-wrap" style="flex:1;min-width:160px">
            ${icons.search('lead')}
            <input id="up-q" type="search" class="input input-sm" placeholder="Tìm mã toa, khách hàng..." value="${esc(searchQ)}">
          </div>
          <button type="button" class="btn btn-sm btn-ghost" id="up-csv">${icons.download()} Xuất CSV</button>
        </div>
      </div>

      <div class="flex-between">
        <div class="seg-tabs" style="width:280px">
          <button type="button" class="seg-tab ${viewMode === 'toa' ? 'active' : ''}" data-up-viewmode="toa">Theo toa</button>
          <button type="button" class="seg-tab ${viewMode === 'cust' ? 'active' : ''}" data-up-viewmode="cust">Theo khách</button>
        </div>
        ${hiddenCount ? `<button type="button" class="btn btn-sm btn-ghost" id="up-restore">Hiện lại ${hiddenCount} toa đã ẩn</button>` : ''}
      </div>

      <div class="card" style="overflow:hidden">
        ${
          !slice.length
            ? `<div class="muted text-center" style="padding:36px">Không có toa chưa thanh toán phù hợp.</div>`
            : viewMode === 'toa'
            ? `<div class="table-wrap">
                <table class="tbl">
                  <thead><tr><th>Mã toa / Thời gian</th><th>Khách hàng</th><th>Mặt hàng</th><th class="text-right">Số tiền</th><th class="text-center">Thao tác</th></tr></thead>
                  <tbody>${slice.map((x) => rowHtml(x, true)).join('')}</tbody>
                </table>
              </div>`
            : `<div class="stack-sm" style="padding:10px">
                ${slice
                  .map((g) => {
                    const isOpen = openCusts.has(g.key);
                    return `
                    <div class="card" style="overflow:hidden">
                      <div class="flex-between" data-up-tog="${esc(g.key)}" style="padding:10px 14px;cursor:pointer;background:var(--surface-2)">
                        <div class="flex-row" style="gap:8px">
                          <span>${isOpen ? '▾' : '▸'}</span>
                          <b>${esc(g.name)}</b>
                          ${g.group ? `<span class="tag emerald">${esc(g.group)}</span>` : ''}
                          <span class="muted" style="font-size:12px">${g.list.length} toa</span>
                        </div>
                        <b style="color:#d97706">${vnd(g.sum)}</b>
                      </div>
                      ${isOpen ? `<div class="table-wrap"><table class="tbl"><tbody>${g.list.map((x) => rowHtml(x, false)).join('')}</tbody></table></div>` : ''}
                    </div>`;
                  })
                  .join('')}
              </div>`
        }
        ${renderPager(displayItems.length, page, PAGE_SIZE, null, viewMode === 'toa' ? 'toa' : 'khách')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-up-mode]').forEach((b) => {
    b.onclick = () => { timeMode = b.dataset.upMode; page = 1; renderUnpaid(container); };
  });
  const mEl = container.querySelector('#up-month');
  const yEl = container.querySelector('#up-year');
  const dEl = container.querySelector('#up-day');
  const fEl = container.querySelector('#up-from');
  const tEl = container.querySelector('#up-to');
  if (mEl) mEl.onchange = () => { month = Number(mEl.value); page = 1; renderUnpaid(container); };
  if (yEl) yEl.onchange = () => { year = Number(yEl.value) || new Date().getFullYear(); page = 1; renderUnpaid(container); };
  if (dEl) dEl.onchange = () => { day = dEl.value; page = 1; renderUnpaid(container); };
  if (fEl) fEl.onchange = () => { fromDay = fEl.value; page = 1; renderUnpaid(container); };
  if (tEl) tEl.onchange = () => { toDay = tEl.value; page = 1; renderUnpaid(container); };

  container.querySelector('#up-cust').onchange = (e) => { custFilter = e.target.value; page = 1; renderUnpaid(container); };
  container.querySelector('#up-grp').onchange = (e) => { groupFilter = e.target.value; page = 1; renderUnpaid(container); };
  container.querySelector('#up-status').onchange = (e) => { statusFilter = e.target.value; page = 1; renderUnpaid(container); };

  const qEl = container.querySelector('#up-q');
  qEl.oninput = () => {
    searchQ = qEl.value;
    page = 1;
    renderUnpaid(container);
    const nx = container.querySelector('#up-q');
    nx.focus();
    nx.setSelectionRange(nx.value.length, nx.value.length);
  };

  container.querySelectorAll('[data-up-viewmode]').forEach((b) => {
    b.onclick = () => { viewMode = b.dataset.upViewmode; page = 1; renderUnpaid(container); };
  });
  container.querySelectorAll('[data-up-tog]').forEach((el) => {
    el.onclick = () => {
      const k = el.dataset.upTog;
      if (openCusts.has(k)) openCusts.delete(k);
      else openCusts.add(k);
      renderUnpaid(container);
    };
  });

  container.querySelector('#up-csv').onclick = () => {
    if (!rows.length) return showToast('Không có dữ liệu xuất CSV.', 'warn');
    downloadCSV(`toa_chua_thanh_toan_${todayISO()}.csv`, [
      ['Mã toa', 'Thời gian', 'Khách hàng', 'Nhóm', 'Số tiền', 'Trong gối đầu'],
      ...rows.map((x) => [x.o.id, fmtDateTime(x.t), x.c.name, x.c.group || 'Chưa phân nhóm', x.total, x.o.debtAdded ? 'Có' : 'Không'])
    ]);
    showToast('Đã xuất CSV.');
  };

  const resBtn = container.querySelector('#up-restore');
  if (resBtn) {
    resBtn.onclick = () => {
      store.state.history.forEach((o) => delete o.upHidden);
      store.persist({ reason: 'restore-unpaid' });
      renderUnpaid(container);
      showToast('Đã hiện lại toàn bộ toa đã ẩn.');
    };
  }

  container.querySelectorAll('[data-up-view]').forEach((b) => {
    b.onclick = () => {
      const o = store.state.history.find((h) => h.id === b.dataset.upView);
      if (o) openInvoiceModal(o);
    };
  });
  container.querySelectorAll('[data-up-pay]').forEach((b) => {
    b.onclick = () => {
      const o = store.state.history.find((h) => h.id === b.dataset.upPay);
      if (!o) return;
      const dry = store.payOrder(o, true);
      confirmDialog({
        title: `Thanh toán toa ${o.id}?`,
        message: dry.on ? `Toa ${vnd(o.total)} của ${dry.customer.name}. Tiền gối đầu sẽ tự giảm ${vnd(dry.amt)}.` : `Đánh dấu toa ${o.id} đã thanh toán?`,
        confirmLabel: 'Thanh toán',
        danger: false,
        onConfirm: () => {
          store.payOrder(o);
          store.persist({ reason: 'pay-unpaid' });
          renderUnpaid(container);
          showToast(`Đã thanh toán toa ${o.id}.`);
        }
      });
    };
  });
  container.querySelectorAll('[data-up-hide]').forEach((b) => {
    b.onclick = () => {
      const o = store.state.history.find((h) => h.id === b.dataset.upHide);
      if (!o) return;
      o.upHidden = true;
      store.persist({ reason: 'hide-unpaid' });
      renderUnpaid(container);
      showToast(`Đã ẩn toa ${o.id} khỏi danh sách.`);
    };
  });
  container.querySelectorAll('[data-pg]').forEach((b) => {
    b.onclick = () => { page = Number(b.dataset.pg); renderUnpaid(container); };
  });
}
