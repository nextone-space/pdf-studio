import { $, esc, svg, pickFiles, bindDrop, isPdf, fileChip, openPdfjs, fmtSize, msg } from './util.js';
import { store } from './store.js';

/** Standard two-column layout. Returns {work, panel}. */
export function shell(root, title, headRight = '') {
  root.innerHTML = `<section class="work"><div class="head"><div><div class="crumb"><a href="#/">Trang chủ</a> / ${esc(title)}</div><h1>${esc(title)}</h1></div><div class="row" id="hr">${headRight}</div></div><div class="stack" id="body" style="gap:18px"></div></section><aside class="panel" id="panel" hidden></aside>`;
  return { work: $('#body', root), panel: $('#panel', root), head: $('#hr', root), root };
}

/** Single-PDF flow: choose/drop a file (or take from home), open with pdf.js (asks password if needed), then call build. */
export function singlePdf(root, title, build, { needsPassword = false } = {}) {
  const ui = shell(root, title);
  const start = async (file) => {
    try {
      let pdf; let password;
      try { pdf = await openPdfjs(file); }
      catch (e) {
        if (e?.name === 'PasswordException' && !needsPassword) {
          password = prompt('Tệp này được bảo vệ bằng mật khẩu. Nhập mật khẩu để mở:');
          if (password == null) return;
          pdf = await openPdfjs(file, password);
        } else throw e;
      }
      ui.panel.hidden = false;
      ui.work.innerHTML = ''; ui.panel.innerHTML = ''; ui.head.innerHTML = '';
      const chip = document.createElement('div');
      chip.innerHTML = fileChip(file.name, `${pdf.numPages} trang · ${fmtSize(file.size)}`);
      $('[data-act=change]', chip).onclick = async () => { const [f] = await pickFiles('application/pdf', false); if (f) start(f); };
      ui.head.append(chip.firstElementChild);
      await build({ ...ui, file, pdf, password, restart: start });
    } catch (e) {
      ui.panel.hidden = true;
      chooser(ui, start);
      msg(ui.work, 'err', e?.name === 'PasswordException' ? 'Mật khẩu không đúng hoặc tệp được mã hoá.' : 'Không đọc được tệp PDF này: ' + (e?.message || e));
    }
  };
  const taken = store.take(isPdf)[0];
  if (taken) start(taken); else chooser(ui, start);
  return () => {};
}

export function chooser(ui, onFile, { accept = 'application/pdf', multiple = false, text = 'Kéo thả một tệp PDF vào đây' } = {}) {
  ui.work.innerHTML = `<div class="drop" id="dz"><div class="tico" style="width:64px;height:64px;border-radius:16px;background:var(--pri-l)">${svg('upload', { size: 30, color: '#2F5BEA' })}</div><div style="font-size:20px;font-weight:600">${text}</div><div class="hint">hoặc</div><button class="cta" id="pk" style="min-height:44px;padding:0 22px">Chọn tệp từ máy</button></div><div class="msgbox"></div>`;
  const handle = (fs) => { fs = fs.filter(accept.includes('image') ? () => true : isPdf); if (fs.length) onFile(multiple ? fs : fs[0]); };
  bindDrop($('#dz', ui.work), handle);
  $('#pk', ui.work).onclick = async () => handle(await pickFiles(accept, multiple));
}

/** HTML5 drag-reorder for children with data-i. Calls onMove(from,to). */
export function sortable(list, onMove) {
  let from = null;
  list.addEventListener('dragstart', (e) => { const el = e.target.closest('[data-i]'); if (!el) return; from = +el.dataset.i; el.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; });
  list.addEventListener('dragend', (e) => { e.target.closest?.('[data-i]')?.classList.remove('drag'); from = null; });
  list.addEventListener('dragover', (e) => { if (from != null) e.preventDefault(); });
  list.addEventListener('drop', (e) => { const el = e.target.closest('[data-i]'); if (!el || from == null) return; e.preventDefault(); const to = +el.dataset.i; if (to !== from) onMove(from, to); });
}
export const moveItem = (arr, from, to) => { const [x] = arr.splice(from, 1); arr.splice(to, 0, x); };
