import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, todayISO, fmtDate, fmtDateTime, uid, parseDigits, formatMoneyInput } from '../utils.js';
import { showToast, confirmDialog } from '../ui.js';
import { downloadCSV } from '../export.js';

let subTab = 'list'; // 'list' | 'hist'
let year = new Date().getFullYear();
let onlyWithData = true;
let searchQ = '';
const openIds = new Set();

export function renderToaCK(container) {
  const emps = store.state.employees || [];
  const hist = (store.state.payHistory || []).filter((h) => h.coll === 'employees');
  const q = fold(searchQ);

  const rows = emps.map((e) => {
    const pays = (e.payments || []).filter((p) => new Date(num(p.createdAt)).getFullYear() === year);
    const total = pays.reduce((s, p) => s + num(p.amount), 0);
    return { e, pays, total };
  });

  const grandUnpaid = rows.reduce((s, r) => s + r.total, 0);
  const totalPaidYear = hist
    .filter((h) => h.type === 'paid' && new Date(num(h.time)).getFullYear() === year)
    .reduce((s, h) => s + num(h.amount), 0);

  const shown = rows.filter(({ e, pays }) => {
    if (q && !fold(e.name).includes(q)) return false;
    if (!q && onlyWithData && !pays.length) return false;
    return true;
  });

  container.innerHTML = `
    <div class="stack">
      <div class="seg-tabs" style="max-width:360px">
        <button type="button" class="seg-tab ${subTab === 'list' ? 'active' : ''}" data-ck-tab="list">Danh sách Toa CK</button>
        <button type="button" class="seg-tab ${subTab === 'hist' ? 'active' : ''}" data-ck-tab="hist">Lịch sử (${hist.length})</button>
      </div>

      ${
        subTab === 'list'
          ? `
            <div class="kpi-grid" style="grid-template-columns:repeat(3,minmax(0,1fr))">
              <div class="kpi-card"><div class="kpi-label">Số nhân viên</div><div class="kpi-val">${emps.length}</div></div>
              <div class="kpi-card"><div class="kpi-label">Chưa thanh toán (${year})</div><div class="kpi-val amber">${vnd(grandUnpaid)}</div></div>
              <div class="kpi-card"><div class="kpi-label">Đã thanh toán (${year})</div><div class="kpi-val emerald">${vnd(totalPaidYear)}</div></div>
            </div>

            <div class="card card-pad stack-sm">
              <div class="flex-between">
                <div class="flex-row" style="gap:8px">
                  <input id="ck-year" type="number" class="input input-sm" style="width:86px" value="${year}">
                  <label class="flex-row" style="font-size:12.5px;cursor:pointer">
                    <input type="checkbox" id="ck-od" ${onlyWithData ? 'checked' : ''}> Chỉ hiện có dữ liệu
                  </label>
                </div>
                <div class="flex-row" style="gap:6px">
                  <button type="button" class="btn btn-sm btn-ghost" id="ck-sync-workers">Lấy từ Tiền thợ</button>
                  <button type="button" class="btn btn-sm btn-ghost" id="ck-csv">${icons.download()} Xuất CSV</button>
                </div>
              </div>
              <div class="flex-row" style="gap:8px">
                <div class="input-wrap" style="flex:1;min-width:170px">
                  ${icons.search('lead')}
                  <input id="ck-q" type="search" class="input input-sm" placeholder="Tìm nhân viên..." value="${esc(searchQ)}">
                </div>
                <input id="ck-new-name" class="input input-sm" placeholder="Tên nhân viên mới..." style="width:190px">
                <button type="button" class="btn btn-sm btn-primary" id="ck-add-emp">${icons.plus()} Thêm NV</button>
              </div>
            </div>

            <div class="stack-sm">
              ${
                !shown.length
                  ? `<div class="card card-pad text-center muted">Chưa có khoản nào phù hợp.</div>`
                  : shown
                      .map(({ e, pays, total }) => {
                        const isOpen = openIds.has(e.id);
                        return `
                        <div class="card card-pad" data-ck-card="${esc(e.id)}">
                          <div style="display:grid;grid-template-columns:minmax(160px,1fr) 125px minmax(0,1.6fr);gap:10px;align-items:center">
                            <div data-ck-tog="${esc(e.id)}" style="cursor:pointer">
                              <b>${isOpen ? '▾' : '▸'} ${esc(e.name)}</b>
                              <span class="muted" style="font-size:12px"> (${pays.length} khoản)</span>
                            </div>
                            <div class="text-right" style="font-weight:700;color:#d97706">${vnd(total)}</div>
                            <div class="flex-row" style="gap:6px">
                              <input type="date" data-ck-dt class="input input-sm" style="width:132px" value="${todayISO()}">
                              <input type="text" inputmode="numeric" data-ck-amt class="input input-sm text-right" placeholder="Số tiền (₫)" style="flex:1;min-width:100px">
                              <button type="button" class="btn btn-sm btn-primary" data-ck-add="${esc(e.id)}">+ Thêm</button>
                            </div>
                          </div>
                          ${
                            isOpen
                              ? `<div style="margin-top:10px;padding-top:10px;border-top:1px solid var(--line-soft)" class="stack-sm">
                                  ${
                                    !pays.length
                                      ? `<div class="muted" style="font-size:12.5px">Chưa có khoản nào năm ${year}.</div>`
                                      : pays
                                          .map(
                                            (p) => `
                                          <div class="flex-between" style="padding:5px 0;border-bottom:1px dashed var(--line-soft);font-size:13px">
                                            <div>
                                              <b>${fmtDate(p.createdAt)}</b>
                                              ${p.note ? `<span class="muted"> · ${esc(p.note)}</span>` : ''}
                                            </div>
                                            <div class="flex-row" style="gap:6px">
                                              <b style="color:var(--brand)">${vnd(p.amount)}</b>
                                              <button type="button" class="btn btn-sm btn-soft" data-ck-paid="${esc(e.id)}" data-pid="${esc(p.id)}">Đã CK</button>
                                              <button type="button" class="btn btn-icon-sm btn-danger" data-ck-del="${esc(e.id)}" data-pid="${esc(p.id)}">${icons.trash()}</button>
                                            </div>
                                          </div>`
                                          )
                                          .join('')
                                  }
                                </div>`
                              : ''
                          }
                        </div>`;
                      })
                      .join('')
              }
            </div>
          `
          : `
            <div class="card" style="overflow:hidden">
              <div class="table-wrap">
                <table class="tbl">
                  <thead><tr><th>Thời gian</th><th>Nhân viên</th><th>Trạng thái</th><th class="text-right">Số tiền</th></tr></thead>
                  <tbody>
                    ${
                      !hist.length
                        ? `<tr><td colspan="4" class="text-center muted" style="padding:32px">Chưa có lịch sử Toa CK.</td></tr>`
                        : hist
                            .slice(0, 60)
                            .map(
                              (h) => `
                            <tr>
                              <td class="muted">${esc(fmtDateTime(h.time))}</td>
                              <td><b>${esc(h.empName)}</b></td>
                              <td><span class="tag ${h.type === 'paid' ? 'emerald' : h.type === 'deleted' ? 'rose' : 'blue'}">${h.type === 'paid' ? 'Đã thanh toán' : h.type === 'deleted' ? 'Đã xóa' : 'Thêm khoản'}</span></td>
                              <td class="text-right" style="font-weight:700">${vnd(h.amount)}</td>
                            </tr>`
                            )
                            .join('')
                    }
                  </tbody>
                </table>
              </div>
            </div>
          `
      }
    </div>
  `;

  container.querySelectorAll('[data-ck-tab]').forEach((b) => {
    b.onclick = () => { subTab = b.dataset.ckTab; renderToaCK(container); };
  });

  if (subTab === 'list') {
    container.querySelector('#ck-year').onchange = (e) => { year = Number(e.target.value) || new Date().getFullYear(); renderToaCK(container); };
    container.querySelector('#ck-od').onchange = (e) => { onlyWithData = e.target.checked; renderToaCK(container); };
    const qEl = container.querySelector('#ck-q');
    qEl.oninput = () => {
      searchQ = qEl.value;
      renderToaCK(container);
      const nx = container.querySelector('#ck-q');
      nx.focus();
      nx.setSelectionRange(nx.value.length, nx.value.length);
    };

    container.querySelector('#ck-add-emp').onclick = () => {
      const name = container.querySelector('#ck-new-name').value.trim();
      if (!name) return showToast('Nhập tên nhân viên.', 'warn');
      store.state.employees.push({ id: uid('e'), name, createdAt: Date.now(), payments: [] });
      store.persist({ reason: 'add-emp' });
      renderToaCK(container);
      showToast(`Đã thêm "${name}".`);
    };

    container.querySelector('#ck-sync-workers').onclick = () => {
      const have = new Set(emps.map((e) => fold(e.name)));
      let added = 0;
      store.state.workers.forEach((w) => {
        if (!have.has(fold(w.name))) {
          emps.push({ id: uid('e'), name: w.name, createdAt: Date.now(), payments: [] });
          have.add(fold(w.name));
          added++;
        }
      });
      if (!added) return showToast('Tất cả thợ đều đã có trong Toa CK.');
      store.persist({ reason: 'sync-emp' });
      renderToaCK(container);
      showToast(`Đã thêm ${added} nhân viên từ Tiền thợ.`);
    };

    container.querySelector('#ck-csv').onclick = () => {
      const data = [['Nhân viên', 'Số khoản', 'Chưa thanh toán']];
      rows.filter((r) => r.pays.length).forEach((r) => data.push([r.e.name, r.pays.length, r.total]));
      downloadCSV(`toa_ck_${year}.csv`, data);
      showToast('Đã xuất CSV Toa CK.');
    };

    container.querySelectorAll('[data-ck-amt]').forEach((inp) => { inp.oninput = () => formatMoneyInput(inp); });
    container.querySelectorAll('[data-ck-tog]').forEach((el) => {
      el.onclick = () => {
        const id = el.dataset.ckTog;
        if (openIds.has(id)) openIds.delete(id);
        else openIds.add(id);
        renderToaCK(container);
      };
    });
    container.querySelectorAll('[data-ck-add]').forEach((b) => {
      b.onclick = () => {
        const card = b.closest('[data-ck-card]');
        const e = emps.find((x) => x.id === b.dataset.ckAdd);
        const amt = parseDigits(card.querySelector('[data-ck-amt]').value);
        const dt = card.querySelector('[data-ck-dt]').value;
        if (!e || Number.isNaN(amt) || amt <= 0) return showToast('Nhập số tiền hợp lệ.', 'error');
        const pid = uid('ep');
        e.payments = e.payments || [];
        e.payments.unshift({ id: pid, amount: amt, createdAt: dt ? new Date(`${dt}T12:00:00`).getTime() : Date.now() });
        store.state.payHistory.unshift({ id: uid('ph'), type: 'add', coll: 'employees', empName: e.name, amount: amt, pid, time: Date.now() });
        store.persist({ reason: 'add-ck' });
        renderToaCK(container);
        showToast(`Đã thêm ${vnd(amt)} cho ${e.name}.`);
      };
    });
    container.querySelectorAll('[data-ck-paid]').forEach((b) => {
      b.onclick = () => {
        const e = emps.find((x) => x.id === b.dataset.ckPaid);
        const p = e?.payments?.find((x) => x.id === b.dataset.pid);
        if (!e || !p) return;
        e.payments = e.payments.filter((x) => x.id !== p.id);
        store.state.payHistory.unshift({ id: uid('ph'), type: 'paid', coll: 'employees', empName: e.name, amount: p.amount, pid: p.id, time: Date.now() });
        store.persist({ reason: 'paid-ck' });
        renderToaCK(container);
        showToast(`Đã thanh toán CK ${vnd(p.amount)} cho ${e.name}.`);
      };
    });
    container.querySelectorAll('[data-ck-del]').forEach((b) => {
      b.onclick = () => {
        const e = emps.find((x) => x.id === b.dataset.ckDel);
        const p = e?.payments?.find((x) => x.id === b.dataset.pid);
        if (!e || !p) return;
        confirmDialog({
          message: `Xóa khoản ${vnd(p.amount)} của ${e.name}?`,
          confirmLabel: 'Xóa',
          onConfirm: () => {
            e.payments = e.payments.filter((x) => x.id !== p.id);
            store.state.payHistory.unshift({ id: uid('ph'), type: 'deleted', coll: 'employees', empName: e.name, amount: p.amount, pid: p.id, time: Date.now() });
            store.persist({ reason: 'del-ck' });
            renderToaCK(container);
          }
        });
      };
    });
  }
}
