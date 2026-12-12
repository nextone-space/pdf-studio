import { $, $$, esc, msg, pickFiles, bindDrop, download, fmtSize } from '../lib/util.js';
import { shell } from '../lib/ui.js';
import { bytesToB64, b64ToBytes, sniffMime, utf8, hexDump } from '../lib/b64.js';

export default {
  id: 'base64', group: 'util', title: 'Base64', icon: 'code', color: '#6B3FB0', tint: '#F3ECFB',
  desc: 'Mã hoá / giải mã Base64 cho văn bản và tệp; hỗ trợ URL‑safe, data URI, xem trước ảnh.',
  mount(root) {
    const ui = shell(root, 'Base64');
    ui.panel.hidden = false;
    const S = { mode: 'enc', urlSafe: false, pad: true, wrap: 0, dataUri: false, file: null };
    ui.work.innerHTML = `<div class="msgbox"></div>
      <div class="row" role="tablist" aria-label="Chế độ"><button class="pill" role="tab" data-m="enc">Mã hoá (→ Base64)</button><button class="pill" role="tab" data-m="dec">Giải mã (Base64 →)</button></div>
      <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="in" id="inl"></label><div class="row"><button class="btn2" id="pickf" style="min-height:36px">Chọn tệp…</button><button class="btn2" id="clr" style="min-height:36px">Xoá</button></div></div>
        <textarea class="fld" id="in" rows="8" style="padding:10px 12px;font:13px ui-monospace,monospace;resize:vertical" spellcheck="false"></textarea><div class="small" id="inmeta"></div></div>
      <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="out" id="outl"></label><div class="row"><button class="btn2" id="cp" style="min-height:36px">Sao chép</button><button class="btn2" id="dl" style="min-height:36px">Tải về</button><button class="btn2" id="swap" style="min-height:36px">⇅ Đưa kết quả lên ô nhập</button></div></div>
        <textarea class="fld" id="out" rows="8" readonly style="padding:10px 12px;font:13px ui-monospace,monospace;resize:vertical;background:#FAFBFC" spellcheck="false"></textarea><div class="small" id="outmeta"></div></div>
      <div id="prev"></div>`;
    ui.panel.innerHTML = `<h2>Tuỳ chọn</h2>
      <div class="stack" id="encopts" style="gap:12px"><label class="chk"><input type="checkbox" id="us">URL‑safe (dùng <code>-</code> <code>_</code> thay <code>+</code> <code>/</code>)</label><label class="chk"><input type="checkbox" id="pd" checked>Giữ dấu đệm <code>=</code></label><label class="chk"><input type="checkbox" id="du">Thêm tiền tố data URI</label>
        <div class="field"><label class="lbl" for="wr">Ngắt dòng</label><select class="fld" id="wr"><option value="0">Không ngắt</option><option value="76">76 ký tự (MIME / email)</option><option value="64">64 ký tự (PEM)</option></select></div></div>
      <div class="note" id="decnote" hidden>Giải mã tự nhận: tiền tố <code>data:</code>, khoảng trắng/xuống dòng, bảng chữ URL‑safe và thiếu dấu <code>=</code>. Nếu kết quả không phải UTF‑8 hợp lệ, công cụ hiển thị dạng nhị phân và cho tải tệp.</div>
      <div class="sum" id="stats"></div>
      <div class="hint" style="line-height:1.5">Base64 không phải mã hoá bảo mật — ai cũng giải mã được. Dữ liệu được xử lý hoàn toàn trên máy bạn.</div>`;
    const inp = $('#in', ui.work), outp = $('#out', ui.work);
    let result = null; // {bytes, name, mime}
    const meta = (el, t) => (el.textContent = t);

    const getEncBytes = () => (S.file ? { bytes: S.file.bytes, mime: S.file.mime, name: S.file.name } : { bytes: new TextEncoder().encode(inp.value), mime: 'text/plain', name: 'text' });
    const run = () => {
      $$('.pill', ui.work).forEach((b) => b.setAttribute('aria-selected', b.dataset.m === S.mode));
      const enc = S.mode === 'enc';
      $('#inl', ui.work).textContent = enc ? 'Văn bản hoặc tệp cần mã hoá' : 'Chuỗi Base64 / data URI cần giải mã';
      $('#outl', ui.work).textContent = enc ? 'Kết quả Base64' : 'Kết quả giải mã';
      $('#encopts', ui.panel).hidden = !enc; $('#decnote', ui.panel).hidden = enc;
      $('#prev', ui.work).innerHTML = ''; result = null; msg(ui.work, '', '');
      try {
        if (enc) {
          const { bytes, mime } = getEncBytes();
          let b = bytesToB64(bytes, { urlSafe: S.urlSafe, pad: S.pad, wrap: S.wrap });
          if (S.dataUri && bytes.length) b = `data:${mime || 'application/octet-stream'};base64,${b}`;
          outp.value = b; result = { text: b };
          meta($('#inmeta', ui.work), S.file ? `Tệp: ${S.file.name} · ${fmtSize(bytes.length)}` : `${inp.value.length} ký tự · ${bytes.length} byte UTF‑8`);
          meta($('#outmeta', ui.work), `${b.length} ký tự`);
          $('#stats', ui.panel).innerHTML = `<div><span>Đầu vào</span><b>${bytes.length} byte</b></div><div><span>Base64</span><b>${b.replace(/\n/g, '').length} ký tự</b></div><div><span>Tăng kích thước</span><b>${bytes.length ? '+' + Math.round((b.replace(/\n/g, '').length / bytes.length - 1) * 100) + '%' : '—'}</b></div>`;
        } else {
          if (!inp.value.trim()) { outp.value = ''; meta($('#inmeta', ui.work), ''); meta($('#outmeta', ui.work), ''); $('#stats', ui.panel).innerHTML = ''; return; }
          const { bytes, mime } = b64ToBytes(inp.value);
          const sniff = sniffMime(bytes), text = utf8(bytes), m = sniff?.[0] || mime;
          meta($('#inmeta', ui.work), `${inp.value.replace(/\s/g, '').length} ký tự Base64`);
          if (text !== null && !sniff && !/[\u0000-\u0008\u000e-\u001f]/.test(text)) { outp.value = text; result = { bytes, text, name: 'giai-ma.txt', mime: 'text/plain' }; meta($('#outmeta', ui.work), `Văn bản UTF‑8 · ${bytes.length} byte`); }
          else {
            outp.value = `[Dữ liệu nhị phân · ${bytes.length} byte${sniff ? ' · ' + sniff[0] : ''}]\n${hexDump(bytes)}`;
            const ext = sniff?.[1] || 'bin'; result = { bytes, name: `giai-ma.${ext}`, mime: m || 'application/octet-stream' };
            meta($('#outmeta', ui.work), 'Không phải văn bản — dùng nút Tải về để lưu tệp.');
            if (m && m.startsWith('image/')) { const url = URL.createObjectURL(new Blob([bytes], { type: m })); $('#prev', ui.work).innerHTML = `<div class="card" style="padding:14px;display:flex;flex-direction:column;gap:8px"><span class="lbl">Xem trước ảnh</span><img alt="Ảnh giải mã" src="${url}" style="max-width:100%;max-height:320px;object-fit:contain;align-self:flex-start;border-radius:6px"></div>`; }
          }
          $('#stats', ui.panel).innerHTML = `<div><span>Base64</span><b>${inp.value.replace(/\s/g, '').length} ký tự</b></div><div><span>Dữ liệu gốc</span><b>${bytes.length} byte</b></div><div><span>Loại</span><b>${sniff ? sniff[0] : text !== null ? 'Văn bản' : 'Nhị phân'}</b></div>`;
        }
      } catch (e) { outp.value = ''; meta($('#outmeta', ui.work), ''); msg(ui.work, 'err', e.message); }
    };
    $('#clr', ui.work).onclick = () => { S.file = null; inp.value = ''; inp.disabled = false; run(); };
    ui.work.addEventListener('click', (e) => { const b = e.target.closest('[data-m]'); if (b) { S.mode = b.dataset.m; run(); } });
    inp.addEventListener('input', () => { if (S.file) S.file = null; run(); });
    const loadFile = async (f) => {
      if (!f) return;
      const buf = new Uint8Array(await f.arrayBuffer());
      if (S.mode === 'enc') { S.file = { bytes: buf, name: f.name, mime: f.type || sniffMime(buf)?.[0] || 'application/octet-stream' }; inp.value = ''; inp.placeholder = `Đang mã hoá tệp: ${f.name}`; }
      else { inp.value = new TextDecoder().decode(buf); }
      run();
    };
    $('#pickf', ui.work).onclick = async () => loadFile((await pickFiles('*/*', false))[0]);
    bindDrop(inp, (fs) => loadFile(fs[0]));
    $('#us', ui.panel).onchange = (e) => { S.urlSafe = e.target.checked; run(); };
    $('#pd', ui.panel).onchange = (e) => { S.pad = e.target.checked; run(); };
    $('#du', ui.panel).onchange = (e) => { S.dataUri = e.target.checked; run(); };
    $('#wr', ui.panel).onchange = (e) => { S.wrap = +e.target.value; run(); };
    $('#cp', ui.work).onclick = () => { if (outp.value) navigator.clipboard?.writeText(result?.text ?? outp.value).then(() => { $('#cp', ui.work).textContent = 'Đã chép ✓'; setTimeout(() => ($('#cp', ui.work).textContent = 'Sao chép'), 900); }); };
    $('#dl', ui.work).onclick = () => {
      if (!result) return;
      if (S.mode === 'enc') download(new Blob([result.text], { type: 'text/plain' }), (S.file ? S.file.name : 'base64') + '.b64.txt');
      else download(new Blob([result.bytes], { type: result.mime }), result.name);
    };
    $('#swap', ui.work).onclick = () => { if (S.mode === 'enc' && result?.text) { S.mode = 'dec'; S.file = null; inp.value = result.text; } else if (S.mode === 'dec' && result?.text !== undefined && result.mime === 'text/plain') { S.mode = 'enc'; inp.value = result.text; } run(); };
    run();
  },
};
