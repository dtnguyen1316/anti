import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, todayISO, uid, colorFor, fmtQty } from '../utils.js';
import { showToast, openModal, confirmDialog, renderPager } from '../ui.js';
import { downloadXLSX, readSpreadsheetFile } from '../export.js';
import { FABRIC_TYPES } from '../seed.js';

let searchQ = '';
let catFilter = '';
let chipFilter = 'all'; // 'all' | 'low' | 'out'
let stockOp = 'all';
let stockVal = '';
let page = 1;
const PAGE_SIZE = 12;
const selectedIds = new Set();

function openProductFormModal(prod = null, onDone) {
  const isEdit = Boolean(prod);
  const cats = store.state.categories || [];
  openModal({
    title: isEdit ? `Chỉnh sửa: ${prod.name}` : 'Thêm sản phẩm mới',
    body: `
      <form id="pf-form" class="stack">
        <div class="grid-2">
          <div>
            <label class="field-label">Mã SP *</label>
            <input id="pf-code" class="input" required value="${esc(prod?.code || '')}" placeholder="VD: TTN04">
          </div>
          <div>
            <label class="field-label">Danh mục *</label>
            <input id="pf-cat" class="input" list="pf-cat-list" required value="${esc(prod?.category || cats[0] || '')}" placeholder="Chọn hoặc gõ mới...">
            <datalist id="pf-cat-list">${cats.map((c) => `<option value="${esc(c)}">`).join('')}</datalist>
          </div>
        </div>
        <div>
          <label class="field-label">Tên sản phẩm *</label>
          <input id="pf-name" class="input" required value="${esc(prod?.name || '')}" placeholder="VD: Bộ Trai TN 8-18">
        </div>
        <div class="grid-2">
          <div>
            <label class="field-label">Giá nhập (₫)</label>
            <input id="pf-import" class="input" type="number" min="0" required value="${num(prod?.importPrice)}">
          </div>
          <div>
            <label class="field-label">Giá bán (₫)</label>
            <input id="pf-sell" class="input" type="number" min="0" required value="${num(prod?.sellPrice)}">
          </div>
        </div>
        <div class="grid-2">
          <div>
            <label class="field-label">${isEdit ? 'Tồn kho hiện tại' : 'Tồn ban đầu'}</label>
            <input id="pf-stock" class="input" type="number" min="0" step="any" required value="${num(prod?.stock)}">
          </div>
          <div>
            <label class="field-label">Ngưỡng cảnh báo hết</label>
            <input id="pf-min" class="input" type="number" min="0" required value="${isEdit ? store.minStockOf(prod) : 10}">
          </div>
        </div>
        ${
          isEdit
            ? `<div>
                <label class="field-label">Lý do điều chỉnh tồn (bắt buộc nếu đổi số tồn)</label>
                <input id="pf-reason" class="input" placeholder="VD: Kiểm kê thực tế, hàng lỗi...">
              </div>`
            : ''
        }
      </form>
    `,
    foot: `
      <button type="button" class="btn btn-ghost" data-close>Hủy</button>
      <button type="submit" form="pf-form" class="btn btn-primary">${icons.check()} Lưu sản phẩm</button>
    `,
    onMount: (el, close) => {
      el.querySelector('#pf-form').onsubmit = (e) => {
        e.preventDefault();
        const code = el.querySelector('#pf-code').value.trim();
        const name = el.querySelector('#pf-name').value.trim();
        const catRaw = el.querySelector('#pf-cat').value.trim();
        const importPrice = num(el.querySelector('#pf-import').value);
        const sellPrice = num(el.querySelector('#pf-sell').value);
        const stock = num(el.querySelector('#pf-stock').value);
        const minStock = num(el.querySelector('#pf-min').value);

        if (!code || !name || !catRaw) return showToast('Vui lòng nhập đủ Mã, Tên và Danh mục.', 'error');
        const dup = store.state.products.find(
          (p) => (!isEdit || String(p.id) !== String(prod.id)) && String(p.code).toLowerCase() === code.toLowerCase()
        );
        if (dup) return showToast(`Mã SP "${code}" đã tồn tại (${dup.name}).`, 'error');

        const cat = store.ensureCategory(catRaw).name;
        if (isEdit) {
          const oldStock = num(prod.stock);
          const reason = (el.querySelector('#pf-reason')?.value || '').trim();
          if (oldStock !== stock && !reason) return showToast('Vui lòng nhập lý do điều chỉnh số tồn.', 'error');
          if (oldStock !== stock) {
            store.logStockAdjustments([{ id: prod.id, code, name, oldStock, newStock: stock }], reason);
          }
          Object.assign(prod, { code, name, category: cat, importPrice, sellPrice, stock, minStock });
          showToast('Đã cập nhật sản phẩm.');
        } else {
          const item = { id: uid('p'), code, name, category: cat, importPrice, sellPrice, stock, minStock };
          store.state.products.push(item);
          if (stock > 0) {
            store.logStockAdjustments([{ id: item.id, code, name, oldStock: 0, newStock: stock }], 'Tồn ban đầu khi thêm SP');
          }
          showToast('Đã thêm sản phẩm mới.');
        }
        store.persist({ reason: 'product' });
        close();
        onDone?.();
      };
    }
  });
}

function openCategoryManager(onDone) {
  const renderRows = (el) => {
    const cats = store.state.categories;
    const listEl = el.querySelector('#cm-list');
    listEl.innerHTML = cats
      .map((c, idx) => {
        const count = store.state.products.filter((p) => p.category === c).length;
        return `
        <div class="flex-between" style="padding:8px 0;border-bottom:1px solid var(--line-soft)">
          <div>
            <b>${esc(c)}</b>
            <span class="tag slate" style="margin-left:6px">${count} SP</span>
          </div>
          <div class="flex-row" style="gap:4px">
            <button type="button" class="btn btn-icon-sm btn-ghost" data-cm-rename="${idx}" title="Đổi tên">${icons.edit()}</button>
            <button type="button" class="btn btn-icon-sm btn-danger" data-cm-del="${idx}" title="Xóa">${icons.trash()}</button>
          </div>
        </div>`;
      })
      .join('') || '<p class="muted text-center" style="padding:20px">Chưa có danh mục</p>';

    listEl.querySelectorAll('[data-cm-rename]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.dataset.cmRename);
        const oldName = store.state.categories[idx];
        const next = prompt('Tên danh mục mới:', oldName);
        if (next == null) return;
        const clean = next.trim();
        if (!clean || clean === oldName) return;
        if (store.state.categories.some((c, i) => i !== idx && c.toLowerCase() === clean.toLowerCase())) {
          return showToast('Danh mục này đã tồn tại.', 'error');
        }
        store.state.categories[idx] = clean;
        store.state.products.forEach((p) => {
          if (p.category === oldName) p.category = clean;
        });
        store.persist({ reason: 'category' });
        renderRows(el);
        onDone?.();
      };
    });

    listEl.querySelectorAll('[data-cm-del]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.dataset.cmDel);
        const name = store.state.categories[idx];
        const used = store.state.products.filter((p) => p.category === name).length;
        if (used) return showToast(`Danh mục "${name}" đang có ${used} sản phẩm.`, 'error');
        store.state.categories.splice(idx, 1);
        store.persist({ reason: 'category' });
        renderRows(el);
        onDone?.();
      };
    });
  };

  openModal({
    title: 'Quản lý danh mục sản phẩm',
    size: 'sm',
    body: `
      <div class="flex-row" style="gap:8px;margin-bottom:12px">
        <input id="cm-add-in" class="input" placeholder="Tên danh mục mới..." style="flex:1">
        <button type="button" class="btn btn-primary" id="cm-add-btn">${icons.plus()} Thêm</button>
      </div>
      <div id="cm-list"></div>
    `,
    foot: `<button type="button" class="btn btn-ghost" data-close>Đóng</button>`,
    onMount: (el) => {
      const add = () => {
        const inp = el.querySelector('#cm-add-in');
        const val = inp.value.trim();
        if (!val) return;
        if (store.state.categories.some((c) => c.toLowerCase() === val.toLowerCase())) {
          return showToast('Danh mục đã tồn tại.', 'warn');
        }
        store.state.categories.push(val);
        inp.value = '';
        store.persist({ reason: 'category' });
        renderRows(el);
        onDone?.();
      };
      el.querySelector('#cm-add-btn').onclick = add;
      el.querySelector('#cm-add-in').onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          add();
        }
      };
      renderRows(el);
    }
  });
}

async function openExcelPreviewImport(file, onDone) {
  try {
    const raw = await readSpreadsheetFile(file);
    if (!raw.length) return showToast('Không đọc được dữ liệu trong file.', 'error');
    const seen = new Set();
    const rows = raw.map((r, idx) => {
      const code = String(r['Mã SP'] || r['Ma SP'] || r['code'] || r['Code'] || '').trim();
      const name = String(r['Tên SP'] || r['Tên sản phẩm'] || r['name'] || r['Name'] || '').trim();
      const category = String(r['Danh Mục'] || r['Danh mục'] || r['category'] || 'Khác').trim();
      const importPrice = Number(String(r['Giá Nhập'] || r['Giá nhập'] || r['importPrice'] || 0).replace(/[^\d.-]/g, '')) || 0;
      const sellPrice = Number(String(r['Giá Bán'] || r['Giá bán'] || r['sellPrice'] || 0).replace(/[^\d.-]/g, '')) || 0;
      const stock = Number(String(r['Tồn Kho'] || r['Tồn kho'] || r['stock'] || 0).replace(/[^\d.-]/g, '')) || 0;
      const errs = [];
      if (!code) errs.push('Thiếu Mã SP');
      if (!name) errs.push('Thiếu Tên SP');
      const k = code.toLowerCase();
      if (k && (seen.has(k) || store.state.products.some((p) => String(p.code).toLowerCase() === k))) {
        errs.push('Mã SP đã tồn tại');
      }
      if (k) seen.add(k);
      return { line: idx + 2, code, name, category, importPrice, sellPrice, stock, errs };
    });

    const valid = rows.filter((r) => !r.errs.length);
    openModal({
      title: 'Xem trước nhập sản phẩm từ Excel/CSV',
      subtitle: `${rows.length} dòng · ${valid.length} hợp lệ · ${rows.length - valid.length} lỗi`,
      size: 'lg',
      body: `
        <div class="table-wrap" style="border:1px solid var(--line);border-radius:10px;max-height:55vh">
          <table class="tbl">
            <thead><tr><th>Dòng</th><th>Mã</th><th>Tên SP</th><th>Danh mục</th><th class="text-right">Giá bán</th><th class="text-right">Tồn</th><th>Kiểm tra</th></tr></thead>
            <tbody>
              ${rows
                .slice(0, 200)
                .map(
                  (r) => `
                <tr>
                  <td>${r.line}</td>
                  <td><code>${esc(r.code || '—')}</code></td>
                  <td><b>${esc(r.name || '—')}</b></td>
                  <td>${esc(r.category)}</td>
                  <td class="text-right">${vnd(r.sellPrice)}</td>
                  <td class="text-right">${r.stock}</td>
                  <td>${r.errs.length ? `<span class="tag rose">${esc(r.errs.join(', '))}</span>` : `<span class="tag emerald">Hợp lệ</span>`}</td>
                </tr>`
                )
                .join('')}
            </tbody>
          </table>
        </div>
      `,
      foot: `
        <button type="button" class="btn btn-ghost" data-close>Hủy</button>
        <button type="button" class="btn btn-primary" id="imp-prod-commit" ${valid.length ? '' : 'disabled'}>Nhập ${valid.length} sản phẩm hợp lệ</button>
      `,
      onMount: (el, close) => {
        el.querySelector('#imp-prod-commit').onclick = () => {
          for (const r of valid) {
            const cat = store.ensureCategory(r.category).name;
            const p = {
              id: uid('p'),
              code: r.code,
              name: r.name,
              category: cat,
              importPrice: r.importPrice,
              sellPrice: r.sellPrice || Math.round(r.importPrice * 1.25),
              stock: r.stock,
              minStock: 10
            };
            store.state.products.push(p);
          }
          store.persist({ reason: 'import-excel' });
          close();
          onDone?.();
          showToast(`Đã nhập thành công ${valid.length} sản phẩm.`);
        };
      }
    });
  } catch (err) {
    showToast('Không đọc được file: ' + (err.message || err), 'error');
  }
}

export function renderProducts(container) {
  const velocity = store.salesVelocityMap(30);
  const all = store.state.products;
  const lowCount = all.filter((p) => num(p.stock) > 0 && num(p.stock) <= store.minStockOf(p)).length;
  const outCount = all.filter((p) => num(p.stock) <= 0).length;

  const q = fold(searchQ);
  const filtered = all
    .filter((p) => {
      if (q && !fold(p.name).includes(q) && !fold(p.code).includes(q)) return false;
      if (catFilter && p.category !== catFilter) return false;
      const st = num(p.stock);
      if (chipFilter === 'low' && !(st > 0 && st <= store.minStockOf(p))) return false;
      if (chipFilter === 'out' && !(st <= 0)) return false;
      if (stockOp !== 'all' && stockVal !== '') {
        const sv = num(stockVal);
        if (stockOp === 'gt' && !(st > sv)) return false;
        if (stockOp === 'lt' && !(st < sv)) return false;
        if (stockOp === 'eq' && !(st === sv)) return false;
      }
      return true;
    })
    .sort((a, b) => a.category.localeCompare(b.category, 'vi') || a.name.localeCompare(b.name, 'vi'));

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  page = Math.min(Math.max(1, page), totalPages);
  const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  container.innerHTML = `
    <div class="stack">
      <div class="card card-pad stack-sm">
        <div class="flex-row" style="gap:8px">
          <div class="input-wrap" style="flex:1;min-width:190px">
            ${icons.search('lead')}
            <input id="prod-q" type="search" class="input" placeholder="Tìm theo tên hoặc mã sản phẩm..." value="${esc(searchQ)}">
          </div>
          <select id="prod-cat" class="select" style="width:170px">
            <option value="">Tất cả danh mục</option>
            ${store.state.categories.map((c) => `<option value="${esc(c)}" ${catFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
          <button type="button" class="btn btn-ghost" id="prod-cat-mgr">${icons.tags()} Danh mục</button>
          <button type="button" class="btn btn-primary" id="prod-add-btn">${icons.plus()} Thêm sản phẩm</button>
          <input type="file" id="prod-excel-file" accept=".xlsx,.xls,.csv" hidden>
          <button type="button" class="btn btn-soft" id="prod-excel-in">${icons.upload()} Nhập Excel</button>
          <button type="button" class="btn btn-ghost" id="prod-excel-out">${icons.download()} Xuất tồn</button>
        </div>

        <div class="flex-between">
          <div class="chip-row">
            <button type="button" class="chip ${chipFilter === 'all' ? 'active' : ''}" data-chip="all">Tất cả (${all.length})</button>
            <button type="button" class="chip ${chipFilter === 'low' ? 'active' : ''}" data-chip="low">Sắp hết (${lowCount})</button>
            <button type="button" class="chip ${chipFilter === 'out' ? 'active' : ''}" data-chip="out">Hết hàng (${outCount})</button>
            <div class="flex-row" style="gap:4px;margin-left:6px">
              <select id="prod-op" class="select select-sm" style="width:92px">
                <option value="all" ${stockOp === 'all' ? 'selected' : ''}>Tồn kho</option>
                <option value="gt" ${stockOp === 'gt' ? 'selected' : ''}>&gt;</option>
                <option value="lt" ${stockOp === 'lt' ? 'selected' : ''}>&lt;</option>
                <option value="eq" ${stockOp === 'eq' ? 'selected' : ''}>=</option>
              </select>
              <input id="prod-op-val" type="number" class="input input-sm" placeholder="SL..." value="${esc(stockVal)}" style="width:70px">
            </div>
          </div>
          ${
            selectedIds.size
              ? `<button type="button" class="btn btn-sm btn-danger" id="prod-del-bulk">${icons.trash()} Xóa đã chọn (${selectedIds.size})</button>`
              : ''
          }
        </div>
      </div>

      <div class="card" style="overflow:hidden">
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th style="width:36px;text-align:center"><input type="checkbox" id="prod-sel-all" aria-label="Chọn tất cả"></th>
                <th>Sản phẩm</th>
                <th>Danh mục</th>
                <th class="text-right">Giá nhập</th>
                <th class="text-right">Giá bán / Lãi</th>
                <th>Tồn kho &amp; Dự báo</th>
                <th class="text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${
                !slice.length
                  ? `<tr><td colspan="7" class="text-center muted" style="padding:36px">Không có sản phẩm nào khớp bộ lọc.</td></tr>`
                  : slice
                      .map((p) => {
                        const st = num(p.stock);
                        const min = store.minStockOf(p);
                        const out = st <= 0;
                        const low = st > 0 && st <= min;
                        const vel = velocity[String(p.id)] || 0;
                        const daysLeft = vel > 0 ? Math.floor(st / vel) : null;
                        const margin = num(p.sellPrice) - num(p.importPrice);
                        const isFixed = FABRIC_TYPES.some((t) => t.id === p.id);
                        return `
                        <tr class="${out ? 'row-out' : low ? 'row-low' : ''}">
                          <td class="text-center"><input type="checkbox" data-prod-cb="${esc(p.id)}" ${selectedIds.has(String(p.id)) ? 'checked' : ''} ${isFixed ? 'disabled' : ''}></td>
                          <td>
                            <div style="font-weight:600;color:var(--ink)">${esc(p.name)}</div>
                            <div class="muted" style="font-size:11.5px">${esc(p.code)}</div>
                          </td>
                          <td><span class="tag slate"><span style="width:7px;height:7px;border-radius:50%;background:${colorFor(p.category)}"></span>${esc(p.category)}</span></td>
                          <td class="text-right muted">${vnd(p.importPrice)}</td>
                          <td class="text-right">
                            <div style="font-weight:700">${vnd(p.sellPrice)}</div>
                            <div style="font-size:11px;color:${margin >= 0 ? 'var(--brand)' : 'var(--danger)'}">+${vnd(margin)}</div>
                          </td>
                          <td>
                            <div class="flex-row" style="gap:6px">
                              <b style="font-size:14px;color:${out ? 'var(--danger)' : low ? '#d97706' : 'var(--brand)'}">${fmtQty(st)}</b>
                              <span class="tag ${out ? 'rose' : low ? 'amber' : 'emerald'}">${out ? 'Hết hàng' : low ? 'Sắp hết' : 'Còn hàng'}</span>
                              ${daysLeft !== null && st > 0 ? `<span class="tag ${daysLeft <= 7 ? 'rose' : 'blue'}" title="Ước tính theo tốc độ bán 30 ngày">~${daysLeft} ngày</span>` : ''}
                            </div>
                          </td>
                          <td class="text-center">
                            <div class="flex-row" style="justify-content:center;gap:5px">
                              <button type="button" class="btn btn-icon-sm btn-ghost" data-prod-edit="${esc(p.id)}" title="Sửa">${icons.edit()}</button>
                              ${!isFixed ? `<button type="button" class="btn btn-icon-sm btn-danger" data-prod-del="${esc(p.id)}" title="Xóa">${icons.trash()}</button>` : ''}
                            </div>
                          </td>
                        </tr>`;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
        ${renderPager(filtered.length, page, PAGE_SIZE, null, 'sản phẩm')}
      </div>
    </div>
  `;

  const qEl = container.querySelector('#prod-q');
  qEl.oninput = () => {
    searchQ = qEl.value;
    page = 1;
    renderProducts(container);
    const nextQ = container.querySelector('#prod-q');
    nextQ.focus();
    nextQ.setSelectionRange(nextQ.value.length, nextQ.value.length);
  };
  container.querySelector('#prod-cat').onchange = (e) => {
    catFilter = e.target.value;
    page = 1;
    renderProducts(container);
  };
  container.querySelectorAll('[data-chip]').forEach((b) => {
    b.onclick = () => {
      chipFilter = b.dataset.chip;
      page = 1;
      renderProducts(container);
    };
  });
  container.querySelector('#prod-op').onchange = (e) => {
    stockOp = e.target.value;
    page = 1;
    renderProducts(container);
  };
  container.querySelector('#prod-op-val').onchange = (e) => {
    stockVal = e.target.value;
    page = 1;
    renderProducts(container);
  };
  container.querySelector('#prod-add-btn').onclick = () => openProductFormModal(null, () => renderProducts(container));
  container.querySelector('#prod-cat-mgr').onclick = () => openCategoryManager(() => renderProducts(container));

  container.querySelector('#prod-excel-in').onclick = () => container.querySelector('#prod-excel-file').click();
  container.querySelector('#prod-excel-file').onchange = (e) => {
    const f = e.target.files?.[0];
    if (f) openExcelPreviewImport(f, () => renderProducts(container));
    e.target.value = '';
  };
  container.querySelector('#prod-excel-out').onclick = () => {
    const aoa = [
      ['BÁO CÁO TỒN KHO SẢN PHẨM'],
      ['Ngày xuất', new Date().toLocaleString('vi-VN')],
      [],
      ['STT', 'Mã SP', 'Tên Sản Phẩm', 'Danh Mục', 'Giá Nhập', 'Giá Bán', 'Tồn Kho', 'Giá Trị Tồn'],
      ...filtered.map((p, i) => [i + 1, p.code, p.name, p.category, num(p.importPrice), num(p.sellPrice), num(p.stock), num(p.stock) * num(p.sellPrice)])
    ];
    downloadXLSX(`Bao_Cao_Ton_Kho_${todayISO()}.xlsx`, 'TonKho', aoa);
    showToast(`Đã xuất ${filtered.length} sản phẩm ra Excel (.xlsx).`);
  };

  container.querySelectorAll('[data-prod-cb]').forEach((cb) => {
    cb.onchange = () => {
      if (cb.checked) selectedIds.add(cb.dataset.prodCb);
      else selectedIds.delete(cb.dataset.prodCb);
      renderProducts(container);
    };
  });
  const selAll = container.querySelector('#prod-sel-all');
  if (selAll) {
    selAll.onchange = () => {
      slice.forEach((p) => {
        if (FABRIC_TYPES.some((t) => t.id === p.id)) return;
        if (selAll.checked) selectedIds.add(String(p.id));
        else selectedIds.delete(String(p.id));
      });
      renderProducts(container);
    };
  }
  const bulkDel = container.querySelector('#prod-del-bulk');
  if (bulkDel) {
    bulkDel.onclick = () => {
      confirmDialog({
        message: `Xóa ${selectedIds.size} sản phẩm đã chọn khỏi hệ thống?`,
        confirmLabel: 'Xóa',
        onConfirm: () => {
          store.state.products = store.state.products.filter((p) => !selectedIds.has(String(p.id)));
          selectedIds.clear();
          store.persist({ reason: 'delete-products' });
          renderProducts(container);
          showToast('Đã xóa các sản phẩm đã chọn.');
        }
      });
    };
  }
  container.querySelectorAll('[data-prod-edit]').forEach((b) => {
    b.onclick = () => {
      const p = store.state.products.find((x) => String(x.id) === String(b.dataset.prodEdit));
      if (p) openProductFormModal(p, () => renderProducts(container));
    };
  });
  container.querySelectorAll('[data-prod-del]').forEach((b) => {
    b.onclick = () => {
      const p = store.state.products.find((x) => String(x.id) === String(b.dataset.prodDel));
      if (!p) return;
      confirmDialog({
        message: `Xóa sản phẩm "${p.name}"?`,
        confirmLabel: 'Xóa',
        onConfirm: () => {
          store.state.products = store.state.products.filter((x) => String(x.id) !== String(p.id));
          store.persist({ reason: 'delete-product' });
          renderProducts(container);
          showToast('Đã xóa sản phẩm.');
        }
      });
    };
  });
  container.querySelectorAll('[data-pg]').forEach((b) => {
    b.onclick = () => {
      page = Number(b.dataset.pg);
      renderProducts(container);
    };
  });
}
