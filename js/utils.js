// ===== Utilities =====
export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));

export const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();

export const num = (v, fallback = 0) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
};

export const vnd = (amount) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(Math.round(num(amount)));

export const fmtInt = (v) => new Intl.NumberFormat('vi-VN').format(Math.round(num(v)));

export const fmtQty = (v) => {
  const n = Math.round(num(v) * 100) / 100;
  return n.toLocaleString('vi-VN');
};

export const compactVND = (v) => {
  const a = Math.abs(num(v));
  if (a >= 1e9) return (v / 1e9).toFixed(2).replace('.', ',') + ' tỷ';
  if (a >= 1e6) return (Math.round((v / 1e6) * 10) / 10).toString().replace('.', ',') + ' tr';
  if (a >= 1e3) return Math.round(v / 1e3) + ' k';
  return String(Math.round(v));
};

export const pad2 = (n) => String(n).padStart(2, '0');

export const todayISO = (d = new Date()) =>
  `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

export const fmtDate = (ts) => {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
};

export const fmtDateTime = (ts) => {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
};

export const dayKey = (ts) => {
  if (!ts) return 'unknown';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return todayISO(d);
};

export const dayLabel = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return 'Không rõ ngày';
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const now = new Date();
  const diff = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - dt) / 864e5);
  const wd = ['Chủ nhật', 'Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy'][dt.getDay()];
  const prefix = diff === 0 ? 'Hôm nay' : diff === 1 ? 'Hôm qua' : wd;
  return `${prefix}, ${pad2(d)}/${pad2(m)}/${y}`;
};

export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export const clone = (obj) => (obj == null ? obj : JSON.parse(JSON.stringify(obj)));

export const stableStringify = (val) =>
  JSON.stringify(val, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.keys(v).sort().reduce((o, k) => ((o[k] = v[k]), o), {})
      : v
  );

export const parseDigits = (s) => {
  const neg = /^\s*-/.test(String(s));
  const d = String(s || '').replace(/\D/g, '');
  if (!d) return NaN;
  return (neg ? -1 : 1) * Number(d);
};

export const formatMoneyInput = (el) => {
  const digits = String(el.value || '').replace(/\D/g, '');
  el.value = digits ? Number(digits).toLocaleString('vi-VN') : '';
};

const PALETTE = ['#059669', '#2563eb', '#9333ea', '#db2777', '#ea580c', '#0891b2', '#65a30d', '#b45309'];
export const colorFor = (text) => {
  let h = 0;
  for (const ch of String(text || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
};

// Fuzzy duplicate similarity for customer names (honorific-aware Dice + token overlap)
const HONORIFICS = new Set(['co', 'chu', 'anh', 'chi', 'di', 'bac', 'ong', 'ba', 'em', 'cau', 'mo', 'duong', 'thim']);
const normTokens = (s) => {
  const cleaned = fold(s).replace(/[^a-z0-9]+/g, ' ').trim();
  const toks = cleaned.split(' ').filter(Boolean);
  while (toks.length > 1 && HONORIFICS.has(toks[0])) toks.shift();
  return toks;
};
const bigrams = (s) => {
  const out = [];
  for (let i = 0; i < s.length - 1; i++) out.push(s.slice(i, i + 2));
  return out.length ? out : [s];
};
export const similarityScore = (a, b) => {
  const ta = normTokens(a);
  const tb = normTokens(b);
  const ja = ta.join('');
  const jb = tb.join('');
  if (!ja || !jb) return 0;
  if (ja === jb) return 1;
  const shared = ta.filter((t) => t.length > 1 && tb.includes(t)).length;
  const overlap = shared / Math.max(ta.length, tb.length);
  const contains = Math.min(ja.length, jb.length) >= 3 && (ja.includes(jb) || jb.includes(ja)) ? 0.8 : 0;
  const A = bigrams(ja);
  const B = bigrams(jb);
  const map = new Map();
  A.forEach((x) => map.set(x, (map.get(x) || 0) + 1));
  let hits = 0;
  B.forEach((x) => {
    if ((map.get(x) || 0) > 0) {
      hits++;
      map.set(x, map.get(x) - 1);
    }
  });
  const dice = A.length + B.length ? (2 * hits) / (A.length + B.length) : 0;
  return Math.max(dice, overlap, contains);
};

export async function sha256(text) {
  try {
    if (!window.crypto?.subtle) return null;
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null;
  }
}

// VietQR image URL generator (standard public quick-link format, safe fallback if offline)
export function vietQrUrl(bankId, accountNo, amount, addInfo, accountName) {
  if (!bankId || !accountNo) return '';
  const params = new URLSearchParams();
  if (amount > 0) params.set('amount', String(Math.round(amount)));
  if (addInfo) params.set('addInfo', addInfo);
  if (accountName) params.set('accountName', accountName);
  return `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(accountNo)}-compact2.png?${params.toString()}`;
}
