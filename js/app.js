import { store } from './store.js';
import { icons } from './icons.js';
import { esc, fold, num, compactVND, todayISO } from './utils.js';
import { openModal, openInvoiceModal } from './ui.js';
import { renderDashboard } from './views/dashboard.js';
import { renderPOS } from './views/pos.js';
import { renderProducts } from './views/products.js';
import { renderImport } from './views/import.js';
import { renderHistory } from './views/history.js';
import { renderCustomers } from './views/customers.js';
import { renderDebt } from './views/debt.js';
import { renderUnpaid, getUnpaidOrders } from './views/unpaid.js';
import { renderWages, renderWageCalculator } from './views/wages.js';
import { renderToaCK } from './views/toack.js';
import { renderStocktake } from './views/stocktake.js';
import { renderAuditLog } from './views/audit.js';
import { renderSettings } from './views/settings.js';

const TABS = [
  { id: 'dashboard', label: 'Tổng quan', icon: 'chart', group: 'Kinh doanh' },
  { id: 'customers', label: 'Khách hàng', icon: 'users', group: 'Kinh doanh' },
  { id: 'debt', label: 'Tiền Gối Đầu', icon: 'wallet', group: 'Kinh doanh' },

  { id: 'export', label: 'Bán hàng (POS)', icon: 'cart', group: 'Bán hàng' },
  { id: 'export-history', label: 'Lịch sử bán hàng', icon: 'receipt', group: 'Bán hàng' },
  { id: 'unpaid', label: 'Toa chưa thanh toán', icon: 'fileClock', group: 'Bán hàng' },

  { id: 'products', label: 'Sản phẩm & Tồn', icon: 'box', group: 'Kho hàng' },
  { id: 'import', label: 'Nhập kho & Vải tồn', icon: 'arrowDown', group: 'Kho hàng' },
  { id: 'stocktake', label: 'Kiểm kho nhanh', icon: 'clipboardCheck', group: 'Kho hàng' },
  { id: 'import-history', label: 'Lịch sử nhập kho', icon: 'history', group: 'Kho hàng' },

  { id: 'wages', label: 'Tiền thợ', icon: 'wrench', group: 'Nhân sự' },
  { id: 'wage-calc', label: 'Tính tiền công thợ', icon: 'calc', group: 'Nhân sự' },
  { id: 'toack', label: 'Toa CK', icon: 'banknote', group: 'Nhân sự' },

  { id: 'audit', label: 'Nhật ký thao tác', icon: 'shieldCheck', group: 'Hệ thống' },
  { id: 'settings', label: 'Cài đặt & Sao lưu', icon: 'settings', group: 'Hệ thống' }
];

let currentTab = 'dashboard';

function applyTheme(dark) {
  document.documentElement.classList.toggle('dark', dark);
  try {
    localStorage.setItem('kbh_theme', dark ? 'dark' : 'light');
  } catch {}
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.innerHTML = dark ? icons.sun() : icons.moon();
}

function getBadges() {
  const today = todayISO();
  const isToday = (ts) => ts && todayISO(new Date(num(ts))) === today;
  const todaySales = store.state.history.filter((h) => h.type === 'EXPORT' && !h.adjust && isToday(h.timestamp));
  const todayRev = todaySales.reduce((s, h) => s + num(h.total), 0);
  const todayImports = store.state.history.filter((h) => h.type === 'IMPORT' && isToday(h.timestamp)).length;
  const unpaidCount = getUnpaidOrders().length;
  const lowStockCount = store.state.products.filter((p) => num(p.stock) <= store.minStockOf(p)).length;
  const todayWages = store.state.workers.reduce(
    (sum, w) => sum + (w.payments || []).filter((p) => isToday(p.createdAt)).reduce((s, p) => s + num(p.amount), 0),
    0
  );

  return {
    dashboard: todayRev > 0 ? { text: compactVND(todayRev), cls: 'amber' } : null,
    'export-history': todaySales.length ? { text: String(todaySales.length), cls: 'soft' } : null,
    'import-history': todayImports ? { text: String(todayImports), cls: 'soft' } : null,
    unpaid: unpaidCount ? { text: String(unpaidCount), cls: 'amber' } : null,
    products: lowStockCount ? { text: String(lowStockCount), cls: 'rose' } : null,
    wages: todayWages > 0 ? { text: compactVND(todayWages), cls: 'soft' } : null
  };
}

function renderSidebar() {
  const nav = document.getElementById('sidebar-nav');
  if (!nav) return;
  const badges = getBadges();
  let html = '';
  let lastGroup = '';

  for (const t of TABS) {
    if (t.group !== lastGroup) {
      lastGroup = t.group;
      html += `<div class="nav-group">${esc(t.group)}</div>`;
    }
    const b = badges[t.id];
    html += `
      <button type="button" class="nav-btn ${currentTab === t.id ? 'active' : ''}" data-nav="${t.id}">
        ${icons[t.icon]()}
        <span class="truncate">${esc(t.label)}</span>
        ${b ? `<span class="nav-badge ${b.cls}">${esc(b.text)}</span>` : ''}
      </button>
    `;
  }
  nav.innerHTML = html;

  nav.querySelectorAll('[data-nav]').forEach((b) => {
    b.onclick = () => {
      switchTab(b.dataset.nav);
      closeSidebar();
    };
  });

  document.querySelectorAll('#bottom-nav [data-bnav]').forEach((b) => {
    b.classList.toggle('active', b.dataset.bnav === currentTab);
  });
}

function openSidebar() {
  document.getElementById('sidebar')?.classList.add('open');
  document.getElementById('sidebar-backdrop')?.classList.add('open');
}
function closeSidebar() {
  document.getElementById('sidebar')?.classList.remove('open');
  document.getElementById('sidebar-backdrop')?.classList.remove('open');
}

function openCommandPalette() {
  openModal({
    title: 'Tìm nhanh toàn hệ thống',
    subtitle: 'Gõ tên sản phẩm, khách hàng, mã đơn hoặc tên trang (Esc để đóng)',
    body: `
      <div class="stack-sm">
        <div class="input-wrap">
          ${icons.search('lead')}
          <input id="cp-in" type="search" class="input" placeholder="Tìm sản phẩm, khách hàng, đơn hàng, chuyển trang...">
        </div>
        <div id="cp-res" style="max-height:340px;overflow-y:auto" class="stack-sm"></div>
      </div>
    `,
    onMount: (el, close) => {
      const inp = el.querySelector('#cp-in');
      const res = el.querySelector('#cp-res');

      const draw = () => {
        const q = fold(inp.value);
        const hits = [];

        TABS.forEach((t) => {
          if (!q || fold(t.label).includes(q)) {
            hits.push({ kind: 'Trang', title: t.label, sub: t.group, run: () => switchTab(t.id) });
          }
        });
        if (q.length >= 1) {
          store.state.products
            .filter((p) => fold(`${p.name} ${p.code} ${p.category}`).includes(q))
            .slice(0, 6)
            .forEach((p) => {
              hits.push({
                kind: 'Sản phẩm',
                title: `${p.name} (${p.code})`,
                sub: `${p.category} · Tồn: ${num(p.stock)} · Bán: ${num(p.sellPrice).toLocaleString('vi-VN')} ₫`,
                run: () => switchTab('products')
              });
            });
          store.state.customers
            .filter((c) => fold(`${c.name} ${c.phone || ''} ${c.group || ''}`).includes(q))
            .slice(0, 6)
            .forEach((c) => {
              hits.push({
                kind: 'Khách hàng',
                title: c.name,
                sub: `${c.group || 'Chưa phân nhóm'} · Gối đầu: ${num(c.debt).toLocaleString('vi-VN')} ₫`,
                run: () => switchTab('customers')
              });
            });
          store.state.history
            .filter((h) => fold(`${h.id} ${h.partner}`).includes(q))
            .slice(0, 6)
            .forEach((h) => {
              hits.push({
                kind: h.type === 'EXPORT' ? 'Đơn bán' : 'Phiếu kho',
                title: `${h.id} · ${h.partner || ''}`,
                sub: `${num(h.total).toLocaleString('vi-VN')} ₫`,
                run: () => openInvoiceModal(h)
              });
            });
        }

        res.innerHTML = hits.length
          ? hits
              .slice(0, 18)
              .map(
                (h, idx) => `
              <button type="button" data-cp-idx="${idx}" style="width:100%;text-align:left;padding:9px 11px;border-radius:10px;border:1px solid var(--line-soft);background:var(--surface-2);cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:10px;font-family:inherit;color:var(--ink)">
                <div class="min-w-0">
                  <div class="truncate" style="font-weight:600;font-size:13px">${esc(h.title)}</div>
                  <div class="muted truncate" style="font-size:11.5px">${esc(h.sub)}</div>
                </div>
                <span class="tag slate">${esc(h.kind)}</span>
              </button>`
              )
              .join('')
          : '<div class="muted text-center" style="padding:20px">Không tìm thấy kết quả.</div>';

        res.querySelectorAll('[data-cp-idx]').forEach((b) => {
          b.onclick = () => {
            const hit = hits[Number(b.dataset.cpIdx)];
            close();
            hit?.run();
          };
        });
      };

      inp.oninput = draw;
      inp.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          res.querySelector('[data-cp-idx]')?.click();
        }
      };
      draw();
      setTimeout(() => inp.focus(), 40);
    }
  });
}

function renderActiveView() {
  const host = document.getElementById('view-host');
  if (!host) return;
  const tabMeta = TABS.find((t) => t.id === currentTab) || TABS[0];
  document.getElementById('topbar-title').textContent = tabMeta.label;
  document.getElementById('topbar-sub').textContent = store.state.settings?.storeName || 'Kho & Bán Hàng Pro';

  host.innerHTML = `<div class="page-wrap" id="page-wrap"></div>`;
  const wrap = host.querySelector('#page-wrap');

  switch (currentTab) {
    case 'dashboard':
      renderDashboard(wrap, { onNavigate: switchTab });
      break;
    case 'export':
      renderPOS(wrap);
      break;
    case 'products':
      renderProducts(wrap);
      break;
    case 'import':
      renderImport(wrap);
      break;
    case 'stocktake':
      renderStocktake(wrap);
      break;
    case 'export-history':
      renderHistory(wrap, 'export');
      break;
    case 'import-history':
      renderHistory(wrap, 'import');
      break;
    case 'customers':
      renderCustomers(wrap, {
        onViewCustomerOrders: () => switchTab('export-history')
      });
      break;
    case 'debt':
      renderDebt(wrap);
      break;
    case 'unpaid':
      renderUnpaid(wrap);
      break;
    case 'wages':
      renderWages(wrap);
      break;
    case 'wage-calc':
      renderWageCalculator(wrap, { onOpenWages: () => switchTab('wages') });
      break;
    case 'toack':
      renderToaCK(wrap);
      break;
    case 'audit':
      renderAuditLog(wrap);
      break;
    case 'settings':
      renderSettings(wrap);
      break;
  }
}

export function switchTab(tabId) {
  if (!TABS.some((t) => t.id === tabId)) return;
  currentTab = tabId;
  renderSidebar();
  renderActiveView();
  const scroll = document.getElementById('main-scroll');
  if (scroll) scroll.scrollTop = 0;
}

function updateCloudIndicator() {
  const dot = document.getElementById('fb-status-dot');
  const txt = document.getElementById('fb-status-text');
  if (!dot || !txt) return;
  const st = store.fbStatus;
  dot.className = 'status-dot ' + (st === 'ok' ? 'ok' : st === 'connecting' ? 'local' : 'err');
  txt.textContent =
    st === 'ok'
      ? 'Firebase đã đồng bộ'
      : st === 'connecting'
      ? 'Đang đồng bộ...'
      : st === 'offline'
      ? 'Ngoại tuyến'
      : 'Lỗi đồng bộ';
  txt.title = store.fbDetail || '';
}

function initShell() {
  // Theme init
  let isDark = false;
  try {
    isDark = localStorage.getItem('kbh_theme') === 'dark';
  } catch {}
  applyTheme(isDark);

  document.getElementById('theme-toggle').onclick = () => applyTheme(!document.documentElement.classList.contains('dark'));
  document.getElementById('mobile-menu-btn').onclick = openSidebar;
  document.getElementById('sidebar-close').onclick = closeSidebar;
  document.getElementById('sidebar-backdrop').onclick = closeSidebar;
  document.getElementById('cmd-search-btn').onclick = openCommandPalette;
  document.getElementById('quick-sale-btn').onclick = () => switchTab('export');
  document.getElementById('quick-backup-btn').onclick = () => switchTab('settings');

  // Bottom nav
  document.querySelectorAll('#bottom-nav [data-bnav]').forEach((b) => {
    b.onclick = () => switchTab(b.dataset.bnav);
  });
  document.getElementById('bnav-more').onclick = openSidebar;

  // Global keyboard shortcut: Ctrl+K or /
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
      return;
    }
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) {
      e.preventDefault();
      openCommandPalette();
    }
  });

  let pendingRemoteRender = false;
  const isTyping = () => {
    const a = document.activeElement;
    return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT');
  };
  document.addEventListener('focusout', () => {
    if (pendingRemoteRender) {
      setTimeout(() => {
        if (!isTyping() && pendingRemoteRender) {
          pendingRemoteRender = false;
          renderActiveView();
        }
      }, 150);
    }
  });

  store.subscribe((_, reason) => {
    renderSidebar();
    updateCloudIndicator();
    if (reason === 'remote' || reason === 'cloud-ready') {
      if (isTyping()) pendingRemoteRender = true;
      else renderActiveView();
    }
  });

  switchTab('dashboard');
  updateCloudIndicator();
  store.initCloudSync();
}

initShell();
