import jsQR from 'jsqr';
import { $, $$, esc, msg, pickFiles, bindDrop, isImage, svg } from '../lib/util.js';
import { shell } from '../lib/ui.js';
import { classify } from '../lib/qrdata.js';
import { store } from '../lib/store.js';

/** Try to find QR codes in a canvas: whole image at 3 scales, then overlapping 2×2 and 3×3 tiles (finds several codes). */
export async function scanCanvas(src) {
  const found = new Map();
  const W = src.width, H = src.height;
  // working copy: every code we find is painted over so the next pass can see the remaining ones
  const work = document.createElement('canvas'); work.width = W; work.height = H;
  const wg = work.getContext('2d', { willReadFrequently: true }); wg.drawImage(src, 0, 0);
  const run = (sx, sy, sw, sh, maxSide) => {
    const k = Math.min(1, maxSide / Math.max(sw, sh)), w = Math.max(1, Math.round(sw * k)), h = Math.max(1, Math.round(sh * k));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high';
    g.drawImage(work, sx, sy, sw, sh, 0, 0, w, h);
    const res = jsQR(g.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'attemptBoth' });
    if (!res || !res.data) return null;
    const l = res.location;
    return { data: res.data, pts: [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner].map((p) => [p.x / k + sx, p.y / k + sy]) };
  };
  const take = (r) => {
    if (!found.has(r.data)) found.set(r.data, r);
    const cx = r.pts.reduce((s, p) => s + p[0], 0) / 4, cy = r.pts.reduce((s, p) => s + p[1], 0) / 4;
    wg.fillStyle = '#808080'; wg.beginPath();
    r.pts.forEach(([x, y], i) => { const px = cx + (x - cx) * 1.25, py = cy + (y - cy) * 1.25; i ? wg.lineTo(px, py) : wg.moveTo(px, py); });
    wg.closePath(); wg.fill();
  };
  for (let i = 0; i < 12; i++) { // peel codes off one by one
    let r = null;
    for (const side of [1600, 900, 450]) { r = run(0, 0, W, H, side); if (r) break; }
    if (!r) break;
    take(r);
  }
  // small codes in a big picture: overlapping tiles. Row/column strips first (a code is usually cut by square tiles).
  for (const [cols, rows] of [[2, 1], [1, 2], [3, 1], [1, 3], [2, 2], [3, 2], [2, 3], [3, 3], [4, 4]]) {
    const tw = W / cols, th = H / rows, ow = cols > 1 ? tw * 0.25 : 0, oh = rows > 1 ? th * 0.25 : 0;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
      const x = Math.max(0, j * tw - ow), y = Math.max(0, i * th - oh);
      const r = run(x, y, Math.min(W - x, tw + ow * 2), Math.min(H - y, th + oh * 2), 900);
      if (r) take(r);
      await new Promise((rs) => setTimeout(rs, 0));
    }
  }
  if ('BarcodeDetector' in window) { // browser-native decoder as a second opinion
    try { const det = new window.BarcodeDetector({ formats: ['qr_code'] }); for (const b of await det.detect(src)) if (b.rawValue && !found.has(b.rawValue)) found.set(b.rawValue, { data: b.rawValue, pts: b.cornerPoints.map((p) => [p.x, p.y]) }); } catch { /* unsupported */ }
  }
  return [...found.values()];
}

export default {
  id: 'qrread', group: 'util', title: 'Đọc mã QR', icon: 'qrscan', color: '#1E7A4C', tint: '#E7F6EE',
  desc: 'Tải ảnh, dán ảnh hoặc dùng camera để đọc mã QR — hiển thị nội dung đã phân loại.',
  mount(root) {
    const ui = shell(root, 'Đọc mã QR', '<button class="btn2" id="cam">Dùng camera</button><button class="btn-dark" id="pick">Chọn ảnh</button>');
    ui.panel.hidden = false;
    ui.work.innerHTML = `<div class="msgbox"></div><div class="drop" id="dz" style="padding:28px 20px"><div style="font-size:18px;font-weight:600">Kéo thả ảnh có mã QR vào đây</div><div class="hint">hoặc dán ảnh từ clipboard (Ctrl/⌘ + V). Ảnh chụp màn hình cũng được.</div></div>
      <div id="vwrap" hidden class="stack"><video id="vid" playsinline muted style="width:100%;max-width:520px;border-radius:12px;background:#000"></video><div class="row"><button class="btn2" id="stopcam">Tắt camera</button></div></div>
      <div id="stage" hidden style="background:#E9ECF2;border-radius:12px;padding:14px;line-height:0;text-align:center"><canvas id="cv" style="max-width:100%;max-height:60vh;border-radius:6px"></canvas></div>`;
    ui.panel.innerHTML = `<h2>Kết quả</h2><div class="stack" id="out"><span class="hint">Chưa có ảnh. Mọi xử lý diễn ra trên máy bạn.</span></div>`;
    const cv = $('#cv', ui.work), stage = $('#stage', ui.work), out = $('#out', ui.panel);

    const show = (results) => {
      if (!results.length) { out.innerHTML = '<div class="err">Không tìm thấy mã QR. Hãy thử ảnh rõ hơn, đủ sáng, và mã không bị cắt mất góc.</div>'; return; }
      out.innerHTML = results.map((r, i) => {
        const c = classify(r.data);
        return `<div class="card" style="padding:14px;display:flex;flex-direction:column;gap:10px"><div class="row" style="justify-content:space-between"><b>#${i + 1} · ${c.label}</b><span class="small">${r.data.length} ký tự</span></div>
          ${c.fields.length ? `<dl style="margin:0;display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:13px">${c.fields.map(([k, v]) => `<dt style="color:var(--mute)">${esc(k)}</dt><dd style="margin:0;overflow-wrap:anywhere">${esc(v)}</dd>`).join('')}</dl>` : ''}
          <textarea class="fld" readonly rows="3" style="padding:8px 10px;font:12px ui-monospace,monospace;min-height:64px">${esc(r.data)}</textarea>
          <div class="row"><button class="btn2" data-copy="${i}" style="min-height:38px">Sao chép</button>${c.href ? `<a class="btn2" style="min-height:38px;display:inline-flex;align-items:center" href="${esc(c.href)}" target="_blank" rel="noopener noreferrer">Mở</a>` : ''}</div></div>`;
      }).join('');
      out.onclick = (e) => { const b = e.target.closest('[data-copy]'); if (b) navigator.clipboard?.writeText(results[+b.dataset.copy].data).then(() => { b.textContent = 'Đã chép ✓'; }); };
    };
    const draw = (results) => {
      const g = cv.getContext('2d'); g.lineWidth = Math.max(3, cv.width / 220); g.font = `700 ${Math.max(16, cv.width / 30)}px sans-serif`;
      results.forEach((r, i) => {
        g.strokeStyle = '#2F5BEA'; g.fillStyle = 'rgba(47,91,234,.18)'; g.beginPath(); r.pts.forEach(([x, y], k) => (k ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = '#2F5BEA'; g.fillText('#' + (i + 1), r.pts[0][0], Math.max(20, r.pts[0][1] - 8));
      });
    };
    const analyse = async (source) => {
      cv.width = source.width; cv.height = source.height; cv.getContext('2d').drawImage(source, 0, 0);
      stage.hidden = false; out.innerHTML = '<span class="hint">Đang quét…</span>';
      const base = document.createElement('canvas'); base.width = source.width; base.height = source.height; base.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0);
      const res = await scanCanvas(base);
      draw(res); show(res); return res;
    };
    const loadFile = async (file) => {
      if (!file || !isImage(file)) return msg(ui.work, 'err', 'Hãy chọn một tệp ảnh.');
      msg(ui.work, '', ''); stopCam();
      try { const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); await analyse(bmp); }
      catch { msg(ui.work, 'err', 'Không đọc được ảnh này.'); }
    };
    $('#pick', ui.head).onclick = async () => loadFile((await pickFiles('image/*', false))[0]);
    bindDrop($('#dz', ui.work), (fs) => loadFile(fs[0])); bindDrop(stage, (fs) => loadFile(fs[0]));
    const onPaste = (e) => { const f = [...(e.clipboardData?.files || [])].find(isImage); if (f) { e.preventDefault(); loadFile(f); } };
    addEventListener('paste', onPaste);

    // ---------- camera ----------
    let stream = null, raf = 0;
    function stopCam() { cancelAnimationFrame(raf); stream?.getTracks().forEach((t) => t.stop()); stream = null; $('#vwrap', ui.work).hidden = true; }
    $('#stopcam', ui.work).onclick = stopCam;
    $('#cam', ui.head).onclick = async () => {
      if (!navigator.mediaDevices?.getUserMedia) return msg(ui.work, 'err', 'Trình duyệt này không hỗ trợ camera (cần HTTPS hoặc localhost).');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const v = $('#vid', ui.work); v.srcObject = stream; await v.play(); $('#vwrap', ui.work).hidden = false; msg(ui.work, '', '');
        const tmp = document.createElement('canvas'), g = tmp.getContext('2d', { willReadFrequently: true });
        const tick = () => {
          if (!stream) return;
          if (v.videoWidth) {
            tmp.width = v.videoWidth; tmp.height = v.videoHeight; g.drawImage(v, 0, 0);
            const r = jsQR(g.getImageData(0, 0, tmp.width, tmp.height).data, tmp.width, tmp.height, { inversionAttempts: 'dontInvert' });
            if (r?.data) { const l = r.location; const res = [{ data: r.data, pts: [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner].map((p) => [p.x, p.y]) }]; cv.width = tmp.width; cv.height = tmp.height; cv.getContext('2d').drawImage(tmp, 0, 0); stage.hidden = false; draw(res); show(res); stopCam(); return; }
          }
          raf = requestAnimationFrame(tick);
        };
        tick();
      } catch (e) { msg(ui.work, 'err', 'Không mở được camera: ' + (e?.message || e)); }
    };

    const t = store.take(isImage)[0]; if (t) loadFile(t);
    return () => { removeEventListener('paste', onPaste); stopCam(); };
  },
};
