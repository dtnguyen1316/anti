import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fold, num, vnd, uid, colorFor, similarityScore } from '../utils.js';
import { showToast, openModal, confirmDialog, renderPager } from '../ui.js';
import { readSpreadsheetFile } from '../export.js';

let searchQ = '';
let groupFilter = '';
let page = 1;
const PAGE_SIZE = 10;
let editingId = '';

function openGroupManager(onDone) {
  const renderList = (el) => {
    const groups = store.state.customerGroups || [];
    const counts = {};
    let none = 0;
    store.state.customers.forEach((c) => {
      if (c.group) counts[c.group] = (counts[c.group] || 0) + 1;
      else none++;
    });

    el.querySelector('#cgm-body').innerHTML = `
      ${
        none && groups.length
          ? `<div class="card card-pad" style="background:var(--accent-soft);margin-bottom:10px">
              <div style="font-size:12.5px;margin-bottom:6px">Có <b>${none}</b> khách chưa phân nhóm:</div>
              <div class="flex-row" style="gap:6px">
                <select id="cgm-assign-sel" class="select select-sm" style="flex:1">
                  ${groups.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
                </select>
                <button type="button" class="btn btn-sm btn-primary" id="cgm-assign-btn">Gán tất cả</button>
              </div>
            </div>`
          : ''
      }
      <div class="stack-sm">
        ${
          groups
            .map(
              (g, idx) => `
            <div class="flex-between" style="padding:7px 0;border-bottom:1px solid var(--line-soft)">
              <div>
                <b>${esc(g)}</b>
                <span class="tag slate" style="margin-left:6px">${counts[g] || 0} khách</span>
              </div>
              <div class="flex-row" style="gap:4px">
                <button type="button" class="btn btn-icon-sm btn-ghost" data-cg-ren="${idx}" title="Đổi tên">${icons.edit()}</button>
                <button type="button" class="btn btn-icon-sm btn-danger" data-cg-del="${idx}" title="Xóa">${icons.trash()}</button>
              </div>
            </div>`
            )
            .join('') || '<p class="muted text-center" style="padding:18px">Chưa có nhóm nào.</p>'
        }
      </div>
    `;

    const assignBtn = el.querySelector('#cgm-assign-btn');
    if (assignBtn) {
      assignBtn.onclick = () => {
        const g = el.querySelector('#cgm-assign-sel').value;
        let n = 0;
        store.state.customers.forEach((c) => {
          if (!c.group) {
            c.group = g;
            n++;
          }
        });
        store.persist({ reason: 'assign-group' });
        renderList(el);
        onDone?.();
        showToast(`Đã gán nhóm "${g}" cho ${n} khách.`);
      };
    }

    el.querySelectorAll('[data-cg-ren]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.dataset.cgRen);
        const oldName = store.state.customerGroups[idx];
        const next = prompt('Tên nhóm mới:', oldName);
        if (next == null) return;
        const clean = next.trim();
        if (!clean || clean === oldName) return;
        if (store.state.customerGroups.some((g, i) => i !== idx && g.toLowerCase() === clean.toLowerCase())) {
          return showToast('Tên nhóm đã tồn tại.', 'error');
        }
        store.state.customerGroups[idx] = clean;
        store.state.customers.forEach((c) => {
          if (c.group === oldName) c.group = clean;
        });
        if (groupFilter === oldName) groupFilter = clean;
        store.persist({ reason: 'rename-group' });
        renderList(el);
        onDone?.();
      };
    });

    el.querySelectorAll('[data-cg-del]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.dataset.cgDel);
        const name = store.state.customerGroups[idx];
        const used = store.state.customers.filter((c) => c.group === name).length;
        if (used) return showToast(`Nhóm "${name}" đang có ${used} khách hàng.`, 'error');
        store.state.customerGroups.splice(idx, 1);
        if (groupFilter === name) groupFilter = '';
        store.persist({ reason: 'delete-group' });
        renderList(el);
        onDone?.();
      };
    });
  };

  openModal({
    title: 'Quản lý nhóm khách hàng',
    size: 'sm',
    body: `
      <div class="flex-row" style="gap:8px;margin-bottom:12px">
        <input id="cgm-new" class="input" placeholder="Tên nhóm mới..." style="flex:1">
        <button type="button" class="btn btn-primary" id="cgm-add">${icons.plus()} Thêm</button>
      </div>
      <div id="cgm-body"></div>
    `,
    foot: `<button type="button" class="btn btn-ghost" data-close>Đóng</button>`,
    onMount: (el) => {
      const add = () => {
        const inp = el.querySelector('#cgm-new');
        const val = inp.value.trim();
        if (!val) return;
        if (store.state.customerGroups.some((g) => g.toLowerCase() === val.toLowerCase())) {
          return showToast('Nhóm này đã tồn tại.', 'warn');
        }
        store.state.customerGroups.push(val);
        inp.value = '';
        store.persist({ reason: 'add-group' });
        renderList(el);
        onDone?.();
      };
      el.querySelector('#cgm-add').onclick = add;
      el.querySelector('#cgm-new').onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          add();
        }
      };
      renderList(el);
    }
  });
}

async function importCustomersFile(file, onDone) {
  try {
    const raw = await readSpreadsheetFile(file);
    if (!raw.length) return showToast('File không có dữ liệu.', 'error');
    const seen = new Set();
    const rows = raw.map((r, idx) => {
      const name = String(r['Tên khách hàng'] || r['Tên KH'] || r['name'] || r['Name'] || '').trim();
      const group = String(r['Nhóm khách hàng'] || r['Nhóm'] || r['group'] || 'Sỉ').trim();
      const phone = String(r['Số điện thoại'] || r['SĐT'] || r['phone'] || '').trim();
      const address = String(r['Địa chỉ'] || r['address'] || '').trim();
      const note = String(r['Ghi chú'] || r['note'] || '').trim();
      const errs = [];
      if (!name) errs.push('Thiếu tên');
      const k = fold(name);
      if (k && (seen.has(k) || store.state.customers.some((c) => fold(c.name) === k))) errs.push('Trùng tên');
      if (k) seen.add(k);
      return { line: idx + 2, name, group, phone, address, note, errs };
    });
    const valid = rows.filter((r) => !r.errs.length);

    openModal({
      title: 'Xem trước nhập khách hàng',
      subtitle: `${rows.length} dòng · ${valid.length} hợp lệ`,
      size: 'lg',
      body: `
        <div class="table-wrap" style="border:1px solid var(--line);border-radius:10px;max-height:55vh">
          <table class="tbl">
            <thead><tr><th>Dòng</th><th>Tên khách hàng</th><th>Nhóm</th><th>SĐT</th><th>Trạng thái</th></tr></thead>
            <tbody>
              ${rows
                .slice(0, 200)
                .map(
                  (r) => `
                <tr>
                  <td>${r.line}</td>
                  <td><b>${esc(r.name || '—')}</b></td>
                  <td>${esc(r.group)}</td>
                  <td>${esc(r.phone || '—')}</td>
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
        <button type="button" class="btn btn-primary" id="ic-commit" ${valid.length ? '' : 'disabled'}>Nhập ${valid.length} khách</button>
      `,
      onMount: (el, close) => {
        el.querySelector('#ic-commit').onclick = () => {
          for (const r of valid) {
            const grp = store.ensureCustomerGroup(r.group);
            store.state.customers.push({
              id: uid('c'),
              code: store.nextCustomerCode(),
              name: r.name,
              group: grp,
              phone: r.phone,
              address: r.address,
              note: r.note,
              debt: 0,
              debtLog: [],
              createdAt: Date.now()
            });
          }
          store.persist({ reason: 'import-customers' });
          close();
          onDone?.();
          showToast(`Đã nhập ${valid.length} khách hàng.`);
        };
      }
    });
  } catch (err) {
    showToast('Không đọc được file: ' + (err.message || err), 'error');
  }
}

export function renderCustomers(container, { onViewCustomerOrders } = {}) {
  const stats = {};
  for (const o of store.state.history) {
    if (o.type !== 'EXPORT') continue;
    const c = store.findCustomerForOrder(o);
    if (!c) continue;
    const st = stats[c.id] || (stats[c.id] = { count: 0, total: 0 });
    if (!o.adjust) st.count++;
    st.total += num(o.total);
  }

  const all = store.state.customers.slice().sort((a, b) => a.name.localeCompare(b.name, 'vi'));
  const groups = store.state.customerGroups || [];
  const groupCounts = {};
  let noGroupCount = 0;
  all.forEach((c) => {
    if (c.group) groupCounts[c.group] = (groupCounts[c.group] || 0) + 1;
    else noGroupCount++;
  });

  const q = fold(searchQ);
  const filtered = all.filter((c) => {
    if (groupFilter === '__none' && c.group) return false;
    if (groupFilter && groupFilter !== '__none' && c.group !== groupFilter) return false;
    if (q && !fold(`${c.name} ${c.phone || ''} ${c.address || ''} ${c.code || ''} ${c.group || ''}`).includes(q)) return false;
    return true;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  page = Math.min(Math.max(1, page), totalPages);
  const slice = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const editingCust = editingId ? all.find((c) => c.id === editingId) : null;

  container.innerHTML = `
    <div style="display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start" class="cust-grid">
      <div class="card" style="overflow:hidden">
        <div class="card-head">
          <div class="card-title">${icons.users()} Khách hàng <span class="tag emerald">${filtered.length}/${all.length}</span></div>
          <div class="flex-row" style="gap:6px">
            <div class="input-wrap" style="width:200px">
              ${icons.search('lead')}
              <input id="cust-q" type="search" class="input input-sm" placeholder="Tìm tên, SĐT, địa chỉ..." value="${esc(searchQ)}">
            </div>
            <input type="file" id="cust-import-file" accept=".xlsx,.xls,.csv" hidden>
            <button type="button" class="btn btn-sm btn-soft" id="cust-import-btn">${icons.upload()} Nhập Excel</button>
            <button type="button" class="btn btn-sm btn-ghost" id="cust-grp-btn">${icons.tags()} Quản lý nhóm</button>
          </div>
        </div>

        <div style="padding:8px 14px;border-bottom:1px solid var(--line-soft);display:flex;gap:6px;overflow-x:auto">
          <button type="button" class="chip ${groupFilter === '' ? 'active' : ''}" data-cg-f="">Tất cả (${all.length})</button>
          ${groups.map((g) => `<button type="button" class="chip ${groupFilter === g ? 'active' : ''}" data-cg-f="${esc(g)}">${esc(g)} (${groupCounts[g] || 0})</button>`).join('')}
          ${noGroupCount ? `<button type="button" class="chip ${groupFilter === '__none' ? 'active' : ''}" data-cg-f="__none">Chưa phân nhóm (${noGroupCount})</button>` : ''}
        </div>

        <div class="table-wrap">
          <table class="tbl">
            <thead>
              <tr>
                <th style="width:44px">STT</th>
                <th>Khách hàng</th>
                <th class="text-center">Số đơn</th>
                <th class="text-right">Tổng mua</th>
                <th class="text-right">Gối đầu</th>
                <th class="text-center">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              ${
                !slice.length
                  ? `<tr><td colspan="6" class="text-center muted" style="padding:36px">Không tìm thấy khách hàng.</td></tr>`
                  : slice
                      .map((c, idx) => {
                        const s = stats[c.id] || { count: 0, total: 0 };
                        const words = String(c.name || '?').trim().split(/\s+/);
                        const ini = (words[words.length - 1][0] || '?').toUpperCase();
                        const col = colorFor(c.name);
                        return `
                        <tr>
                          <td class="muted text-center">${(page - 1) * PAGE_SIZE + idx + 1}</td>
                          <td>
                            <div class="flex-row" style="gap:10px;flex-wrap:nowrap">
                              <span style="width:34px;height:34px;border-radius:50%;background:${col}20;color:${col};font-weight:700;display:grid;place-items:center;flex-shrink:0">${esc(ini)}</span>
                              <div class="min-w-0">
                                <div class="truncate" style="font-weight:600">${esc(c.name)}</div>
                                <div class="muted truncate" style="font-size:11.5px">
                                  ${esc([c.code, c.phone, c.address].filter(Boolean).join(' · '))}
                                </div>
                                ${c.group ? `<span class="tag emerald" style="margin-top:2px">${esc(c.group)}</span>` : `<span class="tag slate" style="margin-top:2px">Chưa phân nhóm</span>`}
                              </div>
                            </div>
                          </td>
                          <td class="text-center">${s.count || '—'}</td>
                          <td class="text-right" style="font-weight:600">${s.total ? vnd(s.total) : '—'}</td>
                          <td class="text-right" style="font-weight:700;color:${num(c.debt) > 0 ? '#d97706' : 'var(--muted)'}">${num(c.debt) ? vnd(c.debt) : '—'}</td>
                          <td class="text-center">
                            <div class="flex-row" style="justify-content:center;gap:4px">
                              <button type="button" class="btn btn-icon-sm btn-ghost" data-cust-orders="${esc(c.name)}" title="Xem đơn hàng">${icons.receipt()}</button>
                              <button type="button" class="btn btn-icon-sm btn-ghost" data-cust-edit="${esc(c.id)}" title="Sửa">${icons.edit()}</button>
                              <button type="button" class="btn btn-icon-sm btn-danger" data-cust-del="${esc(c.id)}" title="Xóa">${icons.trash()}</button>
                            </div>
                          </td>
                        </tr>`;
                      })
                      .join('')
              }
            </tbody>
          </table>
        </div>
        ${renderPager(filtered.length, page, PAGE_SIZE, null, 'khách')}
      </div>

      <aside class="card card-pad stack" style="position:sticky;top:12px">
        <h3 class="card-title">${editingCust ? icons.edit() : icons.plus()} ${editingCust ? 'Sửa khách hàng' : 'Thêm khách hàng'}</h3>
        <form id="cust-form" class="stack-sm">
          <div>
            <label class="field-label">Tên khách hàng *</label>
            <input id="cf-name" class="input" required value="${esc(editingCust?.name || '')}" placeholder="VD: Nguyễn Văn A">
          </div>
          <div>
            <label class="field-label">Nhóm khách hàng *</label>
            <select id="cf-group" class="select" required>
              <option value="">— Chọn nhóm —</option>
              ${groups.map((g) => `<option value="${esc(g)}" ${(editingCust?.group || (groupFilter && groupFilter !== '__none' ? groupFilter : '')) === g ? 'selected' : ''}>${esc(g)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="field-label">Số điện thoại</label>
            <input id="cf-phone" class="input" value="${esc(editingCust?.phone || '')}" placeholder="090...">
          </div>
          <div>
            <label class="field-label">Địa chỉ</label>
            <input id="cf-addr" class="input" value="${esc(editingCust?.address || '')}" placeholder="Địa chỉ giao hàng">
          </div>
          <div>
            <label class="field-label">Ghi chú</label>
            <textarea id="cf-note" class="textarea" rows="2" placeholder="Ghi chú thêm...">${esc(editingCust?.note || '')}</textarea>
          </div>
          <div class="flex-row" style="gap:6px;padding-top:4px">
            <button type="submit" class="btn btn-primary" style="flex:1">${icons.check()} ${editingCust ? 'Lưu thay đổi' : 'Thêm khách hàng'}</button>
            ${editingCust ? `<button type="button" class="btn btn-ghost" id="cf-cancel">Hủy</button>` : ''}
          </div>
        </form>
      </aside>
    </div>
  `;

  // Responsive collapse of right form on mobile
  const grid = container.querySelector('.cust-grid');
  if (window.innerWidth < 960 && grid) grid.style.gridTemplateColumns = '1fr';

  const qEl = container.querySelector('#cust-q');
  qEl.oninput = () => {
    searchQ = qEl.value;
    page = 1;
    renderCustomers(container, { onViewCustomerOrders });
    const nx = container.querySelector('#cust-q');
    nx.focus();
    nx.setSelectionRange(nx.value.length, nx.value.length);
  };
  container.querySelectorAll('[data-cg-f]').forEach((b) => {
    b.onclick = () => {
      groupFilter = b.dataset.cgF;
      page = 1;
      renderCustomers(container, { onViewCustomerOrders });
    };
  });
  container.querySelector('#cust-grp-btn').onclick = () => openGroupManager(() => renderCustomers(container, { onViewCustomerOrders }));
  container.querySelector('#cust-import-btn').onclick = () => container.querySelector('#cust-import-file').click();
  container.querySelector('#cust-import-file').onchange = (e) => {
    const f = e.target.files?.[0];
    if (f) importCustomersFile(f, () => renderCustomers(container, { onViewCustomerOrders }));
    e.target.value = '';
  };

  container.querySelectorAll('[data-cust-orders]').forEach((b) => {
    b.onclick = () => onViewCustomerOrders?.(b.dataset.custOrders);
  });
  container.querySelectorAll('[data-cust-edit]').forEach((b) => {
    b.onclick = () => {
      editingId = b.dataset.custEdit;
      renderCustomers(container, { onViewCustomerOrders });
    };
  });
  container.querySelectorAll('[data-cust-del]').forEach((b) => {
    b.onclick = () => {
      const c = store.state.customers.find((x) => x.id === b.dataset.custDel);
      if (!c) return;
      confirmDialog({
        message: `Xóa khách hàng "${c.name}"? Lịch sử đơn hàng vẫn được giữ lại.`,
        confirmLabel: 'Xóa',
        onConfirm: () => {
          store.state.customers = store.state.customers.filter((x) => x.id !== c.id);
          if (editingId === c.id) editingId = '';
          store.persist({ reason: 'delete-customer' });
          renderCustomers(container, { onViewCustomerOrders });
          showToast('Đã xóa khách hàng.');
        }
      });
    };
  });

  const cancelBtn = container.querySelector('#cf-cancel');
  if (cancelBtn) {
    cancelBtn.onclick = () => {
      editingId = '';
      renderCustomers(container, { onViewCustomerOrders });
    };
  }

  const saveForm = (skipDup = false) => {
    const name = container.querySelector('#cf-name').value.trim().replace(/\s+/g, ' ');
    const group = container.querySelector('#cf-group').value;
    const phone = container.querySelector('#cf-phone').value.trim();
    const address = container.querySelector('#cf-addr').value.trim();
    const note = container.querySelector('#cf-note').value.trim();
    if (!name || !group) return showToast('Vui lòng nhập tên và chọn nhóm khách hàng.', 'error');
    if (store.state.customers.some((c) => c.id !== editingId && fold(c.name) === fold(name))) {
      return showToast('Tên khách hàng đã tồn tại.', 'error');
    }

    if (!editingId && !skipDup) {
      const matches = store.state.customers
        .map((c) => ({ c, score: similarityScore(name, c.name) }))
        .filter((x) => x.score >= 0.3)
        .sort((a, b) => b.score - a.score)
        .slice(0, 4);
      if (matches.length) {
        confirmDialog({
          title: 'Tên gần giống khách đã có',
          message: `Tên "${name}" giống với: ${matches.map((m) => `${m.c.name} (${Math.round(m.score * 100)}%)`).join(', ')}. Vẫn thêm mới?`,
          confirmLabel: 'Vẫn thêm mới',
          danger: false,
          onConfirm: () => saveForm(true)
        });
        return;
      }
    }

    if (editingId) {
      const c = store.state.customers.find((x) => x.id === editingId);
      if (c) {
        const oldName = c.name;
        Object.assign(c, { name, group, phone, address, note });
        store.state.history.forEach((o) => {
          if (o.type === 'EXPORT' && (o.customerId === c.id || (!o.customerId && fold(o.partner) === fold(oldName)))) {
            o.customerId = c.id;
            o.partner = name;
          }
        });
      }
      editingId = '';
      showToast('Đã cập nhật khách hàng.');
    } else {
      store.state.customers.push({
        id: uid('c'),
        code: store.nextCustomerCode(),
        name,
        group,
        phone,
        address,
        note,
        debt: 0,
        debtLog: [],
        createdAt: Date.now()
      });
      showToast('Đã thêm khách hàng mới.');
    }
    store.persist({ reason: 'save-customer' });
    renderCustomers(container, { onViewCustomerOrders });
  };

  container.querySelector('#cust-form').onsubmit = (e) => {
    e.preventDefault();
    saveForm(false);
  };

  container.querySelectorAll('[data-pg]').forEach((b) => {
    b.onclick = () => {
      page = Number(b.dataset.pg);
      renderCustomers(container, { onViewCustomerOrders });
    };
  });
}
