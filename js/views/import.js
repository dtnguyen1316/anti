import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, fmtDateTime, fmtQty } from '../utils.js';
import { showToast } from '../ui.js';
import { FABRIC_TYPES } from '../seed.js';

let subTab = 'import'; // 'import' | 'fabric'
let importCart = [];
let bulkQty = 10;
let catFilter = '';
let searchQ = '';
let supplier = '';
let note = '';
let fabricId = FABRIC_TYPES[0].id;
let fabricUseQty = '';
let showFabHist = false;

const isFabricProd = (p) =>
  Boolean(p && (p.fabricStock || FABRIC_TYPES.some((t) => t.id === p.id)));

export function addToImportCart(productId, qty = null) {
  const p = store.state.products.find((x) => String(x.id) === String(productId));
  if (!p) return;
  const q = qty ?? Math.max(1, num(bulkQty, 1));
  const ex = importCart.find((i) => String(i.id) === String(p.id));
  if (ex) ex.qty += q;
  else importCart.push({ id: p.id, code: p.code || '', name: p.name, qty: q, importPrice: num(p.importPrice) });
}

function renderImportPane(container) {
  const lowItems = store.state.products.filter((p) => !isFabricProd(p) && num(p.stock) <= store.minStockOf(p));
  const fabProds = FABRIC_TYPES.map((t) => ({
    t,
    p: store.state.products.find((x) => String(x.id) === t.id)
  }));
  const q = fold(searchQ);
  const suggestions =
    q || catFilter
      ? store.state.products
          .filter((p) => (!catFilter || p.category === catFilter) && (!q || fold(p.name).includes(q) || fold(p.code).includes(q)))
          .slice(0, 12)
      : [];

  const totalCost = importCart.reduce((s, i) => s + num(i.qty) * num(i.importPrice), 0);

  return `
    <div class="grid-2-1">
      <div class="stack">
        <div class="card card-pad stack-sm">
          <div class="flex-between">
            <h3 class="card-title">Chọn hàng cần nhập</h3>
            <button type="button" class="btn btn-sm btn-soft" id="imp-restock-low">
              ${icons.alert()} Thêm hàng sắp hết (${lowItems.length})
            </button>
          </div>
          <div class="flex-row" style="gap:8px">
            <select id="imp-cat" class="select" style="width:185px">
              <option value="">Tất cả danh mục</option>
              ${store.state.categories.map((c) => `<option value="${esc(c)}" ${catFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
            </select>
            <div style="flex:1;min-width:190px;position:relative">
              <div class="input-wrap">
                ${icons.search('lead')}
                <input id="imp-search" type="search" class="input" placeholder="Gõ tên hoặc mã sản phẩm để thêm..." value="${esc(searchQ)}">
              </div>
              ${
                suggestions.length && (q || catFilter)
                  ? `<div id="imp-suggest" style="position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:35;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow-md);max-height:260px;overflow-y:auto">
                      ${suggestions
                        .map(
                          (p) => `
                        <div data-imp-pick="${esc(p.id)}" style="padding:8px 12px;border-bottom:1px solid var(--line-soft);cursor:pointer;display:flex;justify-content:space-between;align-items:center">
                          <div>
                            <div style="font-weight:600;font-size:13px">${esc(p.name)}</div>
                            <div class="muted" style="font-size:11.5px">Mã: ${esc(p.code)} · ${esc(p.category)} · Tồn: ${num(p.stock)}</div>
                          </div>
                          <b style="color:var(--brand);font-size:12.5px">${vnd(p.importPrice)}</b>
                        </div>`
                        )
                        .join('')}
                    </div>`
                  : ''
              }
            </div>
          </div>
        </div>

        <div class="card" style="overflow:hidden">
          <div class="card-head">
            <div class="card-title">Danh sách nhập <span class="tag emerald">${importCart.length} mặt hàng</span></div>
            <div class="flex-row" style="gap:6px">
              <span class="muted" style="font-size:12px">SL chung:</span>
              <input id="imp-bulk-qty" type="number" min="1" value="${bulkQty}" class="input input-sm text-center" style="width:68px">
              <button type="button" class="btn btn-sm btn-ghost" id="imp-apply-bulk">Áp dụng tất cả</button>
              ${importCart.length ? `<button type="button" class="btn btn-sm btn-danger" id="imp-clear">Xóa hết</button>` : ''}
            </div>
          </div>
          <div class="table-wrap">
            <table class="tbl">
              <thead>
                <tr>
                  <th>Sản phẩm</th>
                  <th class="text-center" style="width:130px">Số lượng</th>
                  <th class="text-right" style="width:135px">Giá nhập (₫)</th>
                  <th class="text-right">Thành tiền</th>
                  <th style="width:44px"></th>
                </tr>
              </thead>
              <tbody>
                ${
                  !importCart.length
                    ? `<tr><td colspan="5" class="text-center muted" style="padding:32px">Chưa có hàng nào trong phiếu nhập.</td></tr>`
                    : importCart
                        .map(
                          (item) => `
                        <tr>
                          <td>
                            <div style="font-weight:600">${esc(item.name)}</div>
                            <div class="muted" style="font-size:11.5px">${esc(item.code)}</div>
                          </td>
                          <td class="text-center">
                            <div class="flex-row" style="justify-content:center;gap:4px">
                              <button type="button" class="btn btn-icon-sm btn-ghost" data-iq-step="${esc(item.id)}" data-d="-1">${icons.minus()}</button>
                              <input type="number" min="1" value="${item.qty}" data-iq-val="${esc(item.id)}" class="input input-sm text-center" style="width:54px;font-weight:700">
                              <button type="button" class="btn btn-icon-sm btn-soft" data-iq-step="${esc(item.id)}" data-d="1">${icons.plus()}</button>
                            </div>
                          </td>
                          <td class="text-right">
                            <input type="number" min="0" value="${item.importPrice}" data-ip-val="${esc(item.id)}" class="input input-sm text-right" style="width:116px">
                          </td>
                          <td class="text-right" style="font-weight:700;color:var(--brand)">${vnd(num(item.qty) * num(item.importPrice))}</td>
                          <td class="text-center">
                            <button type="button" class="btn btn-icon-sm btn-danger" data-iq-rm="${esc(item.id)}">${icons.trash()}</button>
                          </td>
                        </tr>`
                        )
                        .join('')
                }
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <aside class="card card-pad stack" style="position:sticky;top:12px">
        <h3 class="card-title">${icons.arrowDown()} Phiếu nhập kho</h3>
        <div>
          <label class="field-label">Nhà cung cấp / Xưởng</label>
          <input id="imp-supplier" class="input" placeholder="VD: Xưởng Gia Công..." value="${esc(supplier)}">
        </div>
        ${
          !importCart.every((i) => isFabricProd(i))
            ? `<div class="grid-2">
                <div>
                  <label class="field-label">Loại vải tiêu hao *</label>
                  <select id="imp-fab-id" class="select">
                    ${fabProds.map(({ t, p }) => `<option value="${esc(t.id)}" ${fabricId === t.id ? 'selected' : ''}>${esc(t.name)} (còn ${fmtQty(p?.stock || 0)})</option>`).join('')}
                  </select>
                </div>
                <div>
                  <label class="field-label">Số lượng vải *</label>
                  <input id="imp-fab-qty" type="number" min="0" step="any" class="input" placeholder="0" value="${esc(fabricUseQty)}">
                </div>
              </div>`
            : ''
        }
        <div>
          <label class="field-label">Ghi chú</label>
          <input id="imp-note" class="input" placeholder="Chi tiết lô hàng..." value="${esc(note)}">
        </div>
        <div class="flex-between" style="padding-top:10px;border-top:1px solid var(--line)">
          <span class="muted">Tổng tiền nhập</span>
          <b style="font-size:20px;color:var(--brand)">${vnd(totalCost)}</b>
        </div>
        <button type="button" class="btn btn-primary btn-lg" id="imp-submit" style="width:100%">${icons.check()} Xác nhận nhập kho</button>
      </aside>
    </div>
  `;
}

function renderFabricPane() {
  const logs = store.state.history
    .filter(
      (h) =>
        h.type === 'ADJUST' &&
        (h.source === 'fabric-stock' ||
          (h.items || []).some((i) => FABRIC_TYPES.some((t) => t.id === String(i.id))))
    )
    .slice(0, 40);

  return `
    <div class="card card-pad stack">
      <div class="flex-between">
        <div>
          <h3 class="card-title">${icons.layers()} Kiểm tồn 3 loại vải cố định</h3>
          <p class="muted" style="font-size:12.5px;margin-top:3px">Mỗi loại chỉ điền 1 ô: "Nhập thêm" để cộng vào tồn, hoặc "Thực đếm" để đặt lại đúng số đếm thực tế.</p>
        </div>
        <button type="button" class="btn btn-ghost" id="vt-toggle-hist">${showFabHist ? 'Ẩn lịch sử' : 'Xem lịch sử vải'}</button>
      </div>

      <div class="stack-sm">
        ${FABRIC_TYPES.map((t) => {
          const p = store.state.products.find((x) => String(x.id) === t.id);
          const stock = num(p?.stock);
          return `
          <div class="card card-pad" data-vt-row="${esc(t.id)}" style="background:var(--surface-2)">
            <div style="display:grid;grid-template-columns:minmax(140px,1.2fr) 1fr 1fr 1fr;gap:10px;align-items:end">
              <div>
                <div style="font-weight:700;font-size:14px">${esc(t.name)}</div>
                <div class="muted" style="font-size:12px">Tồn hiện tại: <b style="color:var(--brand);font-size:14px">${fmtQty(stock)}</b> · Giá bán: ${vnd(p?.sellPrice || 0)}</div>
              </div>
              <div>
                <label class="field-label">Nhập thêm</label>
                <input type="number" min="0" step="any" class="input" data-vt-add placeholder="0">
              </div>
              <div>
                <label class="field-label">Thực đếm</label>
                <input type="number" min="0" step="any" class="input" data-vt-count placeholder="0">
              </div>
              <div data-vt-diff style="font-size:12.5px;font-weight:600;padding-bottom:8px;color:var(--muted)"></div>
            </div>
          </div>`;
        }).join('')}
      </div>

      <div class="flex-row" style="gap:10px">
        <input id="vt-note" class="input" placeholder="Ghi chú kiểm tồn vải (không bắt buộc)..." style="flex:1">
        <button type="button" class="btn btn-primary btn-lg" id="vt-save">${icons.check()} Lưu tồn vải</button>
      </div>

      ${
        showFabHist
          ? `<div style="border-top:1px solid var(--line);padding-top:12px" class="stack-sm">
              <h4 style="font-size:13px;font-weight:700">Lịch sử điều chỉnh vải tồn</h4>
              ${
                !logs.length
                  ? `<p class="muted" style="font-size:12.5px">Chưa có lịch sử vải tồn.</p>`
                  : logs
                      .map(
                        (h) => `
                    <div class="card card-pad" style="background:var(--surface-2)">
                      <div class="flex-between" style="font-size:12.5px">
                        <b>${esc(h.partner || 'Điều chỉnh vải')}</b>
                        <span class="muted">${esc(fmtDateTime(h.timestamp))}</span>
                      </div>
                      <div class="stack-sm" style="margin-top:6px">
                        ${(h.items || [])
                          .map((it) => {
                            const d = Math.round((num(it.newStock) - num(it.oldStock)) * 100) / 100;
                            return `<div class="flex-between" style="font-size:12px">
                              <span>${esc(it.name)}: ${fmtQty(it.oldStock)} → ${fmtQty(it.newStock)}</span>
                              <b style="color:${d >= 0 ? 'var(--brand)' : 'var(--danger)'}">${d > 0 ? '+' : ''}${fmtQty(d)}</b>
                            </div>`;
                          })
                          .join('')}
                      </div>
                    </div>`
                      )
                      .join('')
              }
            </div>`
          : ''
      }
    </div>
  `;
}

export function renderImport(container) {
  container.innerHTML = `
    <div class="stack">
      <div class="seg-tabs" style="max-width:420px">
        <button type="button" class="seg-tab ${subTab === 'import' ? 'active' : ''}" data-imp-tab="import">${icons.arrowDown()} Nhập kho sản phẩm</button>
        <button type="button" class="seg-tab ${subTab === 'fabric' ? 'active' : ''}" data-imp-tab="fabric">${icons.layers()} Vải tồn (3 loại)</button>
      </div>
      ${subTab === 'import' ? renderImportPane() : renderFabricPane()}
    </div>
  `;

  container.querySelectorAll('[data-imp-tab]').forEach((b) => {
    b.onclick = () => {
      subTab = b.dataset.impTab;
      renderImport(container);
    };
  });

  if (subTab === 'import') {
    const catEl = container.querySelector('#imp-cat');
    const searchEl = container.querySelector('#imp-search');
    catEl.onchange = () => {
      catFilter = catEl.value;
      renderImport(container);
    };
    searchEl.oninput = () => {
      searchQ = searchEl.value;
      renderImport(container);
      const nx = container.querySelector('#imp-search');
      nx.focus();
      nx.setSelectionRange(nx.value.length, nx.value.length);
    };
    container.querySelectorAll('[data-imp-pick]').forEach((el) => {
      el.onclick = () => {
        addToImportCart(el.dataset.impPick);
        searchQ = '';
        renderImport(container);
      };
    });
    container.querySelector('#imp-restock-low').onclick = () => {
      const low = store.state.products.filter((p) => !isFabricProd(p) && num(p.stock) <= store.minStockOf(p));
      if (!low.length) return showToast('Tất cả sản phẩm đều đang đủ tồn kho.');
      let added = 0;
      for (const p of low) {
        if (importCart.some((i) => String(i.id) === String(p.id))) continue;
        const need = Math.max(store.minStockOf(p) * 2 - num(p.stock), 1);
        importCart.push({ id: p.id, code: p.code || '', name: p.name, qty: need, importPrice: num(p.importPrice) });
        added++;
      }
      renderImport(container);
      showToast(added ? `Đã thêm ${added} sản phẩm sắp hết (gợi ý bù gấp đôi ngưỡng).` : 'Các sản phẩm sắp hết đều đã có trong danh sách.');
    };
    container.querySelector('#imp-bulk-qty').onchange = (e) => {
      bulkQty = Math.max(1, parseInt(e.target.value, 10) || 1);
    };
    container.querySelector('#imp-apply-bulk').onclick = () => {
      if (!importCart.length) return showToast('Phiếu nhập đang trống.', 'warn');
      bulkQty = Math.max(1, parseInt(container.querySelector('#imp-bulk-qty').value, 10) || 1);
      importCart.forEach((i) => (i.qty = bulkQty));
      renderImport(container);
      showToast(`Đã áp dụng số lượng ${bulkQty} cho toàn bộ phiếu.`);
    };
    const clr = container.querySelector('#imp-clear');
    if (clr) clr.onclick = () => { importCart = []; renderImport(container); };

    container.querySelectorAll('[data-iq-step]').forEach((b) => {
      b.onclick = () => {
        const it = importCart.find((i) => String(i.id) === String(b.dataset.iqStep));
        if (!it) return;
        it.qty = Math.max(1, num(it.qty) + Number(b.dataset.d));
        renderImport(container);
      };
    });
    container.querySelectorAll('[data-iq-val]').forEach((inp) => {
      inp.onchange = () => {
        const it = importCart.find((i) => String(i.id) === String(inp.dataset.iqVal));
        if (it) it.qty = Math.max(1, parseInt(inp.value, 10) || 1);
        renderImport(container);
      };
    });
    container.querySelectorAll('[data-ip-val]').forEach((inp) => {
      inp.onchange = () => {
        const it = importCart.find((i) => String(i.id) === String(inp.dataset.ipVal));
        if (it) it.importPrice = Math.max(0, num(inp.value));
        renderImport(container);
      };
    });
    container.querySelectorAll('[data-iq-rm]').forEach((b) => {
      b.onclick = () => {
        importCart = importCart.filter((i) => String(i.id) !== String(b.dataset.iqRm));
        renderImport(container);
      };
    });

    const supEl = container.querySelector('#imp-supplier');
    const noteEl = container.querySelector('#imp-note');
    const fabSel = container.querySelector('#imp-fab-id');
    const fabQtyEl = container.querySelector('#imp-fab-qty');
    supEl.oninput = () => (supplier = supEl.value);
    noteEl.oninput = () => (note = noteEl.value);
    if (fabSel) fabSel.onchange = () => (fabricId = fabSel.value);
    if (fabQtyEl) fabQtyEl.oninput = () => (fabricUseQty = fabQtyEl.value);

    container.querySelector('#imp-submit').onclick = () => {
      if (!importCart.length) return showToast('Phiếu nhập trống.', 'error');
      const onlyFab = importCart.every((i) => isFabricProd(i));
      let usedFab = null;
      if (!onlyFab) {
        const fq = num(fabricUseQty);
        const fp = store.state.products.find((x) => String(x.id) === String(fabricId));
        if (!fp || fq <= 0) return showToast('Vui lòng nhập số lượng vải tiêu hao (> 0).', 'error');
        if (fq > num(fp.stock)) return showToast(`Vải ${fp.name} không đủ (còn ${fmtQty(fp.stock)}).`, 'error');
        usedFab = { fp, qty: fq };
      }

      let total = 0;
      const lines = importCart.map((i) => {
        const p = store.state.products.find((x) => String(x.id) === String(i.id));
        const prevImportPrice = num(p.importPrice);
        p.stock = Math.round((num(p.stock) + num(i.qty)) * 100) / 100;
        p.importPrice = num(i.importPrice);
        total += num(i.qty) * num(i.importPrice);
        return { ...i, prevImportPrice };
      });
      if (usedFab) {
        usedFab.fp.stock = Math.round((num(usedFab.fp.stock) - usedFab.qty) * 100) / 100;
      }

      store.state.history.unshift({
        id: store.generateTxId('NK'),
        timestamp: Date.now(),
        date: new Date().toLocaleString('vi-VN'),
        type: 'IMPORT',
        partner: supplier.trim() || 'Nhà cung cấp',
        note: note.trim(),
        ...(usedFab ? { fabric: { id: usedFab.fp.id, name: usedFab.fp.name, qty: usedFab.qty } } : {}),
        items: lines,
        total
      });

      importCart = [];
      supplier = '';
      note = '';
      fabricUseQty = '';
      store.persist({ reason: 'import' });
      renderImport(container);
      showToast('Đã nhập kho thành công!');
    };
  } else {
    container.querySelector('#vt-toggle-hist').onclick = () => {
      showFabHist = !showFabHist;
      renderImport(container);
    };
    container.querySelectorAll('[data-vt-row]').forEach((row) => {
      const id = row.dataset.vtRow;
      const p = store.state.products.find((x) => String(x.id) === id);
      const addIn = row.querySelector('[data-vt-add]');
      const cntIn = row.querySelector('[data-vt-count]');
      const diffEl = row.querySelector('[data-vt-diff]');
      const syncPreview = () => {
        const a = addIn.value;
        const c = cntIn.value;
        if (a !== '' && c !== '') {
          diffEl.style.color = 'var(--danger)';
          diffEl.textContent = 'Chỉ điền 1 ô!';
        } else if (a === '' && c === '') {
          diffEl.textContent = '';
        } else {
          const d = c !== '' ? Math.round((num(c) - num(p?.stock)) * 100) / 100 : num(a);
          diffEl.style.color = d >= 0 ? 'var(--brand)' : 'var(--danger)';
          diffEl.textContent = `Chênh lệch: ${d > 0 ? '+' : ''}${fmtQty(d)}`;
        }
      };
      addIn.oninput = syncPreview;
      cntIn.oninput = syncPreview;
    });

    container.querySelector('#vt-save').onclick = () => {
      const changes = [];
      for (const row of container.querySelectorAll('[data-vt-row]')) {
        const id = row.dataset.vtRow;
        const p = store.state.products.find((x) => String(x.id) === id);
        const a = row.querySelector('[data-vt-add]').value;
        const c = row.querySelector('[data-vt-count]').value;
        if (a === '' && c === '') continue;
        if (a !== '' && c !== '') return showToast(`"${p.name}": chỉ điền Nhập thêm hoặc Thực đếm.`, 'error');
        const val = Number(c !== '' ? c : a);
        if (!Number.isFinite(val) || val < 0) return showToast('Số lượng không hợp lệ.', 'error');
        const next = Math.round((c !== '' ? val : num(p.stock) + val) * 100) / 100;
        if (next !== num(p.stock)) {
          changes.push({ p, kind: c !== '' ? 'count' : 'add', entry: { id: p.id, code: p.code, name: p.name, oldStock: num(p.stock), newStock: next } });
        }
      }
      if (!changes.length) return showToast('Chưa có thay đổi nào.', 'warn');
      const reason = container.querySelector('#vt-note').value.trim();
      for (const [k, label] of [['add', 'Bổ sung vải tồn'], ['count', 'Kiểm kê vải tồn']]) {
        const sub = changes.filter((x) => x.kind === k);
        if (sub.length) store.logStockAdjustments(sub.map((x) => x.entry), reason || label, 'fabric-stock');
      }
      changes.forEach((x) => (x.p.stock = x.entry.newStock));
      store.persist({ reason: 'fabric-stock' });
      renderImport(container);
      showToast('Đã cập nhật tồn kho vải!');
    };
  }
}
