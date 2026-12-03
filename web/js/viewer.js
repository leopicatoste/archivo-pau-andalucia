// Visor de documentos a pantalla completa: PDF con zoom, vista dividida
// examen/solución, notas, marcado como hecho y cronómetro de examen.
//
// Zoom: botones, teclado (+ − 0), Ctrl+rueda o pellizco en el trackpad, pellizco y doble toque
// en pantallas táctiles. Cada panel (examen / solución) tiene su propio zoom y lo conserva al
// marcar hecho, favorito, abrir notas, etc.: esas acciones sólo repintan las barras.
// En móvil la barra superior queda en una fila y los controles pasan a una barra inferior;
// en pantallas estrechas la vista dividida se convierte en pestañas Examen / Solución.
// Deslizar en horizontal (con la página ajustada al ancho) pasa de pestaña Examen / Solución o,
// si no hay pestañas, al documento anterior / siguiente.
import { esc, icon, fmtSize, fmtTime, download, toast, $ } from './util.js?v=20261202c';
import { db, doc as getDoc, subj, KIND, docTitle } from './data.js?v=20261202c';
import { store } from './store.js?v=20261202c';
import { openPdf, renderPage } from './pdf.js?v=20261202c';
import { onSwipe } from './gestures.js?v=20261202c';

const root = () => document.getElementById('viewer');
let current = null; // { id, page, split, tab, side, timer, active }
let onCloseCb = null;
let renderToken = 0;
let panes = {}; // 'main' | 'pair' -> estado del panel PDF (ver setupPdf)

const MIN_SCALE = 0.3, MAX_SCALE = 4;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const narrow = () => matchMedia('(max-width: 900px)').matches;

export function isOpen() { return !!current; }

export function openViewer(id, opts = {}) {
  const d = getDoc(id);
  if (!d) { toast('Documento no encontrado'); return; }
  const split = opts.split ?? current?.split ?? false;
  current = {
    id, page: opts.page || 1,
    split: !!(split && d.pr),
    tab: split && d.pr ? (current?.tab || 'main') : 'main', // al pasar de examen se queda en la misma pestaña
    side: current?.side ?? false,
    timer: current?.timer || null,
    active: 'main',
  };
  onCloseCb = opts.onClose || onCloseCb;
  store.addRecent(id);
  document.body.style.overflow = 'hidden';
  render();
}

export function closeViewer() {
  if (!current) return;
  stopTimer();
  disposePanes();
  current = null;
  renderToken++;
  root().hidden = true; root().innerHTML = '';
  document.body.style.overflow = '';
  const cb = onCloseCb; onCloseCb = null;
  cb && cb();
}

function disposePanes() {
  for (const st of Object.values(panes)) { st.io?.disconnect(); st.ro?.disconnect(); }
  panes = {};
}

function siblings(d) {
  // Documentos navegables: mismos asignatura y tipo, orden cronológico inverso
  return (db.docsBySubject.get(d.s) || []).filter((x) => x.k === d.k)
    .sort((a, b) => b.y - a.y || a.co - b.co || a.t.localeCompare(b.t));
}

function ctx() {
  const d = getDoc(current.id);
  const pair = d.pr ? getDoc(d.pr) : null;
  const sib = siblings(d);
  const idx = sib.findIndex((x) => x.id === d.id);
  return { d, pair, prev: sib[idx + 1], next: sib[idx - 1] }; // prev = más antiguo
}

const pairLabel = (d) => (d.k === 'ex' ? 'Solución' : 'Examen');

// ---------- Barras (se repintan solas, sin tocar los PDFs) ----------
function zoomText() {
  const st = activePane();
  if (!st) return 'Ajustar';
  return st.zoom === 'fit' ? 'Ajustar' : Math.round(st.scale * 100) + '%';
}

function timerHtml() {
  return current.timer ? `<span class="timer-val">${fmtTime(timerRemaining())}</span>` : '';
}

function barHtml({ d, pair, prev, next }) {
  const s = subj(d.s);
  const done = store.isDone(d.id), fav = store.isFav(d.id);
  const isPdf = d.x === 'pdf' && !d.zip;
  return `
    <button class="btn btn--ghost btn--sm vb-close" data-act="close" title="Cerrar (Esc)" aria-label="Cerrar">${icon('close')}</button>
    <div class="viewer__title">
      <b><span class="vt-subj">${esc(s?.name)} · </span>${d.y} · ${esc(d.cl)}</b>
      <span><span class="vt-subj-sm">${esc(s?.name)} · </span>${esc(KIND[d.k]?.label || '')} · ${esc(d.t)}${d.pg ? ` · ${d.pg} pág.` : ''} · ${fmtSize(d.sz)}</span>
    </div>
    <div class="vtools">
      <button class="btn btn--sm btn--ghost v-desk" data-act="prev" ${prev ? '' : 'disabled'} title="Anterior (más antiguo, ←)" aria-label="Anterior">${icon('arrowL')}</button>
      <button class="btn btn--sm btn--ghost v-desk" data-act="next" ${next ? '' : 'disabled'} title="Siguiente (más reciente, →)" aria-label="Siguiente">${icon('arrowR')}</button>
      <span class="vsep v-desk"></span>
      ${isPdf ? `
      <button class="btn btn--sm btn--ghost v-desk" data-act="zoomout" title="Alejar (−)" aria-label="Alejar">${icon('zoomOut')}</button>
      <button class="zoom-val v-desk" data-act="fit" title="Ajustar al ancho (0)">${zoomText()}</button>
      <button class="btn btn--sm btn--ghost v-desk" data-act="zoomin" title="Acercar (+)" aria-label="Acercar">${icon('zoomIn')}</button>
      <span class="vsep v-desk"></span>` : ''}
      ${pair ? `<button class="btn btn--sm v-desk ${current.split ? 'is-on' : ''}" data-act="split" title="Ver ${pairLabel(d).toLowerCase()} al lado (S)">${icon('split')}<span class="lbl-md">${pairLabel(d)}</span></button>` : ''}
      <button class="btn btn--sm v-desk ${current.timer ? 'is-on' : ''}" data-act="timer" title="Modo examen: cronómetro">${icon('clock')}${current.timer ? timerHtml() : '<span class="lbl-md">Cronómetro</span>'}</button>
      <button class="btn btn--sm v-desk ${current.side ? 'is-on' : ''}" data-act="side" title="Notas" aria-label="Notas">${icon('note')}</button>
      <button class="flag-btn ${fav ? 'is-on' : ''}" data-act="fav" title="Favorito (F)" aria-label="Favorito" aria-pressed="${fav}">${icon('star', fav ? 'filled' : '')}</button>
      <button class="flag-btn ${done ? 'is-done' : ''}" data-act="done" title="Marcar como hecho (D)" aria-label="Hecho" aria-pressed="${done}">${icon(done ? 'checkCircle' : 'check')}</button>
      <span class="vsep v-desk"></span>
      <a class="btn btn--sm btn--ghost v-desk" href="${esc(d.u)}" target="_blank" rel="noopener" title="Abrir en pestaña nueva" aria-label="Abrir en pestaña nueva">${icon('external')}</a>
      <button class="btn btn--sm btn--primary" data-act="download" title="Descargar" aria-label="Descargar">${icon('download')}<span class="lbl-md">Descargar</span></button>
    </div>`;
}

// Barra inferior (sólo móvil): controles al alcance del pulgar
function dockHtml({ d, pair, prev, next }) {
  const isPdf = d.x === 'pdf' && !d.zip;
  return `
    <button class="dock-btn" data-act="prev" ${prev ? '' : 'disabled'} aria-label="Anterior (más antiguo)">${icon('arrowL')}</button>
    ${isPdf ? `
    <button class="dock-btn" data-act="zoomout" aria-label="Alejar">${icon('zoomOut')}</button>
    <button class="zoom-val" data-act="fit" aria-label="Ajustar al ancho">${zoomText()}</button>
    <button class="dock-btn" data-act="zoomin" aria-label="Acercar">${icon('zoomIn')}</button>` : ''}
    ${pair ? `<button class="dock-btn dock-btn--lbl ${current.split ? 'is-on' : ''}" data-act="split" aria-label="${pairLabel(d)}">${icon('key')}<small>${pairLabel(d)}</small></button>` : ''}
    <button class="dock-btn ${current.timer ? 'is-on dock-btn--wide' : ''}" data-act="timer" aria-label="Cronómetro">${current.timer ? timerHtml() : icon('clock')}</button>
    <button class="dock-btn ${current.side ? 'is-on' : ''}" data-act="side" aria-label="Notas">${icon('note')}</button>
    <button class="dock-btn" data-act="next" ${next ? '' : 'disabled'} aria-label="Siguiente (más reciente)">${icon('arrowR')}</button>`;
}

function tabsHtml({ d, pair }) {
  if (!pair || !current.split) return '';
  return `<div class="seg" role="tablist">
    <button role="tab" data-act="tab" data-tab="main" class="${current.tab === 'main' ? 'is-on' : ''}" aria-selected="${current.tab === 'main'}">${icon('file')}${d.k === 'ex' ? 'Examen' : esc(KIND[d.k]?.label || 'Documento')}</button>
    <button role="tab" data-act="tab" data-tab="pair" class="${current.tab === 'pair' ? 'is-on' : ''}" aria-selected="${current.tab === 'pair'}">${icon('key')}${pairLabel(d)}</button>
  </div>`;
}

function bodyClass() {
  return `viewer__body${current.split ? ' is-split' : ''} tab-${current.tab}`;
}

function refreshChrome() {
  const el = root();
  const c = ctx();
  $('#vBar', el).innerHTML = barHtml(c);
  $('#vDock', el).innerHTML = dockHtml(c);
  $('#vTabs', el).innerHTML = tabsHtml(c);
  // Al ocultar un panel (pestañas) el navegador puede olvidar su desplazamiento: se guarda y se repone
  for (const st of Object.values(panes)) if (st.el.clientWidth) st.pos = [st.el.scrollTop, st.el.scrollLeft];
  $('#vBody', el).className = bodyClass();
  for (const st of Object.values(panes)) if (st.el.clientWidth && st.pos) [st.el.scrollTop, st.el.scrollLeft] = st.pos;
}

function updateZoomLabel() {
  const t = zoomText();
  root().querySelectorAll('.zoom-val').forEach((b) => { b.textContent = t; });
}

// ---------- Render completo (al abrir un documento) ----------
function render() {
  disposePanes();
  const c = ctx();
  const { d, pair } = c;
  const el = root();
  el.hidden = false;
  el.innerHTML = `
    <div class="viewer__panel" role="dialog" aria-modal="true" aria-label="${esc(docTitle(d, { withSubject: true }))}">
      <div class="viewer__bar" id="vBar">${barHtml(c)}</div>
      <div class="vtabs" id="vTabs">${tabsHtml(c)}</div>
      <div class="${bodyClass()}" id="vBody">
        <div class="viewer__pane" id="paneMain" data-pane="main"></div>
        ${current.side ? sidePanel(d) : ''}
      </div>
      <div class="viewer__dock" id="vDock">${dockHtml(c)}</div>
    </div>`;

  el.onclick = (e) => {
    if (e.target === el) return closeViewer();
    const b = e.target.closest('[data-act]'); if (!b) return;
    act(b.dataset.act, b);
  };
  el.onpointerdown = (e) => {
    const p = e.target.closest('[data-pane]');
    if (p && current && current.active !== p.dataset.pane) { current.active = p.dataset.pane; updateZoomLabel(); }
  };
  bindNotes();
  bindSwipe($('#vBody', el));

  const token = ++renderToken;
  fillPane('main', $('#paneMain', el), d, token, null, current.page);
  if (pair && current.split) ensurePairPane();
}

function ensurePairPane() {
  const el = root();
  if ($('#panePair', el)) return;
  const { d, pair } = ctx();
  const p = document.createElement('div');
  p.className = 'viewer__pane'; p.id = 'panePair'; p.dataset.pane = 'pair';
  $('#paneMain', el).after(p);
  fillPane('pair', p, pair, renderToken, d.k === 'ex' ? 'Criterios / solución' : 'Examen');
}

function sidePanel(d) {
  const pair = d.pr ? getDoc(d.pr) : null;
  const related = (db.docsBySubject.get(d.s) || []).filter((x) => x.y === d.y && x.id !== d.id && x.id !== d.pr && x.g === d.g && d.g);
  return `<aside class="viewer__side" id="vSide">
    <div>
      <div class="viewer__side-head"><h4>Mis notas</h4><button class="flag-btn" data-act="side" title="Cerrar notas" aria-label="Cerrar notas">${icon('close')}</button></div>
      <textarea id="noteText" rows="9" placeholder="Apunta dudas, errores, fórmulas clave… Se guardan en este navegador.">${esc(store.note(d.id))}</textarea>
    </div>
    ${pair ? `<div><h4>Documento asociado</h4><div class="extra-list" style="margin-top:8px">
      <a class="extra" href="javascript:void 0" data-act="goto" data-id="${pair.id}">${icon('key')}<span class="name">${esc(KIND[pair.k].label)}</span><span class="ext-tag">${pair.x}</span></a></div></div>` : ''}
    ${related.length ? `<div><h4>Material de la misma convocatoria</h4><div class="extra-list" style="margin-top:8px">
      ${related.map((r) => `<a class="extra" href="javascript:void 0" data-act="goto" data-id="${r.id}">${icon(r.k === 'au' ? 'music' : 'file')}<span class="name">${esc(r.t)}</span><span class="ext-tag">${r.x}</span></a>`).join('')}</div></div>` : ''}
    <div class="muted small v-desk">Atajos: <span class="kbd">Esc</span> cerrar · <span class="kbd">+</span>/<span class="kbd">−</span>/<span class="kbd">0</span> zoom · <span class="kbd">Ctrl</span>+rueda zoom · <span class="kbd">S</span> solución · <span class="kbd">D</span> hecho · <span class="kbd">←</span>/<span class="kbd">→</span> navegar</div>
  </aside>`;
}

function bindNotes() {
  const ta = $('#noteText', root());
  if (ta) ta.oninput = () => store.setNote(current.id, ta.value);
}

// ---------- Paneles ----------
async function fillPane(key, pane, d, token, label, startPage = 1) {
  if (label) pane.insertAdjacentHTML('beforeend', `<div class="pane-label">${icon('key')}${esc(label)}</div>`);
  if (d.zip) {
    // Versión pública: el archivo no se sirve suelto, sólo dentro del ZIP oficial de la Junta
    pane.insertAdjacentHTML('beforeend', `<div class="non-pdf card"><p>Este archivo (<b>.${esc(d.x)}</b>) sólo se puede descargar dentro del ZIP oficial de la Junta (${fmtSize(d.zip.sz)}).</p>
      <p class="muted small" style="margin-top:6px">Dentro del ZIP: ${esc(d.zip.in)}</p>
      <p style="margin-top:12px"><a class="btn btn--primary" href="${esc(d.u)}" rel="noopener">${icon('download')}Descargar ZIP</a></p></div>`);
    return;
  }
  if (d.x !== 'pdf') {
    if (['mp3', 'wav', 'ogg', 'm4a', 'wma', 'aac'].includes(d.x)) {
      pane.insertAdjacentHTML('beforeend', `<div class="audio-box card"><div class="feature__icon">${icon('music')}</div><b>${esc(d.t)}</b><audio controls preload="none" src="${esc(d.u)}"></audio></div>`);
    } else if (['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(d.x)) {
      pane.insertAdjacentHTML('beforeend', `<img class="pane-img" src="${esc(d.u)}" alt="${esc(d.t)}">`);
    } else {
      pane.insertAdjacentHTML('beforeend', `<div class="non-pdf card"><p>Este archivo (<b>.${esc(d.x)}</b>) no se puede previsualizar.</p><p style="margin-top:12px"><a class="btn btn--primary" href="${esc(d.u)}" download>${icon('download')}Descargar</a></p></div>`);
    }
    return;
  }
  pane.insertAdjacentHTML('beforeend', '<div class="pane-loading"><div class="spinner"></div></div>');
  let pdf, sizes;
  try {
    pdf = await openPdf(d.u);
    sizes = await Promise.all(Array.from({ length: pdf.numPages }, (_, i) => pdf.getPage(i + 1).then((p) => p.getViewport({ scale: 1 }))));
  } catch (e) {
    if (token !== renderToken) return;
    pane.querySelector('.pane-loading')?.remove();
    pane.insertAdjacentHTML('beforeend', `<div class="non-pdf card">No se pudo abrir el PDF. <a href="${esc(d.u)}" target="_blank" rel="noopener">Abrir directamente</a></div>`);
    return;
  }
  if (token !== renderToken) return;
  pane.querySelector('.pane-loading')?.remove();
  setupPdf(key, pane, pdf, sizes, startPage);
}

function setupPdf(key, pane, pdf, sizes, startPage) {
  const stack = document.createElement('div');
  stack.className = 'pdf-stack';
  pane.appendChild(stack);
  const holders = sizes.map((_, i) => {
    const h = document.createElement('div');
    h.className = 'pdf-page';
    h.dataset.n = i + 1;
    h.innerHTML = `<span class="pnum">${i + 1} / ${sizes.length}</span>`;
    stack.appendChild(h);
    return h;
  });
  const st = { key, el: pane, stack, pdf, sizes, holders, zoom: 'fit', scale: 0, gen: 0, io: null, ro: null };
  panes[key] = st;
  applyScale(st, fitScale(st));
  if (startPage > 1 && holders[startPage - 1]) pane.scrollTop = holders[startPage - 1].offsetTop - 8;

  // Si cambia el ancho (girar el móvil, abrir notas, vista dividida…) se reajusta en modo «Ajustar»
  let lastW = pane.clientWidth;
  st.ro = new ResizeObserver(() => {
    const w = pane.clientWidth;
    if (!w || w === lastW) return;
    lastW = w;
    if (st.zoom === 'fit') applyScale(st, fitScale(st));
  });
  st.ro.observe(pane);
  attachGestures(st);
}

function fitScale(st) {
  const el = st.el;
  const cs = getComputedStyle(el);
  const w = (el.clientWidth || el.parentElement.clientWidth) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  const maxW = Math.max(...st.sizes.map((s) => s.width));
  return clamp(Math.min(w / maxW, 1.8), MIN_SCALE, MAX_SCALE);
}

// Cambia la escala de un panel manteniendo quieto el punto `focal` (coordenadas dentro del panel)
function applyScale(st, scale, focal) {
  const el = st.el;
  scale = clamp(scale, MIN_SCALE, MAX_SCALE);
  let anchor = null;
  if (st.scale) {
    const f = focal || { x: el.clientWidth / 2, y: el.clientHeight / 2 };
    const cy = el.scrollTop + f.y, cx = el.scrollLeft + f.x;
    const h = st.holders.find((x) => x.offsetTop + x.offsetHeight >= cy) || st.holders[st.holders.length - 1];
    anchor = { h, f, fy: (cy - h.offsetTop) / h.offsetHeight, fx: (cx - h.offsetLeft) / h.offsetWidth };
  }
  st.scale = scale; st.gen++;
  st.holders.forEach((h, i) => {
    h.style.width = Math.floor(st.sizes[i].width * scale) + 'px';
    h.style.height = Math.floor(st.sizes[i].height * scale) + 'px';
    delete h.dataset.done;
  });
  if (anchor) {
    const { h, f } = anchor;
    el.scrollTop = h.offsetTop + anchor.fy * h.offsetHeight - f.y;
    el.scrollLeft = h.offsetLeft + anchor.fx * h.offsetWidth - f.x;
  }
  // Re-pinta sólo las páginas cercanas; el resto, al llegar a ellas. El canvas viejo se estira
  // mientras tanto, así que no hay parpadeo.
  st.io?.disconnect();
  st.io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      if (!en.isIntersecting || en.target.dataset.done) continue;
      en.target.dataset.done = '1';
      drawPage(st, en.target);
    }
  }, { root: el, rootMargin: '600px 300px' });
  st.holders.forEach((h) => st.io.observe(h));
  if (activePane() === st) updateZoomLabel();
}

async function drawPage(st, h) {
  const gen = st.gen;
  const c = document.createElement('canvas');
  try { await renderPage(st.pdf, +h.dataset.n, st.scale, c); } catch (e) { delete h.dataset.done; return; }
  if (gen !== st.gen) return; // ha cambiado el zoom mientras tanto: se pinta otra vez con la escala nueva
  h.querySelector('canvas')?.remove();
  h.prepend(c);
}

function setZoom(st, target, focal) {
  if (!st) return;
  if (target === 'fit') { st.zoom = 'fit'; applyScale(st, fitScale(st), focal); return; }
  const fit = fitScale(st);
  const s = clamp(target, MIN_SCALE, MAX_SCALE);
  // Cerca del ancho de pantalla, se queda en «Ajustar» (y sigue ajustándose al girar)
  if (Math.abs(s - fit) / fit < 0.04) { st.zoom = 'fit'; applyScale(st, fit, focal); return; }
  st.zoom = s; applyScale(st, s, focal);
}

function activePane() {
  if (!current) return null;
  const key = current.split && narrow() ? current.tab : current.active;
  return panes[key] || panes.main || null;
}

// ---------- Gestos ----------
function attachGestures(st) {
  const el = st.el, stack = st.stack;
  let live = null; // { f, focal } mientras dura un pellizco o Ctrl+rueda
  let wheelT = 0, lastTap = null, tapStart = null;

  const local = (x, y) => { const r = el.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; };
  const startLive = (focal) => {
    live = { f: 1, focal };
    stack.style.transformOrigin = `${el.scrollLeft + focal.x - stack.offsetLeft}px ${el.scrollTop + focal.y - stack.offsetTop}px`;
  };
  const moveLive = (f) => {
    live.f = clamp(f, MIN_SCALE / st.scale, MAX_SCALE / st.scale);
    stack.style.transform = `scale(${live.f})`;
  };
  const endLive = () => {
    if (!live) return;
    const { f, focal } = live; live = null;
    stack.style.transform = '';
    if (Math.abs(f - 1) > 0.01) setZoom(st, st.scale * f, focal);
  };

  // Pellizco y doble toque
  let d0 = 0;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length === 2) {
      d0 = dist(e.touches);
      startLive(local((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2));
      lastTap = null;
    } else if (e.touches.length === 1) {
      tapStart = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (live && e.touches.length === 2) { e.preventDefault(); moveLive(dist(e.touches) / d0); }
  }, { passive: false });
  el.addEventListener('touchend', (e) => {
    if (live) { if (e.touches.length < 2) endLive(); return; }
    if (e.touches.length || e.changedTouches.length !== 1 || !tapStart) return;
    const t = e.changedTouches[0];
    const isTap = Date.now() - tapStart.t < 250 && Math.hypot(t.clientX - tapStart.x, t.clientY - tapStart.y) < 10;
    tapStart = null;
    if (!isTap || e.target.closest('a, button, audio, textarea')) { lastTap = null; return; }
    const now = Date.now();
    if (lastTap && now - lastTap.t < 320 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) {
      e.preventDefault();
      lastTap = null;
      const fit = fitScale(st);
      setZoom(st, st.zoom === 'fit' || st.scale < fit * 1.3 ? fit * 2.2 : 'fit', local(t.clientX, t.clientY));
    } else lastTap = { t: now, x: t.clientX, y: t.clientY };
  }, { passive: false });
  el.addEventListener('touchcancel', () => { endLive(); tapStart = null; });

  // Ctrl+rueda (y pellizco en el trackpad, que llega como rueda con ctrlKey)
  el.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    if (!live) startLive(local(e.clientX, e.clientY));
    moveLive(live.f * Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.04 : 0.002)));
    clearTimeout(wheelT);
    wheelT = setTimeout(endLive, 180);
  }, { passive: false });

  // Safari (iOS/macOS) envía además sus propios gestos: se anulan para que no amplíe la página entera
  el.addEventListener('gesturestart', (e) => e.preventDefault());
}

// Deslizar: ← siguiente (más reciente) / pestaña Solución, → anterior / pestaña Examen
function swipeTarget(dir) {
  if (!current || !dir) return null;
  const { pair, prev, next } = ctx();
  if (pair && current.split && narrow()) {
    const tab = dir < 0 ? 'pair' : 'main';
    return tab !== current.tab ? { tab } : null;
  }
  const t = dir < 0 ? next : prev;
  return t ? { doc: t } : null;
}
function bindSwipe(body) {
  const paneEl = () => { const st = activePane(); return st?.el || $('#paneMain', body); };
  onSwipe(body, {
    canStart: (e) => {
      if (e.target.closest('.viewer__side, a, button, audio, textarea')) return false;
      const st = activePane();
      // Con zoom, el dedo desplaza la página: no se cambia de documento
      return !st || (st.zoom === 'fit' && st.el.scrollWidth <= st.el.clientWidth + 2);
    },
    move(dx) {
      const el = paneEl(); if (!el) return;
      el.classList.add('is-swiping');
      el.style.transform = `translateX(${(swipeTarget(Math.sign(dx)) ? 0.5 : 0.15) * dx}px)`;
    },
    end(dir) {
      const el = paneEl();
      if (el) { el.classList.remove('is-swiping'); el.style.transform = ''; }
      const t = swipeTarget(dir);
      if (!t) return;
      if (t.tab) { current.tab = current.active = t.tab; refreshChrome(); return; }
      openViewer(t.doc.id);
      toast(docTitle(t.doc));
    },
  });
}

// ---------- Acciones ----------
function act(a, btn) {
  if (!current) return;
  const { d, pair, prev, next } = ctx();
  switch (a) {
    case 'close': return closeViewer();
    case 'prev': return prev && openViewer(prev.id);
    case 'next': return next && openViewer(next.id);
    case 'goto': return;
    case 'zoomin': { const st = activePane(); return st && setZoom(st, st.scale * 1.25); }
    case 'zoomout': { const st = activePane(); return st && setZoom(st, st.scale / 1.25); }
    case 'fit': return setZoom(activePane(), 'fit');
    case 'split':
      if (!pair) return;
      current.split = !current.split;
      current.tab = current.split && narrow() ? 'pair' : 'main';
      current.active = current.tab;
      if (current.split) ensurePairPane();
      return refreshChrome();
    case 'tab':
      current.tab = current.active = btn.dataset.tab;
      return refreshChrome();
    case 'side': {
      current.side = !current.side;
      const body = $('#vBody', root());
      if (current.side) { body.insertAdjacentHTML('beforeend', sidePanel(d)); bindNotes(); }
      else $('#vSide', root())?.remove();
      return refreshChrome();
    }
    case 'fav': toast(store.toggleFav(d.id) ? 'Añadido a favoritos' : 'Quitado de favoritos'); return refreshChrome();
    case 'done': toast(store.toggleDone(d.id) ? '¡Marcado como hecho!' : 'Marcado como pendiente'); return refreshChrome();
    case 'download': return download(d.u, d.fn || undefined);
    case 'timer': return toggleTimer();
  }
}

// ----- Cronómetro (modo examen) -----
let timerInt = null;
function timerRemaining() { return current?.timer ? (current.timer.end - Date.now()) / 1000 : 0; }
function toggleTimer() {
  if (current.timer) { stopTimer(); current.timer = null; return refreshChrome(); }
  const mins = parseInt(prompt('Duración del examen en minutos:', '90'), 10);
  if (!mins) return;
  current.timer = { end: Date.now() + mins * 60000 };
  timerInt = setInterval(() => {
    const r = timerRemaining();
    root().querySelectorAll('.timer-val').forEach((el) => { el.textContent = fmtTime(r); });
    if (r <= 0) { stopTimer(); toast('¡Tiempo! Revisa tu examen con la solución.'); }
  }, 1000);
  refreshChrome();
}
function stopTimer() { clearInterval(timerInt); timerInt = null; }

// Delegación de enlaces "goto" y teclado
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-act="goto"][data-id]');
  if (g && current) { e.preventDefault(); openViewer(g.dataset.id); }
});
document.addEventListener('keydown', (e) => {
  if (!current) return;
  if (e.target.matches('textarea, input')) { if (e.key === 'Escape') e.target.blur(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const d = getDoc(current.id);
  const map = { Escape: 'close', '+': 'zoomin', '=': 'zoomin', '-': 'zoomout', '0': 'fit', s: 'split', S: 'split', d: 'done', D: 'done', f: 'fav', F: 'fav' };
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    // Con zoom, las flechas desplazan la página en horizontal si hay sitio
    const st = activePane();
    if (st && st.el.scrollWidth > st.el.clientWidth + 2) return;
    const sib = siblings(d); const i = sib.findIndex((x) => x.id === d.id);
    const t = e.key === 'ArrowLeft' ? sib[i + 1] : sib[i - 1];
    if (t) openViewer(t.id);
    return;
  }
  if (map[e.key]) {
    e.preventDefault();
    if (map[e.key] === 'split' && !d.pr) return;
    act(map[e.key]);
  }
});

// Al cruzar el ancho «estrecho» (girar la tableta), la vista dividida cambia entre lado a lado y pestañas
matchMedia('(max-width: 900px)').addEventListener('change', () => { if (current) refreshChrome(); });
