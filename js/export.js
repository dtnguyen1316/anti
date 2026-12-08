import { esc } from './utils.js';

// ===== CSV Download (UTF-8 BOM so Excel opens Vietnamese cleanly) =====
export function downloadCSV(filename, rows) {
  const csv = '\ufeff' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
  triggerDownload(filename, new Blob([csv], { type: 'text/csv;charset=utf-8' }));
}

export function downloadJSON(filename, obj) {
  triggerDownload(filename, new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' }));
}

export function triggerDownload(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ===== Zero-dependency SpreadsheetML (.xls) & Real .xlsx ZIP Store Writer =====
// Generates genuine .xlsx using uncompressed ZIP (method 0) + OpenXML sheets -> opens in Excel cleanly offline!
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function buildZipStore(files) {
  const enc = new TextEncoder();
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const f of files) {
    const nameBytes = enc.encode(f.name);
    const data = typeof f.content === 'string' ? enc.encode(f.content) : f.content;
    const crc = crc32(data);

    const lh = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(lh);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(8, 0, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, data.length, true);
    lv.setUint16(26, nameBytes.length, true);
    new Uint8Array(lh, 30).set(nameBytes);

    locals.push(new Uint8Array(lh), data);

    const ch = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(ch);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(ch, 46).set(nameBytes);
    centrals.push(new Uint8Array(ch));

    offset += 30 + nameBytes.length + data.length;
  }

  const cSize = centrals.reduce((s, b) => s + b.length, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, cSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...locals, ...centrals, new Uint8Array(eocd)], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  });
}

function colLetters(n) {
  let s = '';
  let x = n + 1;
  while (x > 0) {
    const r = (x - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

export function downloadXLSX(filename, sheetName, aoa) {
  const safeSheet = String(sheetName || 'Sheet1').replace(/[:\\/?*\[\]]/g, '_').slice(0, 31);
  const rowsXml = aoa
    .map((row, ri) => {
      const cells = row
        .map((val, ci) => {
          const ref = `${colLetters(ci)}${ri + 1}`;
          if (val === null || val === undefined || val === '') return '';
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"><v>${val}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${esc(String(val))}</t></is></c>`;
        })
        .join('');
      return `<row r="${ri + 1}">${cells}</row>`;
    })
    .join('');

  const blob = buildZipStore([
    {
      name: '[Content_Types].xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`
    },
    {
      name: '_rels/.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`
    },
    {
      name: 'xl/workbook.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(safeSheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>`
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`
    }
  ]);
  triggerDownload(filename, blob);
}

// ===== Native CSV & .xlsx reader (supports both UTF-8 CSV and standard .xlsx ZIP using DecompressionStream) =====
function parseCSVText(text) {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQ) {
      if (ch === '"' && cleaned[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQ = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQ = true;
    } else if (ch === ',' || ch === ';') {
      row.push(cur);
      cur = '';
    } else if (ch === '\r') {
      if (cleaned[i + 1] === '\n') i++;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else if (ch === '\n') {
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.length || row.length) {
    row.push(cur);
    rows.push(row);
  }
  return rows;
}

async function unzipEntries(buf) {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const dec = new TextDecoder();
  const entries = {};
  let i = 0;
  while (i + 30 < bytes.length) {
    if (view.getUint32(i, true) !== 0x04034b50) break;
    const method = view.getUint16(i + 8, true);
    const compSize = view.getUint32(i + 18, true);
    const nameLen = view.getUint16(i + 26, true);
    const extraLen = view.getUint16(i + 28, true);
    const name = dec.decode(bytes.subarray(i + 30, i + 30 + nameLen));
    const dataStart = i + 30 + nameLen + extraLen;
    const slice = bytes.subarray(dataStart, dataStart + compSize);
    if (method === 0) {
      entries[name] = dec.decode(slice);
    } else if (method === 8 && typeof DecompressionStream !== 'undefined') {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      writer.write(slice);
      writer.close();
      const outBuf = await new Response(ds.readable).arrayBuffer();
      entries[name] = dec.decode(outBuf);
    }
    i = dataStart + compSize;
  }
  return entries;
}

function colIndexFromRef(ref) {
  const m = /^([A-Z]+)/i.exec(ref || '');
  if (!m) return 0;
  let n = 0;
  for (const ch of m[1].toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function readSpreadsheetFile(file) {
  const buf = await file.arrayBuffer();
  const u8 = new Uint8Array(buf);
  let aoa = [];

  if (u8[0] === 0x50 && u8[1] === 0x4b) {
    // ZIP (.xlsx)
    const entries = await unzipEntries(buf);
    const parser = new DOMParser();
    let shared = [];
    if (entries['xl/sharedStrings.xml']) {
      const sDoc = parser.parseFromString(entries['xl/sharedStrings.xml'], 'application/xml');
      shared = [...sDoc.querySelectorAll('si')].map((si) =>
        [...si.querySelectorAll('t')].map((t) => t.textContent).join('')
      );
    }
    const sheetKey = Object.keys(entries).find((k) => /^xl\/worksheets\/sheet1\.xml$/i.test(k))
      || Object.keys(entries).find((k) => /^xl\/worksheets\/sheet.*\.xml$/i.test(k));
    if (!sheetKey) throw new Error('Không tìm thấy sheet dữ liệu trong file .xlsx');
    const doc = parser.parseFromString(entries[sheetKey], 'application/xml');
    for (const rEl of doc.querySelectorAll('sheetData > row')) {
      const row = [];
      for (const cEl of rEl.querySelectorAll('c')) {
        const ci = colIndexFromRef(cEl.getAttribute('r'));
        const t = cEl.getAttribute('t');
        let val = '';
        if (t === 'inlineStr') {
          val = [...cEl.querySelectorAll('t')].map((n) => n.textContent).join('');
        } else if (t === 's') {
          const idx = Number(cEl.querySelector('v')?.textContent || 0);
          val = shared[idx] ?? '';
        } else {
          val = cEl.querySelector('v')?.textContent ?? '';
        }
        row[ci] = val;
      }
      aoa.push(row);
    }
  } else {
    const text = new TextDecoder('utf-8').decode(u8);
    aoa = parseCSVText(text);
  }

  const nonEmpty = aoa.filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
  if (nonEmpty.length < 2) return [];
  const headerIdx = nonEmpty.findIndex((r) => r.some((c) => /mã|tên|code|name/i.test(String(c || ''))));
  const hIdx = headerIdx >= 0 ? headerIdx : 0;
  const headers = nonEmpty[hIdx].map((h) => String(h ?? '').trim());
  return nonEmpty.slice(hIdx + 1).map((r) => {
    const obj = {};
    headers.forEach((h, i) => {
      if (h) obj[h] = r[i] ?? '';
    });
    return obj;
  });
}
