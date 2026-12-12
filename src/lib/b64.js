/** Base64 helpers that are safe for large inputs, URL-safe variants and sloppy pasted text. */
export function bytesToB64(bytes, { urlSafe = false, pad = true, wrap = 0 } = {}) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  let b = btoa(s);
  if (urlSafe) b = b.replace(/\+/g, '-').replace(/\//g, '_');
  if (!pad) b = b.replace(/=+$/, '');
  if (wrap) b = b.replace(new RegExp(`(.{${wrap}})`, 'g'), '$1\n').replace(/\n$/, '');
  return b;
}

/** Tolerant decoder: strips data-URI prefix, whitespace, accepts URL-safe alphabet and missing padding. Throws with a position on bad input. */
export function b64ToBytes(input) {
  let s = input.trim(), mime = null;
  const m = s.match(/^data:([^;,]*)(?:;[^,]*)*;base64,/i);
  if (m) { mime = m[1] || null; s = s.slice(m[0].length); }
  s = s.replace(/\s+/g, '');
  const bad = s.search(/[^A-Za-z0-9+/_\-=]/);
  if (bad >= 0) throw new Error(`Ký tự không hợp lệ "${s[bad]}" ở vị trí ${bad + 1}`);
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  const eq = s.indexOf('=');
  if (eq >= 0 && /[^=]/.test(s.slice(eq))) throw new Error('Dấu "=" chỉ được đứng ở cuối chuỗi');
  s = s.replace(/=+$/, '');
  if (s.length % 4 === 1) throw new Error('Độ dài chuỗi Base64 không hợp lệ (thiếu hoặc thừa ký tự)');
  s += '==='.slice((s.length + 3) % 4);
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return { bytes: out, mime };
}

export function sniffMime(b) {
  const h = (...a) => a.every((v, i) => b[i] === v);
  if (h(0x89, 0x50, 0x4e, 0x47)) return ['image/png', 'png'];
  if (h(0xff, 0xd8, 0xff)) return ['image/jpeg', 'jpg'];
  if (h(0x47, 0x49, 0x46, 0x38)) return ['image/gif', 'gif'];
  if (h(0x25, 0x50, 0x44, 0x46)) return ['application/pdf', 'pdf'];
  if (h(0x50, 0x4b, 0x03, 0x04)) return ['application/zip', 'zip'];
  if (h(0x52, 0x49, 0x46, 0x46) && b[8] === 0x57 && b[9] === 0x45) return ['image/webp', 'webp'];
  if (h(0x49, 0x44, 0x33) || h(0xff, 0xfb)) return ['audio/mpeg', 'mp3'];
  return null;
}
export const utf8 = (bytes) => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return null; } };
export const hexDump = (b, n = 96) => [...b.subarray(0, n)].map((x) => x.toString(16).padStart(2, '0')).join(' ') + (b.length > n ? ' …' : '');
