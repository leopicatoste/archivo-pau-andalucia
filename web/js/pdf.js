// Envoltorio de pdf.js: carga perezosa, caché de documentos, render de páginas
// completas y de recortes (ejercicios).

let lib;
async function pdfjs() {
  if (!lib) {
    lib = await import('../vendor/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
  }
  return lib;
}

const docs = new Map();
export async function openPdf(url) {
  if (!docs.has(url)) {
    const p = pdfjs().then((L) => L.getDocument({
      url,
      cMapUrl: new URL('../vendor/cmaps/', import.meta.url).href,
      cMapPacked: true,
      standardFontDataUrl: new URL('../vendor/standard_fonts/', import.meta.url).href,
    }).promise);
    docs.set(url, p);
    p.catch(() => docs.delete(url));
    // Limita la caché a 12 documentos
    if (docs.size > 12) {
      const [k, v] = docs.entries().next().value;
      docs.delete(k); v.then((d) => d.destroy()).catch(() => {});
    }
  }
  return docs.get(url);
}

const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

// Renderiza la página `n` (1-based) en un canvas con escala CSS `scale`.
// Tope de píxeles por canvas: con zoom alto, los móviles dejan en blanco los canvas enormes (iOS ≈ 16 Mpx).
const MAX_PX = 12e6;
export async function renderPage(doc, n, scale, canvas) {
  const page = await doc.getPage(n);
  const css = page.getViewport({ scale });
  const ratio = Math.min(dpr(), Math.sqrt(MAX_PX / (css.width * css.height)));
  const vp = page.getViewport({ scale: scale * ratio });
  canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
  canvas.style.width = Math.floor(css.width) + 'px';
  canvas.style.height = Math.floor(css.height) + 'px';
  const task = page.render({ canvasContext: canvas.getContext('2d'), viewport: vp });
  await task.promise;
  return canvas;
}

export async function pageSize(doc, n) {
  const page = await doc.getPage(n);
  const vp = page.getViewport({ scale: 1 });
  return { w: vp.width, h: vp.height };
}

// Renderiza un ejercicio formado por varios segmentos {p, r:[x0,y0,x1,y1]} (pt, origen arriba-izquierda)
// en un único canvas apilado verticalmente. `pxPerPt` controla la resolución.
export async function renderSegments(doc, segs, pxPerPt = 2.2) {
  const parts = [];
  for (const s of segs) {
    const page = await doc.getPage(s.p);
    const vp = page.getViewport({ scale: pxPerPt });
    const full = document.createElement('canvas');
    full.width = Math.floor(vp.width); full.height = Math.floor(vp.height);
    await page.render({ canvasContext: full.getContext('2d'), viewport: vp }).promise;
    const [x0, y0, x1, y1] = s.r;
    const sx = Math.max(0, Math.floor(x0 * pxPerPt)), sy = Math.max(0, Math.floor(y0 * pxPerPt));
    const sw = Math.min(full.width - sx, Math.ceil((x1 - x0) * pxPerPt));
    const sh = Math.min(full.height - sy, Math.ceil((y1 - y0) * pxPerPt));
    parts.push({ full, sx, sy, sw, sh });
  }
  const W = Math.max(...parts.map((p) => p.sw));
  const gap = Math.round(6 * pxPerPt);
  const H = parts.reduce((a, p) => a + p.sh, 0) + gap * (parts.length - 1);
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const ctx = out.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
  let y = 0;
  for (const p of parts) { ctx.drawImage(p.full, p.sx, p.sy, p.sw, p.sh, 0, y, p.sw, p.sh); y += p.sh + gap; }
  return out;
}

let pdfLibP;
export function pdfLib() {
  if (!pdfLibP) {
    pdfLibP = new Promise((res, rej) => {
      if (window.PDFLib) return res(window.PDFLib);
      const s = document.createElement('script');
      s.src = new URL('../vendor/pdf-lib.min.js', import.meta.url).href;
      s.onload = () => res(window.PDFLib); s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  return pdfLibP;
}
