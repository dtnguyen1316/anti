import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, fmtQty } from '../utils.js';
import { showToast, confirmDialog } from '../ui.js';

// ===== Kiểm kho nhanh (Inventory Stocktake & Reconciliation) =====
let counts = {}; // productId -> string
let catFilter = '';
let searchQ = '';
let onlyDiff = false;

export function renderStocktake(container) {
  const q = fold(searchQ);
  const items = store.state.products
    .filter((p) => {
      if (catFilter && p.category !== catFilter) return false;
      if (q && !fold(p.name).includes(q) && !fold(p.code).includes(q)) return false;
      if (onlyDiff) {
        const raw = counts[String(p.id)];
        if (raw === undefined || raw === '') return false;
        if (num(raw) === num(p.stock)) return false;
      }
      return true;
    })
    .sort((a, b) => a.category.localeCompare(b.category, 'vi') || a.name.localeCompare(b.name, 'vi'));

  const diffs = [];
  let diffValue = 0;
  for (const p of store.state.products) {
    const raw = counts[String(p.id)];
    if (raw === undefined || raw === '') continue;
    const actual = num(raw);
    const old = num(p.stock);
    if (actual !== old) {
      const delta = Math.round((actual - old) * 100) / 100;
      diffs.push({ p, old, actual, delta });
      diffValue += delta * num(p.importPrice);
    }
  }

  container.innerHTML = `
    <div class="stack">
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">Tổng mặt hàng</div>
          <div class="kpi-val">${store.state.products.length}</div>
          <div class="kpi-sub">Đang hiển thị ${items.length} mặt hàng</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Đã nhập thực tế</div>
          <div class="kpi-val indigo">${Object.values(counts).filter((v) => v !== '').length}</div>
          <div class="kpi-sub">Sản phẩm đã đếm</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Số mã bị lệch</div>
          <div class="kpi-val amber">${diffs.length}</div>
          <div class="kpi-sub">Khác giữa sổ sách và thực tế</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Giá trị chênh lệch (vốn)</div>
          <div class="kpi-val ${diffValue >= 0 ? 'emerald' : 'rose'}">${diffValue > 0 ? '+' : ''}${vnd(diffValue)}</div>
          <div class="kpi-sub">Tính theo giá nhập</div>
        </div>
      </div>

      <div class="card card-pad flex-between">
        <div class="flex-row" style="flex:1">
          <div class="input-wrap" style="flex:1;min-width:190px;max-width:340px">
            ${icons.search('lead')}
            <input id="st-q" type="search" class="input" placeholder="Tìm sản phẩm kiểm kê..." value="${esc(searchQ)}">
          </div>
          <select id="st-cat" class="select" style="width:170px">
            <option value="">Tất cả danh mục</option>
            ${store.state.categories.map((c) => `<option value="${esc(c)}" ${catFilter === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
          </select>
          <label class="flex-row" style="font-size:13px;cursor:pointer">
            <input type="checkbox" id="st-only-diff" ${onlyDiff ? 'checked' : ''}> Chỉ hiện dòng lệch
          </label>
        </div>
        <div class="flex-row">
          <button type="button" class="btn btn-ghost" id="st-reset">Xóa nháp đếm</button>
          <button type="button" class="btn btn-primary" id="st-apply" ${diffs.length ? '' : 'disabled'}>${icons.check()} Cân bằng kho (${diffs.length})</button>
        </div>
      </div>

      <div class="card" style="overflow:hidden">
        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th>Sản phẩm</th>
                <th>Danh mục</th>
                <th class="text-right">Tồn sổ sách</th>
                <th class="text-center" style="width:150px">Thực tế đếm</th>
                <th class="text-right">Chênh lệch</th>
                <th class="text-right">Giá trị lệch</th>
              </tr>
            </thead>
            <tbody>
              ${items
                .map((p) => {
                  const id = String(p.id);
                  const raw = counts[id] ?? '';
                  const hasVal = raw !== '';
                  const actual = hasVal ? num(raw) : null;
                  const delta = hasVal ? Math.round((actual - num(p.stock)) * 100) / 100 : 0;
                  return `
                  <tr class="${hasVal && delta !== 0 ? (delta > 0 ? 'row-low' : 'row-out') : ''}">
                    <td>
                      <div style="font-weight:600">${esc(p.name)}</div>
                      <div class="muted" style="font-size:11.5px">${esc(p.code)}</div>
                    </td>
                    <td><span class="tag slate">${esc(p.category)}</span></td>
                    <td class="text-right" style="font-weight:600">${fmtQty(p.stock)}</td>
                    <td class="text-center">
                      <input type="number" min="0" step="any" data-st-in="${esc(id)}" value="${esc(raw)}" placeholder="${fmtQty(p.stock)}" class="input input-sm text-center" style="width:110px;font-weight:700">
                    </td>
                    <td class="text-right" data-st-delta="${esc(id)}" style="font-weight:700;color:${!hasVal || delta === 0 ? 'var(--muted)' : delta > 0 ? 'var(--brand)' : 'var(--danger)'}">
                      ${!hasVal ? '—' : delta === 0 ? 'Khớp' : `${delta > 0 ? '+' : ''}${fmtQty(delta)}`}
                    </td>
                    <td class="text-right" data-st-val="${esc(id)}" style="font-size:12.5px">
                      ${!hasVal || delta === 0 ? '—' : vnd(delta * num(p.importPrice))}
                    </td>
                  </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  const qEl = container.querySelector('#st-q');
  qEl.oninput = () => {
    searchQ = qEl.value;
    renderStocktake(container);
    const nx = container.querySelector('#st-q');
    nx.focus();
    nx.setSelectionRange(nx.value.length, nx.value.length);
  };
  container.querySelector('#st-cat').onchange = (e) => { catFilter = e.target.value; renderStocktake(container); };
  container.querySelector('#st-only-diff').onchange = (e) => { onlyDiff = e.target.checked; renderStocktake(container); };
  container.querySelector('#st-reset').onclick = () => { counts = {}; renderStocktake(container); };

  container.querySelectorAll('[data-st-in]').forEach((inp) => {
    inp.oninput = () => {
      counts[inp.dataset.stIn] = inp.value;
      // lightweight update of row delta + apply button count without losing focus
      const p = store.state.products.find((x) => String(x.id) === inp.dataset.stIn);
      const dEl = container.querySelector(`[data-st-delta="${inp.dataset.stIn}"]`);
      const vEl = container.querySelector(`[data-st-val="${inp.dataset.stIn}"]`);
      if (p && dEl && vEl) {
        if (inp.value === '') {
          dEl.textContent = '—';
          vEl.textContent = '—';
        } else {
          const delta = Math.round((num(inp.value) - num(p.stock)) * 100) / 100;
          dEl.style.color = delta === 0 ? 'var(--muted)' : delta > 0 ? 'var(--brand)' : 'var(--danger)';
          dEl.textContent = delta === 0 ? 'Khớp' : `${delta > 0 ? '+' : ''}${fmtQty(delta)}`;
          vEl.textContent = delta === 0 ? '—' : vnd(delta * num(p.importPrice));
        }
      }
      const diffCount = store.state.products.filter((x) => {
        const r = counts[String(x.id)];
        return r !== undefined && r !== '' && num(r) !== num(x.stock);
      }).length;
      const btn = container.querySelector('#st-apply');
      btn.disabled = diffCount === 0;
      btn.innerHTML = `${icons.check()} Cân bằng kho (${diffCount})`;
    };
  });

  container.querySelector('#st-apply').onclick = () => {
    if (!diffs.length) return;
    confirmDialog({
      title: 'Xác nhận cân bằng kho hàng loạt',
      message: `Hệ thống sẽ cập nhật tồn kho của ${diffs.length} mặt hàng theo số liệu thực đếm và ghi 1 phiếu kiểm kê (ADJUST) vào lịch sử.`,
      confirmLabel: 'Cân bằng ngay',
      danger: false,
      onConfirm: () => {
        const entries = diffs.map((d) => ({
          id: d.p.id,
          code: d.p.code,
          name: d.p.name,
          oldStock: d.old,
          newStock: d.actual
        }));
        store.logStockAdjustments(entries, 'Kiểm kê kho định kỳ');
        diffs.forEach((d) => (d.p.stock = d.actual));
        counts = {};
        store.persist({ reason: 'stocktake' });
        renderStocktake(container);
        showToast(`Đã cân bằng kho cho ${entries.length} mặt hàng.`);
      }
    });
  };
}
