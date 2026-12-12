import { $, $$, esc, svg, pickFiles, bindDrop, isPdf, fmtSize, baseName, download, pdfBlob, preview, busy, msg, parseRanges, rangeLabel, openPdfjs, renderPage } from '../lib/util.js';
import { shell, sortable, moveItem } from '../lib/ui.js';
import { store } from '../lib/store.js';
import { PDFDocument, copyPages, embedFonts, textRuns, rgb } from '../lib/pdf.js';

export default {
  id: 'merge', title: 'Gộp PDF', main: true, icon: 'merge', color: '#2F5BEA', tint: '#EAF0FF',
  desc: 'Ghép nhiều tệp thành một, chọn thứ tự và trang cần giữ.',
  mount(root) {
    const ui = shell(root, 'Gộp PDF', '<button class="btn-dark" id="add">+ Thêm tệp</button>');
    ui.panel.hidden = false;
    const files = []; // {file, pages, range, thumb}
    ui.work.innerHTML = '<div class="stack" id="list"></div><button class="dropslim" id="slim">Kéo thêm PDF vào đây, hoặc nhấp để chọn</button>';
    ui.panel.innerHTML = `<h2>Tuỳ chọn gộp</h2>
      <div class="stack" style="gap:12px">
        <label class="chk"><input type="checkbox" id="blank">Chèn trang trắng giữa các tệp</label>
        <label class="chk"><input type="checkbox" id="a4">Đưa mọi trang về cùng khổ A4</label>
        <label class="chk"><input type="checkbox" id="nums">Đánh số trang mới</label>
      </div>
      <div class="field"><label class="lbl" for="out">Tên tệp kết quả</label><input class="fld" id="out" value="ghep.pdf"></div>
      <div class="sum"><span class="lbl">Tóm tắt</span><div><span>Số tệp</span><b id="s1">0</b></div><div><span>Tổng số trang</span><b id="s2">0</b></div><div><span>Dung lượng nguồn</span><b id="s3">0</b></div></div>
      <div class="stack" style="margin-top:auto"><button class="cta" id="go" disabled>Gộp</button><button class="btn2" id="prev" disabled>Xem trước kết quả</button></div>`;
    const list = $('#list', ui.work);
    const rangeOf = (f) => { try { return parseRanges(f.range, f.pages); } catch { return null; } };
    const stats = () => {
      const ok = files.map(rangeOf);
      const pages = ok.reduce((s, r) => s + (r?.length || 0), 0);
      $('#s1', ui.panel).textContent = files.length;
      $('#s2', ui.panel).textContent = pages;
      $('#s3', ui.panel).textContent = fmtSize(files.reduce((s, f) => s + f.file.size, 0));
      $('#go', ui.panel).textContent = `Gộp ${files.length} tệp`;
      $('#go', ui.panel).disabled = $('#prev', ui.panel).disabled = files.length < 2 || ok.some((r) => !r || !r.length);
    };
    const draw = () => {
      list.innerHTML = files.map((f, i) => `<div class="listrow" draggable="true" data-i="${i}">
        <span aria-hidden="true" style="color:#9AA1AE;cursor:grab">${svg('doc', { size: 18 })}</span><span class="num">${i + 1}</span>
        <div class="thumbbox" style="width:44px;height:58px;border:1px solid var(--line);border-radius:4px;overflow:hidden;background:#FAFBFC;flex:none"></div>
        <div style="flex:1 1 200px;min-width:0"><div style="font-size:15px;font-weight:600;overflow-wrap:anywhere">${esc(f.file.name)}</div><div class="small" style="margin-top:3px">${f.pages} trang · ${fmtSize(f.file.size)}</div></div>
        <label class="small" style="display:flex;flex-direction:column;gap:4px">Trang cần giữ<input class="fld rng" data-i="${i}" value="${esc(f.range)}" style="width:130px;min-height:36px;font-size:13px"></label>
        <div class="row" style="gap:0"><button class="ib" data-up="${i}" aria-label="Chuyển lên" ${i ? '' : 'disabled'}>${svg('up', { size: 16 })}</button><button class="ib" data-dn="${i}" aria-label="Chuyển xuống" ${i < files.length - 1 ? '' : 'disabled'}>${svg('down', { size: 16 })}</button><button class="ib" data-rm="${i}" aria-label="Xoá tệp">${svg('trash', { size: 16, color: '#B42318' })}</button></div></div>`).join('');
      $$('.thumbbox', list).forEach((b, i) => { if (files[i].thumb) b.innerHTML = `<img alt="" src="${files[i].thumb}" style="width:100%;height:100%;object-fit:cover;display:block">`; });
      stats();
    };
    list.addEventListener('input', (e) => { if (e.target.classList.contains('rng')) { files[+e.target.dataset.i].range = e.target.value; e.target.style.borderColor = rangeOf(files[+e.target.dataset.i]) ? '' : '#B42318'; stats(); } });
    list.addEventListener('click', (e) => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.up) moveItem(files, +b.dataset.up, +b.dataset.up - 1);
      else if (b.dataset.dn) moveItem(files, +b.dataset.dn, +b.dataset.dn + 1);
      else if (b.dataset.rm) files.splice(+b.dataset.rm, 1);
      else return;
      draw();
    });
    sortable(list, (a, b) => { moveItem(files, a, b); draw(); });
    const addFiles = async (fs) => {
      fs = fs.filter(isPdf);
      if (!fs.length) return msg(ui.work, 'err', 'Chỉ nhận tệp PDF.');
      msg(ui.work, '', '');
      await busy('Đang đọc tệp…', async () => {
        for (const file of fs) {
          try {
            const pdf = await openPdfjs(file);
            const thumb = await renderPage(pdf, 1, { width: 90 });
            files.push({ file, pages: pdf.numPages, range: 'Tất cả', thumb: thumb.toDataURL('image/jpeg', 0.7) });
          } catch (e) { msg(ui.work, 'err', `Không mở được "${file.name}"${e?.name === 'PasswordException' ? ' (có mật khẩu — hãy gỡ mật khẩu trước)' : ''}.`); }
        }
      });
      draw();
    };
    const choose = async () => addFiles(await pickFiles('application/pdf', true));
    $('#add', ui.head).onclick = choose;
    $('#slim', ui.work).onclick = choose;
    bindDrop($('#slim', ui.work), addFiles);

    async function build() {
      const out = await PDFDocument.create();
      const a4 = $('#a4', ui.panel).checked, blank = $('#blank', ui.panel).checked;
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        const src = await PDFDocument.load(await f.file.arrayBuffer());
        const pages = rangeOf(f);
        if (a4) {
          for (const p of pages) {
            const [emb] = await out.embedPages([src.getPage(p - 1)]);
            const pg = out.addPage([595.28, 841.89]);
            const k = Math.min(595.28 / emb.width, 841.89 / emb.height);
            pg.drawPage(emb, { x: (595.28 - emb.width * k) / 2, y: (841.89 - emb.height * k) / 2, xScale: k, yScale: k });
          }
        } else await copyPages(out, src, pages);
        if (blank && i < files.length - 1) out.addPage(a4 ? [595.28, 841.89] : undefined);
      }
      if ($('#nums', ui.panel).checked) {
        const fonts = await embedFonts(out); const n = out.getPageCount();
        out.getPages().forEach((pg, i) => {
          const t = `${i + 1} / ${n}`, { width } = pg.getSize();
          const runs = textRuns(t, fonts, 10); const w = runs.reduce((s, r) => s + r.w, 0); let x = (width - w) / 2;
          for (const r of runs) { pg.drawText(r.t, { x, y: 18, size: 10, font: r.f.pdf, color: rgb(.35, .38, .44) }); x += r.w; }
        });
      }
      return out.save();
    }
    $('#go', ui.panel).onclick = async () => {
      try { const bytes = await busy('Đang gộp…', build); const name = $('#out', ui.panel).value.trim() || 'ghep.pdf'; download(pdfBlob(bytes), /\.pdf$/i.test(name) ? name : name + '.pdf'); msg(ui.work, 'okmsg', `Đã gộp xong (${fmtSize(bytes.length)}).`); }
      catch (e) { msg(ui.work, 'err', 'Gộp thất bại: ' + (e?.message || e)); }
    };
    $('#prev', ui.panel).onclick = async () => { try { preview(pdfBlob(await busy('Đang tạo bản xem trước…', build))); } catch (e) { msg(ui.work, 'err', 'Lỗi: ' + (e?.message || e)); } };
    const taken = store.take(isPdf);
    if (taken.length) addFiles(taken);
    stats();
  },
};
