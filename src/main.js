import './style.css';
import { $, $$, esc, svg, pickFiles, bindDrop, isPdf, isImage, fmtSize } from './lib/util.js';
import { store } from './lib/store.js';
import { tools } from './tools/index.js';
import { inject, pageview } from '@vercel/analytics';

// Vercel Web Analytics: page views only (route names, never file names or contents).
// The app uses hash routes, so auto-tracking is off and each route change is reported by hand.
inject({ disableAutoTrack: true });

const app = document.getElementById('app');
const side = (cur) => `
<aside class="side" aria-label="Điều hướng">
  <div class="brand"><i>${svg('doc', { size: 20, color: '#fff' })}</i>PDF Studio</div>
  <a class="nav ${cur === 'home' ? 'on' : ''}" href="#/">${svg('home')}Trang chủ</a>
  ${tools.filter((t) => t.main).map((t) => `<a class="nav ${cur === t.id ? 'on' : ''}" href="#/${t.id}">${svg(t.icon)}${t.title}</a>`).join('')}
  <div class="sep"></div><span class="cap">CÔNG CỤ KHÁC</span>
  ${tools.filter((t) => !t.main && !t.group).map((t) => `<a class="nav sm ${cur === t.id ? 'on' : ''}" href="#/${t.id}">${t.title}</a>`).join('')}
  <div class="sep"></div><span class="cap">TIỆN ÍCH</span>
  ${tools.filter((t) => t.group === 'util').map((t) => `<a class="nav sm ${cur === t.id ? 'on' : ''}" href="#/${t.id}">${svg(t.icon, { size: 16 })}${t.title}</a>`).join('')}
</aside>`;

let cleanup = null;
function route() {
  cleanup?.(); cleanup = null;
  const id = location.hash.replace(/^#\/?/, '') || 'home';
  const tool = tools.find((t) => t.id === id);
  app.innerHTML = `<div class="shell">${side(tool ? id : 'home')}<main class="main" id="main" style="${tool ? '' : 'display:block'}"></main></div>`;
  const root = $('#main');
  if (!tool) { document.title = 'PDF Studio'; home(root); return; }
  document.title = `PDF Studio – ${tool.title}`;
  cleanup = tool.mount(root) || null;
  window.scrollTo(0, 0);
  $('.side .nav.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); // mobile: keep the active tab in view
  const r = '/' + (tool ? id : '');
  pageview({ route: r, path: r });
}
addEventListener('hashchange', route);

function home(root) {
  const pending = store.files;
  root.innerHTML = `
  <div class="homew" style="padding:32px 40px;display:flex;flex-direction:column;gap:28px;max-width:1200px">
    <header class="head">
      <div><h1 style="margin:0;font-size:28px">Bạn muốn làm gì với PDF hôm nay?</h1>
      <p style="margin:6px 0 0;font-size:15px;color:var(--mute)">Kéo thả tệp vào đây, rồi chọn công cụ. Mọi xử lý diễn ra ngay trên máy bạn.</p></div>
      <label class="fld" style="display:flex;align-items:center;gap:8px;min-width:260px;width:auto">${svg('search', { size: 16, color: '#5A6070' })}<span class="vh">Tìm công cụ</span>
      <input id="q" placeholder="Tìm công cụ…  (Ctrl K)" style="border:0;outline:0;font:inherit;flex:1;background:transparent"></label>
    </header>
    <section class="drop" id="drop">
      <div class="tico" style="width:64px;height:64px;border-radius:16px;background:var(--pri-l)">${svg('upload', { size: 30, color: '#2F5BEA' })}</div>
      <div style="font-size:20px;font-weight:600">Kéo thả PDF hoặc ảnh vào đây</div>
      <div class="hint" style="font-size:14px">Hỗ trợ PDF, JPG, PNG, WEBP · xử lý cục bộ, tệp không rời khỏi máy bạn</div>
      <div class="row" style="justify-content:center;margin-top:6px"><button class="cta" id="pick" style="min-height:44px;font-size:15px;padding:0 22px">Chọn tệp từ máy</button></div>
      <div id="pend" style="width:100%"></div>
    </section>
    <section class="stack" style="gap:14px"><h2 style="margin:0;font-size:17px">Công cụ PDF &amp; ảnh</h2><div class="tools" id="tools"></div></section>
    <section class="stack" style="gap:14px" id="usec"><h2 style="margin:0;font-size:17px">Tiện ích</h2><div class="tools" id="utils"></div></section>
  </div>`;
  const grid = $('#tools', root);
  const card = (t) => `<a class="tool" href="#/${t.id}"><div class="tico" style="background:${t.tint}">${svg(t.icon, { size: 20, color: t.color })}</div><b>${t.title}</b><span>${t.desc}</span></a>`;
  const draw = (q = '') => {
    const m = (t) => (t.title + t.desc).toLowerCase().includes(q.toLowerCase());
    const a = tools.filter((t) => !t.group && m(t)), b = tools.filter((t) => t.group === 'util' && m(t));
    grid.innerHTML = a.map(card).join('') || '<span class="hint">Không có công cụ phù hợp.</span>';
    $('#utils', root).innerHTML = b.map(card).join('') || '<span class="hint">Không có tiện ích phù hợp.</span>';
    $('#usec', root).hidden = !b.length && !!q;
  };
  draw();
  $('#q', root).addEventListener('input', (e) => draw(e.target.value));
  const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#q', root)?.focus(); } };
  addEventListener('keydown', onKey);
  const pend = $('#pend', root);
  const showPending = () => {
    if (!store.files.length) { pend.innerHTML = ''; return; }
    const pdfs = store.files.filter(isPdf), imgs = store.files.filter(isImage);
    const sug = [];
    if (imgs.length) sug.push(['scan', 'Làm sạch ảnh chụp'], ['images', 'Tạo PDF từ ảnh']);
    if (pdfs.length > 1) sug.push(['merge', 'Gộp PDF']);
    if (pdfs.length) sug.push(['split', 'Tách PDF'], ['compress', 'Nén PDF'], ['rotate', 'Xoay trang'], ['watermark', 'Đóng dấu'], ['protect', 'Đặt mật khẩu'], ['pdf2img', 'PDF sang ảnh']);
    pend.innerHTML = `<div class="stack" style="align-items:center;margin-top:8px"><div class="okmsg">Đã chọn ${store.files.length} tệp (${fmtSize(store.files.reduce((s, f) => s + f.size, 0))}). Chọn công cụ để xử lý:</div>
      <div class="row" style="justify-content:center">${sug.map(([id, l]) => `<a class="pill" style="display:inline-flex;align-items:center;color:var(--ink)" href="#/${id}">${l}</a>`).join('')}<button class="btn2" id="clr">Xoá lựa chọn</button></div></div>`;
    $('#clr', root).onclick = () => { store.files = []; showPending(); };
  };
  const add = (fs) => { store.files = fs.filter((f) => isPdf(f) || isImage(f)); showPending(); };
  bindDrop($('#drop', root), add);
  $('#pick', root).onclick = async () => add(await pickFiles('application/pdf,image/*'));
  showPending();
  cleanup = () => removeEventListener('keydown', onKey);
}
route();
