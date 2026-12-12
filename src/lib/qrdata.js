/** Payload builders (what goes INTO a QR) and parsers (what comes OUT of one). Pure functions, no DOM. */

export const BANKS = [
  ['970436', 'Vietcombank'], ['970407', 'Techcombank'], ['970422', 'MB Bank'], ['970416', 'ACB'], ['970418', 'BIDV'],
  ['970415', 'VietinBank'], ['970432', 'VPBank'], ['970423', 'TPBank'], ['970403', 'Sacombank'], ['970405', 'Agribank'],
  ['970437', 'HDBank'], ['970441', 'VIB'], ['970448', 'OCB'], ['970426', 'MSB'], ['970443', 'SHB'],
];

const wifiEsc = (s) => String(s).replace(/([\\;,:"])/g, '\\$1');
const vEsc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
const two = (n) => String(n).padStart(2, '0');
const icsDate = (local) => { const d = new Date(local); if (isNaN(d)) return ''; return `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}T${two(d.getUTCHours())}${two(d.getUTCMinutes())}${two(d.getUTCSeconds())}Z`; };

/** CRC-16/CCITT-FALSE as used by EMVCo / VietQR. */
export function crc16(str) {
  let crc = 0xffff;
  for (const b of new TextEncoder().encode(str)) {
    crc ^= b << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
const tlv = (tag, val) => tag + String(val.length).padStart(2, '0') + val;

export function vietQr({ bin, account, amount, message, dynamic }) {
  if (!/^\d{6}$/.test(bin || '')) throw new Error('Chọn ngân hàng');
  if (!/^[0-9A-Za-z]{4,19}$/.test(account || '')) throw new Error('Số tài khoản phải từ 4–19 ký tự chữ/số');
  const acc = tlv('00', bin) + tlv('01', account);
  const merchant = tlv('00', 'A000000727') + tlv('01', acc) + tlv('02', 'QRIBFTTA');
  let p = tlv('00', '01') + tlv('01', amount || dynamic ? '12' : '11') + tlv('38', merchant) + tlv('53', '704');
  if (amount) { if (!/^\d{1,13}$/.test(String(amount))) throw new Error('Số tiền chỉ gồm chữ số (VND)'); p += tlv('54', String(amount)); }
  p += tlv('58', 'VN');
  if (message) p += tlv('62', tlv('08', message.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').slice(0, 50)));
  p += '6304';
  return p + crc16(p);
}

export const PAYLOADS = {
  text: (v) => v.text || '',
  url: (v) => (/^[a-z][a-z0-9+.-]*:/i.test(v.url || '') ? v.url : v.url ? 'https://' + v.url : ''),
  wifi: (v) => (v.ssid ? `WIFI:T:${v.enc || 'WPA'};S:${wifiEsc(v.ssid)};${v.enc === 'nopass' ? '' : `P:${wifiEsc(v.pass || '')};`}${v.hidden ? 'H:true;' : ''};` : ''),
  vcard: (v) => (v.name || v.tel || v.email ? ['BEGIN:VCARD', 'VERSION:3.0', `N:${vEsc(v.name || '')};;;;`, `FN:${vEsc(v.name || '')}`, v.org && `ORG:${vEsc(v.org)}`, v.title && `TITLE:${vEsc(v.title)}`, v.tel && `TEL;TYPE=CELL:${v.tel}`, v.email && `EMAIL:${v.email}`, v.web && `URL:${v.web}`, v.addr && `ADR:;;${vEsc(v.addr)};;;;`, v.note && `NOTE:${vEsc(v.note)}`, 'END:VCARD'].filter(Boolean).join('\n') : ''),
  email: (v) => (v.to ? `mailto:${v.to}${v.subject || v.body ? '?' + [v.subject && 'subject=' + encodeURIComponent(v.subject), v.body && 'body=' + encodeURIComponent(v.body)].filter(Boolean).join('&') : ''}` : ''),
  sms: (v) => (v.tel ? `SMSTO:${v.tel}:${v.body || ''}` : ''),
  tel: (v) => (v.tel ? `tel:${v.tel}` : ''),
  geo: (v) => (v.lat && v.lng ? `geo:${v.lat},${v.lng}` : ''),
  whatsapp: (v) => (v.tel ? `https://wa.me/${v.tel.replace(/\D/g, '')}${v.text ? '?text=' + encodeURIComponent(v.text) : ''}` : ''),
  event: (v) => (v.title && v.start ? ['BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', `SUMMARY:${vEsc(v.title)}`, `DTSTART:${icsDate(v.start)}`, v.end && `DTEND:${icsDate(v.end)}`, v.where && `LOCATION:${vEsc(v.where)}`, v.desc && `DESCRIPTION:${vEsc(v.desc)}`, 'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\n') : ''),
  vietqr: (v) => (v.bin && v.account ? vietQr(v) : ''),
};

/* ---------------- parsing ---------------- */
function parseTlv(s) {
  const out = {};
  for (let i = 0; i + 4 <= s.length;) {
    const tag = s.slice(i, i + 2), len = +s.slice(i + 2, i + 4);
    if (!/^\d\d$/.test(tag) || isNaN(len) || i + 4 + len > s.length) break;
    out[tag] = s.slice(i + 4, i + 4 + len); i += 4 + len;
  }
  return out;
}
const unesc = (s) => s.replace(/\\([\\;,:"])/g, '$1');

/** Classify decoded text → {type, label, fields:[[k,v]], href?} */
export function classify(text) {
  const t = text.trim();
  let m;
  if (/^0002\d\d/.test(t) && /6304[0-9A-F]{4}$/i.test(t)) {
    const top = parseTlv(t), mer = parseTlv(top['38'] || ''), acc = parseTlv(mer['01'] || ''), add = parseTlv(top['62'] || '');
    const ok = crc16(t.slice(0, -4)) === t.slice(-4).toUpperCase();
    const bank = BANKS.find(([b]) => b === acc['00']);
    return { type: 'vietqr', label: 'VietQR / chuyển khoản', fields: [['Ngân hàng', bank ? `${bank[1]} (${acc['00']})` : acc['00'] || '—'], ['Số tài khoản', acc['01'] || '—'], ['Số tiền', top['54'] ? Number(top['54']).toLocaleString('vi-VN') + ' ₫' : 'Người chuyển tự nhập'], ['Nội dung', add['08'] || '—'], ['Mã kiểm tra CRC', ok ? 'Hợp lệ ✓' : 'SAI ✗']] };
  }
  if ((m = t.match(/^WIFI:(.*)$/i))) {
    const f = {}; (m[1].match(/(?:[^;\\]|\\.)+/g) || []).forEach((p) => { const i = p.indexOf(':'); if (i > 0) f[p.slice(0, i).toUpperCase()] = unesc(p.slice(i + 1)); });
    return { type: 'wifi', label: 'Wi‑Fi', fields: [['Tên mạng (SSID)', f.S || ''], ['Bảo mật', f.T || 'WPA'], ['Mật khẩu', f.P || '(không có)'], ['Mạng ẩn', f.H === 'true' ? 'Có' : 'Không']] };
  }
  if (/^BEGIN:VCARD/i.test(t)) {
    const g = (k) => (t.match(new RegExp(`^${k}[^:\\n]*:(.*)$`, 'im')) || [])[1]?.replace(/\\n/g, '\n').replace(/\\([,;])/g, '$1').trim();
    return { type: 'vcard', label: 'Danh bạ (vCard)', fields: [['Tên', g('FN') || (g('N') || '').replace(/;/g, ' ').trim()], ['Công ty', g('ORG')], ['Chức vụ', g('TITLE')], ['Điện thoại', g('TEL')], ['Email', g('EMAIL')], ['Website', g('URL')], ['Địa chỉ', (g('ADR') || '').replace(/;+/g, ', ').replace(/^, |, $/g, '')], ['Ghi chú', g('NOTE')]].filter((f) => f[1]) };
  }
  if (/^BEGIN:VCALENDAR/i.test(t)) {
    const g = (k) => (t.match(new RegExp(`^${k}[^:\\n]*:(.*)$`, 'im')) || [])[1];
    const d = (s) => (s ? s.replace(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)(Z?)$/, '$1-$2-$3 $4:$5:$6 $7').trim() : '');
    return { type: 'event', label: 'Sự kiện lịch', fields: [['Tiêu đề', g('SUMMARY')], ['Bắt đầu', d(g('DTSTART'))], ['Kết thúc', d(g('DTEND'))], ['Địa điểm', g('LOCATION')], ['Mô tả', g('DESCRIPTION')]].filter((f) => f[1]) };
  }
  if ((m = t.match(/^mailto:([^?]*)\??(.*)$/i))) { const q = new URLSearchParams(m[2]); return { type: 'email', label: 'Email', href: t, fields: [['Đến', decodeURIComponent(m[1])], ['Tiêu đề', q.get('subject') || ''], ['Nội dung', q.get('body') || '']].filter((f) => f[1]) }; }
  if ((m = t.match(/^(?:SMSTO|SMS|MMSTO):([^:?]*)[:?]?(?:body=)?(.*)$/i))) return { type: 'sms', label: 'Tin nhắn SMS', href: 'sms:' + m[1], fields: [['Số điện thoại', m[1]], ['Nội dung', m[2]]].filter((f) => f[1]) };
  if ((m = t.match(/^tel:(.+)$/i))) return { type: 'tel', label: 'Số điện thoại', href: t, fields: [['Số', m[1]]] };
  if ((m = t.match(/^geo:(-?[\d.]+),(-?[\d.]+)/i))) return { type: 'geo', label: 'Vị trí', href: `https://www.openstreetmap.org/?mlat=${m[1]}&mlon=${m[2]}#map=16/${m[1]}/${m[2]}`, fields: [['Vĩ độ', m[1]], ['Kinh độ', m[2]]] };
  if (/^https?:\/\/\S+$/i.test(t)) { let host = ''; try { host = new URL(t).hostname; } catch { /* keep */ } return { type: 'url', label: 'Liên kết web', href: t, fields: [['Tên miền', host], ['Địa chỉ', t]] }; }
  return { type: 'text', label: 'Văn bản', fields: [] };
}
