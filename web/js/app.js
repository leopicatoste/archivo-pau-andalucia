// Archivo PAU Andalucía — aplicación principal (router + vistas).
import { esc, icon, fmtSize, fmtDate, norm, toast, $, $$ } from './util.js?v=20261202c';
import { db, loadCatalog, subj, doc as getDoc, KIND, AREAS, pack, examsOf } from './data.js?v=20261202c';
import { store } from './store.js?v=20261202c';
import { openViewer, closeViewer, isOpen } from './viewer.js?v=20261202c';
import { renderSearch } from './search.js?v=20261202c';
import { renderAnalysis } from './analysis.js?v=20261202c';
import { renderSimulacro } from './simulacro.js?v=20261202c';
import { renderPractica } from './practica.js?v=20261202c';
import { renderAdmision } from './admision.js?v=20261202c';
import { vars, glyph, badge, convo, shortLabel } from './theme.js?v=20261202c';
import { confetti, xpPop, countUp, initTilt, reveal, ring, SVG_DEFS, heatCal, reduced } from './fx.js?v=20261202c';
import { totalXP, level, activity, streak, bestStreak, goal, todayCount, today, daysToPau, pauDate, dueBySubject, subjectStats, quote, greeting, DEFAULT_PAU, DEFAULT_GOAL } from './progress.js?v=20261202c';

const main = document.getElementById('main');

// ---------------------------------------------------------------- Router
export function parseHash() {
  const h = location.hash.replace(/^#/, '').split('#')[0] || '/';
  const [path, qs] = h.split('?');
  return { path, parts: path.split('/').filter(Boolean), q: new URLSearchParams(qs || '') };
}
export function go(path, params = {}, { replace = false } = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  const url = '#' + path + (qs ? '?' + qs : '');
  if (replace) history.replaceState(null, '', url); else location.hash = url.slice(1);
  if (replace) { softNav = true; route(); softNav = false; }
}
// Abre el visor manteniendo la vista actual (añade ?ver=ID a la URL)
export function view(id, page) {
  const { path, q } = parseHash();
  q.set('ver', id); if (page && page > 1) q.set('p', page); else q.delete('p');
  location.hash = path + '?' + q.toString();
}

let lastPath = null;
let softNav = false; // navegación con replace: sin transición ni scroll arriba
function route() {
  const { path, parts, q } = parseHash();
  const ver = q.get('ver');
  q.delete('ver'); q.delete('p');
  const key = path + '?' + q.toString();
  if (key !== lastPath) {
    const first = lastPath === null;
    lastPath = key;
    const soft = softNav;
    const run = () => { renderRoute(parts, q); if (!soft) window.scrollTo({ top: 0 }); };
    if (!first && !soft && document.startViewTransition && !reduced()) document.startViewTransition(run); else run();
  }
  if (ver) {
    openViewer(ver, { page: +(parseHash().q.get('p') || 1), onClose: () => {
      const cur = parseHash(); if (cur.q.get('ver')) { cur.q.delete('ver'); cur.q.delete('p'); const s = cur.q.toString(); history.pushState(null, '', '#' + cur.path + (s ? '?' + s : '')); }
      refreshFlags();
    } });
  } else if (isOpen()) closeViewer();
}

function setNav(name) {
  $$('#nav a').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));
}

function renderRoute(parts, q) {
  const [a, b] = parts;
  document.title = 'Archivo PAU Andalucía';
  main.dataset.view = a || 'home';
  try {
    if (!a) { setNav('home'); return renderHome(); }
    if (a === 'asignaturas') { setNav('asignaturas'); return renderSubjects(q); }
    if (a === 'a' && b) { setNav('asignaturas'); return renderSubject(b, q); }
    if (a === 'entrenar') { setNav('entrenar'); return renderTrain(); }
    if (a === 'buscar') { setNav(q.get('s') ? 'asignaturas' : 'entrenar'); return renderSearch(main, q); }
    if (a === 'analisis') { setNav(b ? 'asignaturas' : 'entrenar'); return renderAnalysis(main, b, q); }
    if (a === 'simulacro') { setNav(q.get('s') ? 'asignaturas' : 'entrenar'); return renderSimulacro(main, q); }
    if (a === 'practica') { setNav(b ? 'asignaturas' : 'entrenar'); return renderPractica(main, b, q); }
    if (a === 'admision') { setNav('estudio'); return renderAdmision(main); }
    if (a === 'estudio') { setNav('estudio'); return renderStudy(); }
    main.innerHTML = `<div class="empty"><h3>Página no encontrada</h3><p><a href="#/">Volver al inicio</a></p></div>`;
  } catch (e) {
    console.error(e);
    main.innerHTML = `<div class="empty"><h3>Algo ha fallado</h3><p>${esc(e.message)}</p></div>`;
  }
}

// ---------------------------------------------------------------- Componentes de asignatura
export function subjectIcon(s, size) { return badge(s, size || 44); }
const areaLabel = (a) => (AREAS.find((x) => x[0] === a) || [, ''])[1];
const yearsRange = (s) => (s.years.length ? `${s.years[0]}–${String(s.years[s.years.length - 1]).slice(2)}` : '');

// Baldosa de asignatura (gradiente, glifo, progreso)
export function subjectTile(s, { href = `#/a/${s.id}`, meta = null, big = false, pin = true } = {}) {
  const st = subjectStats(s.id);
  const mine = store.isMine(s.id);
  const m = meta ?? `${st.total} exámenes · ${yearsRange(s)}`;
  return `<article class="stile ${big ? 'stile--big' : ''} rv" style="${vars(s)}">
    <a class="stile__link" href="${href}"><span class="sr-only">${esc(s.name)}</span></a>
    <div class="stile__art">${glyph(s)}</div>
    <div class="stile__top">
      <span class="stile__ic">${glyph(s)}</span>
      ${st.due ? `<span class="stile__due" title="Ejercicios para repasar hoy">${icon('refresh')}${st.due}</span>` : ''}
      ${pin ? `<button class="stile__pin ${mine ? 'is-on' : ''}" data-pin="${s.id}" title="${mine ? 'Quitar de mis asignaturas' : 'Añadir a mis asignaturas'}" aria-pressed="${mine}">${icon('star', mine ? 'filled' : '')}</button>` : ''}
    </div>
    <div class="stile__body">
      <h3 class="stile__name">${esc(s.name)}</h3>
      <div class="stile__meta">${m}</div>
    </div>
    <div class="stile__foot">
      <div class="stile__bar" title="Exámenes hechos"><i style="width:${Math.round(st.pct * 100)}%"></i></div>
      <span>${st.done ? `${st.done}/${st.total}` : big && st.seen ? `${Math.round(st.mastery * 100)}% dominio` : 'Empezar'}</span>
    </div>
  </article>`;
}

function bindPins(root, after) {
  root._pinAfter = after;
  if (root._pinBound) return;
  root._pinBound = true;
  root.addEventListener('click', (e) => {
    const p = e.target.closest('.stile__pin[data-pin]'); if (!p) return;
    e.preventDefault(); e.stopPropagation();
    const on = store.toggleMine(p.dataset.pin);
    toast(on ? `${subj(p.dataset.pin).name} añadida a tus asignaturas` : 'Quitada de tus asignaturas');
    if (root._pinAfter) root._pinAfter(); else { p.classList.toggle('is-on', on); p.innerHTML = icon('star', on ? 'filled' : ''); }
  });
}

// Lista de asignaturas para elegir (mis asignaturas primero, luego por área)
export function subjectPicker(hrefFn, metaFn) {
  const mine = store.my().map(subj).filter(Boolean);
  const rest = db.subjects.filter((s) => !store.isMine(s.id));
  const tile = (s) => subjectTile(s, { href: hrefFn(s), meta: metaFn ? metaFn(s) : null, pin: false });
  return `${mine.length ? `<div class="area-title">Mis asignaturas</div><div class="grid tiles">${mine.map(tile).join('')}</div>` : ''}
    ${AREAS.map(([area, label]) => { const ss = rest.filter((s) => s.area === area); return ss.length ? `<div class="area-title">${esc(label)}</div><div class="grid tiles">${ss.map(tile).join('')}</div>` : ''; }).join('')}`;
}

// Cabecera de asignatura con pestañas (la comparten Exámenes, Practicar, Simulacro, ¿Qué cae?)
export function subjectHead(s, tab, { sub = '' } = {}) {
  const st = subjectStats(s.id);
  const mine = store.isMine(s.id);
  const tabs = [
    ['ex', 'Exámenes', `#/a/${s.id}`, 'book'],
    ['pr', 'Practicar', `#/practica/${s.id}`, 'brain'],
    ['si', 'Simulacro', `#/simulacro?s=${s.id}`, 'dice'],
    ['an', '¿Qué cae?', `#/analisis/${s.id}`, 'trend'],
    ['bu', 'Buscar', `#/buscar?s=${s.id}`, 'search'],
  ];
  return `<section class="shero" style="${vars(s)}">
    <div class="shero__art">${glyph(s)}</div>
    <div class="shero__orbs" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="shero__in">
      <nav class="crumbs"><a href="#/asignaturas">Asignaturas</a><span>/</span>${esc(areaLabel(s.area))}</nav>
      <div class="shero__row">
        <span class="shero__ic">${glyph(s)}</span>
        <div class="shero__t">
          <h1>${esc(s.name)}</h1>
          <p>${sub || `${st.total} exámenes oficiales · ${s.years.length} convocatorias anuales (${yearsRange(s)})`}</p>
        </div>
        <div class="shero__ring" title="Exámenes hechos">${ring(st.pct, { size: 76, stroke: 7, label: `<b>${Math.round(st.pct * 100)}%</b><small>hechos</small>`, grad: '#fff' })}</div>
      </div>
      <div class="shero__stats">
        <span><b>${st.done}</b>/${st.total} exámenes</span>
        <span><b>${st.seen}</b> ejercicios practicados</span>
        <span><b>${Math.round(st.mastery * 100)}%</b> dominio</span>
        ${st.due ? `<a href="#/practica/${s.id}" class="is-hot"><b>${st.due}</b> para repasar hoy</a>` : ''}
        <button class="shero__pin ${mine ? 'is-on' : ''}" data-pin="${s.id}" aria-pressed="${mine}">${icon('star', mine ? 'filled' : '')}${mine ? 'Mi asignatura' : 'Añadir a mis asignaturas'}</button>
      </div>
    </div>
    <nav class="stabs" aria-label="Secciones de ${esc(s.name)}">${tabs.map(([k, l, h, ic]) => `<a href="${h}" class="${k === tab ? 'is-on' : ''}" ${k === tab ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}</span></a>`).join('')}</nav>
  </section>`;
}

// Enlaza el botón "mi asignatura" de la cabecera
export function bindSubjectHead(root) {
  root.querySelector('.shero')?.addEventListener('click', (e) => {
    const p = e.target.closest('.shero__pin'); if (!p) return;
    const on = store.toggleMine(p.dataset.pin);
    p.classList.toggle('is-on', on); p.setAttribute('aria-pressed', on);
    p.innerHTML = `${icon('star', on ? 'filled' : '')}${on ? 'Mi asignatura' : 'Añadir a mis asignaturas'}`;
    toast(on ? 'Añadida a tus asignaturas' : 'Quitada de tus asignaturas');
  });
}

// ---------------------------------------------------------------- Hoy (inicio)
function renderHome() {
  const st = store.get();
  const act = activity(st);
  const stk = streak(act), tc = todayCount(act), g = goal();
  const lv = level(totalXP(st));
  const days = daysToPau();
  const mine = store.my().map(subj).filter(Boolean);
  const due = dueBySubject(st);
  const dueTotal = Object.values(due).reduce((a, b) => a + b, 0);
  const recent = st.recent.map(getDoc).filter(Boolean).slice(0, 8);
  const nEx = db.docs.filter((d) => d.k === 'ex').length;
  const nCr = db.docs.filter((d) => d.k === 'cr').length;
  const y0 = db.years[0], y1 = Math.max(...db.docs.filter((d) => d.k === 'ex').map((d) => d.y));
  // Asignatura sugerida: la que más repasos tiene; si no, la primera de las mías
  const dueSid = Object.entries(due).sort((a, b) => b[1] - a[1])[0]?.[0];
  const sugg = subj(dueSid) || mine[0] || null;
  const dateStr = new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
  const goalDone = tc >= g;

  main.innerHTML = `
  <section class="today rv">
    <div class="today__main">
      <div class="eyebrow">${greeting()} · ${esc(dateStr)}</div>
      ${days > 0 ? `<h1 class="today__title"><span class="sr-only">Faltan ${days} días para la PAU</span><span class="numtiles" aria-hidden="true">${[...String(days)].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('')}</span><span class="today__unit" aria-hidden="true"><small>Faltan</small>día${days === 1 ? '' : 's'} para<br>la PAU</span></h1>`
        : `<h1 class="today__title">¡Es la semana<br>de la PAU!</h1>`}
      <p class="today__quote">${esc(quote())}</p>
      <div class="today__cta">
        ${sugg ? `<a class="btn btn--primary btn--lg" href="#/practica/${sugg.id}">${icon('play')}${dueTotal ? `Repasar ${dueTotal} ejercicio${dueTotal > 1 ? 's' : ''}` : `Practicar ${esc(sugg.name)}`}</a>`
          : `<a class="btn btn--primary btn--lg" href="#/entrenar">${icon('play')}Empezar a estudiar</a>`}
        <a class="btn btn--glass btn--lg" href="${sugg ? `#/simulacro?s=${sugg.id}` : '#/simulacro'}">${icon('dice')}Simulacro</a>
      </div>
      <a class="today__date" href="#/estudio#ajustes" title="Cambiar la fecha de la PAU">${icon('clock')}PAU: ${pauDate().toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })}${(store.prefs().pau || DEFAULT_PAU) === DEFAULT_PAU ? ' (aprox.)' : ''}</a>
    </div>
    <div class="today__side">
      <div class="goal ${goalDone ? 'is-done' : ''}">
        ${ring(tc / g, { size: 148, stroke: 12, label: `<b>${tc}</b><small>de ${g} hoy</small>`, cls: 'ring--goal' })}
        <div class="goal__t">${goalDone ? `${icon('checkCircle')}¡Meta de hoy cumplida!` : `Meta diaria: ${g - tc} ejercicio${g - tc === 1 ? '' : 's'} más`}</div>
      </div>
      <div class="today__chips">
        <div class="mini mini--fire">${icon('flame')}<div><b>${stk}</b><span>día${stk === 1 ? '' : 's'} de racha</span></div></div>
        <div class="mini mini--lv"><span class="lv">${lv.n}</span><div><b>${esc(lv.title)}</b><span class="xpbar"><i style="width:${Math.round(lv.pct * 100)}%"></i></span><span>${lv.next} XP para nivel ${lv.n + 1}</span></div></div>
      </div>
    </div>
  </section>

  ${mine.length ? `
  <section class="section">
    <div class="sec-head"><h2>Mis asignaturas</h2><button class="btn btn--sm btn--ghost" id="editMine">${icon('note')}Editar</button></div>
    <div class="grid tiles tiles--big">${mine.map((s) => subjectTile(s, { big: true, pin: false })).join('')}</div>
  </section>` : onboarding()}

  ${dueTotal ? `<section class="section rv"><div class="duebar">
      <div class="duebar__ic">${icon('brain')}</div>
      <div class="duebar__t"><b>${dueTotal} ejercicio${dueTotal > 1 ? 's' : ''} esperan repaso hoy</b><span>El repaso espaciado funciona si no lo dejas pasar.</span></div>
      <div class="chips">${Object.entries(due).sort((a, b) => b[1] - a[1]).map(([sid, n]) => `<a class="chip chip--subj" style="${vars(subj(sid))}" href="#/practica/${sid}">${badge(subj(sid), 20)}${esc(subj(sid)?.name || sid)} <b>${n}</b></a>`).join('')}</div>
    </div></section>` : ''}

  ${recent.length ? `<section class="section">
    <div class="sec-head"><h2>Sigue donde lo dejaste</h2></div>
    <div class="hscroll">${recent.map((d) => examCard(d, { withSubject: true })).join('')}</div>
  </section>` : ''}

  ${lv.xp < 400 ? modesBlock() : ''}

  <section class="section rv">
    <div class="card card--pad act-card">
      <div class="sec-head"><h2>Tu constancia</h2><a class="btn btn--sm btn--ghost" href="#/estudio">Ver progreso ${icon('arrowR')}</a></div>
      <div class="act-grid">
        ${heatCal(act, today(), 22, g)}
        <div class="act-nums">
          <div><b data-count="${(st.log || []).length}">0</b><span>ejercicios practicados</span></div>
          <div><b data-count="${Object.keys(st.done).length}">0</b><span>exámenes completos</span></div>
          <div><b data-count="${bestStreak(act)}">0</b><span>mejor racha (días)</span></div>
        </div>
      </div>
    </div>
  </section>

  <section class="section rv">
    <a class="archive-strip" href="#/asignaturas">
      <div><b data-count="${db.subjects.length}">0</b><span>asignaturas</span></div>
      <div><b data-count="${nEx}">0</b><span>exámenes</span></div>
      <div><b data-count="${nCr}">0</b><span>soluciones</span></div>
      <div><b>${y1 - y0 + 1}</b><span>años (${y0}–${y1})</span></div>
      <span class="archive-strip__go">Explorar el archivo ${icon('arrowR')}</span>
    </a>
  </section>`;

  bindExamCards(main);
  bindOnboarding();
  const em = $('#editMine'); if (em) em.onclick = () => { const sec = em.closest('.section'); sec.outerHTML = onboarding(true); bindOnboarding(); reveal(main); };
}

function onboarding(editing = false) {
  const sel = new Set(store.my());
  return `<section class="section onboard rv" id="onboard">
    <div class="onboard__head">
      <div class="onboard__ic">${icon('sparkle')}</div>
      <div><h2>${editing ? 'Edita tus asignaturas' : '¿De qué te examinas?'}</h2>
      <p>Elige tus asignaturas y tendrás a mano tus repasos, simulacros y progreso cada día.</p></div>
    </div>
    ${AREAS.map(([area, label]) => `<div class="area-title">${esc(label)}</div><div class="picks">${db.subjects.filter((s) => s.area === area).map((s) => `<button class="pick ${sel.has(s.id) ? 'is-on' : ''}" data-sid="${s.id}" style="${vars(s)}" aria-pressed="${sel.has(s.id)}">${badge(s, 28)}<span>${esc(s.name)}</span><i class="pick__ok">${icon('check')}</i></button>`).join('')}</div>`).join('')}
    <div class="onboard__foot"><span class="muted small" id="pickCount">${sel.size} seleccionadas</span><button class="btn btn--primary btn--lg" id="saveMine">${icon('check')}Guardar mis asignaturas</button></div>
  </section>`;
}
function bindOnboarding() {
  const ob = $('#onboard'); if (!ob) return;
  const sel = new Set(store.my());
  ob.onclick = (e) => {
    const p = e.target.closest('.pick');
    if (p) { const id = p.dataset.sid; sel.has(id) ? sel.delete(id) : sel.add(id); p.classList.toggle('is-on', sel.has(id)); p.setAttribute('aria-pressed', sel.has(id)); $('#pickCount').textContent = `${sel.size} seleccionadas`; return; }
    if (e.target.closest('#saveMine')) {
      store.setMine(db.subjects.map((s) => s.id).filter((id) => sel.has(id)));
      if (sel.size) { const r = e.target.closest('#saveMine').getBoundingClientRect(); confetti({ x: r.left + r.width / 2, y: r.top, n: 90 }); toast('¡Listo! Estas son tus asignaturas'); }
      renderHome();
    }
  };
}

const MODES = [
  ['practica', 'brain', 'Practicar', 'Ejercicio a ejercicio con repaso espaciado: lo que fallas vuelve en el momento justo.', (s) => `#/practica/${s.id}`, '#/practica', ['#2440b8', '#172b85']],
  ['simulacro', 'dice', 'Simulacro', 'Un examen nuevo con ejercicios reales de distintos años. Cronómetro, soluciones y PDF.', (s) => `#/simulacro?s=${s.id}`, '#/simulacro', ['#a8321f', '#7a2314']],
  ['analisis', 'trend', '¿Qué puede caer?', 'Qué temas salen cada año, cuáles están en alza y cuáles llevan tiempo sin salir.', (s) => `#/analisis/${s.id}`, '#/analisis', ['#17703f', '#0e4f2b']],
  ['buscar', 'search', 'Buscador', 'Encuentra cualquier palabra en exámenes y soluciones y abre el PDF en la página exacta.', (s) => `#/buscar?s=${s.id}`, '#/buscar', ['#5b2c83', '#3f1c5e']],
];
function modesBlock() {
  return `<section class="section">
    <div class="sec-head"><h2>Cuatro formas de estudiar</h2><a class="btn btn--sm btn--ghost" href="#/entrenar">Entrenar ${icon('arrowR')}</a></div>
    <div class="grid modes modes--mini">${MODES.map(([k, ic, t, d, , h, [a, b]]) => `<a class="mode rv" href="${h}" style="--a:${a};--b:${b}"><span class="mode__ic">${icon(ic)}</span><h3>${t}</h3><p>${d}</p></a>`).join('')}</div>
  </section>`;
}

// ---------------------------------------------------------------- Entrenar
function renderTrain() {
  document.title = 'Entrenar · Archivo PAU Andalucía';
  const mine = store.my().map(subj).filter(Boolean);
  const quick = mine.length ? mine : ['matematicas', 'historia_espana', 'lengua_castellana', 'ingles', 'biologia', 'quimica'].map(subj).filter(Boolean);
  const due = dueBySubject();
  main.innerHTML = `
  <div class="page-head rv"><div><div class="eyebrow">${icon('sparkle')}Entrenar</div><h1>¿Cómo quieres estudiar hoy?</h1>
    <p>Elige un modo y una asignatura. ${mine.length ? 'Te mostramos primero las tuyas.' : '<a href="#/">Elige tus asignaturas</a> para tenerlas siempre a mano.'}</p></div></div>
  <div class="grid modes">${MODES.map(([k, ic, t, d, hf, h, [a, b]]) => `
    <article class="mode mode--big rv" style="--a:${a};--b:${b}">
      <a class="mode__link" href="${h}"><span class="sr-only">${t}</span></a>
      <span class="mode__ic">${icon(ic)}</span>
      <h3>${t}</h3><p>${d}</p>
      <div class="chips mode__quick">${quick.map((s) => `<a class="chip chip--subj" style="${vars(s)}" href="${hf(s)}">${badge(s, 20)}${esc(s.name)}${k === 'practica' && due[s.id] ? ` <b>${due[s.id]}</b>` : ''}</a>`).join('')}<a class="chip" href="${h}">Todas…</a></div>
    </article>`).join('')}</div>`;
}

// ---------------------------------------------------------------- Asignaturas
function renderSubjects(q) {
  document.title = 'Asignaturas · Archivo PAU Andalucía';
  let area = q.get('area') || '';
  main.innerHTML = `
  <div class="page-head rv">
    <div><div class="eyebrow">${icon('book')}Catálogo</div><h1>Asignaturas</h1>
    <p>${db.subjects.length} asignaturas, todos sus exámenes desde ${db.years[0]}. Pulsa la estrella para añadirlas a <b>mis asignaturas</b>.</p></div>
    <div class="search-field" style="width:min(340px,100%)">${icon('search')}<input class="input" id="subjFilter" placeholder="Filtrar asignaturas…" aria-label="Filtrar asignaturas"></div>
  </div>
  <div class="chips area-chips" id="areaChips">
    <button class="chip ${!area ? 'is-on' : ''}" data-area="">Todas</button>
    ${store.my().length ? `<button class="chip ${area === 'mine' ? 'is-on' : ''}" data-area="mine">${icon('star', 'filled')}Mis asignaturas</button>` : ''}
    ${AREAS.map(([k, l]) => `<button class="chip ${area === k ? 'is-on' : ''}" data-area="${k}">${esc(l)}</button>`).join('')}
  </div>
  <div id="subjList"></div>`;
  const draw = () => {
    const t = norm($('#subjFilter').value);
    const list = db.subjects.filter((s) => (!t || norm(s.name).includes(t)) && (!area || (area === 'mine' ? store.isMine(s.id) : s.area === area)));
    const groups = area === 'mine' ? [['mine', 'Mis asignaturas', list]] : AREAS.map(([k, l]) => [k, l, list.filter((s) => s.area === k)]);
    $('#subjList').innerHTML = groups.filter((g) => g[2].length).map(([, l, ss]) => `<div class="area-title">${esc(l)} <span>${ss.length}</span></div><div class="grid tiles">${ss.map((s) => subjectTile(s)).join('')}</div>`).join('')
      || `<div class="empty">Sin resultados</div>`;
    reveal(main);
  };
  $('#subjFilter').oninput = draw;
  $('#areaChips').onclick = (e) => { const c = e.target.closest('[data-area]'); if (!c) return; area = c.dataset.area; $$('#areaChips .chip').forEach((x) => x.classList.toggle('is-on', x === c)); history.replaceState(null, '', '#/asignaturas' + (area ? '?area=' + area : '')); draw(); };
  bindPins(main, () => { if (area === 'mine') draw(); else $$('.stile__pin[data-pin]', main).forEach((p) => { const on = store.isMine(p.dataset.pin); p.classList.toggle('is-on', on); p.innerHTML = icon('star', on ? 'filled' : ''); }); });
  draw();
  if (matchMedia('(hover: hover)').matches) $('#subjFilter').focus();
}

// ---------------------------------------------------------------- Tarjeta de examen
export function examCard(d, { withSubject = false } = {}) {
  const s = subj(d.s);
  const pair = d.pr ? getDoc(d.pr) : null;
  const done = store.isDone(d.id), fav = store.isFav(d.id);
  const note = store.note(d.id);
  const cv = convo(d.cl);
  return `<div class="card exam ${done ? 'is-done' : ''}" data-id="${d.id}" ${withSubject ? 'data-ws="1"' : ''} style="${vars(s)}">
    <div class="exam__top">
      ${withSubject ? badge(s, 38) : `<span class="exam__sheet ct-${cv.k}" aria-hidden="true"><i></i><i></i><i></i>${done ? icon('check') : ''}</span>`}
      <div class="exam__h">
        <div class="exam__title">${withSubject ? esc(s.name) : esc(d.cl)}</div>
        <div class="exam__sub">${withSubject ? `${d.y} · ${esc(d.cl)}` : `${d.pg ? d.pg + ' pág.' : ''}${d.nx ? ' · ' + d.nx + ' ejercicios' : ''}${d.sz ? ' · ' + fmtSize(d.sz) : ''}`}</div>
      </div>
      <div class="exam__flags">
        <button class="flag-btn ${fav ? 'is-on' : ''}" data-flag="fav" title="${fav ? 'Quitar de favoritos' : 'Favorito'}" aria-label="Favorito" aria-pressed="${fav}">${icon('star', fav ? 'filled' : '')}</button>
        <button class="flag-btn ${done ? 'is-done' : ''}" data-flag="done" title="${done ? 'Hecho' : 'Marcar como hecho'}" aria-label="Hecho" aria-pressed="${done}">${icon(done ? 'checkCircle' : 'check')}</button>
      </div>
    </div>
    ${note ? `<div class="note-preview">${icon('note')} ${esc(note)}</div>` : ''}
    <div class="exam__actions">
      <button class="btn btn--sm btn--primary" data-open="${d.id}">${icon('eye')}${d.k === 'ex' ? 'Examen' : 'Abrir'}</button>
      ${pair ? `<button class="btn btn--sm" data-open="${pair.id}">${icon('key')}Solución</button>` : ''}
      <span class="spacer"></span>
      <span class="ctag ct-${cv.k}">${cv.label}</span>
      <a class="flag-btn" href="${esc(d.u)}" download title="Descargar PDF" aria-label="Descargar">${icon('download')}</a>
    </div>
  </div>`;
}

export function bindExamCards(root) {
  // Un solo manejador por contenedor (las vistas se repintan dentro del mismo <main>)
  if (root._examBound) return;
  root._examBound = true;
  root.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]');
    if (o) { e.preventDefault(); view(o.dataset.open); return; }
    const f = e.target.closest('[data-flag]');
    if (f) {
      const card = f.closest('[data-id]'); const id = card.dataset.id;
      if (f.dataset.flag === 'fav') toast(store.toggleFav(id) ? 'Añadido a favoritos' : 'Quitado de favoritos');
      else toast(store.toggleDone(id) ? '¡Examen completado!' : 'Marcado como pendiente');
      if (card.classList.contains('exam')) card.outerHTML = examCard(getDoc(id), { withSubject: card.dataset.ws === '1' });
      refreshMap();
    }
  });
}

function refreshFlags() {
  $$('.exam[data-id]', main).forEach((card) => {
    const d = getDoc(card.dataset.id); if (d) card.outerHTML = examCard(d, { withSubject: card.dataset.ws === '1' });
  });
  refreshMap();
  updateChrome();
}

// ---------------------------------------------------------------- Página de asignatura
let mapState = null;
function renderSubject(id, q) {
  const s = subj(id);
  if (!s) { main.innerHTML = `<div class="empty"><h3>Asignatura no encontrada</h3></div>`; return; }
  document.title = `${s.name} · Archivo PAU Andalucía`;
  const all = db.docsBySubject.get(id) || [];
  const exams = all.filter((d) => d.k === 'ex');
  const orient = all.filter((d) => d.k === 'or').sort((a, b) => b.y - a.y);
  const years = [...new Set(all.filter((d) => d.k !== 'or' || d.co >= 0).map((d) => d.y))].sort((a, b) => b - a);
  const filterY = q.get('y') ? +q.get('y') : null;
  const mode = q.get('m') || 'ex'; // ex | all
  const showAll = q.get('todo') === '1';

  const yearBlock = (y) => {
    const ds = all.filter((d) => d.y === y && !(d.k === 'or' && d.co < 0));
    const ex = ds.filter((d) => d.k === 'ex').sort((a, b) => a.co - b.co || a.cl.localeCompare(b.cl));
    const paired = new Set(ex.map((d) => d.pr).filter(Boolean));
    const others = ds.filter((d) => d.k !== 'ex' && !paired.has(d.id));
    const pk = pack(id, y);
    if (!ex.length && !others.length) return '';
    const dn = ex.filter((d) => store.isDone(d.id)).length;
    return `<div class="year-block" id="y${y}">
      <div class="year-label"><b>${y}</b><span>${ex.length} exámenes${dn ? ` · <em>${dn} hechos</em>` : ''}</span>
        ${pk ? `<a class="btn btn--xs btn--ghost" href="${esc(pk.u)}" download title="Pack oficial (.zip)">${icon('download')}ZIP · ${fmtSize(pk.sz)}</a>` : ''}
      </div>
      <div>
        ${ex.length ? `<div class="grid exams">${ex.map((d) => examCard(d)).join('')}</div>` : ''}
        ${others.length ? (mode === 'all' || !ex.length
          ? `<div class="extra-list" style="margin-top:12px">${others.map(extraRow).join('')}</div>`
          : `<details class="more" style="margin-top:8px"><summary>${others.length} archivos más (criterios sueltos, audios, otros)</summary><div class="extra-list" style="margin-top:6px">${others.map(extraRow).join('')}</div></details>`) : ''}
      </div>
    </div>`;
  };

  mapState = { id, exams, years };
  main.innerHTML = `
  ${subjectHead(s, 'ex')}

  ${orient.length ? `<div class="notice notice--brand rv">${icon('compass')}<div><b>Orientaciones para el curso ${esc(orient[0].cl.replace('Orientaciones ', ''))}</b> — estructura y contenidos del próximo examen.
    <div class="row" style="margin-top:8px"><button class="btn btn--sm" data-open="${orient[0].id}">${icon('eye')}Ver</button><a class="btn btn--sm btn--ghost" href="${esc(orient[0].u)}" download>${icon('download')}Descargar</a></div></div></div>` : ''}

  <section class="card amap rv" id="amap" style="${vars(s)}"></section>

  <div class="toolbar">
    <h2 class="toolbar__t">${filterY ? `Exámenes de ${filterY}` : showAll ? 'Todos los exámenes' : 'Últimos exámenes'}</h2>
    ${filterY ? `<button class="chip is-on" data-y="">${filterY} <span class="x">×</span></button>` : ''}
    <span class="spacer"></span>
    <div class="seg" id="modeSeg">
      <button class="${mode === 'ex' ? 'is-on' : ''}" data-m="ex">Exámenes</button>
      <button class="${mode === 'all' ? 'is-on' : ''}" data-m="all">Todo el material</button>
    </div>
    <button class="btn btn--sm" id="randomExam" title="Abrir un examen al azar que no hayas hecho">${icon('dice')}Al azar</button>
    ${s.pack ? `<a class="btn btn--sm btn--ghost" href="${esc(s.pack.u)}" download title="Todos los años en un zip">${icon('download')}Todo (${fmtSize(s.pack.sz)})</a>` : ''}
  </div>

  <div id="years">${(filterY ? [filterY] : showAll ? years : years.slice(0, 2)).map(yearBlock).join('') || '<div class="empty">No hay documentos</div>'}</div>
  ${!filterY && !showAll && years.length > 2 ? `<div class="more-years"><button class="btn" id="moreYears">${icon('layers')}Ver los ${years.length - 2} años anteriores (${years[years.length - 1]}–${years[2]})</button></div>` : ''}`;

  drawMap();
  bindSubjectHead(main);
  $('.toolbar').onclick = (e) => { const c = e.target.closest('[data-y]'); if (c) go(`/a/${id}`, { y: c.dataset.y, m: mode !== 'ex' ? mode : '' }, { replace: true }); };
  $('#modeSeg').onclick = (e) => { const c = e.target.closest('[data-m]'); if (c) go(`/a/${id}`, { y: filterY || '', m: c.dataset.m !== 'ex' ? c.dataset.m : '', todo: showAll ? '1' : '' }, { replace: true }); };
  $('#randomExam').onclick = () => {
    const pool = exams.filter((d) => !store.isDone(d.id));
    const list = pool.length ? pool : exams;
    if (list.length) view(list[Math.floor(Math.random() * list.length)].id);
  };
  $('#amap').addEventListener('click', (e) => {
    const y = e.target.closest('[data-goy]');
    if (!y) return;
    if (!$('#y' + y.dataset.goy)) { go(`/a/${id}`, { y: y.dataset.goy, m: mode !== 'ex' ? mode : '' }, { replace: true }); }
    requestAnimationFrame(() => $('#y' + y.dataset.goy)?.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' }));
  });
  const my = $('#moreYears'); if (my) my.onclick = () => { go(`/a/${id}`, { m: mode !== 'ex' ? mode : '', todo: '1' }, { replace: true }); };
  bindExamCards(main);
}

// Mapa del archivo: una fila por año, una baldosa por examen (estado: hecho / favorito / nota)
function drawMap() {
  const el = $('#amap');
  if (!el || !mapState) return;
  const { exams } = mapState;
  const years = [...new Set(exams.map((d) => d.y))].sort((a, b) => b - a);
  const done = exams.filter((d) => store.isDone(d.id)).length;
  const kinds = [...new Set(exams.map((d) => convo(d.cl).k))];
  const order = ['ord', 'ext', 'res', 'mod', 'otr'];
  const labels = { ord: 'Ordinaria / junio', ext: 'Extraordinaria / sept.', res: 'Reserva', mod: 'Modelo', otr: 'Otro' };
  el.innerHTML = `
    <div class="amap__head">
      <div><h2>Mapa de exámenes</h2><p class="muted small">Cada baldosa es un examen real. Ábrelo, resuélvelo y márcalo como hecho para iluminar el mapa.</p></div>
      <div class="amap__score">${ring(exams.length ? done / exams.length : 0, { size: 54, stroke: 6, label: `<b>${done}</b>` })}<span><b>${done} de ${exams.length}</b><small>exámenes hechos</small></span></div>
    </div>
    <div class="amap__legend">${order.filter((k) => kinds.includes(k)).map((k) => `<span><i class="ct-${k}"></i>${labels[k]}</span>`).join('')}<span><i class="is-done"></i>Hecho</span></div>
    <div class="amap__rows">${years.map((y) => {
      const ex = exams.filter((d) => d.y === y).sort((a, b) => a.co - b.co || a.cl.localeCompare(b.cl));
      const dn = ex.filter((d) => store.isDone(d.id)).length;
      return `<div class="amap__row"><button class="amap__y" data-goy="${y}" title="Ir a ${y}">${y}</button>
        <div class="amap__tiles">${ex.map((d) => { const k = convo(d.cl).k; const isD = store.isDone(d.id), isF = store.isFav(d.id), hasN = !!store.note(d.id);
          return `<button class="xt ct-${k} ${isD ? 'is-done' : ''}" data-open="${d.id}" title="${esc(d.cl)}${isD ? ' · hecho' : ''}${isF ? ' · favorito' : ''}">${isD ? icon('check') : ''}<span>${esc(shortLabel(d.cl))}</span>${isF ? '<i class="xt__fav"></i>' : ''}${hasN ? '<i class="xt__note"></i>' : ''}</button>`; }).join('')}</div>
        <span class="amap__n ${dn === ex.length ? 'is-full' : ''}">${dn}/${ex.length}</span></div>`;
    }).join('')}</div>`;
}
function refreshMap() { if ($('#amap')) drawMap(); }

function extraRow(d) {
  const ic = d.k === 'au' ? 'music' : d.k === 'cr' ? 'key' : d.k === 'or' ? 'compass' : 'file';
  return `<div class="extra">${icon(ic)}<span class="name" title="${esc(d.t)}">${esc(KIND[d.k]?.label)} · ${esc(d.cl)} — ${esc(d.t)}</span>
    <span class="ext-tag">${esc(d.x)}</span><span class="muted small">${fmtSize(d.sz)}</span>
    <button class="btn btn--xs btn--ghost" data-open="${d.id}" aria-label="Ver">${icon('eye')}</button>
    <a class="btn btn--xs btn--ghost" href="${esc(d.u)}" download aria-label="Descargar">${icon('download')}</a></div>`;
}

// ---------------------------------------------------------------- Progreso
export function progressTabs(active) {
  return `<div class="seg seg--lg ptabs" role="tablist">
    <a href="#/estudio" class="${active === 'p' ? 'is-on' : ''}" role="tab" aria-selected="${active === 'p'}">${icon('chart')}Mi progreso</a>
    <a href="#/admision" class="${active === 'n' ? 'is-on' : ''}" role="tab" aria-selected="${active === 'n'}">${icon('cap')}Calcula tu nota</a>
  </div>`;
}

function renderStudy() {
  document.title = 'Mi progreso · Archivo PAU Andalucía';
  const st = store.get();
  const act = activity(st);
  const lv = level(totalXP(st));
  const stk = streak(act);
  const favs = Object.entries(st.fav).sort((a, b) => b[1] - a[1]).map(([id]) => getDoc(id)).filter(Boolean);
  const notes = Object.entries(st.notes).sort((a, b) => b[1].ts - a[1].ts).map(([id, n]) => ({ d: getDoc(id), n })).filter((x) => x.d);
  const doneCount = Object.keys(st.done).length;
  const subs = db.subjects.map((s) => ({ s, st: subjectStats(s.id, st) }))
    .filter((r) => store.isMine(r.s.id) || r.st.done || r.st.seen)
    .sort((a, b) => (store.isMine(b.s.id) - store.isMine(a.s.id)) || (b.st.pct + b.st.mastery) - (a.st.pct + a.st.mastery));
  const prefs = store.prefs();

  main.innerHTML = `
  <div class="page-head rv">
    <div><div class="eyebrow">${icon('chart')}Progreso</div><h1>Tu camino a la PAU</h1>
    <p>Cada ejercicio suma. Todo se guarda en este navegador: exporta una copia para pasarla a otro dispositivo.</p></div>
    ${progressTabs('p')}
  </div>

  <section class="lvhero rv">
    <div class="lvhero__ring">${ring(lv.pct, { size: 140, stroke: 11, label: `<small>Nivel</small><b>${lv.n}</b>` })}</div>
    <div class="lvhero__t">
      <div class="eyebrow">${esc(lv.title)}</div>
      <h2><span class="gradtext" data-count="${lv.xp}">0</span> XP</h2>
      <div class="xpbar xpbar--lg"><i style="width:${Math.round(lv.pct * 100)}%"></i></div>
      <p class="muted small">${lv.next} XP para el nivel ${lv.n + 1}. Ejercicio bien: +15 · regular: +10 · mal: +5 (equivocarse también cuenta) · examen completo: +100 · simulacro: +30</p>
    </div>
    <div class="lvhero__stats">
      <div class="mini mini--fire">${icon('flame')}<div><b>${stk}</b><span>racha actual</span></div></div>
      <div class="mini">${icon('trend')}<div><b>${bestStreak(act)}</b><span>mejor racha</span></div></div>
      <div class="mini">${icon('checkCircle')}<div><b>${doneCount}</b><span>exámenes hechos</span></div></div>
      <div class="mini">${icon('brain')}<div><b>${(st.log || []).length}</b><span>ejercicios</span></div></div>
    </div>
  </section>

  <div class="study-grid section">
    <div class="card card--pad rv">
      <div class="sec-head"><h3>Actividad</h3><span class="muted small">últimos 6 meses</span></div>
      ${heatCal(act, today(), 26, goal())}
      <div class="legend" style="margin-top:10px">Menos <i class="hc-0"></i><i class="hc-1"></i><i class="hc-2"></i><i class="hc-3"></i><i class="hc-4"></i> Meta cumplida</div>
    </div>
    <div class="card card--pad rv" id="ajustes">
      <div class="sec-head"><h3>Ajustes de estudio</h3></div>
      <label class="field">Meta diaria (ejercicios)<input class="input" type="number" id="pGoal" min="1" max="100" value="${goal()}"></label>
      <p class="muted small" style="margin:4px 0 12px">Un examen completo marcado como hecho cuenta como 5.</p>
      <label class="field">Fecha de la PAU<input class="input" type="date" id="pPau" value="${esc(prefs.pau || DEFAULT_PAU)}"></label>
      <p class="muted small" style="margin:4px 0 12px">Por defecto, una fecha aproximada. Cámbiala cuando se publique el calendario oficial.</p>
      <div class="row"><button class="btn btn--sm" id="exportBtn">${icon('download')}Exportar</button>
      <label class="btn btn--sm">${icon('refresh')}Importar<input type="file" accept=".json" id="importFile" hidden></label></div>
    </div>
  </div>

  <section class="section"><div class="sec-head"><h2>Por asignatura</h2><a class="btn btn--sm btn--ghost" href="#/asignaturas">${icon('star')}Elegir mis asignaturas</a></div>
    ${subs.length ? `<div class="sprog">${subs.map(({ s, st: x }) => `
      <div class="sprog__i rv" style="${vars(s)}">
        ${badge(s, 42)}
        <div class="sprog__t"><a href="#/a/${s.id}">${esc(s.name)}</a>
          <div class="sprog__bars">
            <div title="Exámenes hechos"><span>Exámenes</span><span class="pbar"><i style="width:${Math.round(x.pct * 100)}%"></i></span><b>${x.done}/${x.total}</b></div>
            <div title="Dominio medio de los ejercicios practicados"><span>Dominio</span><span class="pbar pbar--alt"><i style="width:${Math.round(x.mastery * 100)}%"></i></span><b>${Math.round(x.mastery * 100)}%</b></div>
          </div></div>
        <a class="btn btn--sm ${x.due ? 'btn--primary' : ''}" href="#/practica/${s.id}">${icon('brain')}${x.due ? `${x.due} repasos` : 'Practicar'}</a>
      </div>`).join('')}</div>` : `<div class="empty">Elige tus asignaturas o empieza a practicar para ver tu avance aquí.</div>`}
  </section>

  <section class="section"><div class="sec-head"><h2>Favoritos <span class="count">${favs.length}</span></h2></div>
    ${favs.length ? `<div class="grid exams">${favs.map((d) => examCard(d, { withSubject: true })).join('')}</div>` : `<div class="empty">Pulsa la estrella en cualquier examen para guardarlo aquí.</div>`}
  </section>

  <div class="study-grid section">
    <div class="card card--pad">
      <h3 style="margin-bottom:8px">Notas <span class="count">${notes.length}</span></h3>
      ${notes.length ? notes.map(({ d, n }) => `<div class="list-item">${badge(subj(d.s), 30)}<div class="grow"><a href="javascript:void 0" data-open="${d.id}">${esc(subj(d.s).name)} · ${d.y} · ${esc(d.cl)}</a><div class="note-preview">${esc(n.text)}</div></div><span class="muted small">${fmtDate(n.ts)}</span></div>`).join('')
        : `<p class="muted small">Abre un examen y pulsa ${icon('note').replace('<svg', '<svg style="display:inline;width:14px;vertical-align:-2px"')} para tomar notas.</p>`}
    </div>
    <div class="card card--pad">
      <h3 style="margin-bottom:8px">Simulacros recientes</h3>
      ${st.sims.length ? st.sims.slice(0, 8).map((sm) => `<div class="list-item">${badge(subj(sm.s) || sm.s, 30)}<div class="grow"><a href="#/simulacro?s=${sm.s}&seed=${encodeURIComponent(sm.seed)}">${esc(subj(sm.s)?.name || sm.s)}</a><div class="muted small">${sm.n} ejercicios · ${fmtDate(sm.ts)}</div></div>
        <button class="btn btn--xs btn--ghost" data-delsim="${sm.id}" title="Borrar" aria-label="Borrar">${icon('trash')}</button></div>`).join('')
        : `<p class="muted small">Aún no has generado simulacros. <a href="#/simulacro">Crea uno</a>.</p>`}
    </div>
  </div>`;

  bindExamCards(main);
  $('#exportBtn').onclick = () => {
    const blob = new Blob([store.exportJSON()], { type: 'application/json' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'mi-estudio-pau.json'; a.click();
  };
  $('#importFile').onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { store.importJSON(await f.text()); toast('Datos importados'); renderStudy(); updateChrome(); } catch (err) { toast('Archivo no válido'); }
  };
  $('#pGoal').onchange = (e) => { const v = Math.max(1, Math.min(100, +e.target.value || DEFAULT_GOAL)); store.setPref('goal', v); e.target.value = v; toast(`Meta diaria: ${v} ejercicios`); };
  $('#pPau').onchange = (e) => { if (e.target.value) { store.setPref('pau', e.target.value); toast(`Quedan ${daysToPau()} días para la PAU`); } };
  main.onclick = (e) => { const b = e.target.closest('[data-delsim]'); if (b) { store.removeSim(b.dataset.delsim); renderStudy(); } };
  if (location.hash.includes('#ajustes')) setTimeout(() => $('#ajustes')?.scrollIntoView({ block: 'center' }), 50);
}

// ---------------------------------------------------------------- Paleta (Ctrl+K)
const PAGES = [
  ['Hoy', '#/', 'sparkle'], ['Asignaturas', '#/asignaturas', 'book'], ['Entrenar', '#/entrenar', 'play'],
  ['Practicar (repaso espaciado)', '#/practica', 'brain'], ['Crear simulacro', '#/simulacro', 'dice'], ['¿Qué puede caer?', '#/analisis', 'trend'],
  ['Buscar en los exámenes', '#/buscar', 'search'], ['Mi progreso', '#/estudio', 'chart'], ['Calcula tu nota de admisión', '#/admision', 'cap'],
];
function openPalette() {
  const el = $('#palette');
  el.hidden = false;
  el.innerHTML = `<div class="palette__box" role="dialog" aria-modal="true" aria-label="Buscar"><div class="palette__in">${icon('search')}<input class="input" placeholder="Asignatura, sección o tema a buscar en los exámenes…" aria-label="Buscar"><kbd class="kbd">Esc</kbd></div><div class="palette__list" role="listbox"></div></div>`;
  const inp = $('input', el), list = $('.palette__list', el);
  let sel = 0, items = [];
  const draw = () => {
    const raw = inp.value.trim(), t = norm(raw);
    const subs = db.subjects.filter((s) => !t || norm(s.name).includes(t))
      .sort((a, b) => store.isMine(b.id) - store.isMine(a.id));
    const shown = t ? subs : subs.filter((s) => store.isMine(s.id)).concat(store.my().length ? [] : subs.slice(0, 6));
    items = [];
    shown.forEach((s) => items.push({ g: t ? 'Asignaturas' : 'Mis asignaturas', href: `#/a/${s.id}`, html: `${badge(s, 30)}<span>${esc(s.name)}</span><small>${examsOf(s.id).length} exámenes</small>` }));
    if (t && subs.length) {
      const s = subs[0];
      items.push({ g: 'Acciones', href: `#/practica/${s.id}`, html: `${badge(s, 30)}<span>Practicar <b>${esc(s.name)}</b></span><small>Repaso</small>` });
      items.push({ g: 'Acciones', href: `#/simulacro?s=${s.id}`, html: `${badge(s, 30)}<span>Simulacro de <b>${esc(s.name)}</b></span><small>Simulacro</small>` });
      items.push({ g: 'Acciones', href: `#/analisis/${s.id}`, html: `${badge(s, 30)}<span>¿Qué cae en <b>${esc(s.name)}</b>?</span><small>Análisis</small>` });
    }
    PAGES.filter(([l]) => !t || norm(l).includes(t)).forEach(([l, h, ic]) => items.push({ g: 'Ir a', href: h, html: `<span class="palette__ic">${icon(ic)}</span><span>${esc(l)}</span>` }));
    if (t) items.push({ g: 'Texto completo', href: `#/buscar?q=${encodeURIComponent(raw)}`, html: `<span class="palette__ic">${icon('search')}</span><span>Buscar «${esc(raw)}» en todos los exámenes</span><small>Enter</small>` });
    sel = Math.max(0, Math.min(sel, items.length - 1));
    let lastG = '';
    list.innerHTML = items.map((it, i) => { const h = it.g !== lastG ? `<div class="palette__g">${esc(it.g)}</div>` : ''; lastG = it.g; return `${h}<a class="palette__item ${i === sel ? 'sel' : ''}" href="${it.href}" role="option" aria-selected="${i === sel}">${it.html}</a>`; }).join('') || '<div class="muted" style="padding:14px">Sin resultados</div>';
    list.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  };
  const close = () => { el.hidden = true; el.innerHTML = ''; };
  inp.oninput = () => { sel = 0; draw(); };
  inp.onkeydown = (e) => {
    if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, items.length - 1); draw(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
    else if (e.key === 'Enter' && items[sel]) { location.hash = items[sel].href.slice(1); close(); }
    else if (e.key === 'Escape') close();
  };
  el.onclick = (e) => { if (e.target === el || e.target.closest('.palette__item')) close(); };
  draw(); inp.focus();
}

// ---------------------------------------------------------------- Chrome: racha, XP, tema
function updateChrome() {
  const act = activity();
  const n = streak(act);
  const chip = $('#streakChip');
  chip.hidden = false;
  chip.classList.toggle('is-cold', !act.has(today()));
  chip.innerHTML = `${icon('flame')}<b>${n}</b>`;
  chip.title = n ? `${n} día${n > 1 ? 's' : ''} seguidos estudiando${act.has(today()) ? '' : ' · ¡estudia hoy para no perderla!'}` : 'Empieza tu racha hoy';
}

let lastPt = null;
let lastToday = 0, lastLevel = 0;
function onXP(e) {
  const { xp, label } = e.detail || {};
  const at = lastPt && Date.now() - lastPt.t < 1500 ? lastPt : null;
  xpPop(xp, label, at);
  const act = activity();
  const tc = todayCount(act), g = goal();
  const lv = level().n;
  if (lastToday < g && tc >= g) { setTimeout(() => { confetti({ n: 160 }); toast(`¡Meta diaria cumplida! ${g} ejercicios hoy`); }, 250); }
  else if (lv > lastLevel && lastLevel) { setTimeout(() => { confetti({ n: 200, spread: 1.4 }); toast(`¡Nivel ${lv}! Ahora eres «${level().title}»`); }, 250); }
  else if (xp >= 100) confetti({ x: at?.x, y: at?.y, n: 80 });
  lastToday = tc; lastLevel = lv;
  updateChrome();
}

function initChrome() {
  document.body.insertAdjacentHTML('afterbegin', SVG_DEFS);
  $('#themeToggle').onclick = () => {
    const nxt = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    const apply = () => { document.documentElement.dataset.theme = nxt; };
    if (document.startViewTransition && !reduced()) document.startViewTransition(apply); else apply();
    try { localStorage.setItem('pau.theme', nxt); } catch (e) { /* */ }
  };
  $('#openPalette').onclick = openPalette;
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
    else if (e.key === '/' && !e.target.matches('input,textarea,select') && !isOpen()) { e.preventDefault(); openPalette(); }
  });
  document.addEventListener('pointerdown', (e) => { lastPt = { x: e.clientX, y: e.clientY, t: Date.now() }; }, { passive: true });
  window.addEventListener('pau:xp', onXP);
  // Efectos de aparición y contadores en todo lo que se pinte en <main>
  let pend = 0;
  new MutationObserver(() => {
    if (pend) return;
    pend = requestAnimationFrame(() => {
      pend = 0; reveal(main);
      const fresh = main.querySelectorAll('[data-count]:not([data-counted])');
      fresh.forEach((x) => x.setAttribute('data-counted', '1'));
      if (fresh.length) countUp({ querySelectorAll: () => fresh });
    });
  }).observe(main, { childList: true, subtree: true });
  const sh = () => document.body.classList.toggle('is-scrolled', scrollY > 8);
  addEventListener('scroll', sh, { passive: true }); sh();
}

async function boot() {
  initChrome();
  try {
    await loadCatalog();
  } catch (e) {
    main.innerHTML = `<div class="empty"><h3>No se pudo cargar el catálogo</h3>
      <p>Abre la web con un servidor local (no con file://):<br><code>python3 -m http.server -d web 8000</code></p></div>`;
    return;
  }
  lastToday = todayCount(); lastLevel = level().n;
  updateChrome();
  window.addEventListener('hashchange', route);
  route();
}
boot();
