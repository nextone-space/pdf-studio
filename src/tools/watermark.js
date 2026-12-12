import { $, $$, esc, svg, download, pdfBlob, busy, msg, parseRanges, renderPage, baseName, pickFiles } from '../lib/util.js';
import { singlePdf } from '../lib/ui.js';
import { PDFDocument, degrees, rgb, embedFonts, textRuns } from '../lib/pdf.js';

const COLORS = [['Xám', '#5A6070'], ['Đỏ', '#B42318'], ['Xanh', '#2F5BEA'], ['Xanh lá', '#1E7A4C']];
const POS = ['Trên trái', 'Trên giữa', 'Trên phải', 'Giữa trái', 'Chính giữa', 'Giữa phải', 'Dưới trái', 'Dưới giữa', 'Dưới phải'];
const FX = [0.22, 0.5, 0.78], FY = [0.12, 0.5, 0.88];
const hex = (h) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255);

export default {
  id: 'watermark', title: 'Đóng dấu / Watermark', icon: 'doc', color: '#B42318', tint: '#FDECEC',
  desc: 'Chèn chữ hoặc logo mờ lên mọi trang.',
  mount(root) {
    return singlePdf(root, 'Đóng dấu / Watermark', async ({ work, panel, file, pdf }) => {
      const N = pdf.numPages; let tab = 0, ci = 0, pos = 4, pg = 1; let logo = null;
      work.innerHTML = `<div class="msgbox"></div><div style="display:flex;justify-content:center;background:#E9ECF2;border-radius:14px;padding:24px"><div id="stage" style="position:relative;line-height:0"></div></div>
        <div class="row" style="justify-content:center"><span class="small">Xem trang:</span><button class="btn2" id="pv" aria-label="Trang trước">‹</button><span id="pn" style="font-size:14px"></span><button class="btn2" id="nx" aria-label="Trang sau">›</button></div>`;
      panel.innerHTML = `<div class="row" role="tablist" aria-label="Loại dấu"><button class="pill" role="tab" data-t="0">Chữ</button><button class="pill" role="tab" data-t="1">Ảnh / logo</button></div>
        <div class="field" id="ft"><label class="lbl" for="wt">Nội dung</label><input class="fld" id="wt" value="BẢN NHÁP – KHÔNG SAO CHÉP"></div>
        <div class="field" id="fl" hidden><span class="lbl">Ảnh / logo</span><button class="btn2" id="lg">Chọn ảnh PNG/JPG…</button><span class="small" id="lgn"></span></div>
        <div class="field" id="fc"><span class="lbl">Màu</span><div class="row">${COLORS.map((c, i) => `<button data-c="${i}" aria-label="${c[0]}" style="width:36px;height:36px;border-radius:18px;cursor:pointer;background:${c[1]};border:0"></button>`).join('')}</div></div>
        <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="op">Độ mờ</label><span class="small" id="opv"></span></div><input type="range" id="op" min="5" max="100" value="25"></div>
        <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="sz" id="szl">Cỡ chữ</label><span class="small" id="szv"></span></div><input type="range" id="sz" min="12" max="120" value="48"></div>
        <div class="field"><span class="lbl">Vị trí</span><div style="display:grid;grid-template-columns:repeat(3,48px);gap:6px" id="ps">${POS.map((p, i) => `<button data-p="${i}" aria-label="${p}" style="width:48px;height:48px;border-radius:8px;cursor:pointer"></button>`).join('')}</div></div>
        <label class="chk"><input type="checkbox" id="rt" checked>Xoay chéo 45°</label>
        <div class="field"><label class="lbl" for="pgs">Trang áp dụng</label><select class="fld" id="pgs"><option value="all">Tất cả trang</option><option value="first">Chỉ trang đầu</option><option value="range">Khoảng trang…</option></select><input class="fld" id="rng" placeholder="Ví dụ: 1-3, 5" hidden aria-label="Khoảng trang"></div>
        <div class="stack" style="margin-top:auto"><button class="cta" id="go">Đóng dấu và tải về</button></div>`;
      const stage = $('#stage', work); let pageW = 595;
      const drawPage = async () => {
        const cv = await renderPage(pdf, pg, { width: Math.min(560, work.clientWidth - 80 || 560) });
        const p = await pdf.getPage(pg); pageW = p.getViewport({ scale: 1 }).width;
        cv.className = 'pgcv'; stage.querySelector('canvas')?.remove(); stage.prepend(cv); $('#pn', work).textContent = `${pg} / ${N}`; overlay();
      };
      const overlay = () => {
        stage.querySelector('.wm')?.remove();
        const cv = stage.querySelector('canvas'); if (!cv) return;
        const k = cv.width / pageW, size = +$('#sz', panel).value, o = $('#op', panel).value / 100, rot = $('#rt', panel).checked;
        const d = document.createElement('div'); d.className = 'wm';
        d.style.cssText = `position:absolute;left:${FX[pos % 3] * 100}%;top:${FY[Math.floor(pos / 3)] * 100}%;transform:translate(-50%,-50%) rotate(${rot ? -45 : 0}deg);opacity:${o};pointer-events:none;white-space:nowrap;line-height:1`;
        if (tab === 0) { d.style.cssText += `;font:700 ${size * k}px 'Be Vietnam Pro',sans-serif;color:${COLORS[ci][1]}`; d.textContent = $('#wt', panel).value; }
        else if (logo) { const im = document.createElement('img'); im.src = logo.url; im.style.cssText = `width:${size * 4 * k}px;display:block`; d.append(im); }
        stage.append(d);
      };
      const sync = () => {
        $$('.pill', panel).forEach((b) => b.setAttribute('aria-selected', +b.dataset.t === tab));
        $('#ft', panel).hidden = tab !== 0; $('#fc', panel).hidden = tab !== 0; $('#fl', panel).hidden = tab !== 1;
        $('#szl', panel).textContent = tab ? 'Kích thước' : 'Cỡ chữ';
        $('#opv', panel).textContent = $('#op', panel).value + '%'; $('#szv', panel).textContent = tab ? $('#sz', panel).value * 4 + ' pt' : $('#sz', panel).value + ' pt';
        $$('[data-c]', panel).forEach((b) => (b.style.boxShadow = +b.dataset.c === ci ? `0 0 0 3px #fff, 0 0 0 5px ${COLORS[ci][1]}` : 'none'));
        $$('[data-p]', panel).forEach((b) => { const on = +b.dataset.p === pos; b.style.border = on ? '0' : '1px solid #D5D9E1'; b.style.background = on ? '#2F5BEA' : '#F5F6F8'; b.setAttribute('aria-pressed', on); });
        $('#rng', panel).hidden = $('#pgs', panel).value !== 'range'; overlay();
      };
      panel.addEventListener('input', sync); panel.addEventListener('change', sync);
      panel.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t) tab = +b.dataset.t; if (b.dataset.c) ci = +b.dataset.c; if (b.dataset.p) pos = +b.dataset.p; sync(); });
      $('#lg', panel).onclick = async () => { const [f] = await pickFiles('image/png,image/jpeg', false); if (!f) return; if (logo) URL.revokeObjectURL(logo.url); logo = { file: f, url: URL.createObjectURL(f) }; $('#lgn', panel).textContent = f.name; sync(); };
      $('#pv', work).onclick = () => { pg = Math.max(1, pg - 1); drawPage(); }; $('#nx', work).onclick = () => { pg = Math.min(N, pg + 1); drawPage(); };
      $('#go', panel).onclick = async () => {
        try {
          const sel = $('#pgs', panel).value; const pages = sel === 'first' ? [1] : sel === 'range' ? parseRanges($('#rng', panel).value, N) : Array.from({ length: N }, (_, i) => i + 1);
          const text = $('#wt', panel).value; if (tab === 0 && !text.trim()) throw new Error('Hãy nhập nội dung dấu.'); if (tab === 1 && !logo) throw new Error('Hãy chọn ảnh/logo.');
          const bytes = await busy('Đang đóng dấu…', async () => {
            const doc = await PDFDocument.load(await file.arrayBuffer());
            const size = +$('#sz', panel).value, opacity = $('#op', panel).value / 100, th = $('#rt', panel).checked ? Math.PI / 4 : 0, c = Math.cos(th), s = Math.sin(th);
            let fonts, img;
            if (tab === 0) fonts = await embedFonts(doc);
            else { const buf = await logo.file.arrayBuffer(); img = logo.file.type === 'image/png' ? await doc.embedPng(buf) : await doc.embedJpg(buf); }
            for (const n of pages) {
              const page = doc.getPage(n - 1); const { width: W, height: H } = page.getSize();
              const cx = FX[pos % 3] * W, cy = (1 - FY[Math.floor(pos / 3)]) * H;
              if (tab === 0) {
                const runs = textRuns(text, fonts, size), tw = runs.reduce((a, r) => a + r.w, 0);
                let off = -tw / 2; const base = -size * 0.35;
                for (const r of runs) { page.drawText(r.t, { x: cx + off * c - base * s, y: cy + off * s + base * c, size, font: r.f.pdf, color: hex(COLORS[ci][1]), opacity, rotate: degrees((th * 180) / Math.PI) }); off += r.w; }
              } else {
                const w = size * 4, h = (img.height / img.width) * w;
                page.drawImage(img, { x: cx - (w / 2) * c + (h / 2) * s, y: cy - (w / 2) * s - (h / 2) * c, width: w, height: h, opacity, rotate: degrees((th * 180) / Math.PI) });
              }
            }
            return doc.save();
          });
          download(pdfBlob(bytes), baseName(file.name) + '_dau.pdf'); msg(work, 'okmsg', 'Đã đóng dấu xong.');
        } catch (e) { msg(work, 'err', e.message || String(e)); }
      };
      sync(); await drawPage();
    });
  },
};
