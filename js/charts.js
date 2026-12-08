import { esc, vnd, compactVND } from './utils.js';

/**
 * Render clean interactive SVG bar chart with hover tooltips & PNG download support
 */
export function renderBarChart(container, { labels, values, highlightIndex = -1, color = '#059669', highlightColor = '#e09f2d', height = 190, emptyText = 'Chưa có dữ liệu' }) {
  if (!container) return;
  if (!labels.length || values.every((v) => !v)) {
    container.innerHTML = `<div class="text-center muted" style="padding:36px 12px;font-size:13px">${esc(emptyText)}</div>`;
    return;
  }
  const max = Math.max(...values, 1);
  const few = labels.length <= 14;
  const minW = few ? 0 : labels.length * 36;

  container.innerHTML = `
    <div style="overflow-x:auto;padding-bottom:4px">
      <div class="svg-bar-grid" style="display:flex;align-items:flex-end;gap:${few ? '8px' : '4px'};min-width:${minW}px;height:${height}px;padding-top:26px;position:relative">
        ${values
          .map((v, i) => {
            const pct = v > 0 ? Math.max(3, (v / max) * 100) : 0;
            const bg = i === highlightIndex ? highlightColor : color;
            const topLbl = few && v > 0 ? `<span style="position:absolute;bottom:calc(${pct}% + 4px);font-size:10.5px;font-weight:600;color:var(--muted);white-space:nowrap">${esc(compactVND(v))}</span>` : '';
            return `
              <div class="bar-col" title="${esc(labels[i])}: ${esc(vnd(v))}" style="flex:1;min-width:0;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;position:relative">
                ${topLbl}
                <div style="width:100%;max-width:44px;height:${pct}%;background:${bg};border-radius:6px 6px 2px 2px;transition:height .25s ease,opacity .15s;opacity:${v > 0 ? '0.92' : '0.25'}"></div>
              </div>
            `;
          })
          .join('')}
      </div>
      <div style="display:flex;gap:${few ? '8px' : '4px'};min-width:${minW}px;margin-top:6px;border-top:1px solid var(--line-soft);padding-top:6px">
        ${labels
          .map(
            (lbl, i) => `
            <div style="flex:1;min-width:0;text-align:center;font-size:11px;color:${i === highlightIndex ? 'var(--ink)' : 'var(--muted)'};font-weight:${i === highlightIndex ? '700' : '500'};overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(lbl)}">${esc(lbl)}</div>`
          )
          .join('')}
      </div>
    </div>
  `;
}

/**
 * Export any bar dataset directly to a crisp high-DPI PNG image
 */
export function exportBarChartPNG({ title, labels, values, color = '#059669', fileName = 'bieu_do.png' }) {
  const w = Math.max(960, labels.length * 64 + 120);
  const h = 480;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#13201d';
  ctx.font = 'bold 20px "Be Vietnam Pro", system-ui, sans-serif';
  ctx.fillText(title || 'Biểu đồ thống kê', 40, 42);

  const padL = 60, padR = 40, padT = 80, padB = 75;
  const chartW = w - padL - padR;
  const chartH = h - padT - padB;
  const max = Math.max(...values, 1);

  ctx.strokeStyle = '#e2e8e6';
  ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = padT + (chartH * i) / 4;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
  }

  const slot = chartW / Math.max(labels.length, 1);
  const bw = Math.min(48, slot * 0.62);
  values.forEach((v, i) => {
    const x = padL + i * slot + (slot - bw) / 2;
    const bh = (v / max) * chartH;
    const y = padT + chartH - bh;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, bw, bh, [6, 6, 0, 0]);
    else ctx.rect(x, y, bw, bh);
    ctx.fill();

    if (v > 0) {
      ctx.fillStyle = '#384944';
      ctx.font = '600 11px "Be Vietnam Pro", system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(compactVND(v), x + bw / 2, y - 8);
    }

    ctx.fillStyle = '#61736d';
    ctx.font = '12px "Be Vietnam Pro", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const shortLbl = String(labels[i]).slice(0, 12);
    ctx.fillText(shortLbl, x + bw / 2, padT + chartH + 22);
  });

  const link = document.createElement('a');
  link.download = fileName;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
