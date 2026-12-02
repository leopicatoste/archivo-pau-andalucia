// Buscador de texto completo sobre exámenes, criterios y orientaciones.
import { esc, icon, norm, debounce, $ } from './util.js?v=20261202c';
import { badge } from './theme.js?v=20261202c';
import { db, subj, doc as getDoc, KIND, textsOf } from './data.js?v=20261202c';
import { view, go, subjectHead, bindSubjectHead } from './app.js?v=20261202c';

// Caché de textos normalizados por asignatura: { docId: [{raw, n}] }
const normCache = new Map();
export async function normTexts(s) {
  if (!normCache.has(s)) {
    normCache.set(s, textsOf(s).then((t) => {
      const out = {};
      for (const [id, pages] of Object.entries(t)) out[id] = pages.map((raw) => ({ raw, n: norm(raw) }));
      return out;
    }));
  }
  return normCache.get(s);
}

// Divide la consulta en términos; admite "frases entre comillas".
export function parseQuery(q) {
  const terms = [];
  String(q).replace(/"([^"]+)"|(\S+)/g, (_, ph, w) => { const t = norm(ph || w).trim(); if (t.length > 1) terms.push(t); });
  return terms;
}

function snippet(raw, nrm, term, terms) {
  const i = nrm.indexOf(term);
  if (i < 0) return null;
  const a = Math.max(0, i - 90), b = Math.min(raw.length, i + term.length + 120);
  let s = raw.slice(a, b).replace(/\s+/g, ' ');
  let html = esc(s);
  // resaltado (sobre texto normalizado para ignorar tildes)
  const ns = norm(s);
  const marks = [];
  for (const t of terms) { let j = 0; while ((j = ns.indexOf(t, j)) >= 0) { marks.push([j, j + t.length]); j += t.length; } }
  marks.sort((x, y) => x[0] - y[0]);
  if (marks.length) {
    let out = '', last = 0;
    for (const [x, y] of marks) { if (x < last) continue; out += esc(s.slice(last, x)) + '<mark>' + esc(s.slice(x, y)) + '</mark>'; last = y; }
    html = out + esc(s.slice(last));
  }
  return (a > 0 ? '…' : '') + html + (b < raw.length ? '…' : '');
}

export function searchDocs(texts, terms, filter = () => true, phrase = '') {
  const res = [];
  for (const [id, pages] of Object.entries(texts)) {
    const d = getDoc(id);
    if (!d || !filter(d)) continue;
    let score = 0; const hitsPages = [];
    const all = terms.every((t) => pages.some((p) => p.n.includes(t)));
    if (!all) continue;
    pages.forEach((p, i) => {
      let c = 0; for (const t of terms) { let j = 0; while ((j = p.n.indexOf(t, j)) >= 0) { c++; j += t.length; } }
      if (phrase && terms.length > 1) { let j = 0; while ((j = p.n.indexOf(phrase, j)) >= 0) { c += 10; j += phrase.length; } }
      if (c) { score += c; hitsPages.push({ i, c }); }
    });
    res.push({ d, score, hitsPages, pages });
  }
  return res;
}

export async function renderSearch(main, q) {
  const query = q.get('q') || '';
  const s = q.get('s') || '';
  const k = q.get('k') || 'ex';
  const y0 = +(q.get('y0') || 0), y1 = +(q.get('y1') || 0);
  const years = db.years;

  main.innerHTML = `
  ${s && subj(s) ? subjectHead(subj(s), 'bu', { sub: 'Busca palabras o «frases entre comillas» en todos sus exámenes y criterios.' }) : `<div class="page-head">
    <div><div class="eyebrow">${icon('search')}Texto completo</div><h1>Buscar en los exámenes</h1>
    <p>Busca palabras o «frases entre comillas» dentro de exámenes y criterios. Sin tildes ni mayúsculas que importen.</p></div>
  </div>`}
  <form class="search-field search-field--lg" id="sForm" role="search" style="max-width:760px">
    ${icon('search')}<input class="input" name="q" value="${esc(query)}" placeholder="p. ej. «derivada», «Segunda República», «passive voice»…" autocomplete="off" aria-label="Buscar">
  </form>
  <div class="search-layout section" style="margin-top:22px">
    <aside class="filters">
      <div><h4>Asignatura</h4>
        <select class="select" id="fS"><option value="">Todas las asignaturas</option>
        ${db.subjects.map((x) => `<option value="${x.id}" ${x.id === s ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div><h4>Tipo</h4>
        <div class="seg" id="fK">
          <button type="button" data-k="ex" class="${k === 'ex' ? 'is-on' : ''}">Exámenes</button>
          <button type="button" data-k="cr" class="${k === 'cr' ? 'is-on' : ''}">Criterios</button>
          <button type="button" data-k="all" class="${k === 'all' ? 'is-on' : ''}">Todo</button>
        </div></div>
      <div><h4>Años</h4>
        <div class="range">
          <select class="select" id="fY0">${years.map((y) => `<option ${y === (y0 || years[0]) ? 'selected' : ''}>${y}</option>`).join('')}</select>
          <span class="muted">–</span>
          <select class="select" id="fY1">${years.map((y) => `<option ${y === (y1 || years[years.length - 1]) ? 'selected' : ''}>${y}</option>`).join('')}</select>
        </div></div>
      <p class="muted small">Consejo: combina términos para afinar — <i>integral área</i> muestra exámenes que contienen ambas palabras.</p>
    </aside>
    <div id="results">${query ? '<div class="loading-screen" style="padding:40px"><div class="spinner"></div></div>' : emptyState()}</div>
  </div>`;

  bindSubjectHead(main);
  const update = (patch) => {
    const cur = { q: $('#sForm').q.value.trim(), s: $('#fS').value, k: $('#fK .is-on').dataset.k, y0: $('#fY0').value, y1: $('#fY1').value, ...patch };
    if (cur.k === 'ex') delete cur.k;
    if (+cur.y0 === years[0]) delete cur.y0;
    if (+cur.y1 === years[years.length - 1]) delete cur.y1;
    go('/buscar', cur, { replace: true });
  };
  $('#sForm').onsubmit = (e) => { e.preventDefault(); update({}); };
  $('#sForm').q.oninput = debounce(() => { if ($('#sForm').q.value.trim().length > 2) update({}); }, 450);
  $('#fS').onchange = () => update({});
  $('#fY0').onchange = () => update({}); $('#fY1').onchange = () => update({});
  $('#fK').onclick = (e) => { const b = e.target.closest('[data-k]'); if (b) update({ k: b.dataset.k }); };
  if (!query) { $('#sForm').q.focus(); return; }
  const inp = $('#sForm').q; inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length);

  const terms = parseQuery(query);
  if (!terms.length) { $('#results').innerHTML = emptyState(); return; }
  const subjects = s ? [s] : db.subjects.map((x) => x.id);
  const lo = y0 || years[0], hi = y1 || years[years.length - 1];
  const filter = (d) => (k === 'all' || d.k === k) && d.y >= lo && d.y <= hi;

  let results = [];
  const box = $('#results');
  let loaded = 0;
  for (const sid of subjects) {
    const texts = await normTexts(sid);
    if (!document.body.contains(box)) return; // el usuario ha navegado
    results = results.concat(searchDocs(texts, terms, filter, norm(query.replace(/"/g, '')).trim().replace(/\s+/g, ' ')));
    loaded++;
    if (subjects.length > 1 && loaded % 6 === 0) box.innerHTML = `<div class="loading-screen" style="padding:40px"><div class="spinner"></div><p>Buscando… ${loaded}/${subjects.length} asignaturas</p></div>`;
  }
  results.sort((a, b) => b.score - a.score || b.d.y - a.d.y);
  drawResults(box, results, terms, query);
}

function emptyState() {
  const ex = ['integral', '"Segunda República"', 'enlace covalente', 'meiosis', 'Kant', 'passive voice', 'probabilidad condicionada', 'Velázquez'];
  return `<div class="empty"><h3>¿Qué quieres repasar?</h3><p>Prueba con:</p>
    <div class="chips" style="justify-content:center;margin-top:12px">${ex.map((e) => `<a class="chip" href="#/buscar?q=${encodeURIComponent(e)}">${esc(e)}</a>`).join('')}</div></div>`;
}

function drawResults(box, results, terms, query) {
  if (!results.length) {
    box.innerHTML = `<div class="empty"><h3>Sin resultados para «${esc(query)}»</h3><p>Prueba con menos palabras, otra forma de la palabra o amplía los filtros.</p></div>`;
    return;
  }
  const bySubject = {};
  results.forEach((r) => { bySubject[r.d.s] = (bySubject[r.d.s] || 0) + 1; });
  const facet = Object.entries(bySubject).sort((a, b) => b[1] - a[1]).slice(0, 10);
  let shown = 40;
  const draw = () => {
    box.innerHTML = `<div class="results-meta">${results.length} documentos
      ${facet.length > 1 ? `<div class="chips" style="margin-top:8px">${facet.map(([sid, n]) => `<a class="chip" href="#/buscar?q=${encodeURIComponent(query)}&s=${sid}">${esc(subj(sid).name)} <b>${n}</b></a>`).join('')}</div>` : ''}</div>
      <div class="grid">${results.slice(0, shown).map((r) => resultCard(r, terms)).join('')}</div>
      ${results.length > shown ? `<div style="text-align:center;margin-top:16px"><button class="btn" id="more">Ver más (${results.length - shown})</button></div>` : ''}`;
    const m = $('#more', box); if (m) m.onclick = () => { shown += 40; draw(); };
  };
  draw();
  box.onclick = (e) => {
    const r = e.target.closest('[data-doc]');
    if (r) view(r.dataset.doc, +r.dataset.page || 1);
  };
}

function resultCard(r, terms) {
  const d = r.d, s = subj(d.s);
  const snips = [];
  for (const hp of r.hitsPages.sort((a, b) => b.c - a.c)) {
    const p = r.pages[hp.i];
    const t = terms.find((t) => p.n.includes(t));
    const sn = snippet(p.raw, p.n, t, terms);
    if (sn) snips.push({ sn, page: hp.i + 1 });
    if (snips.length >= 2) break;
  }
  const first = snips[0]?.page || 1;
  return `<div class="card result" data-doc="${d.id}" data-page="${first}" tabindex="0">
    <div class="result__head">
      ${badge(s, 28)}
      <span class="result__title">${esc(s.name)} · ${d.y} · ${esc(d.cl)}</span>
      <span class="badge ${d.k === 'ex' ? 'badge--brand' : 'badge--accent'}">${esc(KIND[d.k].label)}</span>
      <span class="spacer"></span><span class="muted small">${r.hitsPages.length} pág.</span>
    </div>
    ${snips.map((x) => `<div class="snippet"><span class="muted small">pág. ${x.page} · </span>${x.sn}</div>`).join('')}
  </div>`;
}
