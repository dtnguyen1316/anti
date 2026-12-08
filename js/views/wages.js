import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, todayISO, pad2, fmtDate, uid, parseDigits, formatMoneyInput } from '../utils.js';
import { showToast, confirmDialog } from '../ui.js';
import { downloadCSV } from '../export.js';

let periodMode = 'month'; // 'year' | 'month' | 'day' | 'range'
let year = new Date().getFullYear();
let month = new Date().getMonth();
let day = todayISO();
let fromDay = todayISO().slice(0, 8) + '01';
let toDay = todayISO();
let searchQ = '';
let grpFilter = 'all';
let onlyWithData = true;
const openWorkers = new Set();
let showMonthlyTable = false;

function inPeriod(p) {
  const d = new Date(num(p.createdAt));
  if (Number.isNaN(d.getTime())) return false;
  if (periodMode === 'year') return d.getFullYear() === year;
  if (periodMode === 'month') return d.getFullYear() === year && d.getMonth() === month;
  if (periodMode === 'day') return todayISO(d) === day;
  if (periodMode === 'range') {
    const t = todayISO(d);
    const a = fromDay <= toDay ? fromDay : toDay;
    const b = fromDay <= toDay ? toDay : fromDay;
    return t >= a && t <= b;
  }
  return true;
}

function periodLabel() {
  if (periodMode === 'year') return `năm ${year}`;
  if (periodMode === 'month') return `tháng ${pad2(month + 1)}/${year}`;
  if (periodMode === 'day') return `ngày ${day.split('-').reverse().join('/')}`;
  return `${fromDay.split('-').reverse().join('/')} → ${toDay.split('-').reverse().join('/')}`;
}

function defaultInputDate() {
  if (periodMode === 'day') return day;
  if (periodMode === 'month') return `${year}-${pad2(month + 1)}-01`;
  return todayISO();
}

export function renderWages(container) {
  const groups = store.state.workerGroups || [];
  const workers = store.state.workers || [];
  const q = fold(searchQ);

  const enriched = workers.map((w) => {
    const pays = (w.payments || []).filter(inPeriod).sort((a, b) => num(b.createdAt) - num(a.createdAt));
    const total = pays.reduce((s, p) => s + num(p.amount), 0);
    return { w, pays, total };
  });

  const shown = enriched.filter(({ w, pays }) => {
    if (grpFilter !== 'all' && w.group !== grpFilter) return false;
    if (q && !fold(w.name).includes(q)) return false;
    if (!q && onlyWithData && !pays.length) return false;
    return true;
  });

  const grandTotal = enriched.reduce((s, r) => s + r.total, 0);

  container.innerHTML = `
    <div class="stack">
      <div class="kpi-grid" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">
        <div class="kpi-card">
          <div class="kpi-label">Tổng số thợ</div>
          <div class="kpi-val">${workers.length}</div>
          <div class="kpi-sub">${groups.length} tổ công đoạn</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Tiền thợ (${esc(periodLabel())})</div>
          <div class="kpi-val amber">${vnd(grandTotal)}</div>
          <div class="kpi-sub">Đang hiển thị ${shown.length} thợ</div>
        </div>
      </div>

      <div class="card card-pad stack-sm">
        <div class="flex-between">
          <div class="flex-row" style="gap:6px">
            ${[['year', 'Năm'], ['month', 'Tháng'], ['day', 'Ngày'], ['range', 'Khoảng ngày']]
              .map(([m, lbl]) => `<button type="button" class="chip ${periodMode === m ? 'active' : ''}" data-wg-mode="${m}">${lbl}</button>`)
              .join('')}
            ${periodMode === 'year' || periodMode === 'month' ? `<input id="wg-year" type="number" class="input input-sm" style="width:82px" value="${year}">` : ''}
            ${periodMode === 'month' ? `<select id="wg-month" class="select select-sm" style="width:105px">${Array.from({ length: 12 }, (_, i) => `<option value="${i}" ${i === month ? 'selected' : ''}>Tháng ${i + 1}</option>`).join('')}</select>` : ''}
            ${periodMode === 'day' ? `<input id="wg-day" type="date" class="input input-sm" style="width:140px" value="${esc(day)}">` : ''}
            ${periodMode === 'range' ? `<input id="wg-from" type="date" class="input input-sm" style="width:136px" value="${esc(fromDay)}"><span>→</span><input id="wg-to" type="date" class="input input-sm" style="width:136px" value="${esc(toDay)}">` : ''}
            <label class="flex-row" style="font-size:12.5px;margin-left:6px;cursor:pointer">
              <input type="checkbox" id="wg-od" ${onlyWithData ? 'checked' : ''}> Chỉ hiện thợ có dữ liệu
            </label>
          </div>
          <div class="flex-row" style="gap:6px">
            <button type="button" class="btn btn-sm btn-ghost" id="wg-mtab-btn">${showMonthlyTable ? 'Ẩn bảng 12 tháng' : 'Bảng lương 12 tháng'}</button>
            <button type="button" class="btn btn-sm btn-ghost" id="wg-csv-btn">${icons.download()} Xuất CSV</button>
          </div>
        </div>

        <div class="flex-row" style="gap:8px">
          <div class="input-wrap" style="flex:1;min-width:170px">
            ${icons.search('lead')}
            <input id="wg-q" type="search" class="input input-sm" placeholder="Tìm tên thợ..." value="${esc(searchQ)}">
          </div>
          <select id="wg-grp-filter" class="select select-sm" style="width:160px">
            <option value="all">Tất cả tổ</option>
            ${groups.map((g) => `<option value="${esc(g.id)}" ${grpFilter === g.id ? 'selected' : ''}>${esc(g.icon)} ${esc(g.name)}</option>`).join('')}
          </select>
          <input id="wg-new-name" class="input input-sm" placeholder="Thêm thợ mới..." style="width:175px">
          <select id="wg-new-grp" class="select select-sm" style="width:140px">
            ${groups.map((g) => `<option value="${esc(g.id)}">${esc(g.icon)} ${esc(g.name)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-sm btn-primary" id="wg-add-worker">${icons.plus()} Thêm thợ</button>
        </div>
      </div>

      ${
        showMonthlyTable
          ? `<div class="card" style="overflow:hidden">
              <div class="card-head"><h3 class="card-title">Bảng lương thợ cả năm ${year}</h3></div>
              <div class="table-wrap">
                <table class="tbl">
                  <thead>
                    <tr>
                      <th>Thợ</th>
                      ${Array.from({ length: 12 }, (_, i) => `<th class="text-right">T${i + 1}</th>`).join('')}
                      <th class="text-right">Cả năm</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${workers
                      .map((w) => {
                        const m = Array(12).fill(0);
                        (w.payments || []).forEach((p) => {
                          const d = new Date(num(p.createdAt));
                          if (d.getFullYear() === year) m[d.getMonth()] += num(p.amount);
                        });
                        const tot = m.reduce((a, b) => a + b, 0);
                        if (onlyWithData && !tot) return '';
                        return `<tr>
                          <td><b>${esc(w.name)}</b></td>
                          ${m.map((v) => `<td class="text-right" style="font-size:12px">${v ? Math.round(v).toLocaleString('vi-VN') : '·'}</td>`).join('')}
                          <td class="text-right" style="font-weight:700;color:var(--brand)">${vnd(tot)}</td>
                        </tr>`;
                      })
                      .join('')}
                  </tbody>
                </table>
              </div>
            </div>`
          : ''
      }

      ${groups
        .filter((g) => grpFilter === 'all' || grpFilter === g.id)
        .map((g) => {
          const list = shown.filter((r) => r.w.group === g.id);
          if (!list.length && (onlyWithData || q)) return '';
          const grpTotal = enriched.filter((r) => r.w.group === g.id).reduce((s, r) => s + r.total, 0);
          return `
          <div class="stack-sm">
            <div class="flex-between" style="padding:6px 4px;border-bottom:1px solid var(--line)">
              <b style="font-size:14px">${esc(g.icon)} ${esc(g.name)} <span class="muted" style="font-weight:500">(${list.length} thợ)</span></b>
              <b style="color:#d97706">${vnd(grpTotal)}</b>
            </div>
            ${
              !list.length
                ? `<div class="card card-pad muted text-center">Chưa có thợ trong tổ này.</div>`
                : list
                    .map(({ w, pays, total }) => {
                      const isOpen = openWorkers.has(w.id);
                      return `
                      <div class="card card-pad" data-wg-card="${esc(w.id)}">
                        <div style="display:grid;grid-template-columns:minmax(160px,1fr) 120px minmax(0,1.8fr);gap:10px;align-items:center">
                          <div data-wg-tog="${esc(w.id)}" style="cursor:pointer">
                            <b>${isOpen ? '▾' : '▸'} ${esc(w.name)}</b>
                            <span class="muted" style="font-size:12px"> (${pays.length} khoản)</span>
                          </div>
                          <div class="text-right" style="font-weight:700;color:#d97706">${vnd(total)}</div>
                          <div class="flex-row" style="gap:6px">
                            <input type="date" data-wg-dt class="input input-sm" style="width:132px" value="${esc(defaultInputDate())}">
                            <input type="text" inputmode="numeric" data-wg-amt class="input input-sm text-right" placeholder="Số tiền (₫)" style="flex:1;min-width:100px">
                            <input type="text" data-wg-note class="input input-sm" placeholder="Ghi chú..." style="flex:1;min-width:90px">
                            <button type="button" class="btn btn-sm btn-primary" data-wg-addpay="${esc(w.id)}">+ Thêm</button>
                          </div>
                        </div>

                        ${
                          isOpen
                            ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line-soft)" class="stack-sm">
                                ${
                                  !pays.length
                                    ? `<div class="muted" style="font-size:12.5px">Chưa có khoản công nào trong ${esc(periodLabel())}.</div>`
                                    : pays
                                        .map(
                                          (p) => `
                                        <div class="flex-between" style="padding:5px 0;border-bottom:1px dashed var(--line-soft);font-size:13px">
                                          <div>
                                            <b>${fmtDate(p.createdAt)}</b>
                                            ${p.note ? `<span class="muted"> · ${esc(p.note)}</span>` : ''}
                                          </div>
                                          <div class="flex-row" style="gap:8px">
                                            <b style="color:var(--brand)">${vnd(p.amount)}</b>
                                            <button type="button" class="btn btn-icon-sm btn-danger" data-wg-delpay="${esc(w.id)}" data-pid="${esc(p.id)}">${icons.trash()}</button>
                                          </div>
                                        </div>`
                                        )
                                        .join('')
                                }
                                <div class="text-right">
                                  <button type="button" class="btn btn-sm btn-ghost" style="color:var(--danger)" data-wg-delworker="${esc(w.id)}">Xóa thợ "${esc(w.name)}"</button>
                                </div>
                              </div>`
                            : ''
                        }
                      </div>`;
                    })
                    .join('')
            }
          </div>`;
        })
        .join('')}
    </div>
  `;

  container.querySelectorAll('[data-wg-mode]').forEach((b) => {
    b.onclick = () => { periodMode = b.dataset.wgMode; renderWages(container); };
  });
  const yEl = container.querySelector('#wg-year');
  const mEl = container.querySelector('#wg-month');
  const dEl = container.querySelector('#wg-day');
  const fEl = container.querySelector('#wg-from');
  const tEl = container.querySelector('#wg-to');
  if (yEl) yEl.onchange = () => { year = Number(yEl.value) || new Date().getFullYear(); renderWages(container); };
  if (mEl) mEl.onchange = () => { month = Number(mEl.value); renderWages(container); };
  if (dEl) dEl.onchange = () => { day = dEl.value; renderWages(container); };
  if (fEl) fEl.onchange = () => { fromDay = fEl.value; renderWages(container); };
  if (tEl) tEl.onchange = () => { toDay = tEl.value; renderWages(container); };

  container.querySelector('#wg-od').onchange = (e) => { onlyWithData = e.target.checked; renderWages(container); };
  container.querySelector('#wg-mtab-btn').onclick = () => { showMonthlyTable = !showMonthlyTable; renderWages(container); };
  container.querySelector('#wg-grp-filter').onchange = (e) => { grpFilter = e.target.value; renderWages(container); };

  const qEl = container.querySelector('#wg-q');
  qEl.oninput = () => {
    searchQ = qEl.value;
    renderWages(container);
    const nx = container.querySelector('#wg-q');
    nx.focus();
    nx.setSelectionRange(nx.value.length, nx.value.length);
  };

  container.querySelector('#wg-add-worker').onclick = () => {
    const name = container.querySelector('#wg-new-name').value.trim();
    const grp = container.querySelector('#wg-new-grp').value;
    if (!name) return showToast('Nhập tên thợ.', 'warn');
    store.state.workers.push({ id: uid('w'), name, group: grp, createdAt: Date.now(), payments: [] });
    store.persist({ reason: 'add-worker' });
    renderWages(container);
    showToast(`Đã thêm thợ "${name}".`);
  };

  container.querySelectorAll('[data-wg-amt]').forEach((inp) => {
    inp.oninput = () => formatMoneyInput(inp);
  });
  container.querySelectorAll('[data-wg-tog]').forEach((el) => {
    el.onclick = () => {
      const id = el.dataset.wgTog;
      if (openWorkers.has(id)) openWorkers.delete(id);
      else openWorkers.add(id);
      renderWages(container);
    };
  });
  container.querySelectorAll('[data-wg-addpay]').forEach((b) => {
    b.onclick = () => {
      const card = b.closest('[data-wg-card]');
      const w = store.state.workers.find((x) => x.id === b.dataset.wgAddpay);
      const amt = parseDigits(card.querySelector('[data-wg-amt]').value);
      const dt = card.querySelector('[data-wg-dt]').value;
      const note = card.querySelector('[data-wg-note]').value.trim();
      if (!w || Number.isNaN(amt) || amt <= 0) return showToast('Nhập số tiền hợp lệ.', 'error');
      const ts = dt ? new Date(`${dt}T12:00:00`).getTime() : Date.now();
      w.payments = w.payments || [];
      const pid = uid('wp');
      w.payments.unshift({ id: pid, amount: amt, createdAt: ts, note });
      store.state.payHistory.unshift({ id: uid('ph'), type: 'add', coll: 'workers', empName: w.name, amount: amt, pid, time: Date.now() });
      store.persist({ reason: 'add-wage' });
      renderWages(container);
      showToast(`Đã cộng ${vnd(amt)} cho ${w.name}.`);
    };
  });
  container.querySelectorAll('[data-wg-delpay]').forEach((b) => {
    b.onclick = () => {
      const w = store.state.workers.find((x) => x.id === b.dataset.wgDelpay);
      if (!w) return;
      w.payments = (w.payments || []).filter((p) => p.id !== b.dataset.pid);
      store.persist({ reason: 'del-wage' });
      renderWages(container);
      showToast('Đã xóa khoản công.');
    };
  });
  container.querySelectorAll('[data-wg-delworker]').forEach((b) => {
    b.onclick = () => {
      const w = store.state.workers.find((x) => x.id === b.dataset.wgDelworker);
      if (!w) return;
      confirmDialog({
        message: `Xóa thợ "${w.name}"?`,
        confirmLabel: 'Xóa',
        onConfirm: () => {
          store.state.workers = store.state.workers.filter((x) => x.id !== w.id);
          store.persist({ reason: 'del-worker' });
          renderWages(container);
          showToast('Đã xóa thợ.');
        }
      });
    };
  });

  container.querySelector('#wg-csv-btn').onclick = () => {
    const rows = [['Tổ', 'Tên thợ', 'Số khoản', 'Tổng tiền']];
    for (const { w, pays, total } of enriched) {
      if (!pays.length) continue;
      const g = groups.find((x) => x.id === w.group)?.name || '';
      rows.push([g, w.name, pays.length, total]);
    }
    downloadCSV(`tien_tho_${todayISO()}.csv`, rows);
    showToast('Đã xuất CSV tiền thợ.');
  };
}

// ===== Máy tính tiền công thợ theo công đoạn (cộng thẳng vào Tiền thợ) =====
const CALC_CATS = [
  { id: 'cat', name: 'Tiền Cắt', groups: [{ title: 'Đồ bé', layers: 'Số Lớp', rows: [['Số Size đồ bé', 500, 1], ['Số Lớp lẻ', 500, 0]] }, { title: 'Đồ lớn', layers: 'Số Lớp', rows: [['Số Size', 1000, 1], ['Số Lớp lẻ', 1000, 0]] }, { title: 'Ngày công', rows: [['Số ngày công', 100000, 0]] }] },
  { id: 'may', name: 'Tiền May', groups: [{ title: 'Thường', layers: 'Số Lớp', rows: [['Số Size 0 → 7', 5500, 1], ['Số Size 8 → 18', 6000, 1], ['Số Lớp 0 → 7 lẻ', 5500, 0], ['Số Lớp 8 → 18 lẻ', 6000, 0]] }, { title: 'Đùi', layers: 'Số Lớp', rows: [['Số Size 0 → 7 ĐÙI', 6000, 1], ['Số Size 8 → 18 ĐÙI', 6500, 1], ['Số Lớp 0 → 7 Đùi lẻ', 6000, 0], ['Số Lớp 8 → 18 Đùi lẻ', 6500, 0]] }] },
  { id: 'khuy', name: 'Tiền Khuy A Minh', layers: 'Số Lớp', groups: [{ title: 'Khuy', rows: [['Số Size 1 nút', 500, 1], ['Số Size 4 nút', 2000, 0], ['Số Size 1 nút lẻ', 500, 0]] }] },
  { id: 'ui', name: 'Tiền Ủi', layers: 'Số Lớp', groups: [{ title: 'Ủi', rows: [['Số Size 0 → 16', 1100, 1], ['Số Size 17 → 18', 1600, 1], ['Đồ lớn', 1600, 1], ['Nhung', 2100, 1], ['Số Size 0 → 16 lẻ', 1100, 0]] }] },
  { id: 'uiam', name: 'Tiền Ủi A Minh', layers: 'Số Lớp', groups: [{ title: 'Thường', rows: [['Số Size 0 → 12', 1200, 1], ['Số Size 13 → 18', 1600, 1], ['Số Size 0 → 12 lẻ', 1200, 0]] }, { title: 'Nút', rows: [['Số Size 0 → 12 Nút', 1700, 1], ['Số Size 13 → 18 Nút', 2100, 1], ['Số Size 0 → 12 Nút lẻ', 1700, 0]] }] },
  { id: 'diep', name: 'C Diệp', layers: 'Số Lớp', groups: [{ title: 'Trai', rows: [['Số Size 0 → 7 trai', 7000, 1], ['Số Size 8 → 18 trai', 7500, 1]] }, { title: 'Gái', rows: [['Số Size 0 → 7 gái', 6600, 1], ['Số Size 8 → 18 gái', 7100, 1]] }, { title: 'Đùi / Lửng', rows: [['Số Size Đùi lớn', 9600, 1], ['Số Size lửng, td', 10100, 1]] }] }
];

let calcCatId = 'cat';
let calcWorkerId = '';
let calcDate = todayISO();
const calcState = {};

export function renderWageCalculator(container, { onOpenWages } = {}) {
  const workers = store.state.workers.slice().sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const cat = CALC_CATS.find((c) => c.id === calcCatId) || CALC_CATS[0];
  const st = calcState[cat.id] || (calcState[cat.id] = { qty: {}, layers: {} });
  const rates = store.state.wageRates || (store.state.wageRates = {});
  const rateOf = (k, base) => (rates[cat.id]?.[k] != null ? num(rates[cat.id][k]) : base);

  let grandTotal = 0;
  const details = [];
  const groupsHtml = cat.groups
    .map((g, gi) => {
      const layerVal = num(g.layers ? st.layers[`g${gi}`] : st.layers.top);
      let sub = 0;
      const rowsHtml = g.rows
        .map((r, ri) => {
          const k = `${gi}_${ri}`;
          const unit = rateOf(k, r[1]);
          const q = num(st.qty[k]);
          const mult = r[2] ? layerVal : 1;
          const amt = q * mult * unit;
          sub += amt;
          if (q > 0) details.push({ group: g.title, name: r[0], quantity: q, layers: r[2] ? layerVal : 0, unitPrice: unit, amount: amt });
          return `
          <div style="display:grid;grid-template-columns:1fr 96px 96px 100px;gap:8px;align-items:center;padding:6px 0;border-top:1px dashed var(--line-soft)">
            <div>
              <div style="font-weight:600;font-size:13px">${esc(r[0])}</div>
              ${r[2] ? `<div class="muted" style="font-size:11px">Số lượng × số lớp</div>` : ''}
            </div>
            <input type="number" min="0" data-wc-price="${k}" value="${unit}" class="input input-sm text-right" aria-label="Đơn giá">
            <input type="number" min="0" step="any" data-wc-qty="${k}" value="${esc(st.qty[k] ?? '')}" placeholder="0" class="input input-sm text-right" aria-label="Số lượng">
            <div class="text-right" data-wc-amt="${k}" style="font-weight:700;color:var(--brand);font-size:13px">${vnd(amt)}</div>
          </div>`;
        })
        .join('');
      grandTotal += sub;
      return `
      <div class="card card-pad" style="background:var(--surface-2)">
        <div class="flex-between" style="margin-bottom:6px">
          <b style="color:var(--brand)">${esc(g.title)}</b>
          <b data-wc-sub="${gi}">${vnd(sub)}</b>
        </div>
        ${
          g.layers
            ? `<div class="flex-between" style="margin-bottom:8px;padding:6px 8px;border-radius:8px;background:var(--surface)">
                <span style="font-size:12.5px;font-weight:600">${esc(g.layers)}</span>
                <input type="number" min="0" step="any" data-wc-layer="g${gi}" value="${esc(st.layers[`g${gi}`] ?? '')}" placeholder="0" class="input input-sm text-right" style="width:100px">
              </div>`
            : ''
        }
        ${rowsHtml}
      </div>`;
    })
    .join('');

  const worker = workers.find((w) => w.id === calcWorkerId);
  const recent = (worker?.payments || []).filter((p) => p.source === 'wage-calculator').slice(0, 10);

  container.innerHTML = `
    <div class="stack">
      <div class="card card-pad">
        <div style="display:grid;grid-template-columns:1fr 180px auto;gap:10px;align-items:end">
          <div>
            <label class="field-label">Thợ nhận công *</label>
            <select id="wc-worker" class="select">
              <option value="">-- Chọn thợ --</option>
              ${workers.map((w) => `<option value="${esc(w.id)}" ${calcWorkerId === w.id ? 'selected' : ''}>${esc(w.name)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label">Ngày công *</label>
            <input id="wc-date" type="date" class="input" value="${esc(calcDate)}">
          </div>
          <button type="button" class="btn btn-primary" id="wc-save">${icons.plus()} Cộng vào Tiền thợ</button>
        </div>
      </div>

      <div class="grid-2-1">
        <div class="card card-pad stack">
          <div class="flex-between">
            <div class="chip-row">
              ${CALC_CATS.map((c) => `<button type="button" class="chip ${c.id === cat.id ? 'active' : ''}" data-wc-cat="${c.id}">${esc(c.name)}</button>`).join('')}
            </div>
            <button type="button" class="btn btn-sm btn-ghost" id="wc-clear">${icons.rotateCcw()} Xóa nhập</button>
          </div>
          ${
            cat.layers
              ? `<div class="flex-between card card-pad" style="background:var(--surface-2);padding:8px 12px">
                  <b>${esc(cat.layers)}</b>
                  <input type="number" min="0" step="any" data-wc-layer="top" value="${esc(st.layers.top ?? '')}" placeholder="0" class="input input-sm text-right" style="width:110px">
                </div>`
              : ''
          }
          <div class="stack-sm">${groupsHtml}</div>
          <div class="flex-between" style="padding:10px 14px;border-radius:10px;background:var(--brand-soft)">
            <b>Tổng tiền công (${esc(cat.name)})</b>
            <b id="wc-total" style="font-size:20px;color:var(--brand)">${vnd(grandTotal)}</b>
          </div>
        </div>

        <aside class="card card-pad stack">
          <div class="flex-between">
            <h3 class="card-title">Lịch sử tính của thợ</h3>
            <button type="button" class="btn btn-sm btn-soft" id="wc-open-wages">Mở Tiền thợ</button>
          </div>
          ${
            !worker
              ? `<p class="muted" style="font-size:13px">Chọn thợ ở trên để xem các lần tính công đã cộng.</p>`
              : !recent.length
              ? `<p class="muted" style="font-size:13px">Chưa có khoản tính công nào cho ${esc(worker.name)}.</p>`
              : recent
                  .map(
                    (p) => `
                  <div class="flex-between" style="padding:7px 0;border-bottom:1px solid var(--line-soft);font-size:12.5px">
                    <div>
                      <b>${esc(p.calculation?.categoryName || p.note)}</b>
                      <div class="muted" style="font-size:11px">${fmtDate(p.createdAt)}</div>
                    </div>
                    <b style="color:var(--brand)">${vnd(p.amount)}</b>
                  </div>`
                  )
                  .join('')
          }
        </aside>
      </div>
    </div>
  `;

  container.querySelector('#wc-worker').onchange = (e) => { calcWorkerId = e.target.value; renderWageCalculator(container, { onOpenWages }); };
  container.querySelector('#wc-date').onchange = (e) => { calcDate = e.target.value || todayISO(); };
  container.querySelector('#wc-open-wages').onclick = () => onOpenWages?.();
  container.querySelectorAll('[data-wc-cat]').forEach((b) => {
    b.onclick = () => { calcCatId = b.dataset.wcCat; renderWageCalculator(container, { onOpenWages }); };
  });
  container.querySelector('#wc-clear').onclick = () => { calcState[cat.id] = { qty: {}, layers: {} }; renderWageCalculator(container, { onOpenWages }); };

  const recomputeDOM = () => {
    let gTot = 0;
    cat.groups.forEach((g, gi) => {
      const lv = num(g.layers ? st.layers[`g${gi}`] : st.layers.top);
      let sub = 0;
      g.rows.forEach((r, ri) => {
        const k = `${gi}_${ri}`;
        const amt = num(st.qty[k]) * (r[2] ? lv : 1) * rateOf(k, r[1]);
        sub += amt;
        const aEl = container.querySelector(`[data-wc-amt="${k}"]`);
        if (aEl) aEl.textContent = vnd(amt);
      });
      gTot += sub;
      const sEl = container.querySelector(`[data-wc-sub="${gi}"]`);
      if (sEl) sEl.textContent = vnd(sub);
    });
    const tEl = container.querySelector('#wc-total');
    if (tEl) tEl.textContent = vnd(gTot);
  };

  container.querySelectorAll('[data-wc-layer]').forEach((inp) => {
    inp.oninput = () => { st.layers[inp.dataset.wcLayer] = inp.value; recomputeDOM(); };
  });
  container.querySelectorAll('[data-wc-qty]').forEach((inp) => {
    inp.oninput = () => { st.qty[inp.dataset.wcQty] = inp.value; recomputeDOM(); };
  });
  container.querySelectorAll('[data-wc-price]').forEach((inp) => {
    inp.oninput = () => {
      const k = inp.dataset.wcPrice;
      const val = num(inp.value);
      (rates[cat.id] || (rates[cat.id] = {}))[k] = val;
      recomputeDOM();
    };
    inp.onchange = () => store.persist({ recordAudit: false, reason: 'wage-rates' });
  });

  container.querySelector('#wc-save').onclick = () => {
    if (!worker) return showToast('Vui lòng chọn thợ nhận công.', 'error');
    if (grandTotal <= 0) return showToast('Nhập số lượng để tính tiền công trước khi lưu.', 'warn');
    const ts = new Date(`${calcDate}T12:00:00`).getTime();
    const pid = uid('wp');
    worker.payments = worker.payments || [];
    worker.payments.unshift({
      id: pid,
      amount: Math.round(grandTotal),
      createdAt: ts,
      note: `Tính công · ${cat.name}`,
      source: 'wage-calculator',
      calculation: { categoryId: cat.id, categoryName: cat.name, lines: details }
    });
    store.state.payHistory.unshift({ id: uid('ph'), type: 'add', coll: 'workers', empName: worker.name, amount: Math.round(grandTotal), pid, time: Date.now() });
    calcState[cat.id] = { qty: {}, layers: {} };
    store.persist({ reason: 'calc-wage' });
    renderWageCalculator(container, { onOpenWages });
    showToast(`Đã cộng ${vnd(grandTotal)} vào Tiền thợ của ${worker.name}.`);
  };
}
