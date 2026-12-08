import { store } from '../store.js';
import { icons } from '../icons.js';
import { esc, num, todayISO, sha256 } from '../utils.js';
import { showToast, confirmDialog } from '../ui.js';
import { downloadJSON } from '../export.js';

export function renderSettings(container) {
  const s = store.state.settings || {};
  const meta = store.getBackupMeta();
  const dataBytes = new Blob([JSON.stringify(store.state)]).size;

  container.innerHTML = `
    <div class="grid-2">
      <div class="card card-pad stack">
        <h3 class="card-title">${icons.settings()} Thông tin cửa hàng &amp; VietQR hóa đơn</h3>
        <form id="set-form" class="stack-sm">
          <div><label class="field-label">Tên cửa hàng</label><input id="set-name" class="input" value="${esc(s.storeName || '')}"></div>
          <div class="grid-2">
            <div><label class="field-label">Số điện thoại</label><input id="set-phone" class="input" value="${esc(s.storePhone || '')}"></div>
            <div><label class="field-label">Ngưỡng cảnh báo nợ gối đầu (₫)</label><input id="set-debt-limit" type="number" min="0" class="input" value="${num(s.debtWarningLimit)}"></div>
          </div>
          <div><label class="field-label">Địa chỉ</label><input id="set-addr" class="input" value="${esc(s.storeAddress || '')}"></div>
          <div><label class="field-label">Lời cảm ơn cuối hóa đơn</label><input id="set-footer" class="input" value="${esc(s.invoiceFooter || '')}"></div>
          <div class="grid-3">
            <div><label class="field-label">Mã Ngân hàng (VietQR)</label><input id="set-bank" class="input" placeholder="VD: VCB, MBBank, ACB" value="${esc(s.bankId || '')}"></div>
            <div><label class="field-label">Số tài khoản</label><input id="set-acc" class="input" placeholder="VD: 0123456789" value="${esc(s.accountNo || '')}"></div>
            <div><label class="field-label">Chủ tài khoản</label><input id="set-accname" class="input" placeholder="NGUYEN VAN A" value="${esc(s.accountName || '')}"></div>
          </div>
          <button type="submit" class="btn btn-primary" style="margin-top:6px">${icons.check()} Lưu cài đặt cửa hàng</button>
        </form>
      </div>

      <div class="stack">
        <div class="card card-pad stack">
          <h3 class="card-title">${icons.db()} Sao lưu &amp; Khôi phục an toàn (SHA-256)</h3>
          <div class="card card-pad" style="background:var(--surface-2);font-size:12.5px" class="stack-sm">
            <div>Dung lượng dữ liệu hiện tại: <b>${(dataBytes / 1024).toFixed(1)} KB</b> (${store.state.products.length} SP · ${store.state.customers.length} khách · ${store.state.history.length} phiếu/đơn)</div>
            <div style="margin-top:4px">Sao lưu gần nhất: <b>${esc(meta.lastLabel || 'Chưa sao lưu')}</b></div>
          </div>
          <div class="flex-row">
            <button type="button" class="btn btn-primary" id="set-backup-dl" style="flex:1">${icons.download()} Tải sao lưu (.json)</button>
            <input type="file" id="set-backup-file" accept=".json,application/json" hidden>
            <button type="button" class="btn btn-ghost" id="set-backup-up" style="flex:1">${icons.upload()} Khôi phục từ file</button>
          </div>
        </div>

        <div class="card card-pad stack">
          <h3 class="card-title">${icons.db()} Kết nối Firebase Realtime Database</h3>
          <div class="card card-pad" style="background:var(--surface-2);font-size:12.5px">
            <div>Máy chủ: <code style="word-break:break-all">${esc(store.firebase.baseUrl)}</code></div>
            <div style="margin-top:4px">Trạng thái: <b>${esc(store.fbDetail || store.fbStatus)}</b></div>
          </div>
          <button type="button" class="btn btn-soft" id="set-resync-fb">${icons.rotateCcw()} Tải lại dữ liệu từ Firebase</button>
        </div>

        <div class="card card-pad stack">
          <h3 class="card-title">${icons.rotateCcw()} Dữ liệu mẫu</h3>
          <p class="muted" style="font-size:12.5px">Chỉ đặt lại bộ nhớ tạm trên máy (nếu mất mạng), không xóa dữ liệu đang lưu trên Firebase trừ khi bạn xác nhận lưu.</p>
          <button type="button" class="btn btn-danger" id="set-reset-demo">Khôi phục dữ liệu mẫu cục bộ</button>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#set-form').onsubmit = (e) => {
    e.preventDefault();
    store.state.settings = {
      ...store.state.settings,
      storeName: container.querySelector('#set-name').value.trim(),
      storePhone: container.querySelector('#set-phone').value.trim(),
      storeAddress: container.querySelector('#set-addr').value.trim(),
      invoiceFooter: container.querySelector('#set-footer').value.trim(),
      bankId: container.querySelector('#set-bank').value.trim(),
      accountNo: container.querySelector('#set-acc').value.trim(),
      accountName: container.querySelector('#set-accname').value.trim(),
      debtWarningLimit: num(container.querySelector('#set-debt-limit').value)
    };
    store.persist({ recordAudit: false, reason: 'settings' });
    showToast('Đã lưu thông tin cửa hàng.');
  };

  container.querySelector('#set-backup-dl').onclick = async () => {
    const payload = { ...store.state, exportedAt: new Date().toISOString() };
    const digest = await sha256(JSON.stringify(payload));
    const envelope = { ...payload, ...(digest ? { integrity: { algorithm: 'SHA-256', digest } } : {}) };
    downloadJSON(`sao_luu_kho_pro_${todayISO()}.json`, envelope);
    store.setBackupMeta({ lastISO: new Date().toISOString(), lastLabel: new Date().toLocaleString('vi-VN') });
    renderSettings(container);
    showToast(digest ? 'Đã tạo file sao lưu có chữ ký SHA-256.' : 'Đã tải file sao lưu.');
  };

  container.querySelector('#set-backup-up').onclick = () => container.querySelector('#set-backup-file').click();
  container.querySelector('#set-backup-file').onchange = async (e) => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const parsed = JSON.parse(await f.text());
      if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.history)) {
        return showToast('File sao lưu không đúng định dạng.', 'error');
      }
      if (parsed.integrity?.algorithm === 'SHA-256') {
        const copy = { ...parsed };
        delete copy.integrity;
        const actual = await sha256(JSON.stringify(copy));
        if (!actual || actual !== parsed.integrity.digest) {
          return showToast('Checksum SHA-256 không khớp! File có thể đã bị hỏng.', 'error');
        }
      }
      confirmDialog({
        title: 'Khôi phục dữ liệu?',
        message: `Khôi phục ${parsed.products.length} sản phẩm, ${(parsed.customers || []).length} khách và ${parsed.history.length} giao dịch?`,
        confirmLabel: 'Khôi phục ngay',
        onConfirm: () => {
          delete parsed.integrity;
          delete parsed.exportedAt;
          store.state = { ...store.state, ...parsed };
          store.persist({ recordAudit: false, reason: 'restore' });
          renderSettings(container);
          showToast('Đã khôi phục dữ liệu thành công.');
        }
      });
    } catch {
      showToast('Không đọc được file JSON.', 'error');
    }
  };

  const resyncBtn = container.querySelector('#set-resync-fb');
  if (resyncBtn) {
    resyncBtn.onclick = async () => {
      const res = await store.initCloudSync();
      renderSettings(container);
      showToast(res.ok ? 'Đã đồng bộ dữ liệu mới nhất từ Firebase!' : 'Không kết nối được Firebase.', res.ok ? 'success' : 'error');
    };
  }

  container.querySelector('#set-reset-demo').onclick = () => {
    confirmDialog({
      title: 'Khôi phục dữ liệu mẫu?',
      message: 'Toàn bộ dữ liệu hiện tại trên thiết bị sẽ được đặt lại về dữ liệu mẫu ban đầu.',
      confirmLabel: 'Đặt lại',
      onConfirm: () => {
        store.resetDemoData();
        renderSettings(container);
        showToast('Đã đặt lại dữ liệu mẫu.');
      }
    });
  };
}
