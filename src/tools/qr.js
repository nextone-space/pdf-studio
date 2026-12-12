import { $, $$, esc, download, msg, pickFiles, svg as icon } from '../lib/util.js';
import { shell } from '../lib/ui.js';
import { encode, buildSvg, svgToPng, defaultStyle, contrast, SHAPES, EYE_OUTER, EYE_INNER, FRAMES, ECC_PCT, detectMode } from '../lib/qr.js';
import { PAYLOADS, BANKS } from '../lib/qrdata.js';

const F = (k, label, o = {}) => ({ k, label, ...o });
const TYPES = {
  url: ['Liên kết web', [F('url', 'Địa chỉ website', { ph: 'example.com hoặc https://…' })]],
  text: ['Văn bản', [F('text', 'Nội dung', { area: true })]],
  wifi: ['Wi‑Fi', [F('ssid', 'Tên mạng (SSID)'), F('pass', 'Mật khẩu'), F('enc', 'Bảo mật', { sel: [['WPA', 'WPA/WPA2/WPA3'], ['WEP', 'WEP'], ['nopass', 'Không mật khẩu']] }), F('hidden', 'Mạng ẩn', { chk: true })]],
  vcard: ['Danh bạ (vCard)', [F('name', 'Họ tên'), F('org', 'Công ty'), F('title', 'Chức vụ'), F('tel', 'Điện thoại', { ph: '+84…' }), F('email', 'Email'), F('web', 'Website'), F('addr', 'Địa chỉ'), F('note', 'Ghi chú')]],
  email: ['Email', [F('to', 'Gửi tới'), F('subject', 'Tiêu đề'), F('body', 'Nội dung', { area: true })]],
  sms: ['Tin nhắn SMS', [F('tel', 'Số điện thoại'), F('body', 'Nội dung', { area: true })]],
  tel: ['Gọi điện', [F('tel', 'Số điện thoại', { ph: '+84…' })]],
  whatsapp: ['WhatsApp', [F('tel', 'Số (có mã nước)', { ph: '84901234567' }), F('text', 'Tin nhắn mở sẵn', { area: true })]],
  geo: ['Vị trí', [F('lat', 'Vĩ độ', { ph: '10.7769' }), F('lng', 'Kinh độ', { ph: '106.7009' })]],
  event: ['Sự kiện lịch', [F('title', 'Tên sự kiện'), F('start', 'Bắt đầu', { type: 'datetime-local' }), F('end', 'Kết thúc', { type: 'datetime-local' }), F('where', 'Địa điểm'), F('desc', 'Mô tả', { area: true })]],
  vietqr: ['VietQR (chuyển khoản)', [F('bin', 'Ngân hàng', { sel: BANKS.map(([b, n]) => [b, n]) }), F('account', 'Số tài khoản'), F('amount', 'Số tiền (VND, tuỳ chọn)', { ph: '50000' }), F('message', 'Nội dung chuyển khoản')]],
};
const DEFAULTS = { url: { url: 'https://example.com' }, text: { text: 'Xin chào! 你好 مرحبا' }, wifi: { enc: 'WPA' }, vietqr: { bin: '970436' }, vcard: {}, email: {}, sms: {}, tel: {}, whatsapp: {}, geo: {}, event: {} };

const PRESETS = {
  'Cổ điển': { shape: 'square', eyeOuter: 'square', eyeInner: 'square', fg: '#14161A', gradient: false, bg: '#FFFFFF', transparent: false, eyeSame: true, frame: 'none' },
  'Bo tròn': { shape: 'liquid', eyeOuter: 'rounded', eyeInner: 'rounded', fg: '#1A3599', gradient: false, bg: '#FFFFFF', transparent: false, eyeSame: true, frame: 'none' },
  'Chấm tròn': { shape: 'dots', eyeOuter: 'circle', eyeInner: 'circle', fg: '#0E7490', gradient: false, bg: '#FFFFFF', transparent: false, eyeSame: false, eyeColor: '#14161A', frame: 'none' },
  'Gradient': { shape: 'rounded', eyeOuter: 'leaf', eyeInner: 'circle', fg: '#2F5BEA', fg2: '#C2560C', gradient: true, angle: 45, bg: '#FFFFFF', transparent: false, eyeSame: true, frame: 'none' },
  'Thanh dọc': { shape: 'vbars', eyeOuter: 'rounded', eyeInner: 'rounded', fg: '#14161A', gradient: false, bg: '#FFFFFF', transparent: false, eyeSame: true, frame: 'none' },
  'Danh thiếp': { shape: 'liquid', eyeOuter: 'rounded', eyeInner: 'circle', fg: '#14161A', gradient: false, bg: '#FFFFFF', transparent: false, eyeSame: true, frame: 'bottom', label: 'Quét để mở', frameColor: '#2F5BEA', frameText: '#FFFFFF' },
  'Khung đậm': { shape: 'rounded', eyeOuter: 'rounded', eyeInner: 'rounded', fg: '#14161A', gradient: false, bg: '#FFFFFF', transparent: false, eyeSame: true, frame: 'thick', label: 'QUÉT TÔI', frameColor: '#14161A', frameText: '#FFFFFF' },
  'Nền tối': { shape: 'dots', eyeOuter: 'rounded', eyeInner: 'rounded', fg: '#FFFFFF', gradient: false, bg: '#14161A', transparent: false, eyeSame: true, frame: 'none' },
};

/* ---- tiny live illustrations for the layout gallery and option buttons ---- */
let SAMPLE = null, thumbN = 0;
function thumb(style, crop) {
  SAMPLE = SAMPLE || encode('PDF Studio', { ecc: 'M' });
  const st = { ...defaultStyle(), ...style, logo: null, margin: 1, gid: 'th' + (++thumbN) };
  let { svg } = buildSvg(SAMPLE, st);
  svg = svg.replace(/ width="[^"]+" height="[^"]+"/, ' aria-hidden="true" focusable="false"');
  if (crop) svg = svg.replace(/viewBox="[^"]+"/, `viewBox="${crop}"`);
  return svg;
}

export default {
  id: 'qr', group: 'util', title: 'Tạo mã QR', icon: 'qr', color: '#2F5BEA', tint: '#EAF0FF',
  desc: 'Wi‑Fi, vCard, VietQR, liên kết… với nhiều kiểu chấm, mắt, màu gradient, logo và khung.',
  mount(root) {
    const ui = shell(root, 'Tạo mã QR');
    ui.panel.hidden = false;
    let type = 'url';
    const vals = JSON.parse(JSON.stringify(DEFAULTS));
    const S = defaultStyle();
    const O = { ecc: 'M', mode: 'auto', png: 1024 };
    let last = null, timer = 0, curPreset = 'Cổ điển';

    const fieldHtml = (t, fd) => {
      const id = `f-${t}-${fd.k}`, v = vals[t][fd.k] ?? '';
      if (fd.chk) return `<label class="chk"><input type="checkbox" data-f="${fd.k}" ${v ? 'checked' : ''}>${fd.label}</label>`;
      const ctl = fd.sel ? `<select class="fld" id="${id}" data-f="${fd.k}">${fd.sel.map(([a, b]) => `<option value="${esc(a)}" ${a === v ? 'selected' : ''}>${esc(b)}</option>`).join('')}</select>`
        : fd.area ? `<textarea class="fld" id="${id}" data-f="${fd.k}" rows="3" style="padding:10px 12px;min-height:84px;resize:vertical">${esc(v)}</textarea>`
          : `<input class="fld" id="${id}" data-f="${fd.k}" type="${fd.type || 'text'}" value="${esc(v)}" placeholder="${esc(fd.ph || '')}">`;
      return `<div class="field"><label class="lbl" for="${id}">${fd.label}</label>${ctl}</div>`;
    };
    const opt = (map, cur, key) => `<div class="vopts" data-grp="${key}">${Object.entries(map).map(([k, l]) => `<button class="vopt" data-v="${k}" aria-pressed="${k === cur}"><span class="pthumb"></span><span>${l}</span></button>`).join('')}</div>`;
    const clr = (id, k) => `<input type="color" class="colorin" id="${id}" data-s="${k}">`;

    ui.work.innerHTML = `<div class="msgbox"></div>
      <div class="field"><span class="lbl">Loại nội dung</span><div class="row" id="types" role="tablist">${Object.entries(TYPES).map(([k, [l]]) => `<button class="pill" role="tab" data-t="${k}">${l}</button>`).join('')}</div></div>
      <div class="card" style="padding:20px;display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px" id="form"></div>
      <div class="card" style="padding:20px;display:flex;flex-direction:column;gap:14px">
        <div class="field"><span class="lbl">Chọn bố cục</span><div class="pgal" id="presets">${Object.keys(PRESETS).map((p) => `<button class="pcard" data-p="${p}" aria-pressed="false"><span class="pthumb">${thumb({ ...PRESETS[p] }, null)}</span><span>${p}</span></button>`).join('')}</div></div>
        <div id="warnw"></div>
      </div>
      <details class="card adv" id="adv"><summary><span>Tuỳ chỉnh nâng cao <small>· kiểu chấm, mắt, màu, logo, khung</small></span></summary>
        <div class="adv-body">
          <details class="sub" open><summary>Hình dạng</summary><div class="sub-body">
            <div class="field"><span class="lbl">Kiểu chấm</span>${opt(SHAPES, S.shape, 'shape')}</div>
            <div class="field"><span class="lbl">Mắt định vị — viền ngoài</span>${opt(EYE_OUTER, S.eyeOuter, 'eyeOuter')}</div>
            <div class="field"><span class="lbl">Mắt định vị — lõi trong</span>${opt(EYE_INNER, S.eyeInner, 'eyeInner')}</div>
          </div></details>
          <details class="sub"><summary>Màu sắc</summary><div class="sub-body"><div class="cgrid">
            <div class="field"><label class="lbl" for="fg">Màu chấm</label>${clr('fg', 'fg')}</div>
            <div class="field"><label class="chk"><input type="checkbox" data-s="gradient" id="gr">Chuyển màu (gradient)</label>${clr('fg2', 'fg2')}</div>
            <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="ang">Góc gradient</label><span class="small" id="angv"></span></div><input type="range" id="ang" data-s="angle" min="0" max="360"></div>
            <div class="field"><label class="lbl" for="bg">Màu nền</label>${clr('bg', 'bg')}<label class="chk"><input type="checkbox" data-s="transparent">Nền trong suốt</label></div>
            <div class="field"><label class="chk"><input type="checkbox" data-s="eyeSame" id="es">Mắt cùng màu chấm</label>${clr('ec', 'eyeColor')}</div>
          </div></div></details>
          <details class="sub"><summary>Logo ở giữa</summary><div class="sub-body"><div class="cgrid">
            <div class="field"><span class="lbl">Ảnh logo</span><div class="row"><button class="btn2" id="logo">Chọn ảnh logo…</button><button class="btn2" id="nologo" hidden>Bỏ logo</button></div><span class="hint">Có logo thì mức sửa lỗi tự nâng lên H để mã vẫn quét được.</span></div>
            <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="ls">Cỡ logo</label><span class="small" id="lsv"></span></div><input type="range" id="ls" data-s="logoSize" min="10" max="28"></div>
          </div></div></details>
          <details class="sub"><summary>Khung &amp; nhãn</summary><div class="sub-body"><div class="cgrid">
            <div class="field"><label class="lbl" for="fr">Kiểu khung</label><select class="fld" id="fr" data-s="frame">${Object.entries(FRAMES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
            <div class="field"><label class="lbl" for="lb">Chữ trên nhãn</label><input class="fld" id="lb" data-s="label"></div>
            <div class="field"><label class="lbl" for="fc">Màu khung</label>${clr('fc', 'frameColor')}</div>
          </div></div></details>
          <details class="sub"><summary>Mã hoá &amp; xuất ảnh</summary><div class="sub-body"><div class="cgrid">
            <div class="field"><label class="lbl" for="ecc">Mức sửa lỗi (Reed–Solomon)</label><select class="fld" id="ecc">${[['L', 'L – 7%, mã gọn nhất'], ['M', 'M – 15% (mặc định)'], ['Q', 'Q – 25%'], ['H', 'H – 30%, bền nhất']].map(([a, b]) => `<option value="${a}">${b}</option>`).join('')}</select></div>
            <div class="field"><label class="lbl" for="mode">Chế độ mã hoá dữ liệu</label><select class="fld" id="mode"><option value="auto">Tự chọn tối ưu</option><option value="Numeric">Số (0–9)</option><option value="Alphanumeric">Chữ‑số (A–Z, 0–9, vài ký hiệu)</option><option value="Byte">Byte (UTF‑8, mọi ký tự)</option></select></div>
            <div class="field"><div class="row" style="justify-content:space-between"><label class="lbl" for="mg">Vùng trống quanh mã</label><span class="small" id="mgv"></span></div><input type="range" id="mg" data-s="margin" min="0" max="8"></div>
            <div class="field"><label class="lbl" for="px">Kích thước ảnh PNG</label><select class="fld" id="px"><option value="512">512 px</option><option value="1024" selected>1024 px</option><option value="2048">2048 px (in ấn)</option><option value="4096">4096 px</option></select></div>
          </div></div></details>
        </div>
      </details>`;
    ui.panel.classList.add('qrp');
    ui.panel.innerHTML = `<div class="qrin"><h2>Xem trước</h2>
      <div id="pv" style="background:repeating-conic-gradient(#EEF0F4 0 25%,#fff 0 50%) 0 0/16px 16px;border:1px solid var(--line);border-radius:14px;padding:18px;display:flex;justify-content:center;line-height:0;min-height:200px;align-items:center"></div>
      <div id="warn"></div>
      <div class="sum" id="info"></div>
      <div class="stack exp" style="margin-top:auto"><button class="cta" id="dpng" disabled>Tải PNG</button><div class="row"><button class="btn2" id="dsvg" style="flex:1" disabled>Tải SVG (vector)</button><button class="btn2" id="cp" style="flex:1" disabled>Sao chép ảnh</button></div></div></div>`;

    // ---------- build form / sync ----------
    const drawForm = () => {
      $('#form', ui.work).innerHTML = TYPES[type][1].map((fd) => fieldHtml(type, fd)).join('');
      $$('#types .pill', ui.work).forEach((b) => b.setAttribute('aria-selected', b.dataset.t === type));
    };
    const syncStyle = () => {
      $$('[data-s]', ui.work).concat($$('[data-s]', ui.panel)).forEach((el) => {
        const k = el.dataset.s;
        if (el.type === 'checkbox') el.checked = !!S[k];
        else if (k === 'logoSize') el.value = Math.round(S.logoSize * 100);
        else el.value = S[k];
      });
      $('#fg2', ui.work).disabled = !S.gradient; $('#ang', ui.work).disabled = !S.gradient; $('#ec', ui.work).disabled = S.eyeSame;
      $('#angv', ui.work).textContent = S.angle + '°'; $('#lsv', ui.work).textContent = Math.round(S.logoSize * 100) + '%'; $('#mgv', ui.work).textContent = S.margin + ' module';
      for (const g of ['shape', 'eyeOuter', 'eyeInner']) $$(`[data-grp=${g}] button`, ui.work).forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === S[g]));
      $('#nologo', ui.work).hidden = !S.logo; $('#lb', ui.work).disabled = $('#fc', ui.work).disabled = S.frame === 'none';
      $('#ecc', ui.work).value = O.ecc; $('#mode', ui.work).value = O.mode;
      $$('#presets .pcard', ui.work).forEach((b) => b.setAttribute('aria-pressed', b.dataset.p === curPreset));
    };

    // ---------- render ----------
    const drawThumbs = () => {
      const base = { ...S, frame: 'none', transparent: false, eyeSame: true };
      const put = (grp, make) => $$(`[data-grp=${grp}] .vopt`, ui.work).forEach((b) => { b.firstElementChild.innerHTML = make(b.dataset.v); });
      put('shape', (k) => thumb({ ...base, shape: k }, '9 9 10 10'));
      put('eyeOuter', (k) => thumb({ ...base, eyeOuter: k }, '0.6 0.6 7.8 7.8'));
      put('eyeInner', (k) => thumb({ ...base, eyeInner: k }, '0.6 0.6 7.8 7.8'));
    };
    const render = () => {
      dirty = false;
      msg(ui.work, '', '');
      const payload = (() => { try { return PAYLOADS[type](vals[type]); } catch (e) { msg(ui.work, 'err', e.message); return ''; } })();
      const pv = $('#pv', ui.panel), info = $('#info', ui.panel), warn = $('#warn', ui.panel), warnw = $('#warnw', ui.work);
      const dis = (b) => ['dpng', 'dsvg', 'cp'].forEach((id) => ($('#' + id, ui.panel).disabled = b));
      if (!payload) { last = null; pv.innerHTML = '<span class="hint" style="line-height:1.5;text-align:center">Nhập nội dung để tạo mã QR</span>'; info.innerHTML = ''; warn.innerHTML = ''; warnw.innerHTML = ''; dis(true); return; }
      try {
        const ecc = S.logo ? 'H' : O.ecc;
        const model = encode(payload, { ecc, mode: O.mode });
        const out = buildSvg(model, S);
        last = { ...out, model, payload };
        pv.innerHTML = out.svg.replace(/width="[^"]+" height="[^"]+"/, 'style="width:100%;max-width:320px;height:auto"');
        info.innerHTML = `<div><span>Phiên bản</span><b>${model.version} (${model.n}×${model.n})</b></div><div><span>Chế độ</span><b>${{ Numeric: 'Số', Alphanumeric: 'Chữ‑số', Byte: 'Byte UTF‑8' }[model.mode]}</b></div><div><span>Dữ liệu</span><b>${model.bytes} byte</b></div><div><span>Sửa lỗi</span><b>${model.ecc} · ${ECC_PCT[model.ecc]}%${S.logo ? ' (tự nâng vì có logo)' : ''}</b></div>`;
        const ws = [];
        const c1 = contrast(S.fg, S.bg), c2 = S.gradient ? contrast(S.fg2, S.bg) : 9;
        if (!S.transparent && Math.min(c1, c2) < 3) ws.push('Độ tương phản chấm/nền thấp, điện thoại có thể không quét được.');
        if (!S.transparent && contrast('#000000', S.bg) < contrast('#000000', S.fg)) ws.push('Chấm sáng trên nền tối (mã đảo màu): một số máy quét cũ không đọc được.');
        if (S.margin < 2) ws.push('Vùng trống quanh mã quá hẹp (chuẩn khuyến nghị ≥ 4 module).');
        if (S.shape === 'dots' || S.shape === 'diamond') ws.push('Kiểu chấm tách rời đọc kém hơn kiểu vuông — hãy thử quét thật trước khi in.');
        warn.innerHTML = warnw.innerHTML = ws.map((w) => `<div class="note" style="margin-bottom:8px">${esc(w)}</div>`).join('');
        drawThumbs();
        dis(false);
      } catch (e) { last = null; dis(true); pv.innerHTML = ''; info.innerHTML = ''; warn.innerHTML = ''; warnw.innerHTML = ''; msg(ui.work, 'err', e.message); }
    };
    let dirty = false;
    const schedule = () => { dirty = true; clearTimeout(timer); timer = setTimeout(render, 30); };
    // exports must never use a stale preview: draw any pending change first
    const flush = () => { if (dirty) { clearTimeout(timer); render(); } };

    // ---------- events ----------
    $('#types', ui.work).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; type = b.dataset.t; drawForm(); render(); };
    $('#form', ui.work).addEventListener('input', (e) => { const k = e.target.dataset.f; if (!k) return; vals[type][k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; schedule(); });
    $('#presets', ui.work).onclick = (e) => { const b = e.target.closest('button'); if (!b) return; Object.assign(S, PRESETS[b.dataset.p]); curPreset = b.dataset.p; syncStyle(); render(); };
    const styleInput = (e) => {
      const k = e.target.dataset.s; if (!k) return;
      S[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.type === 'range' ? (k === 'logoSize' ? e.target.value / 100 : +e.target.value) : e.target.value;
      if (k === 'eyeSame' && !S.eyeSame) S.eyeColor = S.eyeColor || S.fg;
      curPreset = null; syncStyle(); schedule();
    };
    ui.work.addEventListener('input', styleInput); ui.panel.addEventListener('input', styleInput);
    ui.work.addEventListener('click', (e) => { const b = e.target.closest('[data-grp] button'); if (!b) return; S[b.parentElement.dataset.grp] = b.dataset.v; curPreset = null; syncStyle(); render(); });
    $('#ecc', ui.work).onchange = (e) => { O.ecc = e.target.value; render(); };
    $('#mode', ui.work).onchange = (e) => { O.mode = e.target.value; render(); };
    $('#px', ui.work).onchange = (e) => (O.png = +e.target.value);
    $('#logo', ui.work).onclick = async () => {
      const [f] = await pickFiles('image/png,image/jpeg,image/svg+xml,image/webp', false); if (!f) return;
      const r = new FileReader(); r.onload = () => { S.logo = r.result; syncStyle(); render(); }; r.readAsDataURL(f);
    };
    $('#nologo', ui.work).onclick = () => { S.logo = null; syncStyle(); render(); };
    const fname = () => 'qr-' + type;
    $('#dpng', ui.panel).onclick = async () => { flush(); if (last) download(await svgToPng(last.svg, last.w, last.h, +$('#px', ui.work).value), fname() + '.png'); };
    $('#dsvg', ui.panel).onclick = () => { flush(); if (last) download(new Blob([last.svg], { type: 'image/svg+xml' }), fname() + '.svg'); };
    $('#cp', ui.panel).onclick = async () => {
      flush();
      try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': svgToPng(last.svg, last.w, last.h, 1024) })]); msg(ui.work, 'okmsg', 'Đã sao chép ảnh QR vào bộ nhớ tạm.'); }
      catch { msg(ui.work, 'err', 'Trình duyệt không cho sao chép ảnh — hãy dùng nút Tải PNG.'); }
    };

    drawForm(); syncStyle(); render();
  },
};
