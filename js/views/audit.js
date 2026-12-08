import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, fmtDateTime } from '../utils.js';
import { showToast } from '../ui.js';

const openDetails = new Set();
const COL_LABELS = {
  products: 'Sản phẩm',
  customers: 'Khách hàng',
  history: 'Phiếu / Đơn',
  categories: 'Danh mục',
  customerGroups: 'Nhóm khách',
  expenses: 'Chi phí'
};

export function renderAuditLog(container) {
  const logs = store.auditLog.slice().reverse();

  container.innerHTML = `
    <div class="stack">
      <div class="card card-pad flex-between">
        <div>
          <h3 class="card-title">${icons.shieldCheck()} Nhật ký thao tác &amp; Hoàn tác an toàn</h3>
          <p class="muted" style="font-size:12.5px;margin-top:3px">Ghi nhận tối đa 40 thay đổi gần nhất. Cho phép xem chi tiết Trước → Sau và hoàn tác nếu dữ liệu chưa bị thay đổi tiếp.</p>
        </div>
        <span class="tag blue">${logs.length} bản ghi</span>
      </div>

      <div class="stack-sm">
        ${
          !logs.length
            ? `<div class="card card-pad text-center muted" style="padding:36px">Chưa có thao tác nào được ghi nhận.</div>`
            : logs
                .map((x) => {
                  const isOpen = openDetails.has(x.id);
                  return `
                  <div class="card card-pad">
                    <div class="flex-between">
                      <div>
                        <div class="flex-row" style="gap:8px">
                          <b>${esc(x.label)}</b>
                          ${x.undone ? `<span class="tag emerald">Đã hoàn tác</span>` : ''}
                        </div>
                        <div class="muted" style="font-size:11.5px;margin-top:2px">${esc(fmtDateTime(x.time))}</div>
                      </div>
                      <div class="flex-row" style="gap:6px">
                        ${Array.isArray(x.changes) ? `<button type="button" class="btn btn-sm btn-ghost" data-al-det="${esc(x.id)}">${isOpen ? 'Ẩn chi tiết' : 'Xem chi tiết'}</button>` : ''}
                        <button type="button" class="btn btn-sm btn-soft" data-al-undo="${esc(x.id)}" ${x.undone || !x.undoable ? 'disabled' : ''}>${icons.undo()} Hoàn tác</button>
                      </div>
                    </div>
                    ${
                      isOpen && Array.isArray(x.changes)
                        ? `<div style="margin-top:10px;padding:10px;border-radius:10px;background:var(--surface-2)" class="stack-sm">
                            ${x.changes
                              .slice(0, 30)
                              .map((ch) => {
                                const kind = ch.before == null ? 'Thêm' : ch.after == null ? 'Xóa' : 'Sửa';
                                const obj = ch.after || ch.before || {};
                                const who = obj.name || obj.title || obj.id || ch.key;
                                return `
                                <div style="font-size:12px;border-bottom:1px solid var(--line-soft);padding-bottom:6px">
                                  <span class="tag ${kind === 'Thêm' ? 'emerald' : kind === 'Xóa' ? 'rose' : 'amber'}">${kind}</span>
                                  <b style="margin-left:6px">${esc(COL_LABELS[ch.collection] || ch.collection)} · ${esc(who)}</b>
                                </div>`;
                              })
                              .join('')}
                          </div>`
                        : ''
                    }
                  </div>`;
                })
                .join('')
        }
      </div>
    </div>
  `;

  container.querySelectorAll('[data-al-det]').forEach((b) => {
    b.onclick = () => {
      const id = b.dataset.alDet;
      if (openDetails.has(id)) openDetails.delete(id);
      else openDetails.add(id);
      renderAuditLog(container);
    };
  });

  container.querySelectorAll('[data-al-undo]').forEach((b) => {
    b.onclick = () => {
      const res = store.undoLog(b.dataset.alUndo);
      if (!res.ok) return showToast(res.msg, 'error');
      renderAuditLog(container);
      showToast(`Đã hoàn tác: ${res.label}`);
    };
  });
}
