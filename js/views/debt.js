import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, fmtDateTime, parseDigits, formatMoneyInput } from '../utils.js';
import { showToast, confirmDialog, renderPager } from '../ui.js';

let searchQ = '';
let groupFilter = '';
let onlyWithDebt = false;
let viewMode = 'manage'; // 'manage' | 'compare'
let page = 1;
const PAGE_SIZE = 10;
const openLogs = new Set();
let logFilter = 'all';

const TYPE_LABEL = {
  open: 'Nhập đầu kỳ',
  sale: 'Bán hàng',
  pay: 'Khách trả',
  edit: 'Sửa số dư',
  saleedit: 'Sửa đơn',
  saledel: 'Xóa đơn',
  add: 'Cộng tay'
};
const LOG_GROUP = { sale: 'sale', saleedit: 'sale', saledel: 'sale', pay: 'pay', open: 'adj', edit: 'adj', add: 'adj' };

function renderDebtLog(c) {
  const logs = Array.isArray(c.debtLog) ? c.debtLog : [];
  if (!logs.length) return `<div class="muted" style="padding:10px 0;font-size:12.5px">Chưa có lịch sử giao dịch gối đầu.</div>`;

  let saleSum = 0;
  let paySum = 0;
  let adjSum = 0;
  for (const l of logs) {
    const g = LOG_GROUP[l.type] || 'adj';
    if (g === 'sale') saleSum += num(l.amt);
    else if (g === 'pay') paySum += -num(l.amt);
    else adjSum += num(l.amt);
  }
  const shown = logs.map((l, idx) => ({ l, idx })).filter((x) => logFilter === 'all' || (LOG_GROUP[x.l.type] || 'adj') === logFilter);

  return `
    <div style="margin-top:8px;padding:10px;border-radius:10px;background:var(--surface-2);border:1px solid var(--line-soft)" class="stack-sm">
      <div class="kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:6px">
        <div class="card card-pad" style="padding:7px 10px"><div class="muted" style="font-size:11px">Bán hàng</div><b style="color:#d97706">${vnd(saleSum)}</b></div>
        <div class="card card-pad" style="padding:7px 10px"><div class="muted" style="font-size:11px">Khách đã trả</div><b style="color:var(--brand)">${vnd(paySum)}</b></div>
        <div class="card card-pad" style="padding:7px 10px"><div class="muted" style="font-size:11px">Điều chỉnh</div><b>${vnd(adjSum)}</b></div>
        <div class="card card-pad" style="padding:7px 10px"><div class="muted" style="font-size:11px">Còn lại</div><b>${vnd(c.debt)}</b></div>
      </div>

      <div class="chip-row">
        ${[['all', 'Tất cả'], ['sale', 'Bán hàng'], ['pay', 'Khách trả'], ['adj', 'Điều chỉnh']]
          .map(([k, lbl]) => `<button type="button" class="chip ${logFilter === k ? 'active' : ''}" data-dl-filter="${k}">${lbl}</button>`)
          .join('')}
      </div>

      <div class="stack-sm">
        ${shown
          .slice(0, 15)
          .map(({ l, idx }) => {
            const g = LOG_GROUP[l.type] || 'adj';
            const amt = num(l.amt);
            const before = num(l.bal) - amt;
            return `
            <div class="flex-between" style="padding:7px 0;border-top:1px solid var(--line-soft);font-size:12.5px">
              <div class="min-w-0">
                <div class="flex-row" style="gap:6px">
                  <span class="tag ${g === 'sale' ? 'amber' : g === 'pay' ? 'emerald' : 'blue'}">${esc(TYPE_LABEL[l.type] || l.type)}</span>
                  <span class="muted" style="font-size:11px">${esc(fmtDateTime(l.t))}</span>
                  ${l.paid ? `<span class="tag emerald">Đã TT</span>` : ''}
                </div>
                ${l.note ? `<div style="margin-top:2px;font-weight:500">${esc(l.note)}</div>` : ''}
              </div>
              <div class="text-right">
                <div style="font-weight:700;color:${amt < 0 ? 'var(--brand)' : '#d97706'}">${amt < 0 ? '−' : '+'}${vnd(Math.abs(amt))}</div>
                <div class="muted" style="font-size:11px">${vnd(before)} → ${vnd(l.bal)}</div>
                <div class="flex-row" style="justify-content:flex-end;gap:6px;margin-top:3px">
                  ${amt > 0 && !l.paid ? `<button type="button" class="btn btn-sm btn-primary" style="height:24px;padding:0 8px;font-size:11px" data-dl-settle="${esc(c.id)}" data-idx="${idx}">Thanh toán</button>` : ''}
                  ${idx === 0 && g !== 'sale' ? `<button type="button" class="btn btn-sm btn-ghost" style="height:24px;padding:0 8px;font-size:11px" data-dl-undo="${esc(c.id)}">Hoàn tác</button>` : ''}
                </div>
              </div>
            </div>`;
          })
          .join('')}
      </div>
    </div>
  `;
}

export function renderDebt(container) {
  const q = fold(searchQ);
  const all = store.state.customers.filter((c) => {
    if (groupFilter === '__none' && c.group) return false;
    if (groupFilter && groupFilter !== '__none' && c.group !== groupFilter) return false;
    return true;
  });

  const debtCount = all.filter((c) => num(c.debt) > 0).length;
  const debtTotal = all.reduce((s, c) => s + Math.max(0, num(c.debt)), 0);
  const warnLimit = num(store.state.settings?.debtWarningLimit);

  const rows = all
    .filter((c) => (!q || fold(c.name).includes(q)) && (!onlyWithDebt || num(c.debt) !== 0))
    .sort((a, b) => num(b.debt) - num(a.debt) || a.name.localeCompare(b.name, 'vi'));

  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  page = Math.min(Math.max(1, page), totalPages);
  const slice = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const maxDebt = Math.max(1, ...rows.map((c) => num(c.debt)));

  container.innerHTML = `
    <div class="stack">
      <div class="kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(200px,1fr))">
        <div class="kpi-card">
          <div class="kpi-label">Số khách còn tiền gối đầu</div>
          <div class="kpi-val">${debtCount}</div>
          <div class="kpi-sub">Trên tổng ${all.length} khách trong bộ lọc</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Tổng tiền gối đầu còn lại</div>
          <div class="kpi-val amber">${vnd(debtTotal)}</div>
          <div class="kpi-sub">${warnLimit > 0 ? `Cảnh báo khi khách vượt ${vnd(warnLimit)}` : 'Chưa đặt ngưỡng cảnh báo'}</div>
        </div>
      </div>

      <div class="card card-pad stack-sm">
        <div class="flex-row" style="gap:8px">
          <div class="input-wrap" style="flex:1;min-width:180px">
            ${icons.search('lead')}
            <input id="debt-q" type="search" class="input" placeholder="Tìm khách hàng..." value="${esc(searchQ)}">
          </div>
          <select id="debt-grp" class="select" style="width:170px">
            <option value="">Tất cả nhóm</option>
            ${store.state.customerGroups.map((g) => `<option value="${esc(g)}" ${groupFilter === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            <option value="__none" ${groupFilter === '__none' ? 'selected' : ''}>Chưa phân nhóm</option>
          </select>
          <label class="flex-row" style="font-size:13px;cursor:pointer">
            <input type="checkbox" id="debt-only" ${onlyWithDebt ? 'checked' : ''}> Chỉ khách còn tiền
          </label>
        </div>
        <p class="muted" style="font-size:12px">Mỗi lần bán chọn "Gối đầu", tổng tiền tự cộng vào đây. Nhập tiền khách trả để trừ, bấm "+" để cộng thêm hoặc sửa trực tiếp ô Còn lại.</p>
      </div>

      <div class="seg-tabs" style="max-width:340px">
        <button type="button" class="seg-tab ${viewMode === 'manage' ? 'active' : ''}" data-dv="manage">Quản lý thu/chi</button>
        <button type="button" class="seg-tab ${viewMode === 'compare' ? 'active' : ''}" data-dv="compare">So sánh tỷ trọng</button>
      </div>

      <div class="card" style="overflow:hidden">
        ${
          !slice.length
            ? `<div class="muted text-center" style="padding:36px">Không có khách hàng phù hợp.</div>`
            : viewMode === 'manage'
            ? `<div class="table-wrap">
                <table class="tbl">
                  <thead>
                    <tr>
                      <th>Khách hàng</th>
                      <th class="text-right" style="width:155px">Còn lại (₫)</th>
                      <th class="text-right" style="width:140px">Số tiền (₫)</th>
                      <th class="text-center" style="width:165px">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${slice
                      .map((c) => {
                        const d = num(c.debt);
                        const over = warnLimit > 0 && d > warnLimit;
                        const isOpen = openLogs.has(c.id);
                        return `
                        <tr data-debt-cid="${esc(c.id)}">
                          <td>
                            <div class="flex-row" style="gap:6px">
                              <b>${esc(c.name)}</b>
                              ${c.group ? `<span class="tag emerald">${esc(c.group)}</span>` : ''}
                              ${over ? `<span class="tag rose">Vượt hạn mức</span>` : ''}
                            </div>
                          </td>
                          <td class="text-right">
                            <input type="text" inputmode="numeric" data-debt-edit="${esc(c.id)}" value="${d.toLocaleString('vi-VN')}" class="input input-sm text-right" style="font-weight:700;color:${d > 0 ? '#d97706' : d < 0 ? 'var(--brand)' : 'var(--ink)'}">
                          </td>
                          <td class="text-right">
                            <input type="text" inputmode="numeric" data-debt-amt placeholder="Số tiền..." class="input input-sm text-right">
                          </td>
                          <td class="text-center">
                            <div class="flex-row" style="justify-content:center;gap:4px">
                              <button type="button" class="btn btn-sm btn-primary" data-debt-pay="${esc(c.id)}">Trả</button>
                              <button type="button" class="btn btn-icon-sm btn-amber" data-debt-add="${esc(c.id)}" title="Cộng thêm">${icons.plus()}</button>
                              <button type="button" class="btn btn-icon-sm ${isOpen ? 'btn-soft' : 'btn-ghost'}" data-debt-log="${esc(c.id)}" title="Lịch sử">${icons.receipt()}</button>
                            </div>
                          </td>
                        </tr>
                        ${isOpen ? `<tr><td colspan="4" style="padding:0 12px 12px">${renderDebtLog(c)}</td></tr>` : ''}`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>`
            : `<div class="stack-sm" style="padding:12px 16px">
                ${slice
                  .map((c, i) => {
                    const d = num(c.debt);
                    const pct = debtTotal > 0 && d > 0 ? (d / debtTotal) * 100 : 0;
                    const barW = d > 0 ? Math.max(3, (d / maxDebt) * 100) : 0;
                    const isOpen = openLogs.has(c.id);
                    return `
                    <div style="border-bottom:1px solid var(--line-soft);padding:8px 0">
                      <div style="display:grid;grid-template-columns:28px 1.2fr 60px 1.5fr 130px;gap:10px;align-items:center">
                        <span class="muted">${(page - 1) * PAGE_SIZE + i + 1}</span>
                        <button type="button" data-debt-log="${esc(c.id)}" style="border:0;background:transparent;text-align:left;cursor:pointer;font-family:inherit;font-weight:700;color:var(--ink)">${esc(c.name)}</button>
                        <span style="color:#d97706;font-size:12px;text-align:right">${pct > 0 ? pct.toFixed(1) + '%' : '—'}</span>
                        <div style="height:7px;border-radius:99px;background:var(--line-soft);overflow:hidden">
                          <div style="height:100%;width:${barW}%;background:#e09f2d;border-radius:99px"></div>
                        </div>
                        <b class="text-right" style="color:${d > 0 ? '#d97706' : 'var(--brand)'}">${vnd(d)}</b>
                      </div>
                      ${isOpen ? renderDebtLog(c) : ''}
                    </div>`;
                  })
                  .join('')}
              </div>`
        }
        ${renderPager(rows.length, page, PAGE_SIZE, null, 'khách')}
      </div>
    </div>
  `;

  const qEl = container.querySelector('#debt-q');
  qEl.oninput = () => {
    searchQ = qEl.value;
    page = 1;
    renderDebt(container);
    const nx = container.querySelector('#debt-q');
    nx.focus();
    nx.setSelectionRange(nx.value.length, nx.value.length);
  };
  container.querySelector('#debt-grp').onchange = (e) => { groupFilter = e.target.value; page = 1; renderDebt(container); };
  container.querySelector('#debt-only').onchange = (e) => { onlyWithDebt = e.target.checked; page = 1; renderDebt(container); };
  container.querySelectorAll('[data-dv]').forEach((b) => {
    b.onclick = () => { viewMode = b.dataset.dv; renderDebt(container); };
  });

  container.querySelectorAll('[data-debt-amt]').forEach((inp) => {
    inp.oninput = () => formatMoneyInput(inp);
  });
  container.querySelectorAll('[data-debt-edit]').forEach((inp) => {
    inp.onfocus = () => inp.select();
    inp.onchange = () => {
      const c = store.state.customers.find((x) => x.id === inp.dataset.debtEdit);
      if (!c) return;
      const val = parseDigits(inp.value);
      if (Number.isNaN(val)) return renderDebt(container);
      const diff = val - num(c.debt);
      if (!diff) return renderDebt(container);
      store.postDebt(c, c.debtLog?.length ? 'edit' : 'open', diff);
      store.persist({ reason: 'debt-edit' });
      renderDebt(container);
      showToast(`Đã cập nhật số còn lại của ${c.name}.`);
    };
  });

  container.querySelectorAll('[data-debt-pay]').forEach((b) => {
    b.onclick = () => {
      const row = b.closest('[data-debt-cid]');
      const c = store.state.customers.find((x) => x.id === b.dataset.debtPay);
      const val = parseDigits(row.querySelector('[data-debt-amt]').value);
      if (!c || Number.isNaN(val) || val <= 0) return showToast('Nhập số tiền khách trả.', 'error');
      store.postDebt(c, 'pay', -val);
      store.persist({ reason: 'debt-pay' });
      renderDebt(container);
      showToast(`${c.name} đã trả ${vnd(val)}.`);
    };
  });

  container.querySelectorAll('[data-debt-add]').forEach((b) => {
    b.onclick = () => {
      const row = b.closest('[data-debt-cid]');
      const c = store.state.customers.find((x) => x.id === b.dataset.debtAdd);
      const val = parseDigits(row.querySelector('[data-debt-amt]').value);
      if (!c || Number.isNaN(val) || val <= 0) return showToast('Nhập số tiền cần cộng thêm.', 'error');
      store.postDebt(c, 'add', val);
      store.persist({ reason: 'debt-add' });
      renderDebt(container);
      showToast(`Đã cộng thêm ${vnd(val)} cho ${c.name}.`);
    };
  });

  container.querySelectorAll('[data-debt-log]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.debtLog;
      if (openLogs.has(id)) openLogs.delete(id);
      else openLogs.add(id);
      renderDebt(container);
    };
  });

  container.querySelectorAll('[data-dl-filter]').forEach((b) => {
    b.onclick = () => { logFilter = b.dataset.dlFilter; renderDebt(container); };
  });

  container.querySelectorAll('[data-dl-settle]').forEach((b) => {
    b.onclick = () => {
      const c = store.state.customers.find((x) => x.id === b.dataset.dlSettle);
      const idx = Number(b.dataset.idx);
      const l = c?.debtLog?.[idx];
      if (!l || l.paid || num(l.amt) <= 0) return;
      confirmDialog({
        title: 'Thanh toán khoản gối đầu?',
        message: `Thanh toán ${l.note || 'khoản'} (${vnd(l.amt)}) cho ${c.name}?`,
        confirmLabel: 'Thanh toán',
        danger: false,
        onConfirm: () => {
          l.paid = true;
          store.postDebt(c, 'pay', -num(l.amt), `Thanh toán ${l.note || ''}`, { for: l.id });
          const ord = store.state.history.find((h) => h.type === 'EXPORT' && String(h.id) === String(l.note));
          if (ord && !ord.paid) {
            ord.paid = true;
            ord.paidAt = Date.now();
            ord.paidAmt = num(ord.total);
          }
          store.persist({ reason: 'debt-settle' });
          renderDebt(container);
          showToast(`Đã thanh toán ${vnd(l.amt)}.`);
        }
      });
    };
  });

  container.querySelectorAll('[data-dl-undo]').forEach((b) => {
    b.onclick = () => {
      const c = store.state.customers.find((x) => x.id === b.dataset.dlUndo);
      const l = c?.debtLog?.[0];
      if (!c || !l) return;
      confirmDialog({
        title: 'Hoàn tác giao dịch gối đầu?',
        message: `Hoàn tác "${TYPE_LABEL[l.type] || l.type}" (${vnd(Math.abs(l.amt))}) của ${c.name}?`,
        confirmLabel: 'Hoàn tác',
        onConfirm: () => {
          c.debt = num(c.debt) - num(l.amt);
          c.debtLog = c.debtLog.slice(1).map((x) => (l.for && x.id === l.for ? { ...x, paid: false } : x));
          store.persist({ reason: 'debt-undo' });
          renderDebt(container);
          showToast('Đã hoàn tác.');
        }
      });
    };
  });

  container.querySelectorAll('[data-pg]').forEach((b) => {
    b.onclick = () => { page = Number(b.dataset.pg); renderDebt(container); };
  });
}
