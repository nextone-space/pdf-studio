import qrcode from 'qrcode-generator';

qrcode.stringToBytes = (s) => Array.from(new TextEncoder().encode(s)); // proper Unicode (Vietnamese) payloads

export const ECC = ['L', 'M', 'Q', 'H'];
export const ECC_PCT = { L: 7, M: 15, Q: 25, H: 30 };

/** Cheapest mode that can hold the text: numeric < alphanumeric < byte (this is what saves modules). */
export function detectMode(text) {
  if (/^\d+$/.test(text)) return 'Numeric';
  if (/^[0-9A-Z $%*+\-./:]+$/.test(text)) return 'Alphanumeric';
  return 'Byte';
}

/** Encode → {n, version, mode, ecc, isDark(r,c), bytes} ; throws a readable error when the text does not fit. */
export function encode(text, { ecc = 'M', mode = 'auto', version = 0 } = {}) {
  if (!text) throw new Error('Chưa có nội dung');
  const m = mode === 'auto' ? detectMode(text) : mode;
  const bytes = new TextEncoder().encode(text).length;
  if (m === 'Numeric' && !/^\d+$/.test(text)) throw new Error('Chế độ Số chỉ nhận chữ số 0–9');
  if (m === 'Alphanumeric' && !/^[0-9A-Z $%*+\-./:]+$/.test(text)) throw new Error('Chế độ Chữ‑số chỉ nhận 0–9, A–Z hoa và các ký tự  $%*+-./:');
  const qr = qrcode(version, ecc);
  qr.addData(text, m);
  try { qr.make(); } catch (e) { throw new Error(`Nội dung quá dài cho mã QR ở mức sửa lỗi ${ecc} (${bytes} byte). Hạ mức sửa lỗi hoặc rút gọn nội dung.`); }
  const n = qr.getModuleCount();
  return { n, version: (n - 17) / 4, mode: m, ecc, bytes, isDark: (r, c) => qr.isDark(r, c) };
}

/* ---------------- colour helpers ---------------- */
const lum = (hex) => { const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

/* ---------------- path helpers (module = 1 unit) ---------------- */
const f = (v) => +v.toFixed(3);
/** Rounded rect with per-corner radii [tl,tr,br,bl]. */
function rr(x, y, w, h, [tl, tr, br, bl]) {
  return `M${f(x + tl)} ${f(y)}H${f(x + w - tr)}${tr ? `A${tr} ${tr} 0 0 1 ${f(x + w)} ${f(y + tr)}` : ''}V${f(y + h - br)}${br ? `A${br} ${br} 0 0 1 ${f(x + w - br)} ${f(y + h)}` : ''}H${f(x + bl)}${bl ? `A${bl} ${bl} 0 0 1 ${f(x)} ${f(y + h - bl)}` : ''}V${f(y + tl)}${tl ? `A${tl} ${tl} 0 0 1 ${f(x + tl)} ${f(y)}` : ''}Z`;
}
const circle = (cx, cy, r) => `M${f(cx - r)} ${f(cy)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const diamond = (x, y, w) => `M${f(x + w / 2)} ${f(y)}L${f(x + w)} ${f(y + w / 2)}L${f(x + w / 2)} ${f(y + w)}L${f(x)} ${f(y + w / 2)}Z`;

function eyePath(shape, x, y, size) {
  const r = { square: 0, rounded: size * 0.28, circle: size / 2 }[shape];
  if (shape === 'leaf') return rr(x, y, size, size, [size / 2, 0, size / 2, 0]);
  if (shape === 'diamond') return diamond(x, y, size);
  return rr(x, y, size, size, [r, r, r, r]);
}

export const SHAPES = { square: 'Vuông', rounded: 'Bo góc', dots: 'Chấm tròn', diamond: 'Kim cương', liquid: 'Liền mạch', vbars: 'Thanh dọc', hbars: 'Thanh ngang' };
export const EYE_OUTER = { square: 'Vuông', rounded: 'Bo góc', circle: 'Tròn', leaf: 'Lá' };
export const EYE_INNER = { square: 'Vuông', rounded: 'Bo góc', circle: 'Tròn', diamond: 'Kim cương' };
export const FRAMES = { none: 'Không khung', bottom: 'Nhãn dưới', top: 'Nhãn trên', thick: 'Khung đậm' };

export const defaultStyle = () => ({
  shape: 'square', eyeOuter: 'square', eyeInner: 'square', fg: '#14161A', gradient: false, fg2: '#2F5BEA', angle: 45,
  bg: '#FFFFFF', transparent: false, eyeSame: true, eyeColor: '#14161A', margin: 4,
  logo: null, logoSize: 0.2, frame: 'none', label: 'Quét mã', frameColor: '#14161A', frameText: '#FFFFFF',
});

/** Centres of the alignment patterns for a QR version (ISO 18004 table, derived). */
export function alignmentCenters(version, n) {
  if (version < 2) return [];
  const cnt = Math.floor(version / 7) + 2, step = version === 32 ? 26 : Math.ceil((n - 13) / (cnt - 1) / 2) * 2;
  const pos = [6]; for (let k = cnt - 2; k >= 0; k--) pos.push(n - 7 - k * step);
  const last = pos[pos.length - 1], out = [];
  for (const r of pos) for (const c of pos) if (!((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6))) out.push([r, c]);
  return out;
}

/** Build the full SVG string for a model from encode(). Returns {svg, w, h} in viewBox units. */
export function buildSvg(model, st) {
  const { n } = model, m = st.margin, S = n + m * 2, gid = st.gid || 'g';
  const inEye = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  // logo knock-out box (in modules), centred
  let box = null;
  if (st.logo) { const L = Math.max(3, Math.round(n * st.logoSize)), s = Math.floor((n - L) / 2); box = [s - 1, s - 1, s + L + 1, s + L + 1, s, L]; }
  const inBox = (r, c) => box && c >= box[0] && c < box[2] && r >= box[1] && r < box[3];
  // Alignment patterns are always drawn as solid squares: decoders lock onto them to correct perspective, and
  // dotted/diamond versions of them make codes much harder to read (especially once a logo eats into the ECC budget).
  const aligns = alignmentCenters(model.version, n);
  const inAlign = (r, c) => aligns.some(([ar, ac]) => Math.abs(r - ar) <= 2 && Math.abs(c - ac) <= 2);
  const dark = (r, c) => r >= 0 && c >= 0 && r < n && c < n && model.isDark(r, c) && !inEye(r, c) && !inBox(r, c) && !inAlign(r, c);

  let d = '';
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!dark(r, c)) continue;
      const x = c + m, y = r + m;
      if (st.shape === 'square') d += `M${x} ${y}h1.02v1.02h-1.02Z`;
      else if (st.shape === 'rounded') d += rr(x + 0.06, y + 0.06, 0.88, 0.88, [0.28, 0.28, 0.28, 0.28]);
      else if (st.shape === 'dots') d += circle(x + 0.5, y + 0.5, 0.46);
      else if (st.shape === 'diamond') d += diamond(x + 0.02, y + 0.02, 0.96);
      else if (st.shape === 'liquid') { // round only the corners that have no neighbour on either side → blobs flow together
        const t = dark(r - 1, c), b = dark(r + 1, c), l = dark(r, c - 1), rt = dark(r, c + 1), R = 0.5;
        d += rr(x, y, 1.02, 1.02, [!t && !l ? R : 0, !t && !rt ? R : 0, !b && !rt ? R : 0, !b && !l ? R : 0]);
      }
    }
  }
  for (const [ar, ac] of aligns) for (let r = ar - 2; r <= ar + 2; r++) for (let c = ac - 2; c <= ac + 2; c++) {
    if (model.isDark(r, c) && !inBox(r, c)) d += `M${c + m} ${r + m}h1.02v1.02h-1.02Z`;
  }
  if (st.shape === 'vbars') {
    for (let c = 0; c < n; c++) for (let r = 0; r < n;) { if (!dark(r, c)) { r++; continue; } let e = r; while (dark(e + 1, c)) e++; d += rr(c + m + 0.1, r + m, 0.8, e - r + 1, [0.4, 0.4, 0.4, 0.4]); r = e + 1; }
  } else if (st.shape === 'hbars') {
    for (let r = 0; r < n; r++) for (let c = 0; c < n;) { if (!dark(r, c)) { c++; continue; } let e = c; while (dark(r, e + 1)) e++; d += rr(c + m, r + m + 0.1, e - c + 1, 0.8, [0.4, 0.4, 0.4, 0.4]); c = e + 1; }
  }

  // finder patterns: outer ring (even-odd) + inner block
  const eyes = [[0, 0], [n - 7, 0], [0, n - 7]];
  let eyeRing = '', eyeDot = '';
  for (const [c0, r0] of eyes) {
    const x = c0 + m, y = r0 + m;
    eyeRing += eyePath(st.eyeOuter, x, y, 7) + eyePath(st.eyeOuter === 'leaf' ? 'leaf' : st.eyeOuter, x + 1, y + 1, 5);
    eyeDot += eyePath(st.eyeInner, x + 2, y + 2, 3);
  }

  const fgFill = st.gradient ? `url(#${gid})` : st.fg, eyeFill = st.eyeSame ? fgFill : st.eyeColor;
  const rad = (st.angle * Math.PI) / 180, gx = Math.cos(rad), gy = Math.sin(rad);
  const defs = st.gradient ? `<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${f(S / 2 - (gx * S) / 2)}" y1="${f(S / 2 - (gy * S) / 2)}" x2="${f(S / 2 + (gx * S) / 2)}" y2="${f(S / 2 + (gy * S) / 2)}"><stop offset="0" stop-color="${st.fg}"/><stop offset="1" stop-color="${st.fg2}"/></linearGradient>` : '';
  const bgRect = (w, h, rx) => (st.transparent ? '' : `<rect width="${w}" height="${h}" rx="${rx}" fill="${st.bg}"/>`);

  let logo = '';
  if (box) {
    const [, , , , s, L] = box, x = s + m, y = s + m, pad = L * 0.08;
    logo = `${st.transparent ? '' : `<rect x="${f(x - pad)}" y="${f(y - pad)}" width="${f(L + pad * 2)}" height="${f(L + pad * 2)}" rx="${f(L * 0.18)}" fill="${st.bg}"/>`}<image href="${st.logo}" x="${x}" y="${y}" width="${L}" height="${L}" preserveAspectRatio="xMidYMid meet"/>`;
  }
  const code = `<path d="${d}" fill="${fgFill}"/><path d="${eyeRing}" fill="${eyeFill}" fill-rule="evenodd"/><path d="${eyeDot}" fill="${eyeFill}"/>${logo}`;
  const fs = f(S * 0.075), esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const text = (cx, cy, color) => `<text x="${f(cx)}" y="${f(cy)}" text-anchor="middle" dominant-baseline="central" font-family="'Be Vietnam Pro',system-ui,sans-serif" font-weight="700" font-size="${fs}" fill="${color}">${esc(st.label)}</text>`;

  let W = S, H = S, body;
  if (st.frame === 'none') body = `${bgRect(S, S, 0)}${code}`;
  else {
    const band = S * 0.2, pad = S * 0.05, fc = st.frameColor;
    if (st.frame === 'bottom' || st.frame === 'top') {
      const top = st.frame === 'top';
      W = S + pad * 2; H = S + pad * 2 + band;
      const qy = pad + (top ? band : 0), by = top ? pad : pad + S;
      body = `<rect width="${f(W)}" height="${f(H)}" rx="${f(S * 0.06)}" fill="${st.transparent ? 'none' : st.bg}" stroke="${fc}" stroke-width="${f(S * 0.02)}"/><g transform="translate(${f(pad)} ${f(qy)})">${code}</g><rect x="${f(pad + S * 0.08)}" y="${f(by + band * 0.14)}" width="${f(S - S * 0.16)}" height="${f(band * 0.72)}" rx="${f(band * 0.36)}" fill="${fc}"/>${text(W / 2, by + band * 0.5, st.frameText)}`;
    } else { // thick
      const fw = S * 0.09;
      W = S + fw * 2; H = S + fw * 2 + band;
      body = `<rect width="${f(W)}" height="${f(H)}" rx="${f(S * 0.09)}" fill="${fc}"/><rect x="${f(fw)}" y="${f(fw)}" width="${S}" height="${S}" rx="${f(S * 0.035)}" fill="${st.transparent ? '#ffffff' : st.bg}"/><g transform="translate(${f(fw)} ${f(fw)})">${code}</g>${text(W / 2, fw + S + (H - fw - S) / 2, st.frameText)}`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${f(W)} ${f(H)}" width="${f(W * 10)}" height="${f(H * 10)}" shape-rendering="geometricPrecision"><defs>${defs}</defs>${body}</svg>`;
  return { svg, w: W, h: H };
}

/** Rasterise an SVG string to a PNG blob with the given width in px. */
export async function svgToPng(svg, w, h, width) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image(); img.src = url; await img.decode();
    const cv = document.createElement('canvas'); cv.width = width; cv.height = Math.round((width * h) / w);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise((r) => cv.toBlob(r, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
