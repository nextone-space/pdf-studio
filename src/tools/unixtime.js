import { $, $$, esc, msg } from '../lib/util.js';
import { shell } from '../lib/ui.js';
import { ZONES, zoneName, fmt, iso, rfc2822, dayOfYear, isoWeek, relative, fromZone, toMs, offsetMin, offsetStr } from '../lib/timeutil.js';

const zoneOpts = (sel) => ZONES.map(([k, l]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${l}</option>`).join('');
const copyBtn = (v) => `<button class="btn2" data-copy="${esc(v)}" style="min-height:34px;padding:0 12px;font-size:13px">Chép</button>`;

export default {
  id: 'unixtime', group: 'util', title: 'Đổi Unix time', icon: 'clock', color: '#C2560C', tint: '#FFF1E6',
  desc: 'Timestamp ⇄ ngày giờ, tự nhận giây/mili/micro/nano, nhiều múi giờ, chuyển hàng loạt.',
  mount(root) {
    const ui = shell(root, 'Đổi Unix time');
    const S = { tz: 'Asia/Ho_Chi_Minh', unit: 'auto' };
    ui.work.innerHTML = `<div class="msgbox"></div>
      <div class="card" style="padding:20px;display:flex;flex-wrap:wrap;gap:24px;align-items:center;justify-content:space-between">
        <div><div class="small">Bây giờ (Unix, giây)</div><div id="now-s" style="font-size:34px;font-weight:700;font-variant-numeric:tabular-nums"></div><div class="small" id="now-ms"></div></div>
        <div class="row"><button class="btn2" data-copyid="now-s">Chép giây</button><button class="btn2" id="usenow">Dùng giá trị này</button></div>
        <div class="field" style="min-width:220px"><label class="lbl" for="tz">Múi giờ hiển thị</label><select class="fld" id="tz">${zoneOpts(S.tz)}</select></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:18px;align-items:start">
        <section class="card" style="padding:20px;display:flex;flex-direction:column;gap:14px"><h2 style="margin:0;font-size:17px">Timestamp → ngày giờ</h2>
          <div class="row" style="flex-wrap:nowrap"><input class="fld" id="ts" inputmode="decimal" placeholder="1700000000" aria-label="Unix timestamp" style="flex:1"><select class="fld" id="unit" aria-label="Đơn vị" style="width:130px"><option value="auto">Tự nhận</option><option value="s">Giây</option><option value="ms">Mili giây</option><option value="us">Micro giây</option><option value="ns">Nano giây</option></select></div>
          <div id="ts-out" class="stack" style="gap:0"></div></section>
        <section class="card" style="padding:20px;display:flex;flex-direction:column;gap:14px"><h2 style="margin:0;font-size:17px">Ngày giờ → timestamp</h2>
          <div class="field"><label class="lbl" for="dt">Ngày giờ (theo múi giờ đã chọn)</label><input class="fld" id="dt" type="datetime-local" step="1"></div>
          <div id="dt-out" class="stack" style="gap:0"></div></section>
      </div>
      <section class="card" style="padding:20px;display:flex;flex-direction:column;gap:12px"><h2 style="margin:0;font-size:17px">Chuyển hàng loạt</h2>
        <div class="hint">Mỗi dòng một timestamp (đơn vị tự nhận). Kết quả dùng múi giờ đã chọn.</div>
        <textarea class="fld" id="bulk" rows="4" style="padding:10px 12px;font:13px ui-monospace,monospace" placeholder="1700000000&#10;1700000000123&#10;1609459200"></textarea>
        <div id="bulk-out" style="overflow-x:auto"></div><div><button class="btn2" id="bulkcopy" hidden>Sao chép CSV</button></div></section>`;

    const row = (k, v, copy = true) => `<div class="row" style="justify-content:space-between;flex-wrap:nowrap;padding:9px 0;border-bottom:1px solid var(--line)"><div style="min-width:0"><div class="small">${k}</div><div style="font-size:14px;font-weight:500;overflow-wrap:anywhere;font-variant-numeric:tabular-nums">${esc(v)}</div></div>${copy ? copyBtn(v) : ''}</div>`;
    const describe = (ms) => {
      const d = new Date(ms); if (isNaN(d)) throw new Error('Giá trị nằm ngoài phạm vi ngày hợp lệ');
      const tz = S.tz;
      return [['Múi giờ đã chọn', `${fmt(d, tz)}  (UTC${offsetStr(offsetMin(d, tz))})`], ['UTC', fmt(d, 'UTC')], ['ISO 8601', iso(d, tz)], ['RFC 2822', rfc2822(d, tz)], ['Giờ máy bạn', `${fmt(d, 'local')}  (${zoneName('local')})`], ['So với hiện tại', relative(d), false], ['Thứ / ngày thứ / tuần ISO', `${new Intl.DateTimeFormat('vi', { weekday: 'long', timeZone: zoneName(tz) }).format(d)} · ngày ${dayOfYear(d, tz)} · ${isoWeek(d, tz)}`, false], ['Unix (giây · mili giây)', `${Math.floor(ms / 1000)} · ${Math.floor(ms)}`]];
    };
    const tsOut = $('#ts-out', ui.work);
    const doTs = () => {
      const v = $('#ts', ui.work).value.trim();
      if (!v) { tsOut.innerHTML = '<span class="hint">Nhập timestamp để xem kết quả.</span>'; return; }
      try {
        const { ms, unit } = toMs(v, $('#unit', ui.work).value);
        tsOut.innerHTML = `<div class="small" style="padding-bottom:6px">Đơn vị nhận diện: <b>${{ s: 'giây', ms: 'mili giây', us: 'micro giây', ns: 'nano giây' }[unit]}</b></div>` + describe(ms).map((r) => row(...r)).join('');
        msg(ui.work, '', '');
      } catch (e) { tsOut.innerHTML = `<div class="err">${esc(e.message)}</div>`; }
    };
    const dtOut = $('#dt-out', ui.work);
    const doDt = () => {
      const v = $('#dt', ui.work).value; if (!v) { dtOut.innerHTML = '<span class="hint">Chọn ngày giờ để xem timestamp.</span>'; return; }
      const m = v.match(/^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/); if (!m) return;
      const ms = fromZone(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0), S.tz), d = new Date(ms);
      dtOut.innerHTML = [['Unix (giây)', String(Math.floor(ms / 1000))], ['Unix (mili giây)', String(ms)], ['ISO 8601', iso(d, S.tz)], ['UTC', fmt(d, 'UTC')]].map((r) => row(...r)).join('');
    };
    const doBulk = () => {
      const lines = $('#bulk', ui.work).value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean), box = $('#bulk-out', ui.work);
      $('#bulkcopy', ui.work).hidden = !lines.length;
      if (!lines.length) { box.innerHTML = ''; return; }
      const csv = [['timestamp', 'iso_8601', 'utc']];
      box.innerHTML = `<table style="border-collapse:collapse;font-size:13px;width:100%"><thead><tr style="text-align:left;color:var(--mute)"><th style="padding:6px 10px 6px 0">Đầu vào</th><th>Đơn vị</th><th>Ngày giờ (${esc(zoneName(S.tz))})</th><th>UTC</th></tr></thead><tbody>${lines.map((l) => {
        try { const { ms, unit } = toMs(l, 'auto'), d = new Date(ms); if (isNaN(d)) throw new Error('ngoài phạm vi'); csv.push([l, iso(d, S.tz), fmt(d, 'UTC', false)]); return `<tr style="border-top:1px solid var(--line)"><td style="padding:6px 10px 6px 0;font-family:ui-monospace,monospace">${esc(l)}</td><td>${unit}</td><td>${fmt(d, S.tz)}</td><td>${fmt(d, 'UTC', false)}</td></tr>`; }
        catch (e) { csv.push([l, 'LỖI', '']); return `<tr style="border-top:1px solid var(--line)"><td style="padding:6px 10px 6px 0;font-family:ui-monospace,monospace">${esc(l)}</td><td colspan="3" style="color:var(--danger)">${esc(e.message)}</td></tr>`; }
      }).join('')}</tbody></table>`;
      $('#bulkcopy', ui.work).onclick = () => navigator.clipboard?.writeText(csv.map((r) => r.join(',')).join('\n'));
    };
    const all = () => { doTs(); doDt(); doBulk(); };
    const tick = () => { const n = Date.now(); $('#now-s', ui.work).textContent = Math.floor(n / 1000); $('#now-ms', ui.work).textContent = `${n} ms · ${fmt(new Date(n), S.tz, false)} (${zoneName(S.tz)})`; };
    tick(); const iv = setInterval(tick, 250);
    $('#tz', ui.work).onchange = (e) => { S.tz = e.target.value; all(); };
    for (const id of ['ts', 'unit']) $('#' + id, ui.work).addEventListener('input', doTs);
    $('#dt', ui.work).addEventListener('input', doDt); $('#bulk', ui.work).addEventListener('input', doBulk);
    $('#usenow', ui.work).onclick = () => { $('#ts', ui.work).value = Math.floor(Date.now() / 1000); doTs(); };
    ui.work.addEventListener('click', (e) => {
      const b = e.target.closest('[data-copy],[data-copyid]'); if (!b) return;
      const v = b.dataset.copy ?? $('#' + b.dataset.copyid, ui.work).textContent;
      navigator.clipboard?.writeText(v).then(() => { const t = b.textContent; b.textContent = 'Đã chép ✓'; setTimeout(() => (b.textContent = t), 900); });
    });
    // default: current time in both converters
    $('#ts', ui.work).value = Math.floor(Date.now() / 1000);
    const now = new Date(), p = fmt(now, S.tz, false).replace(' ', 'T'); $('#dt', ui.work).value = p;
    all();
    return () => clearInterval(iv);
  },
};
