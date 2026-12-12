import { $, $$, esc, download, pdfBlob, busy, msg, parseGroups, rangeLabel, lazyThumbs, baseName, fmtSize } from '../lib/util.js';
import { singlePdf } from '../lib/ui.js';
import { PDFDocument, copyPages } from '../lib/pdf.js';
import JSZip from 'jszip';

const COLORS = ['#2F5BEA', '#C2560C', '#1E7A4C', '#6B3FB0', '#B42318'];
export default {
  id: 'split', title: 'Tách PDF', main: true, icon: 'split', color: '#1E7A4C', tint: '#E7F6EE',
  desc: 'Tách theo khoảng trang, mỗi N trang, hoặc lấy riêng trang đã chọn.',
  mount(root) {
    return singlePdf(root, 'Tách PDF', async ({ work, panel, file, pdf }) => {
      const N = pdf.numPages;
      let mode = 0; const picked = new Set(); let rangesText = N > 1 ? `1-${Math.ceil(N / 2)}, ${Math.ceil(N / 2) + 1}-${N}` : '1'; let every = Math.max(1, Math.ceil(N / 3));
      work.innerHTML = `<div class="row" role="tablist" aria-label="Cách tách">${['Theo khoảng trang', 'Mỗi N trang', 'Chọn từng trang'].map((l, i) => `<button class="pill" role="tab" data-m="${i}">${l}</button>`).join('')}</div>
        <div class="field"><label class="lbl" id="hl" for="inp"></label><input class="fld" id="inp"><span class="hint" id="hh"></span></div><div class="msgbox"></div>
        <div class="grid" id="grid"></div>`;
      panel.innerHTML = `<h2>Kết quả sẽ tạo</h2><div class="stack" id="outs" style="max-height:260px;overflow:auto"></div>
        <div class="stack" style="gap:12px"><label class="chk"><input type="checkbox" id="zip" checked>Tải về dạng một tệp ZIP</label><label class="chk"><input type="checkbox" id="one">Gộp mọi phần thành 1 tệp</label></div>
        <div class="field"><label class="lbl" for="pat">Cách đặt tên</label><input class="fld" id="pat" value="${esc(baseName(file.name))}_phan-{so}.pdf"></div>
        <div class="stack" style="margin-top:auto"><button class="cta" id="go"></button><button class="btn2" id="reset">Đặt lại</button></div>`;
      const grid = $('#grid', work), inp = $('#inp', work);
      const cells = [];
      for (let n = 1; n <= N; n++) {
        const d = document.createElement('div'); d.className = 'pg';
        d.innerHTML = `<button class="pgbtn" aria-label="Trang ${n}"><span class="tag" style="display:none"></span></button><span class="small">Trang ${n}</span>`;
        const btn = d.firstElementChild; btn.onclick = () => { if (mode !== 2) return; picked.has(n) ? picked.delete(n) : picked.add(n); sync(true); };
        grid.append(d); cells.push({ n, el: btn, tag: btn.querySelector('.tag') });
      }
      lazyThumbs(pdf, cells.map((c) => ({ el: c.el, n: c.n })), 200);
      let groups = [];
      const compute = () => {
        try {
          if (mode === 0) groups = parseGroups(rangesText, N);
          else if (mode === 1) { const k = Math.max(1, Math.min(N, Math.floor(+every) || 0)); if (!(+every >= 1)) throw new Error('Số trang mỗi phần phải ≥ 1'); groups = []; for (let i = 1; i <= N; i += k) groups.push(Array.from({ length: Math.min(k, N - i + 1) }, (_, j) => i + j)); }
          else groups = [...picked].sort((a, b) => a - b).map((n) => [n]);
          msg(work, '', ''); return true;
        } catch (e) { groups = []; msg(work, 'err', e.message); return false; }
      };
      const sync = (keepInput) => {
        $$('.pill', work).forEach((b) => b.setAttribute('aria-selected', +b.dataset.m === mode));
        const H = [['Khoảng trang', 'Ví dụ: 1-4, 5-9, 10-12 — mỗi khoảng thành một tệp'], ['Số trang mỗi phần', `Tạo ${Math.ceil(N / Math.max(1, +every || 1))} tệp`], ['Trang đã chọn', 'Nhấp vào trang bên dưới để chọn hoặc bỏ']][mode];
        $('#hl', work).textContent = H[0]; $('#hh', work).textContent = H[1];
        inp.readOnly = mode === 2; inp.type = mode === 1 ? 'number' : 'text'; inp.min = 1; inp.max = N;
        if (!keepInput || mode === 2) inp.value = mode === 0 ? rangesText : mode === 1 ? every : rangeLabel([...picked].sort((a, b) => a - b)).replace(/–/g, '-');
        compute();
        const owner = new Map(); groups.forEach((g, gi) => g.forEach((n) => owner.set(n, gi)));
        cells.forEach((c) => { const g = owner.get(c.n); c.el.className = 'pgbtn' + (g != null ? ' on' : ' off'); c.el.style.borderColor = g != null ? COLORS[g % COLORS.length] : ''; c.tag.style.display = g != null ? '' : 'none'; if (g != null) { c.tag.style.color = COLORS[g % COLORS.length]; } c.tag.textContent = mode === 2 ? '✓' : 'Phần ' + (g + 1); });
        $('#outs', panel).innerHTML = groups.length ? groups.map((g, i) => `<div class="row" style="flex-wrap:nowrap"><span style="width:12px;height:12px;border-radius:6px;flex:none;background:${COLORS[(mode === 2 ? 0 : i) % COLORS.length]}"></span><div><div style="font-size:14px;font-weight:600">${mode === 2 ? 'Trang ' + g[0] : 'Phần ' + (i + 1)}</div><div class="small">${mode === 2 ? '1 trang' : 'Trang ' + rangeLabel(g) + ' · ' + g.length + ' trang'}</div></div></div>`).join('') : '<span class="hint">Chưa có phần nào.</span>';
        $('#go', panel).textContent = mode === 2 ? `Trích xuất ${groups.length} trang` : `Tách thành ${groups.length} tệp`;
        $('#go', panel).disabled = !groups.length;
      };
      inp.addEventListener('input', () => { if (mode === 0) rangesText = inp.value; else if (mode === 1) every = inp.value; sync(true); });
      $$('.pill', work).forEach((b) => (b.onclick = () => { mode = +b.dataset.m; sync(false); }));
      $('#reset', panel).onclick = () => { picked.clear(); mode = 0; rangesText = `1-${N}`; sync(false); };
      $('#go', panel).onclick = async () => {
        if (!compute()) return;
        try {
          await busy('Đang tách…', async (p) => {
            const src = await PDFDocument.load(await file.arrayBuffer());
            const gs = $('#one', panel).checked ? [groups.flat()] : groups;
            const pat = $('#pat', panel).value || 'phan-{so}.pdf';
            const outs = [];
            for (let i = 0; i < gs.length; i++) {
              p(`Phần ${i + 1}/${gs.length}`);
              const d = await PDFDocument.create(); await copyPages(d, src, gs[i]);
              let name = pat.replace(/\{so\}/g, String(i + 1).padStart(String(gs.length).length, '0')); if (!/\.pdf$/i.test(name)) name += '.pdf';
              outs.push({ name, bytes: await d.save() });
            }
            if (outs.length > 1 && $('#zip', panel).checked) { const z = new JSZip(); outs.forEach((o) => z.file(o.name, o.bytes)); download(await z.generateAsync({ type: 'blob' }), baseName(file.name) + '_tach.zip'); }
            else outs.forEach((o, i) => setTimeout(() => download(pdfBlob(o.bytes), o.name), i * 250));
          });
          msg(work, 'okmsg', 'Đã tách xong.');
        } catch (e) { msg(work, 'err', 'Tách thất bại: ' + (e?.message || e)); }
      };
      sync(false);
    });
  },
};
