import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, todayISO, uid, similarityScore, parseDigits } from '../utils.js';
import { showToast, openModal, confirmDialog, openInvoiceModal } from '../ui.js';
import { downloadXLSX, readSpreadsheetFile } from '../export.js';
import { TG_EXCLUDE } from '../seed.js';

const TG_SET = TG_EXCLUDE.map((s) => fold(s).replace(/[^a-z0-9]+/g, ' ').trim());
const tgMatch = (s) => {
  const n = fold(s).replace(/[^a-z0-9]+/g, ' ').trim();
  return Boolean(n) && TG_SET.some((x) => n === x || n.startsWith(`${x} `));
};

let cart = [];
let searchQ = '';
let catFilter = '';
let selectedCustId = '';
let pendingNewCustName = '';
let applyTax = false;
let applyTG = false;
let discountType = 'vnd'; // 'vnd' | 'pct'
let discountValue = 0;
let shippingFee = 0;
let paymentMethod = 'debt'; // 'debt' | 'cash' | 'transfer'
let cashReceived = 0;
let orderDate = todayISO();

function isTgExcluded(item) {
  if (item.fabricStock) return true;
  if (tgMatch(item.name)) return true;
  const p = store.state.products.find((x) => String(x.id) === String(item.id));
  if (p?.fabricStock) return true;
  return tgMatch(item.category || p?.category || '');
}

function addToCart(productId, qtyToAdd = 1) {
  const p = store.state.products.find((x) => String(x.id) === String(productId));
  if (!p || num(p.stock) <= 0) {
    showToast('Sản phẩm đã hết hàng.', 'error');
    return;
  }
  const existing = cart.find((i) => String(i.id) === String(p.id));
  if (existing) {
    if (existing.qty + qtyToAdd > num(p.stock)) {
      showToast(`"${p.name}" chỉ còn ${num(p.stock)} trong kho.`, 'error');
      return;
    }
    existing.qty += qtyToAdd;
  } else {
    const item = {
      id: p.id,
      code: p.code || '',
      name: p.name,
      category: p.category,
      fabricStock: Boolean(p.fabricStock),
      basePrice: num(p.sellPrice),
      price: num(p.sellPrice),
      cost: num(p.importPrice),
      qty: Math.min(qtyToAdd, num(p.stock)),
      tgDelta: 0
    };
    if (applyTG && !isTgExcluded(item)) {
      const d = Math.min(1000, Math.max(0, item.price));
      item.tgDelta = d;
      item.price -= d;
    }
    cart.push(item);
  }
  updatePOS();
}

function toggleTG(checked) {
  applyTG = checked;
  for (const item of cart) {
    if (checked) {
      if (!item.tgDelta && !isTgExcluded(item)) {
        const d = Math.min(1000, Math.max(0, item.price));
        item.tgDelta = d;
        item.price -= d;
      }
    } else if (item.tgDelta) {
      item.price += item.tgDelta;
      item.tgDelta = 0;
    }
  }
  updatePOS();
}

function calcSummary() {
  const subtotal = cart.reduce((s, i) => s + num(i.qty) * num(i.price), 0);
  const totalQty = cart.reduce((s, i) => s + num(i.qty), 0);
  const discAmt =
    discountType === 'pct'
      ? Math.round((subtotal * Math.min(100, Math.max(0, num(discountValue)))) / 100)
      : Math.min(subtotal, Math.max(0, num(discountValue)));
  const afterDisc = Math.max(0, subtotal - discAmt) + Math.max(0, num(shippingFee));
  const rate = store.getTaxConfig().rate;
  const tax = applyTax && afterDisc > 0 ? Math.round((afterDisc * rate) / 100) : 0;
  const grandTotal = afterDisc + tax;
  return { subtotal, totalQty, discAmt, rate, tax, grandTotal };
}

function clearCart() {
  cart = [];
  selectedCustId = '';
  pendingNewCustName = '';
  applyTax = false;
  applyTG = false;
  discountValue = 0;
  shippingFee = 0;
  cashReceived = 0;
  orderDate = todayISO();
  updatePOS();
}

function holdCurrentCart() {
  if (!cart.length) {
    showToast('Giỏ hàng đang trống.', 'warn');
    return;
  }
  const cust = store.state.customers.find((c) => c.id === selectedCustId);
  const label = cust ? cust.name : pendingNewCustName || `Đơn nháp #${store.heldCarts.length + 1}`;
  const next = [
    ...store.heldCarts,
    {
      id: uid('hold'),
      label,
      createdAt: Date.now(),
      cart: JSON.parse(JSON.stringify(cart)),
      selectedCustId,
      pendingNewCustName,
      applyTax,
      applyTG,
      discountType,
      discountValue,
      shippingFee,
      paymentMethod
    }
  ];
  store.saveHeldCarts(next);
  clearCart();
  showToast(`Đã treo "${label}". Bạn có thể tạo đơn khác ngay.`);
}

function resumeHeldCart(holdId) {
  const idx = store.heldCarts.findIndex((h) => h.id === holdId);
  if (idx === -1) return;
  const h = store.heldCarts[idx];
  if (cart.length) {
    holdCurrentCart();
  }
  cart = h.cart || [];
  selectedCustId = h.selectedCustId || '';
  pendingNewCustName = h.pendingNewCustName || '';
  applyTax = Boolean(h.applyTax);
  applyTG = Boolean(h.applyTG);
  discountType = h.discountType || 'vnd';
  discountValue = num(h.discountValue);
  shippingFee = num(h.shippingFee);
  paymentMethod = h.paymentMethod || 'debt';
  const rest = store.heldCarts.filter((x) => x.id !== holdId);
  store.saveHeldCarts(rest);
  updatePOS();
  showToast(`Đã mở lại đơn "${h.label}".`);
}

function buildDraftOrder() {
  const sum = calcSummary();
  const [yy, mm, dd] = (orderDate || todayISO()).split('-').map(Number);
  const now = new Date();
  const chosen = new Date(yy, (mm || 1) - 1, dd || 1, now.getHours(), now.getMinutes(), now.getSeconds());
  const ts = Number.isNaN(chosen.getTime()) ? Date.now() : chosen.getTime();
  const cust = store.state.customers.find((c) => c.id === selectedCustId);
  const partner = cust ? cust.name : pendingNewCustName || 'Khách lẻ';

  return {
    id: 'XEM-TRƯỚC',
    timestamp: ts,
    date: new Date(ts).toLocaleString('vi-VN'),
    type: 'EXPORT',
    partner,
    ...(cust ? { customerId: cust.id } : {}),
    items: cart.map((i) => ({ ...i })),
    totalQty: sum.totalQty,
    subtotal: sum.subtotal,
    orderDiscount: sum.discAmt,
    shippingFee: num(shippingFee),
    ...(applyTax && sum.tax > 0 ? { taxRate: sum.rate, tax: sum.tax } : {}),
    total: sum.grandTotal,
    paymentMethod,
    cashReceived: paymentMethod === 'cash' ? num(cashReceived) : 0
  };
}

function resolveCustomerBeforeCheckout(onResolved) {
  if (selectedCustId) {
    const cust = store.state.customers.find((c) => c.id === selectedCustId);
    if (cust) return onResolved(cust);
  }
  const typed = String(pendingNewCustName || '').trim().replace(/\s+/g, ' ');
  if (!typed) {
    showToast('Vui lòng chọn hoặc nhập tên khách hàng.', 'error');
    document.getElementById('pos-cust-input')?.focus();
    return;
  }
  const exact = store.state.customers.find((c) => fold(c.name) === fold(typed));
  if (exact) {
    selectedCustId = exact.id;
    pendingNewCustName = '';
    return onResolved(exact);
  }

  // Duplicate similarity check (>= 30%)
  const matches = store.state.customers
    .map((c) => ({ c, score: similarityScore(typed, c.name) }))
    .filter((x) => x.score >= 0.3)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const pickGroupModal = () => {
    const groups = store.state.customerGroups || [];
    openModal({
      title: 'Thêm nhanh khách hàng mới',
      subtitle: `Khách "${typed}" chưa có trong danh sách. Chọn nhóm để tạo tự động.`,
      size: 'sm',
      body: `
        <div class="stack">
          <div>
            <label class="field-label">Nhóm khách hàng *</label>
            <select id="qcg-sel" class="select">
              ${groups.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label">Hoặc tạo nhóm mới</label>
            <input id="qcg-new" class="input" placeholder="VD: Khách sỉ mới">
          </div>
          <div>
            <label class="field-label">Số điện thoại (tùy chọn)</label>
            <input id="qcg-phone" class="input" placeholder="090...">
          </div>
        </div>
      `,
      foot: `
        <button type="button" class="btn btn-ghost" data-close>Hủy</button>
        <button type="button" class="btn btn-primary" id="qcg-ok">Tạo &amp; Thanh toán</button>
      `,
      onMount: (el, close) => {
        el.querySelector('#qcg-ok').onclick = () => {
          const newGrp = el.querySelector('#qcg-new').value.trim();
          const grp = newGrp ? store.ensureCustomerGroup(newGrp) : el.querySelector('#qcg-sel').value;
          if (!grp) return showToast('Vui lòng chọn nhóm khách hàng.', 'error');
          const created = {
            id: uid('c'),
            code: store.nextCustomerCode(),
            name: typed,
            group: grp,
            phone: el.querySelector('#qcg-phone').value.trim(),
            address: '',
            note: '',
            debt: 0,
            debtLog: [],
            createdAt: Date.now()
          };
          store.state.customers.push(created);
          selectedCustId = created.id;
          pendingNewCustName = '';
          close();
          onResolved(created, true);
        };
      }
    });
  };

  if (matches.length) {
    openModal({
      title: 'Tên gần giống khách đã có',
      subtitle: `Tên mới "${typed}" có thể trùng với khách hàng bên dưới:`,
      size: 'sm',
      body: `
        <div class="stack-sm">
          ${matches
            .map(
              (m) => `
            <div class="flex-between card card-pad" style="padding:9px 12px">
              <div class="min-w-0">
                <div style="font-weight:600">${esc(m.c.name)}</div>
                <div class="muted" style="font-size:11.5px">${esc(m.c.group || 'Chưa phân nhóm')} ${m.c.phone ? '· ' + esc(m.c.phone) : ''}</div>
              </div>
              <div class="flex-row" style="gap:6px">
                <span class="tag ${m.score >= 0.7 ? 'rose' : 'amber'}">${Math.round(m.score * 100)}%</span>
                <button type="button" class="btn btn-sm btn-soft" data-pick-cust="${esc(m.c.id)}">Dùng khách này</button>
              </div>
            </div>`
            )
            .join('')}
        </div>
      `,
      foot: `
        <button type="button" class="btn btn-ghost" data-close>Hủy</button>
        <button type="button" class="btn btn-primary" id="dup-create-anyway">Vẫn tạo khách mới</button>
      `,
      onMount: (el, close) => {
        el.querySelectorAll('[data-pick-cust]').forEach((b) => {
          b.onclick = () => {
            const c = store.state.customers.find((x) => x.id === b.dataset.pickCust);
            close();
            if (c) {
              selectedCustId = c.id;
              pendingNewCustName = '';
              onResolved(c);
            }
          };
        });
        el.querySelector('#dup-create-anyway').onclick = () => {
          close();
          pickGroupModal();
        };
      }
    });
  } else {
    pickGroupModal();
  }
}

function finalizeSale(skipLossCheck = false) {
  if (!cart.length) {
    showToast('Giỏ hàng trống.', 'error');
    return;
  }

  // Validate stock
  const needed = new Map();
  for (const item of cart) {
    const p = store.state.products.find((x) => String(x.id) === String(item.id));
    if (!p) return showToast(`"${item.name}" không còn trong kho.`, 'error');
    if (num(item.qty) <= 0) return showToast(`Số lượng "${p.name}" không hợp lệ.`, 'error');
    needed.set(p.id, (needed.get(p.id) || 0) + num(item.qty));
  }
  for (const [pid, qty] of needed.entries()) {
    const p = store.state.products.find((x) => String(x.id) === String(pid));
    if (p && qty > num(p.stock)) {
      return showToast(`"${p.name}" chỉ còn ${num(p.stock)}, đơn cần ${qty}.`, 'error');
    }
  }

  // Check below-cost items
  const lossItems = cart.filter((i) => num(i.cost) > 0 && num(i.price) < num(i.cost));
  if (lossItems.length && !skipLossCheck) {
    const lossAmt = lossItems.reduce((s, i) => s + (num(i.cost) - num(i.price)) * num(i.qty), 0);
    confirmDialog({
      title: 'Cảnh báo bán dưới giá vốn',
      message: `Có ${lossItems.length} mặt hàng đang bán thấp hơn giá nhập (${lossItems.map((i) => i.name).join(', ')}). Lỗ ước tính ${vnd(lossAmt)}. Vẫn xuất đơn?`,
      confirmLabel: 'Vẫn thanh toán',
      danger: true,
      onConfirm: () => finalizeSale(true)
    });
    return;
  }

  resolveCustomerBeforeCheckout((customer, createdNew) => {
    const draft = buildDraftOrder();
    if (draft.timestamp > Date.now() + 60000) {
      return showToast('Ngày bán không được ở tương lai.', 'error');
    }

    // Deduct inventory
    const lines = cart.map((item) => {
      const p = store.state.products.find((x) => String(x.id) === String(item.id));
      p.stock = Math.round((num(p.stock) - num(item.qty)) * 100) / 100;
      return {
        id: p.id,
        code: p.code || '',
        name: p.name,
        qty: num(item.qty),
        price: num(item.price),
        cost: num(p.importPrice)
      };
    });

    const isImmediatePaid = paymentMethod === 'cash' || paymentMethod === 'transfer';
    const order = {
      ...draft,
      id: store.generateTxId('HD'),
      partner: customer.name,
      customerId: customer.id,
      items: lines,
      paid: isImmediatePaid,
      ...(isImmediatePaid ? { paidAt: Date.now(), paidAmt: draft.total } : {})
    };

    // If paymentMethod === 'debt' -> add to Tiền Gối Đầu; if immediate paid -> record directly without leaving debt
    if (paymentMethod === 'debt' && num(order.total) > 0) {
      store.postDebt(customer, 'sale', num(order.total), order.id);
      order.debtAdded = true;
    }

    store.state.history.unshift(order);
    store.persist({ reason: 'sale' });

    const limit = num(store.state.settings?.debtWarningLimit);
    if (limit > 0 && num(customer.debt) > limit) {
      showToast(`Lưu ý: Tiền gối đầu của ${customer.name} (${vnd(customer.debt)}) đã vượt ngưỡng ${vnd(limit)}.`, 'warn');
    }

    clearCart();
    openInvoiceModal(order);
    showToast(
      createdNew
        ? `Đã tạo khách "${customer.name}" và hoàn tất đơn ${order.id}.`
        : `Đã xuất đơn ${order.id} thành công!`
    );
  });
}

async function handleOrderExcelUpload(file) {
  try {
    const rows = await readSpreadsheetFile(file);
    if (!rows.length) return showToast('File không có dữ liệu hợp lệ.', 'error');
    let added = 0;
    const warnings = [];
    for (const r of rows) {
      const code = String(r['Mã SP'] || r['Ma SP'] || r['code'] || r['Code'] || '').trim();
      const rawQty = r['Số Lượng Mua *'] || r['Số Lượng Mua'] || r['Số Lượng'] || r['qty'] || r['SL'] || 0;
      const qty = parseInt(String(rawQty).replace(/[^\d]/g, ''), 10) || 0;
      if (!code || qty <= 0) continue;
      const p = store.state.products.find((x) => String(x.code).toLowerCase() === code.toLowerCase());
      if (!p) continue;
      if (num(p.stock) <= 0) {
        warnings.push(`${p.name} hết hàng`);
        continue;
      }
      const buyQty = Math.min(qty, num(p.stock));
      if (buyQty < qty) warnings.push(`${p.name} chỉ còn ${num(p.stock)}`);
      addToCart(p.id, buyQty);
      added++;
    }
    if (added) {
      showToast(`Đã thêm ${added} mặt hàng từ file vào giỏ.`);
      if (warnings.length) showToast('Lưu ý tồn kho: ' + warnings.join('; '), 'warn');
    } else {
      showToast('Không tìm thấy dòng có Mã SP và Số lượng mua > 0.', 'warn');
    }
  } catch (err) {
    showToast('Lỗi đọc file: ' + (err.message || err), 'error');
  }
}

function downloadOrderTemplate() {
  const aoa = [
    ['FILE MẪU TẠO ĐƠN BÁN HÀNG NHANH'],
    ['Điền số lượng cần mua vào cột Số Lượng Mua *, sau đó nhập lại vào POS.'],
    [],
    ['STT', 'Mã SP', 'Tên Sản Phẩm', 'Danh Mục', 'Giá Bán', 'Tồn Hiện Tại', 'Số Lượng Mua *'],
    ...store.state.products.map((p, i) => [i + 1, p.code, p.name, p.category, num(p.sellPrice), num(p.stock), ''])
  ];
  downloadXLSX(`Mau_Don_Ban_${todayISO()}.xlsx`, 'MauDonHang', aoa);
  showToast('Đã tải file mẫu tạo đơn (.xlsx).');
}

function renderPOSGridHTML() {
  const q = fold(searchQ);
  const filtered = store.state.products.filter((p) => {
    const matchQ = !q || fold(p.name).includes(q) || fold(p.code).includes(q);
    const matchCat = !catFilter || p.category === catFilter;
    return matchQ && matchCat;
  });

  if (!filtered.length) {
    return `<div class="muted text-center" style="grid-column:1/-1;padding:42px 12px">Không tìm thấy sản phẩm phù hợp.</div>`;
  }

  return filtered
    .map((p) => {
      const stock = num(p.stock);
      const min = store.minStockOf(p);
      const out = stock <= 0;
      const low = stock > 0 && stock <= min;
      const inCart = cart.find((i) => String(i.id) === String(p.id));
      return `
      <div class="pos-tile ${inCart ? 'in-cart' : ''} ${out ? 'disabled' : ''}" data-add-prod="${esc(p.id)}" role="button" tabindex="0">
        ${inCart ? `<span class="pos-tile-qty">×${inCart.qty}</span>` : ''}
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px">
          <span class="muted" style="font-size:11px;font-family:monospace">${esc(p.code || '—')}</span>
          <span class="tag ${out ? 'rose' : low ? 'amber' : 'blue'}">${out ? 'Hết' : `Còn ${stock}`}</span>
        </div>
        <div style="font-size:13px;font-weight:600;line-height:1.35;color:var(--ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden" title="${esc(p.name)}">${esc(p.name)}</div>
        <div class="flex-between" style="margin-top:auto;padding-top:4px;border-top:1px solid var(--line-soft)">
          <span style="font-weight:700;color:var(--brand);font-size:13px">${vnd(p.sellPrice)}</span>
          <span class="muted" style="font-size:10.5px">${esc(p.category)}</span>
        </div>
      </div>`;
    })
    .join('');
}

function renderCartHTML() {
  const sum = calcSummary();
  const cust = store.state.customers.find((c) => c.id === selectedCustId);
  const custLabel = cust ? cust.name : pendingNewCustName;

  const itemsHtml = !cart.length
    ? `<div class="text-center muted" style="padding:36px 12px;font-size:13px">Chạm vào sản phẩm bên trái để thêm vào đơn</div>`
    : cart
        .map((item) => {
          const belowCost = num(item.cost) > 0 && num(item.price) < num(item.cost);
          const changed = num(item.price) !== num(item.basePrice);
          return `
          <div style="padding:9px 0;border-bottom:1px solid var(--line-soft)">
            <div class="flex-between" style="gap:6px">
              <div class="min-w-0" style="flex:1">
                <div class="truncate" style="font-weight:600;font-size:13px">${esc(item.name)}</div>
                <div class="flex-row" style="gap:5px;margin-top:4px">
                  <input type="text" inputmode="numeric" data-cart-price="${esc(item.id)}" value="${num(item.price).toLocaleString('vi-VN')}" class="input input-sm" style="width:94px;text-align:right;${changed ? 'border-color:var(--accent);background:var(--accent-soft)' : ''}" aria-label="Đơn giá">
                  ${belowCost ? `<span class="tag rose">Dưới vốn</span>` : ''}
                  ${changed ? `<button type="button" class="btn btn-sm btn-ghost" style="height:24px;padding:0 6px;font-size:11px" data-reset-price="${esc(item.id)}" title="Về giá gốc">↺</button>` : ''}
                </div>
              </div>
              <div class="flex-row" style="gap:4px;flex-shrink:0">
                <button type="button" class="btn btn-icon-sm btn-ghost" data-cart-step="${esc(item.id)}" data-d="-1">${icons.minus()}</button>
                <input type="number" min="1" data-cart-qty="${esc(item.id)}" value="${item.qty}" class="input input-sm text-center" style="width:48px;font-weight:700">
                <button type="button" class="btn btn-icon-sm btn-soft" data-cart-step="${esc(item.id)}" data-d="1">${icons.plus()}</button>
                <button type="button" class="btn btn-icon-sm btn-danger" data-cart-rm="${esc(item.id)}" aria-label="Xóa">${icons.trash()}</button>
              </div>
            </div>
          </div>`;
        })
        .join('');

  return `
    <div style="padding:12px 14px;border-bottom:1px solid var(--line-soft);display:flex;align-items:center;justify-content:space-between;gap:8px">
      <div class="card-title">${icons.cart()} Đơn hàng mới <span class="tag emerald">${sum.totalQty} SP</span></div>
      <div class="flex-row" style="gap:4px">
        <button type="button" class="btn btn-sm btn-amber" id="pos-hold-btn" title="Tạm treo đơn này để bán cho khách khác">${icons.pause()} Treo đơn</button>
        <button type="button" class="btn btn-sm btn-ghost" id="pos-clear-btn" style="color:var(--danger)">Xóa</button>
      </div>
    </div>

    ${
      store.heldCarts.length
        ? `<div style="padding:7px 12px;background:var(--accent-soft);border-bottom:1px solid var(--line-soft);display:flex;flex-wrap:wrap;gap:5px;align-items:center">
            <span style="font-size:11px;font-weight:700;color:#b45309">Đơn đang treo:</span>
            ${store.heldCarts
              .map(
                (h) => `
              <span class="tag amber" style="cursor:pointer" data-resume-hold="${esc(h.id)}" title="Bấm để mở lại">
                ${esc(h.label)} (${(h.cart || []).length})
                <button type="button" data-drop-hold="${esc(h.id)}" style="border:0;background:transparent;color:inherit;cursor:pointer;padding:0 0 0 3px;font-weight:700">×</button>
              </span>`
              )
              .join('')}
          </div>`
        : ''
    }

    <div style="flex:1;min-height:110px;overflow-y:auto;padding:0 14px">${itemsHtml}</div>

    <div style="padding:12px 14px;border-top:1px solid var(--line);background:var(--surface-2);border-radius:0 0 var(--radius-md) var(--radius-md)" class="stack-sm">
      <div style="position:relative">
        <div class="flex-row" style="gap:6px">
          <div style="flex:1;position:relative">
            <input id="pos-cust-input" class="input" autocomplete="off" placeholder="Chọn hoặc gõ tên khách hàng *" value="${esc(custLabel)}">
            ${custLabel ? `<button type="button" id="pos-cust-clear" style="position:absolute;right:8px;top:50%;transform:translateY(-50%);border:0;background:transparent;color:var(--muted);cursor:pointer">×</button>` : ''}
            <div id="pos-cust-dropdown" class="hidden" style="position:absolute;left:0;right:0;bottom:calc(100% + 4px);max-height:220px;overflow-y:auto;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow-md);z-index:40;padding:4px"></div>
          </div>
          <input type="date" id="pos-order-date" class="input" style="width:136px" value="${esc(orderDate)}" max="${todayISO()}" title="Ngày bán">
        </div>
        ${pendingNewCustName ? `<div style="font-size:11px;color:var(--brand);margin-top:3px">+ Khách mới "${esc(pendingNewCustName)}" sẽ được tạo khi thanh toán</div>` : ''}
        ${cust && num(cust.debt) > 0 ? `<div style="font-size:11px;color:#b45309;margin-top:3px">Đang gối đầu: <b>${vnd(cust.debt)}</b></div>` : ''}
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
        <div class="flex-row" style="gap:4px">
          <input id="pos-disc-val" class="input input-sm" type="number" min="0" value="${discountValue || ''}" placeholder="Chiết khấu" style="flex:1">
          <select id="pos-disc-type" class="select select-sm" style="width:60px">
            <option value="vnd" ${discountType === 'vnd' ? 'selected' : ''}>₫</option>
            <option value="pct" ${discountType === 'pct' ? 'selected' : ''}>%</option>
          </select>
        </div>
        <input id="pos-ship-fee" class="input input-sm" type="number" min="0" value="${shippingFee || ''}" placeholder="Phí ship (₫)">
      </div>

      <div class="flex-between" style="font-size:12.5px;padding:4px 0">
        <label class="flex-row" style="gap:6px;cursor:pointer">
          <input type="checkbox" id="pos-apply-tax" ${applyTax ? 'checked' : ''}> Thuế (${sum.rate}%)
        </label>
        <label class="flex-row" style="gap:6px;cursor:pointer">
          <input type="checkbox" id="pos-apply-tg" ${applyTG ? 'checked' : ''}> TG (−1.000₫/sp)
        </label>
        <select id="pos-pay-method" class="select select-sm" style="width:auto">
          <option value="debt" ${paymentMethod === 'debt' ? 'selected' : ''}>Gối đầu (Ghi nợ)</option>
          <option value="cash" ${paymentMethod === 'cash' ? 'selected' : ''}>Tiền mặt</option>
          <option value="transfer" ${paymentMethod === 'transfer' ? 'selected' : ''}>Chuyển khoản</option>
        </select>
      </div>

      ${
        paymentMethod === 'cash'
          ? `<div class="flex-between" style="gap:8px;font-size:12.5px">
              <input id="pos-cash-in" class="input input-sm" inputmode="numeric" placeholder="Tiền khách đưa..." value="${cashReceived ? cashReceived.toLocaleString('vi-VN') : ''}" style="flex:1">
              <span class="muted">Thối: <b style="color:var(--brand)">${vnd(Math.max(0, num(cashReceived) - sum.grandTotal))}</b></span>
            </div>`
          : ''
      }

      <div class="flex-between" style="padding-top:4px;border-top:1px solid var(--line)">
        <span class="muted" style="font-size:12.5px">${sum.tax > 0 ? `Thuế +${vnd(sum.tax)} · ` : ''}Tổng cộng</span>
        <b style="font-size:20px;color:var(--brand)">${vnd(sum.grandTotal)}</b>
      </div>

      <div class="flex-row" style="gap:8px">
        <button type="button" class="btn btn-ghost btn-lg" id="pos-preview-btn" title="Xem trước hóa đơn">${icons.eye()} Xem</button>
        <button type="button" class="btn btn-primary btn-lg" id="pos-checkout-btn" style="flex:1">${icons.print()} Thanh toán &amp; xuất kho</button>
      </div>
    </div>
  `;
}

let containerRef = null;

function updatePOS() {
  if (!containerRef) return;
  const grid = containerRef.querySelector('#pos-grid-body');
  const cartBox = containerRef.querySelector('#pos-cart-panel');
  if (grid) grid.innerHTML = renderPOSGridHTML();
  if (cartBox) cartBox.innerHTML = renderCartHTML();
  bindCartEvents();
}

function renderCustomerDropdown(dropdown, qText) {
  const q = fold(qText);
  const all = store.state.customers.slice().sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const found = !q
    ? all
    : all.filter((c) => fold(`${c.name} ${c.phone || ''} ${c.code || ''}`).includes(q));
  const clean = String(qText || '').trim().replace(/\s+/g, ' ');
  const hasExact = clean && all.some((c) => fold(c.name) === fold(clean));

  let html = found
    .slice(0, 40)
    .map(
      (c) => `
      <div data-cust-pick="${esc(c.id)}" style="padding:7px 10px;border-radius:8px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px" class="cust-opt">
        <span style="font-weight:600;font-size:13px">${esc(c.name)}</span>
        <span class="flex-row" style="gap:5px">
          ${c.group ? `<span class="tag emerald">${esc(c.group)}</span>` : ''}
          ${num(c.debt) > 0 ? `<span class="muted" style="font-size:11px">${vnd(c.debt)}</span>` : ''}
        </span>
      </div>`
    )
    .join('');

  if (clean && !hasExact) {
    html += `<div data-cust-new="${esc(clean)}" style="padding:8px 10px;border-radius:8px;cursor:pointer;color:var(--brand);font-weight:600;font-size:13px">+ Thêm khách mới: "${esc(clean)}"</div>`;
  }
  if (!html) html = `<div class="muted text-center" style="padding:12px;font-size:12px">Không có khách phù hợp</div>`;
  dropdown.innerHTML = html;
}

function bindCartEvents() {
  if (!containerRef) return;
  const cartPanel = containerRef.querySelector('#pos-cart-panel');
  if (!cartPanel) return;

  cartPanel.querySelectorAll('[data-cart-step]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.cartStep;
      const d = Number(b.dataset.d);
      const item = cart.find((x) => String(x.id) === String(id));
      if (!item) return;
      const next = item.qty + d;
      if (next <= 0) cart = cart.filter((x) => String(x.id) !== String(id));
      else {
        const p = store.state.products.find((x) => String(x.id) === String(id));
        if (p && next > num(p.stock)) return showToast(`Tối đa tồn kho: ${num(p.stock)}`, 'warn');
        item.qty = next;
      }
      updatePOS();
    };
  });

  cartPanel.querySelectorAll('[data-cart-qty]').forEach((inp) => {
    inp.onchange = () => {
      const id = inp.dataset.cartQty;
      const val = parseInt(inp.value, 10) || 0;
      const p = store.state.products.find((x) => String(x.id) === String(id));
      if (val <= 0) cart = cart.filter((x) => String(x.id) !== String(id));
      else {
        const item = cart.find((x) => String(x.id) === String(id));
        if (item) {
          item.qty = p ? Math.min(val, num(p.stock)) : val;
          if (p && val > num(p.stock)) showToast(`Đã giới hạn theo tồn kho (${num(p.stock)})`, 'warn');
        }
      }
      updatePOS();
    };
  });

  cartPanel.querySelectorAll('[data-cart-price]').forEach((inp) => {
    inp.onfocus = () => inp.select();
    inp.onchange = () => {
      const item = cart.find((x) => String(x.id) === String(inp.dataset.cartPrice));
      if (!item) return;
      const val = parseDigits(inp.value);
      item.price = Number.isNaN(val) ? item.basePrice : Math.max(0, val);
      updatePOS();
    };
  });

  cartPanel.querySelectorAll('[data-reset-price]').forEach((b) => {
    b.onclick = () => {
      const item = cart.find((x) => String(x.id) === String(b.dataset.resetPrice));
      if (item) {
        item.price = item.basePrice;
        item.tgDelta = 0;
        updatePOS();
      }
    };
  });

  cartPanel.querySelectorAll('[data-cart-rm]').forEach((b) => {
    b.onclick = () => {
      cart = cart.filter((x) => String(x.id) !== String(b.dataset.cartRm));
      updatePOS();
    };
  });

  const holdBtn = cartPanel.querySelector('#pos-hold-btn');
  if (holdBtn) holdBtn.onclick = holdCurrentCart;
  const clearBtn = cartPanel.querySelector('#pos-clear-btn');
  if (clearBtn) clearBtn.onclick = clearCart;

  cartPanel.querySelectorAll('[data-resume-hold]').forEach((el) => {
    el.onclick = (e) => {
      if (e.target.closest('[data-drop-hold]')) return;
      resumeHeldCart(el.dataset.resumeHold);
    };
  });
  cartPanel.querySelectorAll('[data-drop-hold]').forEach((b) => {
    b.onclick = (e) => {
      e.stopPropagation();
      store.saveHeldCarts(store.heldCarts.filter((h) => h.id !== b.dataset.dropHold));
      updatePOS();
    };
  });

  // Customer picker combobox
  const custIn = cartPanel.querySelector('#pos-cust-input');
  const custDd = cartPanel.querySelector('#pos-cust-dropdown');
  const custClr = cartPanel.querySelector('#pos-cust-clear');
  if (custIn && custDd) {
    custIn.onfocus = () => {
      renderCustomerDropdown(custDd, '');
      custDd.classList.remove('hidden');
    };
    custIn.oninput = () => {
      selectedCustId = '';
      pendingNewCustName = custIn.value.trim();
      renderCustomerDropdown(custDd, custIn.value);
      custDd.classList.remove('hidden');
    };
    custDd.onmousedown = (e) => {
      e.preventDefault();
      const pick = e.target.closest('[data-cust-pick]');
      const nw = e.target.closest('[data-cust-new]');
      if (pick) {
        selectedCustId = pick.dataset.custPick;
        pendingNewCustName = '';
        custDd.classList.add('hidden');
        updatePOS();
      } else if (nw) {
        selectedCustId = '';
        pendingNewCustName = nw.dataset.custNew;
        custDd.classList.add('hidden');
        updatePOS();
      }
    };
    custIn.onblur = () => setTimeout(() => custDd.classList.add('hidden'), 140);
  }
  if (custClr) {
    custClr.onclick = () => {
      selectedCustId = '';
      pendingNewCustName = '';
      updatePOS();
    };
  }

  const dateEl = cartPanel.querySelector('#pos-order-date');
  if (dateEl) dateEl.onchange = () => (orderDate = dateEl.value || todayISO());

  const discVal = cartPanel.querySelector('#pos-disc-val');
  const discType = cartPanel.querySelector('#pos-disc-type');
  const shipEl = cartPanel.querySelector('#pos-ship-fee');
  if (discVal) discVal.onchange = () => { discountValue = num(discVal.value); updatePOS(); };
  if (discType) discType.onchange = () => { discountType = discType.value; updatePOS(); };
  if (shipEl) shipEl.onchange = () => { shippingFee = num(shipEl.value); updatePOS(); };

  const taxCb = cartPanel.querySelector('#pos-apply-tax');
  const tgCb = cartPanel.querySelector('#pos-apply-tg');
  const paySel = cartPanel.querySelector('#pos-pay-method');
  const cashIn = cartPanel.querySelector('#pos-cash-in');
  if (taxCb) taxCb.onchange = () => { applyTax = taxCb.checked; updatePOS(); };
  if (tgCb) tgCb.onchange = () => toggleTG(tgCb.checked);
  if (paySel) paySel.onchange = () => { paymentMethod = paySel.value; updatePOS(); };
  if (cashIn) {
    cashIn.onchange = () => {
      cashReceived = Math.max(0, parseDigits(cashIn.value) || 0);
      updatePOS();
    };
  }

  const prevBtn = cartPanel.querySelector('#pos-preview-btn');
  const outBtn = cartPanel.querySelector('#pos-checkout-btn');
  if (prevBtn) {
    prevBtn.onclick = () => {
      if (!cart.length) return showToast('Giỏ hàng trống.', 'warn');
      openInvoiceModal(buildDraftOrder(), { isPreview: true, onConfirmSale: () => finalizeSale() });
    };
  }
  if (outBtn) outBtn.onclick = () => finalizeSale();
}

export function renderPOS(container) {
  containerRef = container;
  const cats = store.state.categories || [];
  container.innerHTML = `
    <div class="pos-layout">
      <div class="pos-left">
        <div class="card card-pad" style="padding:10px 12px">
          <div class="flex-row" style="gap:8px">
            <div class="input-wrap" style="flex:1;min-width:170px">
              ${icons.search('lead')}
              <input id="pos-search-in" type="search" class="input" placeholder="Tìm sản phẩm cần bán (tên hoặc mã)..." value="${esc(searchQ)}">
            </div>
            <select id="pos-cat-sel" class="select" style="width:170px">
              <option value="">Tất cả danh mục</option>
              ${cats.map((c) => `<option value="${esc(c)}" ${catFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
            <input type="file" id="pos-excel-in" accept=".xlsx,.xls,.csv" hidden>
            <button type="button" class="btn btn-ghost" id="pos-excel-up" title="Nhập đơn từ Excel/CSV">${icons.upload()} Nhập đơn</button>
            <button type="button" class="btn btn-icon btn-ghost" id="pos-excel-tpl" title="Tải file mẫu tạo đơn">${icons.download()}</button>
          </div>
        </div>
        <div id="pos-grid-body" class="pos-grid">${renderPOSGridHTML()}</div>
      </div>

      <aside id="pos-cart-panel" class="pos-cart">${renderCartHTML()}</aside>
    </div>
  `;

  const searchIn = container.querySelector('#pos-search-in');
  const catSel = container.querySelector('#pos-cat-sel');
  const grid = container.querySelector('#pos-grid-body');
  searchIn.oninput = () => {
    searchQ = searchIn.value;
    grid.innerHTML = renderPOSGridHTML();
  };
  catSel.onchange = () => {
    catFilter = catSel.value;
    grid.innerHTML = renderPOSGridHTML();
  };
  grid.onclick = (e) => {
    const tile = e.target.closest('[data-add-prod]');
    if (tile && !tile.classList.contains('disabled')) addToCart(tile.dataset.addProd);
  };
  grid.onkeydown = (e) => {
    const tile = e.target.closest('[data-add-prod]');
    if (tile && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      if (!tile.classList.contains('disabled')) addToCart(tile.dataset.addProd);
    }
  };

  container.querySelector('#pos-excel-up').onclick = () => container.querySelector('#pos-excel-in').click();
  container.querySelector('#pos-excel-in').onchange = (e) => {
    const f = e.target.files?.[0];
    if (f) handleOrderExcelUpload(f);
    e.target.value = '';
  };
  container.querySelector('#pos-excel-tpl').onclick = downloadOrderTemplate;
  bindCartEvents();
}
