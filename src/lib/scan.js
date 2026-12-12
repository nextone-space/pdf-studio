/**
 * Document-photo cleanup, pure canvas (no native deps):
 *  detectQuad  – find the sheet of paper (Otsu + largest component + extreme corners)
 *  warp        – perspective-correct the quad into a flat rectangle
 *  enhance     – remove colour cast / shadows (background normalisation), levels, contrast, sharpen, B&W
 */

export function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Copy of src scaled so its longest side is <= maxSide (never upscales). */
export function fitCanvas(src, maxSide) {
  const w = src.width, h = src.height, k = Math.min(1, maxSide / Math.max(w, h));
  const c = makeCanvas(w * k, h * k);
  const g = c.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function rotateCanvas(src, quarterTurns) {
  const q = ((quarterTurns % 4) + 4) % 4;
  if (!q) return src;
  const swap = q % 2 === 1;
  const c = makeCanvas(swap ? src.height : src.width, swap ? src.width : src.height);
  const g = c.getContext('2d');
  g.translate(c.width / 2, c.height / 2);
  g.rotate((q * Math.PI) / 2);
  g.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

const FULL = [[0, 0], [1, 0], [1, 1], [0, 1]];
export const fullQuad = () => FULL.map((p) => p.slice());

function otsu(hist, total) {
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sb = 0, wb = 0, best = 0, t = 127;
  for (let i = 0; i < 256; i++) {
    wb += hist[i];
    if (!wb) continue;
    const wf = total - wb;
    if (!wf) break;
    sb += i * hist[i];
    const d = sb / wb - (sum - sb) / wf;
    const v = wb * wf * d * d;
    if (v > best) { best = v; t = i; }
  }
  return t;
}

function boxBlurGray(src, w, h, r) {
  const tmp = new Float32Array(w * h), out = new Uint8Array(w * h), win = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let acc = 0;
    for (let x = -r; x <= r; x++) acc += src[y * w + Math.min(w - 1, Math.max(0, x))];
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = acc / win;
      acc += src[y * w + Math.min(w - 1, x + r + 1)] - src[y * w + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let y = -r; y <= r; y++) acc += tmp[Math.min(h - 1, Math.max(0, y)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = acc / win;
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return out;
}

/** Biggest connected blob of `mask`; returns {count, corners:[TL,TR,BR,BL] in px} or null. */
function biggestBlob(mask, w, h) {
  const seen = new Uint8Array(w * h), stack = new Int32Array(w * h);
  let best = null;
  for (let s = 0; s < w * h; s++) {
    if (!mask[s] || seen[s]) continue;
    let sp = 0, count = 0;
    let minS = Infinity, maxS = -Infinity, minD = Infinity, maxD = -Infinity;
    let tl, br, tr, bl;
    stack[sp++] = s; seen[s] = 1;
    while (sp) {
      const p = stack[--sp], x = p % w, y = (p / w) | 0;
      count++;
      const a = x + y, d = x - y;
      if (a < minS) { minS = a; tl = [x, y]; }
      if (a > maxS) { maxS = a; br = [x, y]; }
      if (d > maxD) { maxD = d; tr = [x, y]; }
      if (d < minD) { minD = d; bl = [x, y]; }
      if (x > 0 && mask[p - 1] && !seen[p - 1]) { seen[p - 1] = 1; stack[sp++] = p - 1; }
      if (x < w - 1 && mask[p + 1] && !seen[p + 1]) { seen[p + 1] = 1; stack[sp++] = p + 1; }
      if (y > 0 && mask[p - w] && !seen[p - w]) { seen[p - w] = 1; stack[sp++] = p - w; }
      if (y < h - 1 && mask[p + w] && !seen[p + w]) { seen[p + w] = 1; stack[sp++] = p + w; }
    }
    if (!best || count > best.count) best = { count, corners: [tl, tr, br, bl] };
  }
  return best;
}

const polyArea = (q) => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2;

/**
 * Every side of the candidate must be a real paper edge: clearly brighter (or darker) just inside than just outside.
 * Sides lying on the photo border are fine. This rejects "lit half of the page" style false detections.
 */
function edgesAreReal(c, g, w, h, bright) {
  const cx = c.reduce((s, p) => s + p[0], 0) / 4, cy = c.reduce((s, p) => s + p[1], 0) / 4;
  const off = Math.max(3, Math.min(w, h) * 0.03), m = 0.02;
  const at = (x, y) => g[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))];
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4];
    const onBorder = (a[0] < w * m && b[0] < w * m) || (a[0] > w * (1 - m) && b[0] > w * (1 - m)) || (a[1] < h * m && b[1] < h * m) || (a[1] > h * (1 - m) && b[1] > h * (1 - m));
    if (onBorder) continue;
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len, ny = dx / len;
    if (nx * (cx - a[0]) + ny * (cy - a[1]) < 0) { nx = -nx; ny = -ny; }
    let good = 0, n = 0, sum = 0;
    for (let k = 1; k < 24; k++) {
      const t = k / 24, x = a[0] + dx * t, y = a[1] + dy * t;
      if (x < off || y < off || x > w - off || y > h - off) continue; // outside side is off-photo
      const d = (at(x + nx * off, y + ny * off) - at(x - nx * off, y - ny * off)) * (bright ? 1 : -1);
      n++; sum += d; if (d > 14) good++;
    }
    if (n && (good / n < 0.6 || sum / n < 20)) return false;
  }
  return true;
}

/** Auto-detect the sheet. Returns normalised [TL,TR,BR,BL] (0..1) and whether a sheet was really found. */
export function detectQuad(canvas) {
  const sm = fitCanvas(canvas, 420), w = sm.width, h = sm.height;
  const px = sm.getContext('2d').getImageData(0, 0, w, h).data;
  let g = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000;
  g = boxBlurGray(g, w, h, 2);
  const hist = new Uint32Array(256);
  for (let i = 0; i < g.length; i++) hist[g[i]]++;
  const t = otsu(hist, g.length);
  let best = null;
  for (const bright of [true, false]) {
    const mask = new Uint8Array(w * h);
    for (let i = 0; i < mask.length; i++) mask[i] = bright ? g[i] > t : g[i] <= t;
    const b = biggestBlob(mask, w, h);
    if (!b) continue;
    const cover = b.count / (w * h), qa = polyArea(b.corners);
    if (cover < 0.12 || cover > 0.985 || qa < 1) continue;
    const score = b.count / qa; // how rectangular the blob is
    if (!edgesAreReal(b.corners, g, w, h, bright)) continue;
    if (!best || score > best.score) best = { score, corners: b.corners };
  }
  if (!best || best.score < 0.55) return { quad: fullQuad(), found: false };
  // pull corners 0.5% inward so the dark table edge is not included
  const q = best.corners.map(([x, y]) => [x / (w - 1), y / (h - 1)]);
  const cx = q.reduce((s, p) => s + p[0], 0) / 4, cy = q.reduce((s, p) => s + p[1], 0) / 4;
  return { quad: q.map(([x, y]) => [x + (cx - x) * 0.006, y + (cy - y) * 0.006]), found: true };
}

function solve(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) {
    let m = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[m][i])) m = r;
    [A[i], A[m]] = [A[m], A[i]]; [b[i], b[m]] = [b[m], b[i]];
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i];
      for (let c = i; c < n; c++) A[r][c] -= f * A[i][c];
      b[r] -= f * b[i];
    }
  }
  const x = new Array(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = b[i];
    for (let c = i + 1; c < n; c++) s -= A[i][c] * x[c];
    x[i] = s / A[i][i];
  }
  return x;
}

/** Perspective-correct `quad` (normalised) of src into an upright rectangle with longest side <= maxSide. */
export function warp(src, quad, maxSide) {
  const sw = src.width, sh = src.height;
  const P = quad.map(([x, y]) => [x * sw, y * sh]);
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let W = Math.max(d(P[0], P[1]), d(P[3], P[2])), H = Math.max(d(P[0], P[3]), d(P[1], P[2]));
  const k = Math.min(1, maxSide / Math.max(W, H));
  W = Math.max(2, Math.round(W * k)); H = Math.max(2, Math.round(H * k));
  const dst = [[0, 0], [W, 0], [W, H], [0, H]];
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [u, v] = dst[i], [x, y] = P[i];
    A.push([u, v, 1, 0, 0, 0, -u * x, -v * x]); b.push(x);
    A.push([0, 0, 0, u, v, 1, -u * y, -v * y]); b.push(y);
  }
  const [a, bb, c, dd, e, f, g, hh] = solve(A, b);
  const sdata = src.getContext('2d').getImageData(0, 0, sw, sh).data;
  const out = makeCanvas(W, H), og = out.getContext('2d'), img = og.createImageData(W, H), o = img.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const den = g * x + hh * y + 1;
      let sx = (a * x + bb * y + c) / den, sy = (dd * x + e * y + f) / den;
      sx = Math.min(sw - 1.001, Math.max(0, sx)); sy = Math.min(sh - 1.001, Math.max(0, sy));
      const x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, oi = (y * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        o[oi + ch] = (sdata[i00 + ch] * (1 - fx) + sdata[i10 + ch] * fx) * (1 - fy) + (sdata[i01 + ch] * (1 - fx) + sdata[i11 + ch] * fx) * fy;
      }
      o[oi + 3] = 255;
    }
  }
  og.putImageData(img, 0, 0);
  return out;
}

/** Estimate the paper colour at every pixel: remove thin dark strokes (max filter), then blur. Returns RGBA bytes at full size. */
function estimateBackground(cv) {
  const small = fitCanvas(cv, 180), w = small.width, h = small.height;
  const px = small.getContext('2d').getImageData(0, 0, w, h).data;
  const r = Math.max(3, Math.round(Math.max(w, h) / 20));
  const out = small.getContext('2d').createImageData(w, h);
  for (let ch = 0; ch < 3; ch++) {
    const a = new Uint8Array(w * h), tmp = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) a[i] = px[i * 4 + ch];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = -r; k <= r; k++) { const v = a[y * w + Math.min(w - 1, Math.max(0, x + k))]; if (v > m) m = v; } tmp[y * w + x] = m; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let m = 0; for (let k = -r; k <= r; k++) { const v = tmp[Math.min(h - 1, Math.max(0, y + k)) * w + x]; if (v > m) m = v; } a[y * w + x] = m; }
    let bl = boxBlurGray(a, w, h, r); bl = boxBlurGray(bl, w, h, Math.max(1, r >> 1));
    for (let i = 0; i < w * h; i++) out.data[i * 4 + ch] = bl[i];
  }
  for (let i = 0; i < w * h; i++) out.data[i * 4 + 3] = 255;
  small.getContext('2d').putImageData(out, 0, 0);
  const big = makeCanvas(cv.width, cv.height), g = big.getContext('2d');
  g.imageSmoothingQuality = 'high';
  g.drawImage(small, 0, 0, big.width, big.height);
  return g.getImageData(0, 0, big.width, big.height).data;
}


/** Remove long straight dark runs (ruled/grid lines, dark gutters) while keeping strokes that cross them. ink: Uint8Array(w*h) */
function removeRuledLines(d, w, h, ink) {
  const lenH = Math.max(30, Math.round(w * 0.12)), lenV = Math.max(30, Math.round(h * 0.12));
  const hl = new Uint8Array(w * h), vl = new Uint8Array(w * h);
  // A line may wobble by a pixel (page curl, lens) and have small breaks, so look at a 3-px thick band and tolerate 4-px gaps.
  const scan = (n, m, stepIn, stepOut, minLen, mark) => { // n lines, m pixels each
    const at = (a, k) => (a >= 0 && a < n && ink[a * stepOut + k * stepIn]) ? 1 : 0;
    for (let a = 0; a < n; a++) {
      let start = -1, last = -1, gap = 0;
      const flush = () => { if (start >= 0 && last - start + 1 >= minLen) for (let k = start; k <= last; k++) { const i = a * stepOut + k * stepIn; if (ink[i] || at(a - 1, k) || at(a + 1, k)) mark[i] = 1; } start = -1; };
      for (let k = 0; k < m; k++) {
        if (at(a, k) || at(a - 1, k) || at(a + 1, k)) { if (start < 0) start = k; last = k; gap = 0; }
        else if (start >= 0 && ++gap > 4) flush();
      }
      flush();
    }
  };
  scan(h, w, 1, w, lenH, hl); scan(w, h, w, 1, lenV, vl);
  const stroke = (i) => ink[i] && !hl[i] && !vl[i];
  const r = Math.max(5, Math.round(Math.max(w, h) / 220)), out = []; // look past the line band to find the stroke on both sides
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!hl[i] && !vl[i]) continue;
      let keep = false;
      if (hl[i] && y >= r && y < h - r && stroke(i - r * w) && stroke(i + r * w)) keep = true;
      if (vl[i] && x >= r && x < w - r && stroke(i - r) && stroke(i + r)) keep = true;
      if (!keep) out.push(i);
    }
  }
  for (const i of out) { d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255; }
}

function sharpen(d, w, h, amount) {
  if (amount <= 0) return;
  const src = new Uint8ClampedArray(d);
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) {
        const avg = (src[i + c] * 4 + src[i + c - 4] + src[i + c + 4] + src[i + c - w * 4] + src[i + c + w * 4]) / 8;
        d[i + c] = src[i + c] + amount * (src[i + c] - avg);
      }
    }
  }
}

/**
 * opts: { mode: 'color'|'gray'|'bw'|'none', clean 0..1, brightness -1..1, contrast -1..1, sharpen 0..1 }
 * Returns a new canvas.
 */
export function enhance(cv, opts) {
  const { mode = 'color', clean = 0.85, brightness = 0, contrast = 0, sharpen: sh = 0.3, faint = 0, lines = false } = opts;
  const w = cv.width, h = cv.height;
  const out = makeCanvas(w, h), g = out.getContext('2d');
  g.drawImage(cv, 0, 0);
  if (mode === 'none') return out;
  const img = g.getImageData(0, 0, w, h), d = img.data;

  if (clean > 0) {
    const bg = estimateBackground(cv);
    for (let i = 0; i < d.length; i += 4) {
      for (let c = 0; c < 3; c++) {
        const b = Math.max(bg[i + c], 48), v = Math.min(255, (d[i + c] / b) * 255);
        d[i + c] = d[i + c] + (v - d[i + c]) * clean;
      }
    }
  }

  // levels: black point from the darkest 0.5 % of luminance, white point 255 (paper is already normalised)
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[Math.min(255, (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000) | 0]++;
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= w * h * 0.005) { lo = v; break; } }
  acc = 0;
  for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= w * h * 0.35) { hi = v; break; } } // paper covers most of the page
  hi = Math.max(hi, lo + 60);
  const white = Math.max(lo + 40, Math.min(255, hi + 4) - faint * 95); // faint>0 whitens light strokes such as ruled lines
  const scale = 255 / Math.max(1, white - lo), f = 1 + contrast * 0.9, gamma = 1 + 0.35 * clean, add = brightness * 70;
  const lut = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) {
    let x = Math.min(1, Math.max(0, ((v - lo) * scale) / 255));
    x = Math.pow(x, gamma) * 255;
    lut[v] = (x - 128) * f + 128 + add;
  }
  for (let i = 0; i < d.length; i += 4) { d[i] = lut[d[i] | 0]; d[i + 1] = lut[d[i + 1] | 0]; d[i + 2] = lut[d[i + 2] | 0]; }

  sharpen(d, w, h, sh * 1.2);

  if (mode === 'color' && clean > 0) { // bleach leftover tint on light pixels, keep ink colour
    for (let i = 0; i < d.length; i += 4) {
      const L = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
      const t = Math.min(1, Math.max(0, (L - 185) / 50)), k = t * t * (3 - 2 * t) * clean;
      d[i] += (L - d[i]) * k; d[i + 1] += (L - d[i + 1]) * k; d[i + 2] += (L - d[i + 2]) * k;
    }
  }

  if (mode === 'gray' || mode === 'bw') {
    const h2 = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) {
      const L = Math.min(255, Math.max(0, (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000));
      d[i] = d[i + 1] = d[i + 2] = L; h2[L | 0]++;
    }
    if (mode === 'bw') {
      // Ink = clearly darker than its own neighbourhood's strongest stroke. Faint ruled lines next to real ink are dropped;
      // far from any ink a fixed floor decides, so blank ruled areas stay clean.
      g.putImageData(img, 0, 0);
      const sm = fitCanvas(out, 240), sw = sm.width, sh2 = sm.height;
      const sd = sm.getContext('2d').getImageData(0, 0, sw, sh2).data;
      let dk = new Uint8Array(sw * sh2);
      for (let i = 0; i < dk.length; i++) dk[i] = 255 - sd[i * 4];
      const R = 4, tmp = new Uint8Array(sw * sh2);
      for (let y = 0; y < sh2; y++) for (let x = 0; x < sw; x++) { let m = 0; for (let k = -R; k <= R; k++) { const v = dk[y * sw + Math.min(sw - 1, Math.max(0, x + k))]; if (v > m) m = v; } tmp[y * sw + x] = m; }
      for (let y = 0; y < sh2; y++) for (let x = 0; x < sw; x++) { let m = 0; for (let k = -R; k <= R; k++) { const v = tmp[Math.min(sh2 - 1, Math.max(0, y + k)) * sw + x]; if (v > m) m = v; } dk[y * sw + x] = m; }
      dk = boxBlurGray(dk, sw, sh2, 2);
      for (let i = 0; i < dk.length; i++) { sd[i * 4] = sd[i * 4 + 1] = sd[i * 4 + 2] = dk[i]; sd[i * 4 + 3] = 255; }
      sm.getContext('2d').putImageData(new ImageData(sd, sw, sh2), 0, 0);
      const lm = makeCanvas(w, h), lg = lm.getContext('2d'); lg.imageSmoothingQuality = 'high'; lg.drawImage(sm, 0, 0, w, h);
      const loc = lg.getImageData(0, 0, w, h).data;
      const floor = Math.max(30, 60 + faint * 60 - brightness * 40);
      for (let i = 0; i < d.length; i += 4) {
        const D = 255 - d[i], thr = Math.max(0.55 * loc[i], floor);
        const t = Math.min(1, Math.max(0, (D - thr * 0.85) / (thr * 0.3)));
        d[i] = d[i + 1] = d[i + 2] = 255 - t * t * (3 - 2 * t) * 255;
      }
    }
  }
  if (lines && mode !== 'none') {
    const ink = new Uint8Array(w * h), cut = mode === 'bw' ? 140 : 225;
    for (let i = 0; i < ink.length; i++) ink[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000 < cut;
    removeRuledLines(d, w, h, ink);
  }
  g.putImageData(img, 0, 0);
  return out;
}

/** Full pipeline used by preview (small maxSide) and export (large maxSide). */
export function process(src, quad, opts, maxSide) {
  return enhance(warp(src, quad, maxSide), opts);
}
