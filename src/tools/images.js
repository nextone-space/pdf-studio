import { $, $$, esc, svg, pickFiles, bindDrop, isImage, fmtSize, download, pdfBlob, preview, busy, msg } from '../lib/util.js';
import { shell, sortable, moveItem } from '../lib/ui.js';
import { store } from '../lib/store.js';
import { PDFDocument } from '../lib/pdf.js';

const SIZES = { A4: [595.28, 841.89], Letter: [612, 792], A5: [419.53, 595.28] };
const MARGINS = { none: 0, small: 14.17, mid: 28.35, large: 56.7 };

async function toBitmap(file) {
  try { return await createImageBitmap(file); }
  catch { throw new Error(`Trình duyệt không đọc được "${file.name}" (HEIC cần Safari hoặc chuyển sang JPG/PNG trước).`); }
}

export default {
  id: 'images', title: 'Ảnh sang PDF', main: true, icon: 'img', color: '#C2560C', tint: '#FFF1E6',
  desc: 'Sắp xếp, xoay ảnh rồi tạo một tệp PDF gọn gàng.',
  mount(root) {
    const ui = shell(root, 'Ảnh sang PDF', '<button class="btn2" id="byname">Sắp xếp theo tên</button><button class="btn2" id="bydate">Theo ngày chụp</button><button class="btn-dark" id="add">+ Thêm ảnh</button>');
    ui.panel.hidden = false;
    const imgs = []; let sel = -1; let size = 'A4', orient = 'Dọc';
    ui.work.innerHTML = `<div class="hint">Giữ và kéo ảnh để đổi thứ tự (trên máy cảm ứng: nhấn giữ). Bàn phím: chọn ảnh rồi Alt + ← / →.</div><div class="grid" id="grid" style="grid-template-columns:repeat(auto-fill,minmax(150px,1fr))"></div><button class="dropslim" id="slim">Kéo thêm ảnh vào đây, hoặc nhấp để chọn</button>`;
    ui.panel.innerHTML = `<h2>Thiết lập PDF</h2>
      <div class="field"><span class="lbl">Khổ giấy</span><div class="row" id="sz">${['A4', 'Letter', 'A5', 'Theo ảnh'].map((s) => `<button class="opt" style="flex:1" data-v="${s}" aria-pressed="${s === size}">${s}</button>`).join('')}</div></div>
      <div class="field"><span class="lbl">Hướng trang</span><div class="row" id="or">${['Dọc', 'Ngang'].map((s) => `<button class="opt" style="flex:1" data-v="${s}" aria-pressed="${s === orient}">${s}</button>`).join('')}</div></div>
      <div class="field"><label class="lbl" for="margin">Lề trang</label><select class="fld" id="margin"><option value="small">Nhỏ (5 mm)</option><option value="none">Không lề</option><option value="mid">Vừa (10 mm)</option><option value="large">Lớn (20 mm)</option></select></div>
      <div class="field"><label class="lbl" for="fit">Cách đặt ảnh</label><select class="fld" id="fit"><option value="contain">Vừa khít trang (giữ tỉ lệ)</option><option value="cover">Phủ kín trang</option><option value="orig">Kích thước gốc</option></select></div>
      <div class="stack" style="gap:12px"><label class="chk"><input type="checkbox" id="auto" checked>Tự xoay trang theo hướng ảnh</label><label class="chk"><input type="checkbox" id="comp" checked>Nén ảnh (giảm dung lượng)</label></div>
      <div class="field"><label class="lbl" for="fname">Tên tệp</label><input class="fld" id="fname" value="anh.pdf"></div>
      <div class="sum"><div><span id="cnt">0 ảnh · 0 trang</span><b id="tot">0 KB</b></div></div>
      <div class="stack" style="margin-top:auto"><button class="cta" id="go" disabled>Tạo PDF</button><button class="btn2" id="prev" disabled>Xem trước</button></div>`;
    const grid = $('#grid', ui.work);
    const refresh = () => { $('#cnt', ui.panel).textContent = `${imgs.length} ảnh · ${imgs.length} trang`; $('#tot', ui.panel).textContent = fmtSize(imgs.reduce((s, i) => s + i.file.size, 0)); $('#go', ui.panel).disabled = $('#prev', ui.panel).disabled = !imgs.length; };
    const draw = () => {
      grid.innerHTML = imgs.map((im, i) => `<div class="pg" data-i="${i}">
        <div class="pgbtn ${i === sel ? 'on' : ''}" data-pick="${i}" role="button" tabindex="0" aria-label="Ảnh ${esc(im.file.name)}" ><img src="${im.url}" alt="" style="transform:rotate(${im.rot}deg);${im.rot % 180 ? 'max-width:75%;max-height:75%' : ''}"><span class="tag" style="left:6px;right:auto;bottom:auto;top:6px;background:var(--ink);color:#fff">${i + 1}</span></div>
        <div class="row" style="width:100%;justify-content:space-between;flex-wrap:nowrap"><span class="small" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0;flex:1">${esc(im.file.name)}</span><button class="ib" data-rot="${i}" aria-label="Xoay ảnh" style="width:32px;height:32px">${svg('rot', { size: 14 })}</button><button class="ib" data-rm="${i}" aria-label="Xoá ảnh" style="width:32px;height:32px">${svg('trash', { size: 14, color: '#B42318' })}</button></div></div>`).join('');
      refresh();
    };
    grid.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rot],[data-rm],[data-pick]'); if (!b) return;
      if (b.dataset.rot) imgs[+b.dataset.rot].rot = (imgs[+b.dataset.rot].rot + 90) % 360;
      else if (b.dataset.rm) { URL.revokeObjectURL(imgs[+b.dataset.rm].url); imgs.splice(+b.dataset.rm, 1); sel = -1; }
      else sel = +b.dataset.pick;
      draw();
    });
    sortable(grid, (a, b) => { moveItem(imgs, a, b); sel = b; draw(); });
    grid.addEventListener('keydown', (e) => {
      const b = e.target.closest('[data-pick]'); if (!b || !e.altKey || !/^Arrow(Left|Right)$/.test(e.key)) return;
      const i = +b.dataset.pick, j = e.key === 'ArrowLeft' ? i - 1 : i + 1; if (j < 0 || j >= imgs.length) return;
      e.preventDefault(); moveItem(imgs, i, j); sel = j; draw(); grid.querySelector(`[data-pick="${j}"]`).focus();
    });
    const addFiles = (fs) => { fs = fs.filter(isImage); if (!fs.length) return; for (const f of fs) imgs.push({ file: f, url: URL.createObjectURL(f), rot: 0 }); draw(); };
    const choose = async () => addFiles(await pickFiles('image/*', true));
    $('#add', ui.head).onclick = $('#slim', ui.work).onclick = choose;
    bindDrop($('#slim', ui.work), addFiles);
    $('#byname', ui.head).onclick = () => { imgs.sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true })); draw(); };
    $('#bydate', ui.head).onclick = () => { imgs.sort((a, b) => a.file.lastModified - b.file.lastModified); draw(); };
    for (const [id, set] of [['sz', (v) => (size = v)], ['or', (v) => (orient = v)]]) {
      $('#' + id, ui.panel).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; set(b.dataset.v); $$('button', $('#' + id, ui.panel)).forEach((x) => x.setAttribute('aria-pressed', x === b)); };
    }

    async function prepare(im, compress) {
      const bmp = await toBitmap(im.file);
      const swap = im.rot % 180 !== 0;
      const w = swap ? bmp.height : bmp.width, h = swap ? bmp.width : bmp.height;
      const type = im.file.type;
      if (!im.rot && !compress && (type === 'image/jpeg' || type === 'image/png')) {
        return { bytes: new Uint8Array(await im.file.arrayBuffer()), kind: type === 'image/png' ? 'png' : 'jpg', w, h };
      }
      const cv = document.createElement('canvas');
      const k = compress ? Math.min(1, 2400 / Math.max(w, h)) : 1;
      cv.width = Math.round(w * k); cv.height = Math.round(h * k);
      const c = cv.getContext('2d');
      c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
      c.translate(cv.width / 2, cv.height / 2); c.rotate((im.rot * Math.PI) / 180);
      c.scale(k, k); c.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
      const png = !compress && type === 'image/png';
      const blob = await new Promise((r) => cv.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.82));
      return { bytes: new Uint8Array(await blob.arrayBuffer()), kind: png ? 'png' : 'jpg', w: cv.width, h: cv.height };
    }
    async function build() {
      const doc = await PDFDocument.create();
      const compress = $('#comp', ui.panel).checked, auto = $('#auto', ui.panel).checked;
      const m = MARGINS[$('#margin', ui.panel).value], fit = $('#fit', ui.panel).value;
      for (const im of imgs) {
        const p = await prepare(im, compress);
        const emb = p.kind === 'png' ? await doc.embedPng(p.bytes) : await doc.embedJpg(p.bytes);
        let pw, ph;
        if (size === 'Theo ảnh') { pw = p.w * 0.75 + m * 2; ph = p.h * 0.75 + m * 2; }
        else {
          [pw, ph] = SIZES[size];
          const land = auto ? p.w > p.h : orient === 'Ngang';
          if (land) [pw, ph] = [ph, pw];
        }
        const page = doc.addPage([pw, ph]);
        const aw = pw - m * 2, ah = ph - m * 2;
        let dw, dh;
        if (fit === 'orig' || size === 'Theo ảnh') { dw = p.w * 0.75; dh = p.h * 0.75; if (size !== 'Theo ảnh' && (dw > aw || dh > ah)) { const k = Math.min(aw / dw, ah / dh); dw *= k; dh *= k; } }
        else { const k = fit === 'cover' ? Math.max(aw / p.w, ah / p.h) : Math.min(aw / p.w, ah / p.h); dw = p.w * k; dh = p.h * k; }
        page.drawImage(emb, { x: (pw - dw) / 2, y: (ph - dh) / 2, width: dw, height: dh });
      }
      return doc.save();
    }
    $('#go', ui.panel).onclick = async () => {
      try { const b = await busy('Đang tạo PDF…', build); const n = $('#fname', ui.panel).value.trim() || 'anh.pdf'; download(pdfBlob(b), /\.pdf$/i.test(n) ? n : n + '.pdf'); msg(ui.work, 'okmsg', `Đã tạo PDF ${imgs.length} trang (${fmtSize(b.length)}).`); }
      catch (e) { msg(ui.work, 'err', e?.message || String(e)); }
    };
    $('#prev', ui.panel).onclick = async () => { try { preview(pdfBlob(await busy('Đang tạo bản xem trước…', build))); } catch (e) { msg(ui.work, 'err', e?.message || String(e)); } };
    const taken = store.take(isImage);
    if (taken.length) addFiles(taken);
    refresh();
    return () => imgs.forEach((i) => URL.revokeObjectURL(i.url));
  },
};
