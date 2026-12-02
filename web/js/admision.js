// Calculadora de nota de acceso y de admisión (PAU Andalucía, RD 534/2024) con las
// ponderaciones oficiales del BOJA y las notas de corte del Distrito Único Andaluz.
import { esc, icon, norm, debounce, $, $$ } from './util.js?v=20261202c';
import { subj, db } from './data.js?v=20261202c';
import { getJSON } from './util.js?v=20261202c';
import { store } from './store.js?v=20261202c';
import { progressTabs } from './app.js?v=20261202c';

const EXTRA_NAMES = { segunda_lengua: 'Segunda Lengua Extranjera II' };
const HIST = [['historia_espana', 'Historia de España'], ['historia_filosofia', 'Historia de la Filosofía']];
const LANGS = [['ingles', 'Inglés'], ['frances', 'Francés'], ['aleman', 'Alemán'], ['italiano', 'Italiano'], ['portugues', 'Portugués']];
const fmt = (n, d = 3) => (n == null || isNaN(n) ? '—' : n.toFixed(d).replace('.', ','));
const num = (v) => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isNaN(n) ? null : Math.max(0, Math.min(10, n)); };

let A = null; // datos
let F = null; // formulario

const defaults = () => ({ nmb: '', len: '', hist: 'historia_espana', hn: '', ext: 'ingles', en: '', mod: 'matematicas', mn: '', adm: [['', ''], ['', '']], g: '', uni: '', rama: '', q: '' });
const nameOf = (sid) => EXTRA_NAMES[sid] || subj(sid)?.name || sid;

export async function renderAdmision(main) {
  document.title = 'Nota de admisión · Archivo PAU Andalucía';
  main.innerHTML = '<div class="loading-screen"><div class="spinner"></div><p>Cargando ponderaciones y notas de corte…</p></div>';
  try { A = A || await getJSON('data/admision.json'); } catch (e) {
    main.innerHTML = `<div class="empty"><h3>Faltan los datos de admisión</h3><p>Ejecuta <code>tools/admision.py</code> para generarlos.</p></div>`;
    return;
  }
  if (!document.body.contains(main)) return;
  F = Object.assign(defaults(), store.adm() || {});
  A.materias ||= [...new Set(A.grados.flatMap((g) => Object.keys(g.p)))].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'es'));
  A.lastYear ||= Math.max(...A.cortes.map((c) => c.y));
  const yrs = [...new Set(A.cortes.map((c) => c.y))].sort((a, b) => b - a);
  main.innerHTML = `
  <div class="page-head"><div><div class="eyebrow">${icon('cap')}Calculadora</div><h1>¿Qué nota de admisión tendré?</h1>
    <p>Introduce tus notas y elige un grado: calculamos tu nota de acceso (sobre 10) y de admisión (sobre 14) con las ponderaciones oficiales y la comparamos con las notas de corte de ${yrs.join(', ')}.</p></div>
    ${progressTabs('n')}</div>
  <div class="adm">
    <form class="card card--pad adm__form" id="admForm" autocomplete="off">
      <h3 class="adm__h">${icon('book')}Bachillerato</h3>
      <label class="field">Nota media de Bachillerato<input class="input" name="nmb" inputmode="decimal" placeholder="p. ej. 8,25"></label>
      <h3 class="adm__h">${icon('file')}Fase de acceso <span class="muted small">(obligatoria)</span></h3>
      <div class="adm__row"><span>Lengua Castellana y Literatura II</span><input class="input" name="len" inputmode="decimal" placeholder="0–10"></div>
      <div class="adm__row"><select class="select" name="hist">${HIST.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><input class="input" name="hn" inputmode="decimal" placeholder="0–10"></div>
      <div class="adm__row"><select class="select" name="ext">${LANGS.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><input class="input" name="en" inputmode="decimal" placeholder="0–10"></div>
      <div class="adm__row"><select class="select" name="mod" title="Materia de modalidad">${A.materias.map((m) => `<option value="${m}">${esc(nameOf(m))}</option>`).join('')}</select><input class="input" name="mn" inputmode="decimal" placeholder="0–10"></div>
      <p class="muted small">La materia de modalidad también pondera en la admisión si sacas un 5 o más.</p>
      <h3 class="adm__h">${icon('sparkle')}Fase de admisión <span class="muted small">(voluntaria, hasta 4)</span></h3>
      <div id="admRows"></div>
      <button type="button" class="btn btn--sm btn--ghost" id="addRow">+ Añadir materia</button>
    </form>
    <div class="adm__out">
      <div class="card card--pad adm__access" id="accessBox"></div>
      <div class="card card--pad" id="gradoBox"></div>
    </div>
  </div>
  <section class="section" id="reach"></section>
  <p class="muted small" style="margin-top:22px">Fuentes: ponderaciones del ${A.source.ponderaciones.map((u, i) => `<a href="${esc(u)}" target="_blank" rel="noopener">BOJA ${i ? '(modificación 2026)' : '(curso 2026-27)'}</a>`).join(' y ')}; notas de corte del <a href="${esc(A.source.cortes)}" target="_blank" rel="noopener">Distrito Único Andaluz</a>. Las notas de corte son las de la fase ordinaria del cupo general. Esto es una estimación: comprueba siempre los datos oficiales.</p>`;

  const form = $('#admForm');
  form.addEventListener('submit', (e) => e.preventDefault());
  for (const k of ['nmb', 'len', 'hist', 'hn', 'ext', 'en', 'mod', 'mn']) form.elements[k].value = F[k];
  drawRows();
  const save = debounce(() => store.setAdm(F), 300);
  form.addEventListener('input', (e) => {
    const t = e.target;
    if (t.name && t.name in F && !t.dataset.i) F[t.name] = t.value;
    if (t.dataset.i !== undefined) F.adm[+t.dataset.i][+t.dataset.j] = t.value;
    save(); update();
  });
  $('#addRow').onclick = () => { if (F.adm.length < 4) { F.adm.push(['', '']); drawRows(); } };
  update();
}

function drawRows() {
  const opts = (v) => `<option value="">Elige materia…</option>` + A.materias.map((m) => `<option value="${m}" ${m === v ? 'selected' : ''}>${esc(nameOf(m))}</option>`).join('');
  $('#admRows').innerHTML = F.adm.map(([m, n], i) => `<div class="adm__row"><select class="select" data-i="${i}" data-j="0">${opts(m)}</select><input class="input" data-i="${i}" data-j="1" inputmode="decimal" placeholder="0–10" value="${esc(n)}"></div>`).join('');
  $('#addRow').hidden = F.adm.length >= 4;
}

// ---------------------------------------------------------------- cálculo
function access() {
  const nmb = num(F.nmb), parts = [num(F.len), num(F.hn), num(F.en), num(F.mn)];
  if (parts.some((x) => x == null)) return { nmb, cfg: null, na: null, ok: false, missing: true };
  const cfg = parts.reduce((a, b) => a + b, 0) / 4;
  const na = nmb == null ? null : 0.6 * nmb + 0.4 * cfg;
  return { nmb, cfg, na, ok: cfg >= 4 && na != null && na >= 5 };
}
// materias que pueden ponderar: {sid: nota} (solo con nota >= 5; si se repite, la mejor)
function weighted() {
  const out = {};
  const add = (sid, n) => { if (sid && n != null && n >= 5) out[sid] = Math.max(out[sid] || 0, n); };
  add(F.mod, num(F.mn));
  F.adm.forEach(([m, n]) => add(m, num(n)));
  return out;
}
function admission(g, acc = access(), w = weighted()) {
  if (acc.na == null) return null;
  const items = Object.entries(w).map(([sid, n]) => ({ sid, n, p: g.p[sid] || 0, v: n * (g.p[sid] || 0) })).filter((x) => x.p > 0).sort((a, b) => b.v - a.v);
  const best = items.slice(0, 2);
  return { total: acc.na + best.reduce((a, x) => a + x.v, 0), best, items };
}

// ---------------------------------------------------------------- salida
function update() {
  const acc = access();
  const box = $('#accessBox');
  box.innerHTML = `
    <div class="adm__big"><div><span class="muted small">Nota de acceso</span><b>${fmt(acc.na)}</b><span class="muted small">sobre 10</span></div>
      <div><span class="muted small">Fase de acceso</span><b>${fmt(acc.cfg)}</b><span class="muted small">media de 4 exámenes</span></div></div>
    <p class="small" style="margin-top:10px">${acc.missing ? 'Rellena las cuatro notas de la fase de acceso.' : acc.nmb == null ? 'Falta la nota media de Bachillerato.'
      : acc.ok ? `<span class="ok">${icon('check')} Aprobada.</span> 0,6 × ${fmt(acc.nmb, 2)} + 0,4 × ${fmt(acc.cfg)} = ${fmt(acc.na)}`
      : `<span class="bad">No superada:</span> necesitas al menos un 4 de media en la fase de acceso y un 5 de nota final.`}</p>`;
  drawGrado(acc);
  drawReach(acc);
}

function gradoOptions() {
  return A.grados.map((g, i) => `<option value="${esc(g.g)}" data-i="${i}">`).join('');
}

function drawGrado(acc) {
  const box = $('#gradoBox');
  const gi = A.grados.findIndex((g) => g.g === F.g);
  if (!box.dataset.init) {
    box.dataset.init = '1';
    box.innerHTML = `<label class="field">Grado que te interesa
      <input class="input" id="gradoIn" list="gradoList" placeholder="Escribe: Medicina, Psicología, Informática…"><datalist id="gradoList">${gradoOptions()}</datalist></label>
      <div id="gradoDetail"></div>`;
    const inp = $('#gradoIn'); inp.value = F.g;
    inp.oninput = () => { const g = A.grados.find((x) => x.g === inp.value); if (g || !inp.value) { F.g = inp.value; store.setAdm(F); drawGrado(access()); } };
  }
  const det = $('#gradoDetail');
  if (gi < 0) { det.innerHTML = '<p class="muted small" style="margin-top:10px">Elige un grado para ver sus ponderaciones y notas de corte.</p>'; return; }
  const g = A.grados[gi];
  const w = weighted();
  const r = admission(g, acc, w);
  const used = new Set((r?.best || []).map((x) => x.sid));
  const pond = Object.entries(g.p).sort((a, b) => b[1] - a[1] || nameOf(a[0]).localeCompare(nameOf(b[0]), 'es'));
  const cortes = A.cortes.filter((c) => c.k === gi);
  const byUni = new Map();
  for (const c of cortes.sort((a, b) => b.y - a.y)) {
    const key = c.u + '|' + c.g + '|' + c.c;
    if (!byUni.has(key)) byUni.set(key, { u: c.u, g: c.g, c: c.c, ys: {} });
    byUni.get(key).ys[c.y] = c;
  }
  const yrs = [...new Set(cortes.map((c) => c.y))].sort((a, b) => b - a).slice(0, 3);
  det.innerHTML = `
    <div class="adm__grado">
      <div class="row" style="gap:8px;flex-wrap:wrap;margin:12px 0 4px">${g.r.split('+').map((x) => `<span class="badge">${esc(A.ramas[x] || x)}</span>`).join('')}</div>
      <div class="adm__big adm__big--one"><div><span class="muted small">Tu nota de admisión</span><b>${r ? fmt(r.total) : '—'}</b><span class="muted small">sobre 14</span></div></div>
      ${r && r.best.length ? `<p class="small muted">${fmt(acc.na)} de acceso ${r.best.map((x) => `+ ${fmt(x.p, 1)} × ${fmt(x.n, 2)} (${esc(nameOf(x.sid))})`).join(' ')}</p>` : acc.na != null ? '<p class="small muted">Ninguna de tus materias pondera para este grado (o tienes menos de un 5).</p>' : ''}
      <h4 class="adm__sub">Qué materias ponderan</h4>
      <div class="pond">${pond.map(([sid, p]) => `<span class="pond__i ${p >= 0.2 ? 'pond__i--hi' : ''} ${used.has(sid) ? 'pond__i--used' : w[sid] ? 'pond__i--have' : ''}">${esc(nameOf(sid))}<b>${fmt(p, 1)}</b></span>`).join('')}</div>
      <p class="muted small">Cuentan las dos materias que más te sumen. ${pond.some(([, p]) => p >= 0.2) ? 'Las de 0,2 pueden sumar hasta 2 puntos cada una.' : ''}</p>
      <h4 class="adm__sub">Notas de corte</h4>
      ${byUni.size ? `<div class="table-wrap"><table class="cortes"><thead><tr><th>Universidad / centro</th>${yrs.map((y) => `<th>${y}</th>`).join('')}</tr></thead><tbody>
        ${[...byUni.values()].sort((a, b) => (b.ys[yrs[0]]?.n || 0) - (a.ys[yrs[0]]?.n || 0)).map((x) => `<tr><td><b>${esc(x.u)}</b><div class="muted small">${esc(x.c)}${norm(x.g) !== norm(g.g) ? ' · ' + esc(x.g.toLowerCase()) : ''}</div></td>
          ${yrs.map((y) => { const c = x.ys[y]; if (!c) return '<td class="muted">—</td>'; const ok = r && r.total >= c.n; return `<td class="${r ? (ok ? 'ok' : 'bad') : ''}" title="${c.f ? esc(c.f) : ''}">${c.n <= 5 ? '5,000<div class="muted small">sin corte</div>' : fmt(c.n)}${r ? (ok ? ` ${icon('check')}` : '') : ''}</td>`; }).join('')}</tr>`).join('')}
      </tbody></table></div>` : '<p class="muted small">No hay notas de corte enlazadas para este grado.</p>'}
    </div>`;
}

function drawReach(acc) {
  const el = $('#reach');
  if (acc.na == null) { el.innerHTML = ''; return; }
  const w = weighted();
  const unis = [...new Set(A.cortes.map((c) => c.u))].sort();
  const last = A.cortes.filter((c) => c.y === A.lastYear && c.k != null && c.n > 5.0005);
  const rows = last.map((c) => { const g = A.grados[c.k]; const r = admission(g, acc, w); return { c, g, r, d: r.total - c.n }; })
    .filter((x) => (!F.uni || x.c.u === F.uni) && (!F.rama || x.g.r.split('+').includes(F.rama)) && (!F.q || norm(x.c.g).includes(norm(F.q))));
  const reach = rows.filter((x) => x.d >= 0).sort((a, b) => a.d - b.d);
  const near = rows.filter((x) => x.d < 0 && x.d > -1).sort((a, b) => b.d - a.d);
  const item = (x) => `<button class="reach__i ${x.d >= 0 ? 'is-ok' : 'is-near'}" data-g="${esc(x.g.g)}"><span class="reach__n">${esc(x.c.g.charAt(0) + x.c.g.slice(1).toLowerCase())}</span>
    <span class="muted small">${esc(x.c.u)} · corte ${fmt(x.c.n)}</span><b>${x.d >= 0 ? '+' : ''}${fmt(x.d, 2)}</b></button>`;
  el.innerHTML = `
    <div class="row" style="align-items:flex-end;gap:12px;flex-wrap:wrap;margin-bottom:12px">
      <div style="flex:1;min-width:220px"><h2 style="margin:0">Grados a tu alcance</h2><p class="muted small">Con tu nota y las ponderaciones de cada grado, frente a la nota de corte de ${A.lastYear}. Excluye los grados sin corte (5,000).</p></div>
      <input class="input" id="rQ" placeholder="Filtrar por nombre" value="${esc(F.q)}" style="max-width:200px">
      <select class="select" id="rUni" style="max-width:170px"><option value="">Todas las universidades</option>${unis.map((u) => `<option ${u === F.uni ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>
      <select class="select" id="rRama" style="max-width:200px"><option value="">Todas las ramas</option>${Object.entries(A.ramas).filter(([k]) => k !== 'CS').map(([k, v]) => `<option value="${k}" ${k === F.rama ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
    </div>
    <div class="reach">
      <div><h4 class="adm__sub">${icon('check')} Entras (${reach.length})</h4><div class="reach__list">${reach.slice(0, 60).map(item).join('') || '<p class="muted small">Ninguno con estos filtros.</p>'}</div></div>
      <div><h4 class="adm__sub">${icon('trend')} A menos de 1 punto (${near.length})</h4><div class="reach__list">${near.slice(0, 60).map(item).join('') || '<p class="muted small">Ninguno.</p>'}</div></div>
    </div>`;
  const re = () => { store.setAdm(F); drawReach(access()); };
  $('#rUni').onchange = (e) => { F.uni = e.target.value; re(); };
  $('#rRama').onchange = (e) => { F.rama = e.target.value; re(); };
  $('#rQ').oninput = debounce((e) => { F.q = e.target.value; re(); $('#rQ').focus(); const v = $('#rQ').value; $('#rQ').setSelectionRange(v.length, v.length); }, 250);
  el.onclick = (e) => {
    const b = e.target.closest('[data-g]'); if (!b) return;
    F.g = b.dataset.g; store.setAdm(F); $('#gradoIn').value = F.g; drawGrado(access());
    $('#gradoBox').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
}
