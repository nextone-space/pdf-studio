/** Time helpers built on Intl only (no libraries). */
export const ZONES = [['local', 'Múi giờ trình duyệt'], ['Asia/Ho_Chi_Minh', 'Việt Nam (UTC+7)'], ['UTC', 'UTC'], ['Asia/Bangkok', 'Bangkok'], ['Asia/Singapore', 'Singapore'], ['Asia/Shanghai', 'Trung Quốc'], ['Asia/Tokyo', 'Tokyo'], ['Asia/Seoul', 'Seoul'], ['Australia/Sydney', 'Sydney'], ['Europe/London', 'London'], ['Europe/Paris', 'Paris / Berlin'], ['America/New_York', 'New York'], ['America/Chicago', 'Chicago'], ['America/Los_Angeles', 'Los Angeles']];
export const zoneName = (z) => (z === 'local' ? Intl.DateTimeFormat().resolvedOptions().timeZone : z);
const two = (n, l = 2) => String(Math.abs(n)).padStart(l, '0');

function parts(date, tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: zoneName(tz), hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
  const o = {}; for (const p of f.formatToParts(date)) o[p.type] = p.value;
  return { y: +o.year, mo: +o.month, d: +o.day, h: +o.hour, mi: +o.minute, s: +o.second, wd: o.weekday };
}
/** Offset (minutes east of UTC) of zone at the instant `date`. */
export function offsetMin(date, tz) {
  const p = parts(date, tz);
  return Math.round((Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(date.getTime() / 1000) * 1000) / 60000);
}
export const offsetStr = (m) => `${m < 0 ? '-' : '+'}${two(Math.trunc(m / 60))}:${two(m % 60)}`;
/** "YYYY-MM-DD HH:mm:ss" in zone. */
export function fmt(date, tz, ms = true) {
  const p = parts(date, tz);
  return `${p.y}-${two(p.mo)}-${two(p.d)} ${two(p.h)}:${two(p.mi)}:${two(p.s)}${ms ? '.' + two(((date.getTime() % 1000) + 1000) % 1000, 3) : ''}`;
}
export function iso(date, tz) { const m = offsetMin(date, tz); return fmt(date, tz).replace(' ', 'T') + (zoneName(tz) === 'UTC' ? 'Z' : offsetStr(m)); }
export function rfc2822(date, tz) {
  const p = parts(date, tz), M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][p.mo - 1];
  return `${p.wd}, ${two(p.d)} ${M} ${p.y} ${two(p.h)}:${two(p.mi)}:${two(p.s)} ${offsetStr(offsetMin(date, tz)).replace(':', '')}`;
}
export function dayOfYear(date, tz) { const p = parts(date, tz); return Math.round((Date.UTC(p.y, p.mo - 1, p.d) - Date.UTC(p.y, 0, 1)) / 864e5) + 1; }
export function isoWeek(date, tz) {
  const p = parts(date, tz), t = new Date(Date.UTC(p.y, p.mo - 1, p.d)), dn = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - dn);
  return `${t.getUTCFullYear()}-W${two(Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7))}`;
}
export function relative(date, now = Date.now()) {
  const diff = (date.getTime() - now) / 1000, a = Math.abs(diff), rtf = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' });
  const U = [['year', 31536000], ['month', 2592000], ['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]];
  for (const [u, s] of U) if (a >= s || u === 'second') return rtf.format(Math.round(diff / s), u);
}
/** Wall-clock components in `tz` → epoch ms (handles DST by re-checking the offset). */
export function fromZone(y, mo, d, h, mi, s, tz) {
  const guess = Date.UTC(y, mo - 1, d, h, mi, s);
  let t = guess - offsetMin(new Date(guess), tz) * 60000;
  const o2 = offsetMin(new Date(t), tz);
  t = guess - o2 * 60000;
  return t;
}
/** Guess the unit from digit count: ≤11 s, ≤14 ms, ≤17 µs, else ns. Returns ms (float). */
export function toMs(raw, unit = 'auto') {
  const s = String(raw).trim(); if (!/^-?\d+(\.\d+)?$/.test(s)) throw new Error('Chỉ nhập số (có thể âm hoặc có phần thập phân)');
  const digits = s.replace(/^-/, '').split('.')[0].length;
  const u = unit === 'auto' ? (digits <= 11 ? 's' : digits <= 14 ? 'ms' : digits <= 17 ? 'us' : 'ns') : unit;
  const div = { s: 0.001, ms: 1, us: 1000, ns: 1e6 }[u];
  return { ms: Number(s) / div, unit: u };
}
