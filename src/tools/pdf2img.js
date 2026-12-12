import { $, $$, download, busy, msg, lazyThumbs, renderPage, baseName, fmtSize } from '../lib/util.js';
import { singlePdf } from '../lib/ui.js';
import JSZip from 'jszip';

const FMT = [['JPG', 'image/jpeg', 'jpg', 0.6], ['PNG', 'image/png', 'png', 1.4], ['WEBP', 'image/webp', 'webp', 0.4]];
export default {
  id: 'pdf2img', title: 'PDF sang ảnh', icon: 'img', color: '#2F5BEA', tint: '#EAF0FF',
  desc: 'Xuất từng trang PDF thành ảnh JPG, PNG hoặc WEBP.',
  mount(root) {
    return singlePdf(root, 'PDF sang ảnh', async ({ work, panel, file, pdf }) => {
      const N = pdf.numPages; const sel = new Set(Array.from({ length: N }, (_, i) => i + 1)); let f = 0;
      work.innerHTML = `<div class="row" style="justify-content:space-between"><span style="font-size:14px">Đã chọn <b id="cnt"></b> / ${N} trang</span><div class="row"><button class="btn2" id="all">Chọn tất cả</button><button class="btn2" id="none">Bỏ chọn</button></div></div><div class="msgbox"></div><div class="grid" id="grid"></div>`;
      panel.innerHTML = `<h2>Định dạng ảnh</h2>
        <div class="row" id="fm">${FMT.map((x, i) => `<button class="opt" style="flex:1" data-i="${i}" aria-pressed="${i === f}">${x[0]}</button>`).join('')}</div>
        <div class="field"><label class="lbl" for="dpi">Độ phân giải</label><select class="fld" id="dpi"><option value="150">150 dpi (xem trên màn hình)</option><option value="300">300 dpi (in ấn)</option><option value="72">72 dpi (web, nhỏ gọn)</option></select></div>
        <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="q">Chất lượng</label><span class="small" id="qv">85%</span></div><input type="range" id="q" min="30" max="100" value="85"></div>
        <label class="chk"><input type="checkbox" id="zip" checked>Tải về dạng một tệp ZIP</label>
        <div class="sum"><div><span id="sc"></span><b id="est"></b></div></div>
        <div class="stack" style="margin-top:auto"><button class="cta" id="go"></button></div>`;
      const grid = $('#grid', work), cells = [];
      for (let n = 1; n <= N; n++) {
        const d = document.createElement('div'); d.className = 'pg';
        d.innerHTML = `<button class="pgbtn" aria-pressed="true" aria-label="Chọn trang ${n}"><span class="tag" style="top:6px;right:6px;bottom:auto;width:22px;height:22px;padding:0;display:flex;align-items:center;justify-content:center;background:var(--pri);color:#fff">✓</span></button><span class="small">Trang ${n}</span>`;
        d.firstElementChild.onclick = () => { sel.has(n) ? sel.delete(n) : sel.add(n); sync(); };
        grid.append(d); cells.push({ n, el: d.firstElementChild });
      }
      lazyThumbs(pdf, cells, 200);
      const sync = () => {
        cells.forEach((c) => { const on = sel.has(c.n); c.el.className = 'pgbtn ' + (on ? 'on' : 'off'); c.el.setAttribute('aria-pressed', on); c.el.querySelector('.tag').style.background = on ? 'var(--pri)' : '#C9CFDA'; });
        $('#cnt', work).textContent = sel.size; $('#sc', panel).textContent = `${sel.size} ảnh ${FMT[f][0]}`;
        $('#est', panel).textContent = '~' + (sel.size * FMT[f][3] * ($('#dpi', panel).value / 150) ** 2).toFixed(1).replace('.', ',') + ' MB';
        $('#go', panel).textContent = `Xuất ${sel.size} ảnh`; $('#go', panel).disabled = !sel.size;
        $('#q', panel).disabled = f === 1;
      };
      $('#fm', panel).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; f = +b.dataset.i; $$('button', $('#fm', panel)).forEach((x) => x.setAttribute('aria-pressed', x === b)); sync(); };
      $('#dpi', panel).onchange = sync;
      $('#q', panel).oninput = (e) => ($('#qv', panel).textContent = e.target.value + '%');
      $('#all', work).onclick = () => { for (let i = 1; i <= N; i++) sel.add(i); sync(); };
      $('#none', work).onclick = () => { sel.clear(); sync(); };
      $('#go', panel).onclick = async () => {
        try {
          const dpi = +$('#dpi', panel).value, q = $('#q', panel).value / 100, [, mime, ext] = FMT[f];
          const pages = [...sel].sort((a, b) => a - b); const out = [];
          await busy('Đang xuất ảnh…', async (p) => {
            for (const n of pages) {
              p(`Trang ${n} (${out.length + 1}/${pages.length})`);
              const cv = await renderPage(pdf, n, { scale: dpi / 72 });
              const blob = await new Promise((r) => cv.toBlob(r, mime, q));
              out.push({ name: `${baseName(file.name)}_trang-${String(n).padStart(String(N).length, '0')}.${ext}`, blob });
            }
            if (out.length > 1 && $('#zip', panel).checked) { const z = new JSZip(); out.forEach((o) => z.file(o.name, o.blob)); download(await z.generateAsync({ type: 'blob' }), baseName(file.name) + '_anh.zip'); }
            else out.forEach((o, i) => setTimeout(() => download(o.blob, o.name), i * 250));
          });
          msg(work, 'okmsg', `Đã xuất ${out.length} ảnh.`);
        } catch (e) { msg(work, 'err', 'Xuất ảnh thất bại: ' + (e?.message || e)); }
      };
      sync();
    });
  },
};
