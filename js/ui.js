import { icons } from './icons.js';
import { esc, num, vnd, fmtDateTime, vietQrUrl } from './utils.js';
import { store } from './store.js';
import { downloadXLSX } from './export.js';

// ===== Toast Notifications =====
export function showToast(msg, type = 'success', action = null) {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast-item ${type}`;
  const icon = type === 'error' ? icons.alert() : type === 'warn' ? icons.alert() : icons.check();
  el.innerHTML = `
    <span style="color:${type === 'error' ? '#fca5a5' : type === 'warn' ? '#fcd34d' : '#6ee7b7'};display:flex">${icon}</span>
    <span style="flex:1">${esc(msg)}</span>
    ${action ? `<button type="button" class="btn btn-sm btn-ghost" style="height:26px;font-size:11.5px;background:rgba(255,255,255,.12);color:#fff;border-color:rgba(255,255,255,.2)">${esc(action.label)}</button>` : ''}
  `;
  if (action) {
    el.querySelector('button').onclick = () => {
      action.onClick();
      el.remove();
    };
  }
  stack.appendChild(el);
  const ms = type === 'error' ? 5500 : action ? 7000 : 3200;
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(6px)';
    el.style.transition = 'all .18s ease';
    setTimeout(() => el.remove(), 200);
  }, ms);
}

// ===== Modal System =====
export function openModal({ title, subtitle = '', body = '', foot = '', size = '', onMount = null }) {
  const host = document.getElementById('modal-host');
  if (!host) return null;
  const wrap = document.createElement('div');
  wrap.className = 'modal-backdrop';
  wrap.innerHTML = `
    <div class="modal-panel ${size}" role="dialog" aria-modal="true">
      <div class="modal-head">
        <div class="min-w-0">
          <h3 style="font-size:15px;font-weight:700;color:var(--ink)">${esc(title)}</h3>
          ${subtitle ? `<p class="muted" style="font-size:12px;margin-top:2px">${esc(subtitle)}</p>` : ''}
        </div>
        <button type="button" class="btn btn-icon-sm btn-ghost" data-close aria-label="Đóng">${icons.x()}</button>
      </div>
      <div class="modal-body">${body}</div>
      ${foot ? `<div class="modal-foot">${foot}</div>` : ''}
    </div>
  `;
  const close = () => {
    wrap.remove();
    document.removeEventListener('keydown', onKey);
  };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
  };
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap || e.target.closest('[data-close]')) close();
  });
  document.addEventListener('keydown', onKey);
  host.appendChild(wrap);
  if (onMount) onMount(wrap, close);
  return { el: wrap, close };
}

export function confirmDialog({ title = 'Xác nhận', message, confirmLabel = 'Xác nhận', danger = true, onConfirm }) {
  openModal({
    title,
    size: 'sm',
    body: `<p style="font-size:13.5px;color:var(--ink-2);line-height:1.5">${esc(message)}</p>`,
    foot: `
      <button type="button" class="btn btn-ghost" data-close>Hủy</button>
      <button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="cfm-ok">${esc(confirmLabel)}</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#cfm-ok').onclick = () => {
        close();
        onConfirm?.();
      };
    }
  });
}

// ===== Pagination Helper =====
export function renderPager(total, page, pageSize, onPage, noun = 'mục') {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total <= pageSize) return '';
  const cur = Math.min(Math.max(1, page), pages);
  const from = (cur - 1) * pageSize + 1;
  const to = Math.min(cur * pageSize, total);
  const nums = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - cur) <= 1) nums.push(i);
  }
  let btns = `<button type="button" class="btn btn-sm btn-ghost" data-pg="${cur - 1}" ${cur <= 1 ? 'disabled' : ''}>${icons.chevronL()}</button>`;
  let last = 0;
  for (const n of nums) {
    if (last && n - last > 1) btns += `<span class="muted" style="padding:0 4px">…</span>`;
    btns += `<button type="button" class="btn btn-sm ${n === cur ? 'btn-primary' : 'btn-ghost'}" data-pg="${n}">${n}</button>`;
    last = n;
  }
  btns += `<button type="button" class="btn btn-sm btn-ghost" data-pg="${cur + 1}" ${cur >= pages ? 'disabled' : ''}>${icons.chevronR()}</button>`;
  return `
    <div class="pager">
      <span>Hiển thị <b>${from}–${to}</b> / ${total} ${esc(noun)}</span>
      <div class="flex-row" style="gap:4px">${btns}</div>
    </div>
  `;
}

// ===== Invoice / Receipt Detail & Print Modal (with VietQR support!) =====
export function openInvoiceModal(tx, { isPreview = false, onConfirmSale = null } = {}) {
  const s = store.state.settings || {};
  const isExport = tx.type === 'EXPORT';
  const isImport = tx.type === 'IMPORT';
  const isAdjust = tx.type === 'ADJUST';
  const titleMap = {
    EXPORT: isPreview ? 'XEM TRƯỚC HÓA ĐƠN' : 'HÓA ĐƠN BÁN HÀNG',
    IMPORT: 'PHIẾU NHẬP KHO',
    ADJUST: 'PHIẾU ĐIỀU CHỈNH TỒN KHO'
  };
  const cust = isExport ? store.findCustomerForOrder(tx) : null;
  const items = tx.items || [];
  const totalQty = items.reduce((sum, i) => sum + num(i.qty), 0);
  const profitInfo = isExport ? store.calcOrderProfit(tx) : null;
  const qrUrl = isExport && !isAdjust && s.bankId && s.accountNo
    ? vietQrUrl(s.bankId, s.accountNo, tx.total, `TT ${tx.id}`, s.accountName)
    : '';

  const rowsHtml = items
    .map((it, idx) => {
      if (isAdjust) {
        const diff = num(it.newStock) - num(it.oldStock);
        return `<tr>
          <td>${idx + 1}</td>
          <td><b>${esc(it.name)}</b><div class="muted" style="font-size:11.5px">${esc(it.code || '')}</div></td>
          <td class="text-right">${num(it.oldStock)}</td>
          <td class="text-right">${num(it.newStock)}</td>
          <td class="text-right" style="font-weight:700;color:${diff >= 0 ? 'var(--brand)' : 'var(--danger)'}">${diff > 0 ? '+' : ''}${diff}</td>
        </tr>`;
      }
      const unit = isImport ? num(it.importPrice) : num(it.price);
      return `<tr>
        <td>${idx + 1}</td>
        <td><b>${esc(it.name)}</b>${it.code ? `<div class="muted" style="font-size:11.5px">${esc(it.code)}</div>` : ''}</td>
        <td class="text-center">${num(it.qty)}</td>
        <td class="text-right">${vnd(unit)}</td>
        <td class="text-right" style="font-weight:600">${vnd(num(it.qty) * unit)}</td>
      </tr>`;
    })
    .join('');

  const body = `
    <div id="printable-doc" style="background:var(--surface);color:var(--ink);padding:4px">
      <div style="text-align:center;border-bottom:1px solid var(--line);padding-bottom:12px;margin-bottom:12px">
        <div style="font-size:11.5px;color:var(--muted);font-weight:600">${esc(s.storeName || 'KHO & BÁN HÀNG PRO')}</div>
        ${s.storeAddress || s.storePhone ? `<div style="font-size:11px;color:var(--muted)">${esc([s.storeAddress, s.storePhone].filter(Boolean).join(' · '))}</div>` : ''}
        <h2 style="font-size:19px;font-weight:700;color:var(--brand);margin-top:6px">${titleMap[tx.type] || 'CHỨNG TỪ'}</h2>
        <div style="font-size:12px;color:var(--muted);margin-top:3px">
          Mã: <b style="color:var(--ink)">${esc(tx.id)}</b> · ${esc(fmtDateTime(tx.timestamp))}
          ${tx.paid ? `<span class="tag emerald" style="margin-left:6px">Đã thanh toán</span>` : isExport && !isPreview ? `<span class="tag amber" style="margin-left:6px">Chưa thanh toán</span>` : ''}
        </div>
      </div>

      <div class="flex-between" style="font-size:13px;margin-bottom:12px">
        <div>
          <div><span class="muted">${isExport ? 'Khách hàng:' : isImport ? 'Nhà cung cấp:' : 'Lý do:'}</span> <b>${esc(tx.partner || '—')}</b></div>
          ${cust?.phone ? `<div class="muted" style="font-size:12px">SĐT: ${esc(cust.phone)}</div>` : ''}
          ${cust?.address ? `<div class="muted" style="font-size:12px">Địa chỉ: ${esc(cust.address)}</div>` : ''}
          ${tx.note ? `<div class="muted" style="font-size:12px">Ghi chú: ${esc(tx.note)}</div>` : ''}
          ${tx.fabric ? `<div class="muted" style="font-size:12px">Vải tiêu hao: ${esc(tx.fabric.name)} (${num(tx.fabric.qty)})</div>` : ''}
        </div>
        ${qrUrl ? `<div style="text-align:center"><img src="${esc(qrUrl)}" alt="VietQR chuyển khoản" style="width:92px;height:92px;border-radius:8px;border:1px solid var(--line);background:#fff" onerror="this.style.display='none'"><div style="font-size:10px;color:var(--muted)">Quét VietQR</div></div>` : ''}
      </div>

      <div class="table-wrap" style="border:1px solid var(--line);border-radius:10px">
        <table class="tbl">
          <thead>
            <tr>
              <th style="width:38px">#</th>
              <th>Mặt hàng</th>
              ${isAdjust ? '<th class="text-right">Tồn cũ</th><th class="text-right">Tồn mới</th><th class="text-right">Lệch</th>' : `<th class="text-center">SL</th><th class="text-right">${isImport ? 'Giá nhập' : 'Đơn giá'}</th><th class="text-right">Thành tiền</th>`}
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>

      ${
        !isAdjust
          ? `<div style="margin-top:12px;padding-top:10px;border-top:1px dashed var(--line);font-size:13px" class="stack-sm">
              <div class="flex-between"><span class="muted">Tổng số lượng</span><b>${totalQty.toLocaleString('vi-VN')} sản phẩm (${items.length} mặt hàng)</b></div>
              ${num(tx.subtotal) > 0 && (num(tx.tax) > 0 || num(tx.orderDiscount) > 0 || num(tx.shippingFee) > 0) ? `<div class="flex-between"><span class="muted">Tạm tính</span><span>${vnd(tx.subtotal)}</span></div>` : ''}
              ${num(tx.orderDiscount) > 0 ? `<div class="flex-between"><span class="muted">Chiết khấu đơn</span><span style="color:var(--brand)">−${vnd(tx.orderDiscount)}</span></div>` : ''}
              ${num(tx.shippingFee) > 0 ? `<div class="flex-between"><span class="muted">Phí giao hàng</span><span>+${vnd(tx.shippingFee)}</span></div>` : ''}
              ${num(tx.tax) > 0 ? `<div class="flex-between"><span class="muted">Thuế (${num(tx.taxRate)}%)</span><span style="color:#d97706">+${vnd(tx.tax)}</span></div>` : ''}
              <div class="flex-between" style="padding-top:8px;border-top:1.5px solid var(--ink);font-size:16px">
                <b>${isImport ? 'Tổng tiền nhập' : 'Tổng thanh toán'}</b>
                <b style="color:var(--brand)">${vnd(tx.total)}</b>
              </div>
              ${num(tx.cashReceived) > 0 ? `<div class="flex-between muted" style="font-size:12px"><span>Khách đưa: ${vnd(tx.cashReceived)}</span><span>Tiền thối: ${vnd(Math.max(0, num(tx.cashReceived) - num(tx.total)))}</span></div>` : ''}
              ${isExport && profitInfo ? `<div class="no-print flex-between" style="margin-top:6px;padding:7px 10px;border-radius:8px;background:var(--indigo-soft);color:var(--indigo);font-size:12px"><span>Lãi gộp nội bộ (không in)</span><b>${vnd(profitInfo.profit)}${profitInfo.estimated ? ' (ước tính)' : ''}</b></div>` : ''}
            </div>`
          : ''
      }
      ${s.invoiceFooter && !isAdjust ? `<p style="text-align:center;font-size:11.5px;color:var(--muted);margin-top:16px">${esc(s.invoiceFooter)}</p>` : ''}
    </div>
  `;

  const foot = isPreview
    ? `
      <button type="button" class="btn btn-ghost" data-close>Quay lại sửa</button>
      <button type="button" class="btn btn-primary" id="preview-confirm-btn">${icons.check()} Thanh toán &amp; xuất kho</button>
    `
    : `
      <button type="button" class="btn btn-ghost" data-close>Đóng</button>
      <button type="button" class="btn btn-ghost" id="inv-xlsx-btn">${icons.download()} Xuất Excel</button>
      <button type="button" class="btn btn-primary" id="inv-print-btn">${icons.print()} In / Lưu PDF</button>
    `;

  openModal({
    title: isPreview ? 'Xem trước hóa đơn' : `${tx.id} · ${tx.partner || 'Chứng từ'}`,
    size: 'lg',
    body,
    foot,
    onMount: (el, close) => {
      if (isPreview) {
        el.querySelector('#preview-confirm-btn').onclick = () => {
          close();
          onConfirmSale?.();
        };
      } else {
        el.querySelector('#inv-print-btn').onclick = () => window.print();
        el.querySelector('#inv-xlsx-btn').onclick = () => {
          const aoa = [
            [titleMap[tx.type] || 'CHỨNG TỪ'],
            ['Mã', tx.id],
            ['Thời gian', fmtDateTime(tx.timestamp)],
            ['Đối tác', tx.partner || ''],
            [],
            isAdjust ? ['STT', 'Mã', 'Tên sản phẩm', 'Tồn cũ', 'Tồn mới', 'Chênh lệch'] : ['STT', 'Mã', 'Tên sản phẩm', 'SL', 'Đơn giá', 'Thành tiền'],
            ...items.map((it, i) =>
              isAdjust
                ? [i + 1, it.code || '', it.name, num(it.oldStock), num(it.newStock), num(it.newStock) - num(it.oldStock)]
                : [i + 1, it.code || '', it.name, num(it.qty), isImport ? num(it.importPrice) : num(it.price), num(it.qty) * (isImport ? num(it.importPrice) : num(it.price))]
            )
          ];
          if (!isAdjust) aoa.push([], ['', '', '', '', 'Tổng cộng', num(tx.total)]);
          downloadXLSX(`${tx.type}_${tx.id}.xlsx`, 'ChiTiet', aoa);
          showToast('Đã tải file Excel chứng từ.');
        };
      }
    }
  });
}
