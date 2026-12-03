// Práctica con repaso espaciado: un ejercicio cada vez, solución y autoevaluación
// (mal / regular / bien). Las cajas Leitner deciden cuándo vuelve a salir.
import { esc, icon, shuffle, toast, $, $$ } from './util.js?v=20261202c';
import { db, subj, doc as getDoc } from './data.js?v=20261202c';
import { store } from './store.js?v=20261202c';
import { view, go, subjectIcon, subjectHead, subjectPicker, bindSubjectHead } from './app.js?v=20261202c';
import { activity, todayCount, goal, streak } from './progress.js?v=20261202c';
import { confetti } from './fx.js?v=20261202c';
import { onSwipe, isTouch } from './gestures.js?v=20261202c';
import { loadUnits, preferredMode, topicsOf, topicLabel, unitSource, topicChips, renderUnit, renderSolution, showSimilar } from './units.js?v=20261202c';

const YEARS = [['all', 'Todos los años', 0], ['2020', 'Desde 2020', 2020], ['2025', 'Formato actual', 2025]];
const DAY = 864e5;
let P = null;
let keyHandler = null;

export async function renderPractica(main, sid, q) {
  if (keyHandler) { document.removeEventListener('keydown', keyHandler); keyHandler = null; }
  if (!sid) return renderPicker(main);
  const s = subj(sid);
  if (!s) { main.innerHTML = '<div class="empty">Asignatura no encontrada</div>'; return; }
  document.title = `Practicar · ${s.name}`;
  main.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Preparando ejercicios de ${esc(s.name)}…</p></div>`;
  const units = await loadUnits(sid);
  if (!document.body.contains(main)) return;
  if (!units.ex.length && !units.sec.length) {
    main.innerHTML = `${subjectHead(s, 'pr')}<div class="empty"><h3>Aún no hay ejercicios detectados para ${esc(s.name)}</h3>
      <p>Sus exámenes son escaneados o no se han podido dividir. Puedes practicar con los exámenes completos.</p>
      <p style="margin-top:14px"><a class="btn btn--primary" href="#/a/${sid}">Ver exámenes</a></p></div>`;
    return;
  }
  let mode = q.get('mode') || preferredMode(sid, units);
  if (!units[mode].length) mode = mode === 'ex' ? 'sec' : 'ex';
  P = { sid, s, units, mode, topic: q.get('t') || '', from: +(q.get('from') || 0), cur: null, prev: null, shown: false, ses: { n: 0, ok: 0, combo: 0, best: 0, xp: 0 } };
  drawShell(main);
  next();
  keyHandler = (e) => {
    if (!P || document.querySelector('.viewer.open, .modal') || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey) return;
    if ((e.key === ' ' || e.key === 'Enter') && !P.shown) { e.preventDefault(); reveal(); }
    else if (P.shown && ['1', '2', '3'].includes(e.key)) rate(['mal', 'regular', 'bien'][+e.key - 1]);
    else if (e.key === 's' || e.key === 'S') next();
    else if (e.key === 'p' || e.key === 'P') similar();
  };
  document.addEventListener('keydown', keyHandler);
}

const back = () => `<div class="eyebrow"><a href="#/practica">Practicar</a></div>`;

// ---------------------------------------------------------------- selector
function srsBySubject() {
  const now = Date.now(), out = {};
  for (const c of Object.values(store.get().srs)) {
    const o = out[c.s] ||= { seen: 0, due: 0, master: 0 };
    o.seen++; if (c.due <= now) o.due++; if (c.b >= 4) o.master++;
  }
  return out;
}

function renderPicker(main) {
  document.title = 'Practicar · Archivo PAU Andalucía';
  const by = srsBySubject();
  const total = Object.values(by).reduce((a, o) => ({ seen: a.seen + o.seen, due: a.due + o.due, master: a.master + o.master }), { seen: 0, due: 0, master: 0 });
  const meta = (s) => {
    const o = by[s.id];
    return o ? `${o.seen} vistos · ${o.master} dominados${o.due ? ` · <b>${o.due} para hoy</b>` : ''}` : (s.topics ? `${s.topics.length} temas` : 'Por bloques');
  };
  main.innerHTML = `
  <div class="page-head rv"><div><div class="eyebrow">${icon('brain')}Repaso espaciado</div><h1>Practica ejercicio a ejercicio</h1>
    <p>Te mostramos un ejercicio real, lo intentas, miras la solución y te puntúas. Los que fallas vuelven pronto; los que dominas, cada vez más tarde.</p></div></div>
  <div class="stats" style="margin-bottom:8px">
    <div class="stat rv"><b data-count="${total.due}">0</b><span>para repasar hoy</span></div>
    <div class="stat rv"><b data-count="${total.seen}">0</b><span>ejercicios vistos</span></div>
    <div class="stat rv"><b data-count="${total.master}">0</b><span>dominados</span></div>
    <div class="stat rv"><b data-count="${streak()}">0</b><span>días seguidos</span></div>
  </div>
  ${subjectPicker((s) => `#/practica/${s.id}`, meta)}`;
}

// ---------------------------------------------------------------- sesión
function pool() {
  return P.units[P.mode].filter((u) => u.y >= P.from && (!P.topic || (u.tp || []).includes(P.topic)));
}

function queue() {
  const now = Date.now();
  const cand = pool();
  const due = cand.filter((u) => { const c = store.card(u.id); return c && c.due <= now; }).sort((a, b) => store.card(a.id).due - store.card(b.id).due);
  const fresh = cand.filter((u) => !store.card(u.id));
  return { cand, due, fresh };
}

function pickNext() {
  const { due, fresh } = queue();
  const notPrev = (u) => u !== P.prev && u.d !== P.prev?.d;
  const d = due.find(notPrev) || due[0];
  if (d) return d;
  if (!fresh.length) return null;
  // nuevos: prioriza los que tienen solución y años recientes, con algo de azar
  const scored = shuffle(fresh.filter(notPrev).length ? fresh.filter(notPrev) : fresh).slice(0, 60)
    .map((u) => [u, (u.sol || getDoc(u.d)?.pr ? 2 : 0) + (u.y - 2009) / 8 + Math.random() * 2]);
  scored.sort((a, b) => b[1] - a[1]);
  return scored[0][0];
}

function setUrl() {
  const p = new URLSearchParams();
  if (P.topic) p.set('t', P.topic);
  if (P.from) p.set('from', P.from);
  if (P.mode !== preferredMode(P.sid, P.units)) p.set('mode', P.mode);
  const qs = p.toString();
  history.replaceState(null, '', `#/practica/${P.sid}${qs ? '?' + qs : ''}`);
}

function drawShell(main) {
  const s = P.s;
  main.innerHTML = `
  ${subjectHead(s, 'pr')}
  <div class="practice">
    <div>
      <div class="hud" id="pHud"></div>
      <div id="pCard"></div>
      <p class="muted small hint-keys" style="margin-top:12px;text-align:center"><span class="kbd">Espacio</span> ver solución · <span class="kbd">1</span> <span class="kbd">2</span> <span class="kbd">3</span> puntuar · <span class="kbd">S</span> saltar · <span class="kbd">P</span> parecidos</p>
      <p class="muted small hint-touch" style="margin-top:12px;text-align:center">Toca el ejercicio para ver la solución · desliza ← para saltar<br>Con la solución: desliza → si te salió bien, ← si te salió mal</p>
    </div>
    <aside class="practice__side">
      <div class="card card--pad" id="pFilters"></div>
      <div class="card card--pad" id="pMastery"></div>
    </aside>
  </div>`;
  bindSubjectHead(main);
  bindSwipe($('#pCard'));
  drawHud();
  drawFilters();
}

// Móvil: la tarjeta sigue al dedo. Sin solución, ← salta; con solución, → bien y ← mal.
function swipeAction(dir) {
  if (!dir || !P?.cur) return null;
  if (!P.shown) return dir < 0 ? { k: 'skip', label: 'Saltar' } : null;
  return dir > 0 ? { k: 'bien', label: 'Bien' } : { k: 'mal', label: 'Mal' };
}
function bindSwipe(box) {
  const card = () => $('.practice-card', box);
  onSwipe(box, {
    canStart: (e) => !!card() && !e.target.closest('button, a, input, select, textarea, .rate'),
    move(dx) {
      const c = card(); if (!c) return;
      const a = swipeAction(Math.sign(dx));
      const k = Math.min(1, Math.abs(dx) / (box.clientWidth * 0.28));
      c.classList.add('is-dragging');
      c.style.transform = `translateX(${a ? dx : dx * 0.25}px) rotate(${(a ? dx : dx * 0.25) / 40}deg)`;
      c.dataset.swipe = a ? a.k : '';
      c.style.setProperty('--sw', a ? k.toFixed(2) : 0);
      const tag = $('.swipe-tag', c); if (tag && a) tag.textContent = a.label;
    },
    end(dir) {
      const c = card(); if (!c) return;
      const a = swipeAction(dir);
      c.classList.remove('is-dragging');
      if (!a) { c.style.transform = ''; c.style.setProperty('--sw', 0); return; }
      c.style.transform = `translateX(${dir * box.clientWidth * 1.2}px) rotate(${dir * 12}deg)`;
      setTimeout(() => (a.k === 'skip' ? next() : rate(a.k)), 170);
    },
  });
}

// Marcador de la sesión: meta diaria, ejercicios de la sesión, racha de aciertos y XP
function drawHud() {
  const el = $('#pHud'); if (!el) return;
  const tc = todayCount(activity()), g = goal(), x = P.ses;
  el.innerHTML = `
    <span class="hud__item" title="Meta diaria">${icon('checkCircle')}<b>${tc}</b>/ ${g} hoy</span>
    <span class="hud__bar" title="Progreso hacia la meta de hoy"><i style="width:${Math.min(100, Math.round(tc / g * 100))}%"></i></span>
    <span class="hud__item" title="Ejercicios en esta sesión">${icon('brain')}<b>${x.n}</b> sesión</span>
    <span class="hud__item hud__combo ${x.combo >= 3 ? 'is-hot' : ''}" title="Aciertos seguidos">${icon('flame')}<b>${x.combo}</b> seguidos</span>
    <span class="hud__item" title="Puntos ganados en esta sesión">${icon('sparkle')}<b>+${x.xp}</b> XP</span>`;
}

function drawFilters() {
  const el = $('#pFilters');
  const tps = topicsOf(P.sid);
  const inMode = P.units[P.mode];
  const counts = {};
  inMode.forEach((u) => (u.tp || []).forEach((t) => { counts[t] = (counts[t] || 0) + 1; }));
  const hasEx = P.units.ex.length > 0, hasSec = P.units.sec.length > 0;
  el.innerHTML = `
    ${hasEx && hasSec ? `<div class="field-label">Unidad</div><div class="seg" id="pMode" style="margin-bottom:14px">
      <button class="${P.mode === 'ex' ? 'is-on' : ''}" data-m="ex">Ejercicios</button><button class="${P.mode === 'sec' ? 'is-on' : ''}" data-m="sec">Bloques</button></div>` : ''}
    <div class="field-label">Años</div>
    <div class="chips" id="pYears" style="margin-bottom:14px">${YEARS.map(([k, l, y]) => `<button class="chip ${P.from === y ? 'is-on' : ''}" data-y="${y}">${l}</button>`).join('')}</div>
    ${tps.length && Object.keys(counts).length ? `<div class="field-label">Tema</div>
    <div class="chips" id="pTopics"><button class="chip ${!P.topic ? 'is-on' : ''}" data-t="">Todos</button>${tps.filter(([id]) => counts[id]).map(([id, l]) => `<button class="chip ${P.topic === id ? 'is-on' : ''}" data-t="${id}">${esc(l)} <span class="n">${counts[id]}</span></button>`).join('')}</div>` : ''}`;
  el.onclick = (e) => {
    const m = e.target.closest('[data-m]'), y = e.target.closest('[data-y]'), t = e.target.closest('[data-t]');
    if (m) { P.mode = m.dataset.m; P.topic = ''; }
    else if (y) P.from = +y.dataset.y;
    else if (t) P.topic = t.dataset.t;
    else return;
    setUrl(); drawFilters(); next();
  };
  drawMastery();
}

function drawMastery() {
  const el = $('#pMastery');
  const tps = topicsOf(P.sid);
  const inMode = P.units[P.mode];
  const row = (label, us, key) => {
    const seen = us.filter((u) => store.card(u.id));
    const m = seen.length ? seen.reduce((a, u) => a + store.card(u.id).b, 0) / (seen.length * 5) : 0;
    return `<button class="mastery-row ${key !== undefined && P.topic === key ? 'is-on' : ''}" ${key !== undefined ? `data-t="${key}"` : ''}>
      <span class="mastery-row__l">${esc(label)}</span><span class="mastery-row__n">${seen.length}/${us.length}</span>
      <span class="mastery-bar"><i style="width:${Math.round(m * 100)}%"></i><i class="cov" style="width:${Math.round(seen.length / Math.max(1, us.length) * 100)}%"></i></span></button>`;
  };
  const rows = tps.map(([id, l]) => [l, inMode.filter((u) => (u.tp || []).includes(id)), id]).filter(([, us]) => us.length);
  const { due, fresh } = queue();
  el.innerHTML = `<div class="row" style="margin-bottom:10px"><b>Tu dominio</b><span class="spacer"></span><span class="muted small">${due.length} para hoy · ${fresh.length} nuevos</span></div>
    ${row('Todo', inMode)}
    ${rows.map(([l, us, id]) => row(l, us, id)).join('')}
    <p class="muted small" style="margin-top:10px">Barra de color: nivel medio de lo que has visto. Gris: parte del tema que ya has visto.</p>
    <button class="btn btn--xs btn--ghost" id="pReset" style="margin-top:6px">${icon('trash')}Reiniciar progreso</button>`;
  el.onclick = (e) => {
    const t = e.target.closest('[data-t]');
    if (t) { P.topic = P.topic === t.dataset.t ? '' : t.dataset.t; setUrl(); drawFilters(); next(); return; }
    if (e.target.closest('#pReset') && confirm(`¿Borrar el progreso de práctica de ${P.s.name}?`)) { store.resetSrs(P.sid); drawMastery(); next(); }
  };
}

function next() {
  P.prev = P.cur;
  P.cur = pickNext();
  P.shown = false;
  drawCard();
}

function intervalHint(r) {
  const c = store.card(P.cur.id) || { b: 0 };
  const b = r === 'bien' ? Math.min(5, c.b + 1) : r === 'regular' ? Math.max(1, c.b) : 0;
  const days = [0, 1, 3, 7, 16, 35][b] * (r === 'regular' ? 0.6 : 1);
  if (!days) return '10 min';
  return days < 1.5 ? 'mañana' : `${Math.round(days)} días`;
}

function drawCard() {
  const el = $('#pCard');
  const u = P.cur;
  if (!u) {
    const { cand } = queue();
    const upcoming = cand.map((x) => store.card(x.id)).filter(Boolean).sort((a, b) => a.due - b.due)[0];
    el.innerHTML = `<div class="card empty" style="padding:60px 24px"><div class="feature__icon" style="margin:0 auto 14px">${icon('checkCircle')}</div>
      <h3>${cand.length ? '¡Al día!' : 'No hay ejercicios con este filtro'}</h3>
      <p>${cand.length ? `Has visto todos los ejercicios de esta selección.${upcoming ? ` El próximo repaso es ${new Date(upcoming.due).toLocaleString('es-ES', { weekday: 'long', hour: '2-digit', minute: '2-digit' })}.` : ''}` : 'Prueba con otro tema o más años.'}</p>
      <p style="margin-top:14px"><a class="btn" href="#/simulacro?s=${P.sid}">${icon('dice')}Hacer un simulacro</a></p></div>`;
    return;
  }
  const c = store.card(u.id);
  el.innerHTML = `
  <article class="card practice-card is-flip"><span class="swipe-tag" aria-hidden="true"></span>
    <div class="practice-card__head">
      <div style="min-width:0">
        <div class="row" style="gap:6px;flex-wrap:wrap">${c ? `<span class="badge ${c.due <= Date.now() ? 'badge--accent' : ''}">Repaso · nivel ${c.b}/5</span>` : '<span class="badge badge--brand">Nuevo</span>'}${topicChips(u)}</div>
        <div class="ex-title" style="margin-top:6px">${esc(unitSource(u))}</div>
      </div>
      <span class="spacer"></span>
      <button class="btn btn--xs btn--ghost" data-act="sim" title="Ejercicios parecidos (P)">${icon('layers')}Parecidos</button>
      <button class="btn btn--xs btn--ghost" data-act="orig" title="Abrir el examen original">${icon('external')}</button>
    </div>
    <div class="ex-canvas" data-canvas></div>
    <div class="ex-sol" hidden></div>
    <div class="practice-card__foot">
      <div data-step="ask" class="row" style="justify-content:center;gap:10px">
        <button class="btn" data-act="skip">Saltar</button>
        <button class="btn btn--primary btn--lg" data-act="show">${icon('key')}Ver solución</button>
      </div>
      <div data-step="rate" hidden>
        <p class="muted small" style="text-align:center;margin-bottom:8px">¿Qué tal te ha salido?</p>
        <div class="rate">
          <button class="rate__btn rate__btn--bad" data-r="mal"><b>Mal</b><span>vuelve en ${intervalHint('mal')}</span><kbd>1</kbd></button>
          <button class="rate__btn rate__btn--mid" data-r="regular"><b>Regular</b><span>vuelve en ${intervalHint('regular')}</span><kbd>2</kbd></button>
          <button class="rate__btn rate__btn--ok" data-r="bien"><b>Bien</b><span>vuelve en ${intervalHint('bien')}</span><kbd>3</kbd></button>
        </div>
      </div>
    </div>
  </article>`;
  renderUnit(u, $('[data-canvas]', el));
  el.onclick = (e) => {
    // En pantallas táctiles, tocar el ejercicio muestra la solución
    if (!P.shown && isTouch() && e.target.closest('[data-canvas]') && !e.target.closest('a, button')) return reveal();
    const b = e.target.closest('[data-act],[data-r]'); if (!b) return;
    if (b.dataset.r) return rate(b.dataset.r);
    const a = b.dataset.act;
    if (a === 'show') reveal();
    else if (a === 'skip') next();
    else if (a === 'orig') view(u.d, u.segs[0]?.p || 1);
    else if (a === 'sim') similar();
  };
}

function reveal() {
  if (!P.cur || P.shown) return;
  P.shown = true;
  const el = $('#pCard');
  const box = $('.ex-sol', el); box.hidden = false;
  renderSolution(P.cur, box, (id, p) => view(id, p));
  $('[data-step="ask"]', el).hidden = true;
  $('[data-step="rate"]', el).hidden = false;
}

function rate(r) {
  if (!P.cur) return;
  const hint = intervalHint(r);
  const x = P.ses;
  x.n++; x.xp += r === 'bien' ? 15 : r === 'regular' ? 10 : 5;
  if (r === 'bien') { x.ok++; x.combo++; x.best = Math.max(x.best, x.combo); } else x.combo = 0;
  const c = store.rate(P.cur.id, P.sid, r);
  if (r === 'bien' && [3, 5, 10, 15, 20].includes(x.combo)) {
    setTimeout(() => { confetti({ n: 40 + x.combo * 6, y: innerHeight * 0.45 }); toast(`¡${x.combo} seguidos! Estás en racha`); }, 120);
  } else {
    toast(r === 'mal' ? 'Volverá en unos minutos' : `Nivel ${c.b}/5 · vuelve ${hint === 'mañana' ? 'mañana' : 'en ' + hint}`);
  }
  drawHud();
  drawMastery();
  next();
}

function similar() {
  if (!P.cur) return;
  if (!P.cur.sm?.length) { toast('No hay ejercicios parecidos para este'); return; }
  showSimilar(P.cur, {
    onOpen: (id, p) => view(id, p),
    onUse: (x) => { P.prev = P.cur; P.cur = x; P.shown = false; drawCard(); },
  });
}
