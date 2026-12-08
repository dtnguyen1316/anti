import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, uid, vnd, todayISO, dayKey, dayLabel, fmtDateTime } from '../utils.js';
import { showToast, openModal, confirmDialog, openInvoiceModal, renderPager } from '../ui.js';

const state = {
  export: { from: '', to: '', q: '', page: 1 },
  import: { from: '', to: '', q: '', page: 1 }
};
const PAGE_SIZE = 12;

function openEditOrderModal(order, onDone) {
  if (order.paid) {
    return showToast('Không thể sửa đơn đã thanh toán. Hãy hủy thanh toán trước.', 'warn');
  }
  let rows = (order.items || []).map((i) => ({ ...i }));
  let custId = order.customerId || store.findCustomerForOrder(order)?.id || '';

  const renderBody = (el) => {
    const custs = store.state.customers.slice().sort((a, b) => a.name.localeCompare(b.name, 'vi'));
    const prods = store.state.products;
    const sub = rows.reduce((s, r) => s + num(r.qty) * num(r.price), 0);
    const tax = num(order.tax) > 0 && num(order.taxRate) > 0 ? Math.round((sub * num(order.taxRate)) / 100) : 0;
    const total = Math.max(0, sub - num(order.orderDiscount) + num(order.shippingFee) + tax);

    el.querySelector('#eo-body').innerHTML = `
      <div class="stack">
        <div>
          <label class="field-label">Khách hàng *</label>
          <select id="eo-cust" class="select">
            <option value="">— Chọn khách hàng —</option>
            ${custs.map((c) => `<option value="${esc(c.id)}" ${String(custId) === String(c.id) ? 'selected' : ''}>${esc(c.name)} (${esc(c.group || 'Chưa phân nhóm')})</option>`).join('')}
          </select>
        </div>
        <div>
          <div class="flex-between" style="margin-bottom:6px">
            <label class="field-label" style="margin:0">Hàng hóa trong đơn</label>
            <button type="button" class="btn btn-sm btn-soft" id="eo-add-row">${icons.plus()} Thêm mặt hàng</button>
          </div>
          <div class="stack-sm">
            ${rows
              .map(
                (r, idx) => `
              <div style="display:grid;grid-template-columns:1fr 78px 115px 32px;gap:6px;align-items:center">
                <select class="select select-sm" data-eo-prod="${idx}">
                  <option value="">— Chọn SP —</option>
                  ${prods.map((p) => `<option value="${esc(p.id)}" ${String(r.id) === String(p.id) ? 'selected' : ''}>${esc(p.name)} (tồn ${num(p.stock)})</option>`).join('')}
                </select>
                <input type="number" min="1" class="input input-sm text-center" data-eo-qty="${idx}" value="${num(r.qty)}">
                <input type="number" min="0" class="input input-sm text-right" data-eo-price="${idx}" value="${num(r.price)}">
                <button type="button" class="btn btn-icon-sm btn-danger" data-eo-rm="${idx}">${icons.trash()}</button>
              </div>`
              )
              .join('')}
          </div>
        </div>
        <div class="card card-pad" style="background:var(--surface-2)">
          <div class="flex-between">
            <span class="muted">Tổng tiền sau sửa</span>
            <b style="font-size:17px;color:var(--brand)">${vnd(total)}</b>
          </div>
        </div>
      </div>
    `;

    el.querySelector('#eo-cust').onchange = (e) => (custId = e.target.value);
    el.querySelector('#eo-add-row').onclick = () => {
      rows.push({ id: '', code: '', name: '', qty: 1, price: 0, cost: 0 });
      renderBody(el);
    };
    el.querySelectorAll('[data-eo-prod]').forEach((s) => {
      s.onchange = () => {
        const idx = Number(s.dataset.eoProd);
        const p = store.state.products.find((x) => String(x.id) === String(s.value));
        if (p) rows[idx] = { ...rows[idx], id: p.id, code: p.code, name: p.name, price: num(p.sellPrice), cost: num(p.importPrice) };
        renderBody(el);
      };
    });
    el.querySelectorAll('[data-eo-qty]').forEach((i) => {
      i.onchange = () => { rows[Number(i.dataset.eoQty)].qty = Math.max(1, num(i.value)); renderBody(el); };
    });
    el.querySelectorAll('[data-eo-price]').forEach((i) => {
      i.onchange = () => { rows[Number(i.dataset.eoPrice)].price = Math.max(0, num(i.value)); renderBody(el); };
    });
    el.querySelectorAll('[data-eo-rm]').forEach((b) => {
      b.onclick = () => { rows.splice(Number(b.dataset.eoRm), 1); renderBody(el); };
    });
  };

  openModal({
    title: `Sửa đơn hàng · ${order.id}`,
    subtitle: 'Tồn kho và Tiền Gối Đầu sẽ tự động điều chỉnh theo chênh lệch.',
    size: 'lg',
    body: `<div id="eo-body"></div>`,
    foot: `
      <button type="button" class="btn btn-ghost" data-close>Hủy</button>
      <button type="button" class="btn btn-primary" id="eo-save">${icons.check()} Lưu thay đổi</button>
    `,
    onMount: (el, close) => {
      renderBody(el);
      el.querySelector('#eo-save').onclick = () => {
        const cust = store.state.customers.find((c) => String(c.id) === String(custId));
        if (!cust) return showToast('Vui lòng chọn khách hàng.', 'error');
        if (!rows.length || rows.some((r) => !r.id || num(r.qty) <= 0)) {
          return showToast('Đơn cần ít nhất 1 mặt hàng hợp lệ.', 'error');
        }
        // Check available stock = current + old order qty
        const oldItems = order.items || [];
        const oldQtyMap = new Map();
        oldItems.forEach((i) => oldQtyMap.set(String(i.id), (oldQtyMap.get(String(i.id)) || 0) + num(i.qty)));
        const needMap = new Map();
        rows.forEach((r) => needMap.set(String(r.id), (needMap.get(String(r.id)) || 0) + num(r.qty)));

        for (const [pid, need] of needMap.entries()) {
          const p = store.state.products.find((x) => String(x.id) === pid);
          if (!p) return showToast('Có sản phẩm không còn tồn tại.', 'error');
          const avail = num(p.stock) + (oldQtyMap.get(pid) || 0);
          if (need > avail) return showToast(`"${p.name}": tối đa ${avail}, đơn cần ${need}.`, 'error');
        }

        // Restore old stock then deduct new
        oldItems.forEach((i) => {
          const p = store.state.products.find((x) => String(x.id) === String(i.id));
          if (p) p.stock = Math.round((num(p.stock) + num(i.qty)) * 100) / 100;
        });
        rows.forEach((r) => {
          const p = store.state.products.find((x) => String(x.id) === String(r.id));
          if (p) p.stock = Math.round((num(p.stock) - num(r.qty)) * 100) / 100;
        });

        const oldTotal = num(order.total);
        const oldCust = store.findCustomerForOrder(order);
        const sub = rows.reduce((s, r) => s + num(r.qty) * num(r.price), 0);
        const tax = num(order.tax) > 0 && num(order.taxRate) > 0 ? Math.round((sub * num(order.taxRate)) / 100) : 0;
        const nextTotal = Math.max(0, sub - num(order.orderDiscount) + num(order.shippingFee) + tax);

        if (order.debtAdded) {
          if (oldCust && String(oldCust.id) === String(cust.id)) {
            const diff = nextTotal - oldTotal;
            if (diff) store.postDebt(cust, 'saleedit', diff, order.id);
          } else {
            if (oldCust && oldTotal) store.postDebt(oldCust, 'saleedit', -oldTotal, order.id);
            if (nextTotal) store.postDebt(cust, 'saleedit', nextTotal, order.id);
          }
        }

        order.partner = cust.name;
        order.customerId = cust.id;
        order.items = rows;
        order.totalQty = rows.reduce((s, r) => s + num(r.qty), 0);
        order.subtotal = sub;
        if (tax) order.tax = tax;
        order.total = nextTotal;
        order.editedAt = Date.now();

        store.persist({ reason: 'edit-order' });
        close();
        onDone?.();
        showToast(`Đã cập nhật đơn ${order.id}.`);
      };
    }
  });
}

// NEW FEATURE: Trả hàng / Hoàn kho trực tiếp từ đơn bán cũ
function openReturnModal(order, onDone) {
  const qtys = (order.items || []).map(() => 0);
  openModal({
    title: `Trả hàng từ đơn ${order.id}`,
    subtitle: `Khách: ${order.partner} · Chọn số lượng khách trả lại để hoàn vào kho & trừ doanh thu/nợ.`,
    body: `
      <div class="stack-sm">
        ${(order.items || [])
          .map(
            (it, i) => `
          <div class="flex-between card card-pad" style="padding:8px 12px">
            <div class="min-w-0">
              <div style="font-weight:600;font-size:13px">${esc(it.name)}</div>
              <div class="muted" style="font-size:11.5px">Đã mua: ${num(it.qty)} · Giá: ${vnd(it.price)}</div>
            </div>
            <input type="number" min="0" max="${num(it.qty)}" value="0" data-ret-qty="${i}" class="input input-sm text-center" style="width:76px;font-weight:700">
          </div>`
          )
          .join('')}
        <div id="ret-summary" class="muted" style="font-size:13px;text-align:right;padding-top:6px">Tổng hoàn: <b>0 ₫</b></div>
      </div>
    `,
    foot: `
      <button type="button" class="btn btn-ghost" data-close>Hủy</button>
      <button type="button" class="btn btn-primary" id="ret-ok">${icons.rotateCcw()} Xác nhận trả hàng</button>
    `,
    onMount: (el, close) => {
      const calcReturn = (returnedSubtotal) => {
        const subtotalBefore = num(order.subtotal) || (order.items || []).reduce((sum, it) => sum + num(it.qty) * num(it.price), 0);
        const discountBefore = Math.min(subtotalBefore, Math.max(0, num(order.orderDiscount)));
        const taxBefore = Math.max(0, num(order.tax));
        const taxableBefore = Math.max(0, subtotalBefore - discountBefore);
        const discountRefund = subtotalBefore > 0
          ? Math.min(discountBefore, Math.round(discountBefore * returnedSubtotal / subtotalBefore))
          : 0;
        const taxRefund = taxableBefore > 0
          ? Math.min(taxBefore, Math.round(taxBefore * Math.max(0, returnedSubtotal - discountRefund) / taxableBefore))
          : 0;
        const oldTotal = num(order.total);
        const nextSubtotal = Math.max(0, subtotalBefore - returnedSubtotal);
        const nextDiscount = Math.max(0, discountBefore - discountRefund);
        const nextTax = Math.max(0, taxBefore - taxRefund);
        const nextTotal = Math.max(0, nextSubtotal - nextDiscount + num(order.shippingFee) + nextTax);
        return {
          oldTotal,
          nextSubtotal,
          nextDiscount,
          nextTax,
          nextTotal,
          refundAmt: Math.max(0, oldTotal - nextTotal)
        };
      };
      const updateSum = () => {
        const returnedSubtotal = (order.items || []).reduce((sum, it, idx) => sum + qtys[idx] * num(it.price), 0);
        const { refundAmt } = calcReturn(returnedSubtotal);
        el.querySelector('#ret-summary').innerHTML = `Số tiền hoàn/giảm nợ: <b style="color:var(--brand)">${vnd(refundAmt)}</b>`;
      };
      el.querySelectorAll('[data-ret-qty]').forEach((inp) => {
        inp.oninput = () => {
          const i = Number(inp.dataset.retQty);
          const max = num(order.items[i].qty);
          qtys[i] = Math.min(max, Math.max(0, parseInt(inp.value, 10) || 0));
          updateSum();
        };
      });
      el.querySelector('#ret-ok').onclick = () => {
        const returned = [];
        let returnedSubtotal = 0;
        (order.items || []).forEach((it, idx) => {
          const q = qtys[idx];
          if (q > 0) {
            returned.push({ it, q });
            returnedSubtotal += q * num(it.price);
          }
        });
        if (!returned.length) return showToast('Chưa chọn số lượng trả.', 'warn');

        const { oldTotal, nextSubtotal, nextDiscount, nextTax, nextTotal, refundAmt } = calcReturn(returnedSubtotal);

        for (const { it, q } of returned) {
          const p = store.state.products.find((x) => String(x.id) === String(it.id));
          if (p) p.stock = Math.round((num(p.stock) + q) * 100) / 100;
          it.qty = num(it.qty) - q;
        }
        order.items = order.items.filter((it) => num(it.qty) > 0);
        order.totalQty = order.items.reduce((s, i) => s + num(i.qty), 0);
        order.subtotal = nextSubtotal;
        order.orderDiscount = nextDiscount;
        order.tax = nextTax;
        order.total = nextTotal;

        const cust = store.findCustomerForOrder(order);
        if (cust && order.debtAdded && refundAmt > 0) {
          if (order.paid) {
            const adjustment = {
              id: uid('dl'),
              t: Date.now(),
              type: 'saleedit',
              amt: -refundAmt,
              bal: num(cust.debt),
              note: order.id,
              paid: true
            };
            cust.debtLog = [adjustment, ...(cust.debtLog || [])].slice(0, 150);
            order.paidLines = [...new Set([...(order.paidLines || []), adjustment.id])];
          } else {
            store.postDebt(cust, 'saleedit', -refundAmt, order.id);
          }
        }
        if (order.paid && refundAmt > 0) {
          order.paidAmt = Math.max(0, num(order.paidAmt || oldTotal) - refundAmt);
          order.refundedAmt = num(order.refundedAmt) + refundAmt;
        }
        store.logStockAdjustments(
          returned.map(({ it, q }) => {
            const p = store.state.products.find((x) => String(x.id) === String(it.id));
            const cur = num(p?.stock);
            return { id: it.id, code: it.code, name: it.name, oldStock: cur - q, newStock: cur };
          }),
          `Khách trả hàng (${order.id})`
        );

        store.persist({ reason: 'return-order' });
        close();
        onDone?.();
        showToast(`Đã nhận trả hàng và hoàn kho ${vnd(refundAmt)}.`);
      };
    }
  });
}

function deleteTx(tx, onDone) {
  if (tx.type === 'ADJUST') return showToast('Phiếu điều chỉnh tồn kho chỉ để tra cứu.', 'warn');
  if (tx.type === 'IMPORT') {
    for (const it of tx.items || []) {
      const p = store.state.products.find((x) => String(x.id) === String(it.id));
      if (p && num(p.stock) < num(it.qty)) {
        return showToast(`Không thể xóa phiếu nhập vì "${p.name}" chỉ còn ${num(p.stock)}.`, 'error');
      }
    }
  }
  confirmDialog({
    title: `Xóa giao dịch ${tx.id}?`,
    message: 'Hệ thống sẽ hoàn lại số lượng tồn kho (và Tiền Gối Đầu nếu có) tương ứng.',
    confirmLabel: 'Xóa giao dịch',
    onConfirm: () => {
      for (const it of tx.items || []) {
        const p = store.state.products.find((x) => String(x.id) === String(it.id));
        if (!p) continue;
        if (tx.type === 'EXPORT') p.stock = Math.round((num(p.stock) + num(it.qty)) * 100) / 100;
        else {
          p.stock = Math.round((num(p.stock) - num(it.qty)) * 100) / 100;
          if (it.prevImportPrice != null) p.importPrice = it.prevImportPrice;
        }
      }
      if (tx.type === 'IMPORT' && tx.fabric) {
        const fp = store.state.products.find((x) => String(x.id) === String(tx.fabric.id));
        if (fp) fp.stock = Math.round((num(fp.stock) + num(tx.fabric.qty)) * 100) / 100;
      }
      if (tx.type === 'EXPORT' && tx.debtAdded && !tx.paid) {
        const c = store.findCustomerForOrder(tx);
        if (c && num(tx.total)) store.postDebt(c, 'saledel', -num(tx.total), tx.id);
      }
      store.state.history = store.state.history.filter((h) => !(h.id === tx.id && h.timestamp === tx.timestamp));
      store.persist({ reason: 'delete-tx' });
      onDone?.();
      showToast('Đã xóa giao dịch và cập nhật tồn kho.');
    }
  });
}

export function renderHistory(container, kind = 'export') {
  const st = state[kind];
  const isExport = kind === 'export';
  const q = fold(st.q);
  const fromTs = st.from ? new Date(`${st.from}T00:00:00`).getTime() : 0;
  const toTs = st.to ? new Date(`${st.to}T23:59:59.999`).getTime() : Infinity;

  const list = store.state.history
    .filter((h) => {
      if (isExport ? h.type !== 'EXPORT' : h.type !== 'IMPORT' && h.type !== 'ADJUST') return false;
      const t = num(h.timestamp);
      if (t < fromTs || t > toTs) return false;
      if (q) {
        const hay = fold(`${h.id} ${h.partner} ${(h.items || []).map((i) => i.name).join(' ')}`);
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => num(b.timestamp) - num(a.timestamp));

  const totalPages = Math.max(1, Math.ceil(list.length / PAGE_SIZE));
  st.page = Math.min(Math.max(1, st.page), totalPages);
  const slice = list.slice((st.page - 1) * PAGE_SIZE, st.page * PAGE_SIZE);

  // Group slice by day
  const groups = [];
  let curGroup = null;
  for (const tx of slice) {
    const k = dayKey(tx.timestamp);
    if (!curGroup || curGroup.key !== k) {
      curGroup = { key: k, items: [], sum: 0 };
      groups.push(curGroup);
    }
    curGroup.items.push(tx);
    if (tx.type !== 'ADJUST') curGroup.sum += num(tx.total);
  }

  const totalAmount = list.reduce((s, h) => s + (h.type === 'ADJUST' ? 0 : num(h.total)), 0);

  container.innerHTML = `
    <div class="stack">
      <div class="card card-pad stack-sm">
        <div class="flex-between">
          <div class="card-title">
            ${isExport ? icons.receipt() : icons.history()}
            ${isExport ? 'Lịch sử bán hàng' : 'Lịch sử nhập kho &amp; điều chỉnh'}
            <span class="tag emerald">${list.length} ${isExport ? 'đơn' : 'phiếu'}</span>
            <span class="tag blue">${vnd(totalAmount)}</span>
          </div>
          <div class="input-wrap" style="width:240px;max-width:100%">
            ${icons.search('lead')}
            <input id="hs-q" type="search" class="input input-sm" placeholder="Tìm mã, đối tác, SP..." value="${esc(st.q)}">
          </div>
        </div>
        <div class="flex-row" style="gap:6px">
          <input type="date" id="hs-from" class="input input-sm" style="width:140px" value="${esc(st.from)}">
          <span class="muted">→</span>
          <input type="date" id="hs-to" class="input input-sm" style="width:140px" value="${esc(st.to)}">
          <button type="button" class="chip" data-hs-preset="today">Hôm nay</button>
          <button type="button" class="chip" data-hs-preset="7">7 ngày</button>
          <button type="button" class="chip" data-hs-preset="month">Tháng này</button>
          <button type="button" class="chip" data-hs-preset="clear">Tất cả</button>
        </div>
      </div>

      <div class="card" style="overflow:hidden">
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>Mã &amp; Giờ</th>
                <th>${isExport ? 'Khách hàng' : 'NCC / Lý do'}</th>
                <th>Chi tiết mặt hàng</th>
                <th class="text-right">Tổng tiền</th>
                <th class="text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${
                !slice.length
                  ? `<tr><td colspan="5" class="text-center muted" style="padding:36px">Không có giao dịch nào trong khoảng thời gian này.</td></tr>`
                  : groups
                      .map(
                        (g) => `
                      <tr class="group-head">
                        <td colspan="5">
                          <div class="flex-between">
                            <span>${esc(dayLabel(g.key))} (${g.items.length})</span>
                            ${g.sum ? `<span style="color:var(--brand)">${vnd(g.sum)}</span>` : ''}
                          </div>
                        </td>
                      </tr>
                      ${g.items
                        .map((tx) => {
                          const its = tx.items || [];
                          const first = its[0];
                          const more = its.length - 1;
                          const pr = isExport ? store.calcOrderProfit(tx) : null;
                          return `
                          <tr>
                            <td>
                              <div style="font-weight:700">${esc(tx.id)}</div>
                              <div class="flex-row" style="gap:4px;margin-top:2px">
                                <span class="muted" style="font-size:11.5px">${fmtDateTime(tx.timestamp).split(' ')[1] || ''}</span>
                                ${isExport ? `<span class="tag ${tx.paid ? 'emerald' : 'amber'}">${tx.paid ? 'Đã TT' : 'Chưa TT'}</span>` : tx.type === 'ADJUST' ? `<span class="tag amber">Kiểm/ĐC</span>` : ''}
                              </div>
                            </td>
                            <td style="font-weight:600">${esc(tx.partner || '—')}</td>
                            <td>
                              ${
                                first
                                  ? `<div><b>${esc(first.name)}</b> <span class="muted">${tx.type === 'ADJUST' ? `${num(first.oldStock)}→${num(first.newStock)}` : `×${num(first.qty)}`}</span>${more > 0 ? ` <span class="tag emerald">+${more}</span>` : ''}</div>`
                                  : '<span class="muted">—</span>'
                              }
                            </td>
                            <td class="text-right">
                              ${
                                tx.type === 'ADJUST'
                                  ? '<span class="muted">—</span>'
                                  : `<div style="font-weight:700;color:${isExport ? 'var(--brand)' : 'var(--ink)'}">${vnd(tx.total)}</div>
                                     ${pr ? `<div style="font-size:11px;color:var(--indigo)">Lãi: ${vnd(pr.profit)}</div>` : ''}`
                              }
                            </td>
                            <td class="text-center">
                              <div class="flex-row" style="justify-content:center;gap:4px">
                                <button type="button" class="btn btn-icon-sm btn-ghost" data-tx-view="${esc(tx.id)}" data-tx-ts="${num(tx.timestamp)}" title="Xem chi tiết / In">${icons.eye()}</button>
                                ${
                                  isExport
                                    ? `
                                      <button type="button" class="btn btn-icon-sm ${tx.paid ? 'btn-soft' : 'btn-amber'}" data-tx-pay="${esc(tx.id)}" data-tx-ts="${num(tx.timestamp)}" title="${tx.paid ? 'Hủy thanh toán' : 'Thanh toán đơn'}">${icons.banknote()}</button>
                                      ${tx.paid ? '' : `<button type="button" class="btn btn-icon-sm btn-ghost" data-tx-edit="${esc(tx.id)}" data-tx-ts="${num(tx.timestamp)}" title="Sửa đơn">${icons.edit()}</button>`}
                                      <button type="button" class="btn btn-icon-sm btn-ghost" data-tx-ret="${esc(tx.id)}" data-tx-ts="${num(tx.timestamp)}" title="Khách trả hàng">${icons.rotateCcw()}</button>
                                    `
                                    : ''
                                }
                                ${tx.type !== 'ADJUST' ? `<button type="button" class="btn btn-icon-sm btn-danger" data-tx-del="${esc(tx.id)}" data-tx-ts="${num(tx.timestamp)}" title="Xóa">${icons.trash()}</button>` : ''}
                              </div>
                            </td>
                          </tr>`;
                        })
                        .join('')}
                    `
                      )
                      .join('')
              }
            </tbody>
          </table>
        </div>
        ${renderPager(list.length, st.page, PAGE_SIZE, null, isExport ? 'đơn' : 'phiếu')}
      </div>
    </div>
  `;

  const findTx = (id, ts) => store.state.history.find((h) => h.id === id && num(h.timestamp) === num(ts));

  const qEl = container.querySelector('#hs-q');
  qEl.oninput = () => {
    st.q = qEl.value;
    st.page = 1;
    renderHistory(container, kind);
    const nx = container.querySelector('#hs-q');
    nx.focus();
    nx.setSelectionRange(nx.value.length, nx.value.length);
  };
  container.querySelector('#hs-from').onchange = (e) => { st.from = e.target.value; st.page = 1; renderHistory(container, kind); };
  container.querySelector('#hs-to').onchange = (e) => { st.to = e.target.value; st.page = 1; renderHistory(container, kind); };
  container.querySelectorAll('[data-hs-preset]').forEach((b) => {
    b.onclick = () => {
      const p = b.dataset.hsPreset;
      const n = new Date();
      if (p === 'today') st.from = st.to = todayISO(n);
      else if (p === '7') {
        const a = new Date(n);
        a.setDate(n.getDate() - 6);
        st.from = todayISO(a);
        st.to = todayISO(n);
      } else if (p === 'month') {
        st.from = todayISO(new Date(n.getFullYear(), n.getMonth(), 1));
        st.to = todayISO(n);
      } else {
        st.from = st.to = '';
      }
      st.page = 1;
      renderHistory(container, kind);
    };
  });

  container.querySelectorAll('[data-tx-view]').forEach((b) => {
    b.onclick = () => {
      const tx = findTx(b.dataset.txView, b.dataset.txTs);
      if (tx) openInvoiceModal(tx);
    };
  });
  container.querySelectorAll('[data-tx-pay]').forEach((b) => {
    b.onclick = () => {
      const tx = findTx(b.dataset.txPay, b.dataset.txTs);
      if (!tx) return;
      if (!tx.paid) {
        const dry = store.payOrder(tx, true);
        confirmDialog({
          title: `Thanh toán đơn ${tx.id}?`,
          message: dry.on ? `Đơn ${vnd(tx.total)} của ${dry.customer.name}. Tiền gối đầu sẽ tự giảm ${vnd(dry.amt)}.` : `Đánh dấu đơn ${tx.id} đã thanh toán?`,
          confirmLabel: 'Thanh toán',
          danger: false,
          onConfirm: () => {
            store.payOrder(tx);
            store.persist({ reason: 'pay-order' });
            renderHistory(container, kind);
            showToast(`Đã thanh toán đơn ${tx.id}.`);
          }
        });
      } else {
        confirmDialog({
          title: `Hủy thanh toán đơn ${tx.id}?`,
          message: 'Trạng thái đơn sẽ chuyển về chưa thanh toán và hoàn lại Tiền Gối Đầu nếu có.',
          confirmLabel: 'Hủy thanh toán',
          onConfirm: () => {
            store.unpayOrder(tx);
            store.persist({ reason: 'unpay-order' });
            renderHistory(container, kind);
            showToast(`Đã hủy thanh toán đơn ${tx.id}.`);
          }
        });
      }
    };
  });
  container.querySelectorAll('[data-tx-edit]').forEach((b) => {
    b.onclick = () => {
      const tx = findTx(b.dataset.txEdit, b.dataset.txTs);
      if (tx) openEditOrderModal(tx, () => renderHistory(container, kind));
    };
  });
  container.querySelectorAll('[data-tx-ret]').forEach((b) => {
    b.onclick = () => {
      const tx = findTx(b.dataset.txRet, b.dataset.txTs);
      if (tx) openReturnModal(tx, () => renderHistory(container, kind));
    };
  });
  container.querySelectorAll('[data-tx-del]').forEach((b) => {
    b.onclick = () => {
      const tx = findTx(b.dataset.txDel, b.dataset.txTs);
      if (tx) deleteTx(tx, () => renderHistory(container, kind));
    };
  });
  container.querySelectorAll('[data-pg]').forEach((b) => {
    b.onclick = () => {
      st.page = Number(b.dataset.pg);
      renderHistory(container, kind);
    };
  });
}
