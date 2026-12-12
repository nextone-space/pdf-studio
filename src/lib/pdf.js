import { PDFDocument, degrees, rgb, StandardFonts } from 'pdf-lib-plus-encrypt';
import fontkit from '@pdf-lib/fontkit';
import latinUrl from '@fontsource/be-vietnam-pro/files/be-vietnam-pro-latin-700-normal.woff?url';
import viUrl from '@fontsource/be-vietnam-pro/files/be-vietnam-pro-vietnamese-700-normal.woff?url';
import latinExtUrl from '@fontsource/be-vietnam-pro/files/be-vietnam-pro-latin-ext-700-normal.woff?url';
export { PDFDocument, degrees, rgb, StandardFonts };

export const loadPdf = async (file, opts) => PDFDocument.load(await file.arrayBuffer(), { ignoreEncryption: false, ...opts });

export async function pageCount(file) {
  const d = await loadPdf(file, { updateMetadata: false });
  return d.getPageCount();
}

/** Copy 1-based pages from src doc into dst doc. */
export async function copyPages(dst, src, pages) {
  const copied = await dst.copyPages(src, pages.map((p) => p - 1));
  copied.forEach((p) => dst.addPage(p));
  return copied;
}

const fontCache = {};
async function fontBytes(url) { return (fontCache[url] ??= await (await fetch(url)).arrayBuffer()); }

/** Embed Be Vietnam Pro (latin, latin-ext, vietnamese) so Vietnamese text renders. */
export async function embedFonts(doc) {
  doc.registerFontkit(fontkit);
  const urls = [latinUrl, viUrl, latinExtUrl];
  const out = [];
  for (const u of urls) {
    const bytes = await fontBytes(u);
    const kit = fontkit.create(new Uint8Array(bytes));
    out.push({ kit, pdf: await doc.embedFont(bytes, { subset: true }) });
  }
  return out;
}

/** Split text into runs, each tied to the first font that has all its glyphs. */
export function textRuns(text, fonts, size) {
  const runs = [];
  for (const ch of [...text]) {
    const cp = ch.codePointAt(0);
    const f = fonts.find((x) => x.kit.hasGlyphForCodePoint(cp)) || fonts[0];
    const last = runs[runs.length - 1];
    if (last && last.f === f) last.t += ch; else runs.push({ f, t: ch });
  }
  for (const r of runs) r.w = r.f.pdf.widthOfTextAtSize(r.t, size);
  return runs;
}
