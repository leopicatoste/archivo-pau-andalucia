// Ejercicios y bloques segmentados ("unidades"): carga, etiquetas, temas, recortes,
// soluciones y ejercicios parecidos. Lo comparten Simulacro, Práctica y Análisis.
import { esc, icon, $ } from './util.js?v=20261202c';
import { subj, doc as getDoc, exercisesOf } from './data.js?v=20261202c';
import { openPdf, renderSegments } from './pdf.js?v=20261202c';

// Asignaturas donde la unidad natural es el bloque/opción completo (texto + preguntas)
export const TEXT_SUBJECTS = new Set(['ingles', 'frances', 'aleman', 'italiano', 'portugues', 'lengua_castellana', 'historia_filosofia',
  'historia_espana', 'latin', 'griego', 'historia_arte', 'artes_escenicas', 'literatura_dramatica', 'fundamentos_arte',
  'fundamentos_artisticos', 'movimientos_culturales', 'historia_musica', 'analisis_musical', 'coro_tecnica']);

const cache = new Map();

// { ex:[], sec:[], byId: Map } — cada unidad lleva `id` estable, `mode` ('ex'|'sec') y `s`
export async function loadUnits(sid) {
  if (cache.has(sid)) return cache.get(sid);
  const data = await exercisesOf(sid);
  const ex = (data.ex || []).map((u, i) => ({ ...u, s: sid, mode: 'ex', id: u.id || 'e' + i }));
  const sec = (data.sec || []).map((u, i) => ({ ...u, s: sid, mode: 'sec', id: u.id || 's' + i }));
  const byId = new Map([...ex, ...sec].map((u) => [u.id, u]));
  const out = { ex, sec, byId };
  cache.set(sid, out);
  return out;
}

// Modo de unidad preferido para estudiar una asignatura
export function preferredMode(sid, units) {
  const exDocs = new Set(units.ex.map((u) => u.d)).size, secDocs = new Set(units.sec.map((u) => u.d)).size;
  if (TEXT_SUBJECTS.has(sid)) return secDocs ? 'sec' : 'ex';
  return exDocs ? 'ex' : 'sec';
}

// Temas de una asignatura: [[id, etiqueta, patrones]]
export const topicsOf = (sid) => subj(sid)?.topics || [];
export function topicLabel(sid, id) {
  const t = topicsOf(sid).find((x) => x[0] === id);
  return t ? t[1] : id;
}

export function unitWhat(u) {
  if (u.mode === 'sec') return u.kind === 'opcion' ? `Opción ${u.sec}` : `Bloque ${u.sec}`;
  if (u.lam) return `Lámina ${u.num}`;
  return `Ejercicio ${u.num}${u.sub ? '.' + u.sub : ''}${u.sec ? ` (${u.y < 2020 && /^[A-D]$/.test(u.sec) ? 'opción' : 'bloque'} ${u.sec})` : ''}`;
}
export function unitSource(u) {
  const d = getDoc(u.d);
  return `${d ? d.y + ' · ' + d.cl : u.y} · ${unitWhat(u)}`;
}
export const topicChips = (u) => (u.tp || []).map((t) => `<span class="chip chip--topic">${esc(topicLabel(u.s, t))}</span>`).join('');

export async function renderUnit(u, holder, scale = 2.2) {
  holder.innerHTML = '<div class="skeleton" style="height:160px;margin:8px"></div>';
  try {
    const pdf = await openPdf(getDoc(u.d).u);
    const c = await renderSegments(pdf, u.segs, scale);
    holder.innerHTML = ''; holder.appendChild(c);
  } catch (e) {
    holder.innerHTML = `<div class="ex-text">${esc(u.txt || 'No se pudo mostrar el ejercicio.')}</div>`;
  }
}

// Pinta la solución dentro de `box`. `onOpen(docId, page)` abre un documento en el visor.
export async function renderSolution(u, box, onOpen) {
  const d = getDoc(u.d);
  const sol = u.sol;
  if (sol && u.mode === 'ex') {
    box.innerHTML = `<div class="row" style="margin:14px 0 8px"><span class="badge badge--accent">${icon('key')} Solución / criterios</span><span class="spacer"></span><button class="btn btn--xs btn--ghost" data-open-sol>${icon('external')}Documento completo</button></div><div class="ex-canvas"><div class="skeleton" style="height:140px;margin:8px"></div></div>`;
    $('[data-open-sol]', box).onclick = () => onOpen(sol.d, sol.segs[0]?.p || 1);
    try {
      const pdf = await openPdf(getDoc(sol.d).u);
      const c = await renderSegments(pdf, sol.segs, 2.2);
      const h = $('.ex-canvas', box); h.innerHTML = ''; h.appendChild(c);
    } catch (e) { $('.ex-canvas', box).innerHTML = '<p class="muted small" style="padding:12px">No se pudo cargar la solución.</p>'; }
  } else if (d?.pr) {
    box.innerHTML = `<div class="notice" style="margin-top:12px">${icon('info')}<div>La solución de este ${u.mode === 'sec' ? 'bloque' : 'ejercicio'} está en los criterios de corrección del examen original.
      <div style="margin-top:8px"><button class="btn btn--sm btn--primary" data-open-pr>${icon('key')}Abrir criterios</button></div></div></div>`;
    $('[data-open-pr]', box).onclick = () => onOpen(d.pr, 1);
  } else {
    box.innerHTML = `<div class="notice" style="margin-top:12px">${icon('info')}<div>No hay criterios de corrección publicados para este examen.</div></div>`;
  }
}

// Panel modal con los ejercicios más parecidos (TF-IDF precalculado en build.py)
export async function showSimilar(u, { onOpen, onUse } = {}) {
  const units = await loadUnits(u.s);
  const list = (u.sm || []).map((id) => units.byId.get(id)).filter(Boolean);
  const m = document.createElement('div');
  m.className = 'modal';
  m.innerHTML = `<div class="modal__box" role="dialog" aria-modal="true" aria-label="Ejercicios parecidos">
    <div class="modal__head"><div><div class="eyebrow">Más como este</div><h3>${esc(unitSource(u))}</h3></div>
      <button class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button></div>
    <div class="modal__body">${list.length ? list.map((x, i) => `
      <div class="ex-item" data-i="${i}">
        <div class="ex-head"><div style="min-width:0"><div class="ex-title">${esc(unitSource(x))}</div><div class="chips" style="margin-top:4px">${topicChips(x)}</div></div>
          <span class="spacer"></span>
          ${onUse ? `<button class="btn btn--xs" data-use>${icon('refresh')}Usar este</button>` : ''}
          <button class="btn btn--xs btn--ghost" data-orig title="Abrir examen original">${icon('external')}</button></div>
        <div class="ex-canvas" data-canvas></div>
      </div>`).join('') : '<div class="empty"><p>No se han encontrado ejercicios parecidos.</p></div>'}</div></div>`;
  document.body.appendChild(m);
  const close = () => { m.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', onKey, true);
  m.onclick = (e) => {
    if (e.target === m || e.target.closest('[data-close]')) return close();
    const item = e.target.closest('.ex-item'); if (!item) return;
    const x = list[+item.dataset.i];
    if (e.target.closest('[data-use]')) { close(); onUse(x); }
    if (e.target.closest('[data-orig]')) { close(); onOpen?.(x.d, x.segs[0]?.p || 1); }
  };
  // render perezoso
  const io = new IntersectionObserver((ents) => ents.forEach((en) => {
    if (!en.isIntersecting) return;
    io.unobserve(en.target);
    renderUnit(list[+en.target.closest('.ex-item').dataset.i], en.target, 1.8);
  }), { root: m.querySelector('.modal__body'), rootMargin: '300px' });
  m.querySelectorAll('[data-canvas]').forEach((c) => { c.innerHTML = '<div class="skeleton" style="height:140px;margin:8px"></div>'; io.observe(c); });
  m.querySelector('[data-close]').focus();
}
