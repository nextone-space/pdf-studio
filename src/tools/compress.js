import { $, $$, esc, download, pdfBlob, busy, msg, renderPage, baseName, fmtSize, openPdfjs } from '../lib/util.js';
import { singlePdf } from '../lib/ui.js';
import { PDFDocument, PDFName, PDFRawStream } from 'pdf-lib-plus-encrypt';

const LEVELS = [
  { name: 'Nhẹ', badge: 'Chất lượng cao', desc: 'Giữ chất lượng gần như nguyên bản', scale: 0.85, q: 0.78 },
  { name: 'Khuyên dùng', badge: 'Phổ biến', desc: 'Cân bằng giữa dung lượng và độ nét', scale: 0.6, q: 0.62 },
  { name: 'Mạnh', badge: 'Nhỏ nhất', desc: 'Nhỏ nhất, phù hợp gửi email', scale: 0.42, q: 0.45 },
];
const N = (s) => PDFName.of(s);

async function recompress(bytes, { scale, q, strip }, progress) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  const ctx = doc.context;
  const items = [...ctx.enumerateIndirectObjects()].filter(([, o]) => o instanceof PDFRawStream && o.dict.get(N('Subtype')) === N('Image') && o.dict.get(N('Filter')) === N('DCTDecode'));
  let done = 0, replaced = 0;
  for (const [ref, obj] of items) {
    progress?.(`Ảnh ${++done}/${items.length}`);
    const cs = obj.dict.get(N('ColorSpace'));
    if (cs !== N('DeviceRGB') && cs !== N('DeviceGray')) continue;
    if (obj.dict.get(N('Decode')) || obj.dict.get(N('ImageMask'))) continue;
    try {
      const bmp = await createImageBitmap(new Blob([obj.contents], { type: 'image/jpeg' }));
      const w = Math.max(1, Math.round(bmp.width * Math.min(1, scale))), h = Math.max(1, Math.round(bmp.height * Math.min(1, scale)));
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.drawImage(bmp, 0, 0, w, h);
      const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', q));
      const nb = new Uint8Array(await blob.arrayBuffer());
      if (nb.length >= obj.contents.length * 0.95) continue;
      const dict = { Type: 'XObject', Subtype: 'Image', Width: w, Height: h, ColorSpace: 'DeviceRGB', BitsPerComponent: 8, Filter: 'DCTDecode' };
      const sm = obj.dict.get(N('SMask')); if (sm) dict.SMask = sm;
      ctx.assign(ref, ctx.stream(nb, dict)); replaced++;
    } catch { /* leave image as is */ }
  }
  if (strip) {
    doc.setTitle(''); doc.setAuthor(''); doc.setSubject(''); doc.setKeywords([]); doc.setCreator(''); doc.setProducer('PDF Studio');
    doc.catalog.delete(N('Metadata'));
  }
  const out = await doc.save({ useObjectStreams: true });
  return { out, images: items.length, replaced };
}

export default {
  id: 'compress', title: 'Nén PDF', main: false, icon: 'compress', color: '#6B3FB0', tint: '#F3ECFB',
  desc: 'Giảm dung lượng để gửi email, vẫn giữ chữ sắc nét.',
  mount(root) {
    return singlePdf(root, 'Nén PDF', async ({ work, panel, file, pdf }) => {
      let lv = 1; let result = null;
      work.innerHTML = `<div class="stack"><span class="lbl">Mức nén</span><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px" id="lv">${LEVELS.map((l, i) => `<button class="level" data-i="${i}"><span class="row" style="justify-content:space-between;flex-wrap:nowrap"><b style="font-size:16px">${l.name}</b><span class="small" style="background:#F0F2F5;padding:2px 8px;border-radius:10px;font-weight:600;color:var(--ink2)">${l.badge}</span></span><span class="small" style="font-size:13px">${l.desc}</span></button>`).join('')}</div></div>
        <div class="msgbox"></div><div id="res"></div>
        <div class="note">Nén thu nhỏ các ảnh JPEG nhúng trong PDF, chữ và vector được giữ nguyên nên vẫn chọn/tìm kiếm được. PDF thuần chữ (không có ảnh) sẽ giảm rất ít.</div>`;
      panel.innerHTML = `<h2>Tuỳ chọn nâng cao</h2>
        <div class="field"><label class="lbl" for="dpi">Độ phân giải ảnh tối đa</label><select class="fld" id="dpi"><option value="1">Giữ theo mức nén đã chọn</option><option value="1.3">Cao hơn (in ấn)</option><option value="0.7">Thấp hơn (nhỏ nhất)</option></select></div>
        <label class="chk"><input type="checkbox" id="meta" checked>Xoá thông tin ẩn (metadata)</label>
        <div class="field"><label class="lbl" for="nm">Tên tệp</label><input class="fld" id="nm" value="${esc(baseName(file.name))}_nen.pdf"></div>
        <div class="stack" style="margin-top:auto"><button class="cta" id="go">Nén PDF</button></div>`;
      const sync = () => $$('.level', work).forEach((b) => b.setAttribute('aria-pressed', +b.dataset.i === lv));
      $('#lv', work).onclick = (e) => { const b = e.target.closest('.level'); if (b) { lv = +b.dataset.i; sync(); } };
      sync();
      $('#go', panel).onclick = async () => {
        try {
          const L = LEVELS[lv], k = +$('#dpi', panel).value;
          const r = await busy('Đang nén…', async (p) => recompress(new Uint8Array(await file.arrayBuffer()), { scale: L.scale * k, q: L.q, strip: $('#meta', panel).checked }, p));
          const outBytes = r.out.length < file.size ? r.out : new Uint8Array(await file.arrayBuffer());
          const ratio = Math.max(0, Math.round((1 - outBytes.length / file.size) * 100));
          const blob = pdfBlob(outBytes);
          const pv = await openPdfjs(new File([blob], 'x.pdf'));
          const [a, b] = await Promise.all([renderPage(pdf, 1, { width: 320 }), renderPage(pv, 1, { width: 320 })]);
          [a, b].forEach((c) => (c.className = 'pgcv'));
          const res = $('#res', work);
          res.innerHTML = `<div class="card" style="padding:20px;display:flex;flex-direction:column;gap:14px">
            <div class="row" style="justify-content:space-between"><b>Kết quả: giảm ${ratio}%</b><span class="small">${r.replaced}/${r.images} ảnh đã được nén</span></div>
            <div><div class="row" style="justify-content:space-between"><span class="small">Tệp gốc</span><b>${fmtSize(file.size)}</b></div><div class="track"><div class="bar" style="width:100%;background:#9AA1AE"></div></div></div>
            <div><div class="row" style="justify-content:space-between"><span class="small">Sau khi nén (${L.name.toLowerCase()})</span><b>${fmtSize(outBytes.length)}</b></div><div class="track"><div class="bar" style="width:${Math.max(2, 100 - ratio)}%"></div></div></div>
            <div class="row" style="align-items:flex-start;gap:20px"><figure style="margin:0"><div id="ca"></div><figcaption class="small">Bản gốc (trang 1)</figcaption></figure><figure style="margin:0"><div id="cb"></div><figcaption class="small">Sau khi nén</figcaption></figure></div>
            <button class="cta" id="dl" style="align-self:flex-start">Tải về ${fmtSize(outBytes.length)}</button></div>`;
          $('#ca', res).append(a); $('#cb', res).append(b);
          $('#dl', res).onclick = () => download(blob, $('#nm', panel).value.trim() || 'nen.pdf');
          if (r.out.length >= file.size) msg(work, 'note', 'Tệp này đã tối ưu — không thể nén thêm, giữ nguyên bản gốc.'); else msg(work, '', '');
        } catch (e) { msg(work, 'err', 'Nén thất bại: ' + (e?.message || e)); }
      };
    });
  },
};
