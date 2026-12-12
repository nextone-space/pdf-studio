import { $, $$, esc, download, pdfBlob, busy, msg, baseName, openPdfjs, renderPage } from '../lib/util.js';
import { singlePdf } from '../lib/ui.js';
import { PDFDocument } from 'pdf-lib-plus-encrypt';

function strength(p) {
  let s = 0; if (p.length >= 8) s++; if (p.length >= 12) s++; if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++; if (/\d/.test(p)) s++; if (/[^A-Za-z0-9]/.test(p)) s++;
  return Math.min(4, s);
}
export default {
  id: 'protect', title: 'Đặt mật khẩu', icon: 'doc', color: '#14161A', tint: '#ECEFF5',
  desc: 'Khoá PDF bằng mật khẩu (AES-256) hoặc gỡ mật khẩu.',
  mount(root) {
    return singlePdf(root, 'Đặt mật khẩu', async ({ work, panel, file, pdf, password }) => {
      let m = 0;
      const wasLocked = password != null;
      work.innerHTML = `<div class="row" role="tablist" aria-label="Chế độ"><button class="pill" role="tab" data-m="0">Khoá bằng mật khẩu</button><button class="pill" role="tab" data-m="1">Gỡ mật khẩu</button></div><div class="msgbox"></div>
        <div class="card" style="padding:24px;max-width:520px;display:flex;flex-direction:column;gap:16px" id="lock">
          <div class="field"><label class="lbl" for="pw1">Mật khẩu mở tệp</label><input class="fld" id="pw1" type="password" autocomplete="new-password"></div>
          <div><div style="display:flex;gap:4px" id="str">${'<div style="flex:1;height:6px;border-radius:3px;background:#E3E6EC"></div>'.repeat(4)}</div><span class="small" id="strt">Nhập mật khẩu (tối thiểu 4 ký tự)</span></div>
          <div class="field"><label class="lbl" for="pw2">Nhập lại mật khẩu</label><input class="fld" id="pw2" type="password" autocomplete="new-password"></div>
          <div class="note">Hãy lưu mật khẩu ở nơi an toàn. Nếu quên, không ai có thể mở lại tệp này.</div></div>
        <div class="card" style="padding:24px;max-width:520px;display:flex;flex-direction:column;gap:16px" id="unlock" hidden>
          <p style="margin:0;font-size:14px;color:var(--ink2)">${wasLocked ? 'Tệp đã được mở bằng mật khẩu bạn vừa nhập. ' : 'Tệp này chưa có mật khẩu mở tệp. '}Tệp mới sẽ mở được mà không cần mật khẩu.</p>
          <div class="note">Để gỡ khoá, mỗi trang được dựng lại thành ảnh nên chữ trong tệp mới sẽ không còn chọn/tìm kiếm được. Dùng mật khẩu đã biết — công cụ không bẻ khoá.</div></div>`;
      panel.innerHTML = `<h2>Quyền của người mở tệp</h2><div class="stack" id="perm" style="gap:12px">
          <label class="chk"><input type="checkbox" id="p-print" checked>Cho phép in</label><label class="chk"><input type="checkbox" id="p-copy">Cho phép sao chép chữ</label>
          <label class="chk"><input type="checkbox" id="p-mod">Cho phép chỉnh sửa</label><label class="chk"><input type="checkbox" id="p-form" checked>Cho phép điền biểu mẫu</label></div>
        <div class="field"><label class="lbl" for="own">Mật khẩu quản lý quyền (tuỳ chọn)</label><input class="fld" id="own" type="password" placeholder="Để trống nếu không cần"></div>
        <div class="stack" style="margin-top:auto"><button class="cta" id="go"></button></div>`;
      const sync = () => {
        $$('.pill', work).forEach((b) => b.setAttribute('aria-selected', +b.dataset.m === m));
        $('#lock', work).hidden = m === 1; $('#unlock', work).hidden = m === 0; $('#perm', panel).parentElement; $$('#perm,.field', panel).forEach((e) => (e.hidden = m === 1));
        panel.querySelector('h2').hidden = m === 1; $('#go', panel).textContent = m === 0 ? 'Khoá PDF' : 'Gỡ mật khẩu';
      };
      $$('.pill', work).forEach((b) => (b.onclick = () => { m = +b.dataset.m; sync(); }));
      $('#pw1', work).oninput = (e) => { const s = strength(e.target.value); $$('#str div', work).forEach((d, i) => (d.style.background = i < s ? ['#B42318', '#C2560C', '#1E7A4C', '#1E7A4C'][s - 1] : '#E3E6EC')); $('#strt', work).textContent = !e.target.value ? 'Nhập mật khẩu (tối thiểu 4 ký tự)' : ['Rất yếu', 'Yếu', 'Khá', 'Mạnh'][Math.max(0, s - 1)] + (s < 4 ? ' — thêm chữ hoa, số, ký tự đặc biệt để mạnh hơn.' : '.'); };
      $('#go', panel).onclick = async () => {
        try {
          if (m === 0) {
            const a = $('#pw1', work).value, b = $('#pw2', work).value;
            if (a.length < 4) throw new Error('Mật khẩu cần ít nhất 4 ký tự.'); if (a !== b) throw new Error('Hai mật khẩu không khớp.');
            if (wasLocked) throw new Error('Tệp đang có mật khẩu — hãy gỡ mật khẩu trước khi đặt mật khẩu mới.');
            const bytes = await busy('Đang mã hoá…', async () => {
              const d = await PDFDocument.load(await file.arrayBuffer());
              await d.encrypt({ userPassword: a, ownerPassword: $('#own', panel).value || a + '#owner', permissions: { printing: $('#p-print', panel).checked ? 'highResolution' : false, copying: $('#p-copy', panel).checked, modifying: $('#p-mod', panel).checked, annotating: $('#p-mod', panel).checked, fillingForms: $('#p-form', panel).checked, contentAccessibility: true, documentAssembly: $('#p-mod', panel).checked }, pdfVersion: '1.7ext3' });
              return d.save();
            });
            download(pdfBlob(bytes), baseName(file.name) + '_khoa.pdf'); msg(work, 'okmsg', 'Đã khoá PDF bằng mật khẩu (AES-256).');
          } else {
            if (!wasLocked) throw new Error('Tệp này không có mật khẩu mở tệp để gỡ.');
            const bytes = await busy('Đang gỡ mật khẩu…', async (p) => {
              const out = await PDFDocument.create();
              for (let n = 1; n <= pdf.numPages; n++) {
                p(`Trang ${n}/${pdf.numPages}`);
                const cv = await renderPage(pdf, n, { scale: 2 }); const pt = await pdf.getPage(n); const vp = pt.getViewport({ scale: 1 });
                const blob = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.9)); const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
                out.addPage([vp.width, vp.height]).drawImage(img, { x: 0, y: 0, width: vp.width, height: vp.height });
              }
              return out.save();
            });
            download(pdfBlob(bytes), baseName(file.name) + '_mo-khoa.pdf'); msg(work, 'okmsg', 'Đã gỡ mật khẩu.');
          }
        } catch (e) { msg(work, 'err', e.message || String(e)); }
      };
      sync();
    });
  },
};
