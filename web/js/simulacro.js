// Generador de simulacros: combina ejercicios (o bloques/opciones completos)
// de exámenes reales distintos, respetando la estructura por huecos.
import { esc, icon, fmtTime, toast, shuffle, pick, $, $$ } from './util.js?v=20261202c';
import { db, subj, doc as getDoc, exercisesOf, examsOf } from './data.js?v=20261202c';
import { store } from './store.js?v=20261202c';
import { openPdf, renderSegments, pdfLib } from './pdf.js?v=20261202c';
import { TEXT_SUBJECTS, loadUnits, topicsOf, unitSource, topicChips, renderUnit as drawUnit, renderSolution, showSimilar } from './units.js?v=20261202c';
import { view, go, subjectIcon, subjectHead, subjectPicker, bindSubjectHead } from './app.js?v=20261202c';


const PRESETS = [
  ['recent', 'Formato actual', (ys) => [ys[ys.length - 1] - 1, ys[ys.length - 1]]],
  ['pevau', '2020–2024', () => [2020, 2024]],
  ['sel', '2010–2019', () => [2010, 2019]],
  ['all', 'Todos', (ys) => [ys[0], ys[ys.length - 1]]],
];

let S = null; // estado de la vista

export async function renderSimulacro(main, q) {
  const sid = q.get('s') || '';
  if (!sid) return renderPicker(main);
  const s = subj(sid);
  if (!s) { main.innerHTML = '<div class="empty">Asignatura no encontrada</div>'; return; }
  document.title = `Simulacro · ${s.name}`;
  main.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Preparando ejercicios de ${esc(s.name)}…</p></div>`;
  const units = await loadUnits(sid);
  if (!document.body.contains(main)) return;
  const years = [...new Set([...units.ex, ...units.sec].map((u) => u.y))].sort((a, b) => a - b);
  if (!years.length) {
    main.innerHTML = `${subjectHead(s, 'si')}<div class="empty"><h3>Aún no hay ejercicios detectados para ${esc(s.name)}</h3>
      <p>Los exámenes de esta asignatura son escaneados o tienen un formato que no se ha podido dividir automáticamente.</p>
      <p style="margin-top:14px"><a class="btn btn--primary" href="#/a/${sid}">Ver exámenes completos</a></p></div>`;
    return;
  }
  // modo por defecto
  const exCov = new Set(units.ex.map((u) => u.d)).size, secCov = new Set(units.sec.map((u) => u.d)).size;
  let mode = q.get('mode') || (TEXT_SUBJECTS.has(sid) ? (secCov ? 'sec' : 'ex') : (exCov ? 'ex' : 'sec'));
  if (!units[mode].length) mode = mode === 'ex' ? 'sec' : 'ex';
  const last = years[years.length - 1];
  S = {
    sid, s, units, years, mode,
    y0: +(q.get('y0') || Math.max(years[0], last - 1)), y1: +(q.get('y1') || last),
    perSlot: 1, avoidDone: true, withSol: true, minutes: 90, topic: q.get('t') || '',
    disabled: new Set(),
    items: [], timer: null,
  };
  // Si el modo/rango por defecto no tiene huecos, prueba el otro modo y luego amplía los años
  if (!q.get('mode') && !slots().length) {
    const other = S.mode === 'ex' ? 'sec' : 'ex';
    S.mode = other;
    if (!slots().length) {
      S.mode = units[mode].length ? mode : other;
      const ys = [...new Set(units[S.mode].map((u) => u.y))].sort((a, b) => a - b);
      S.y1 = ys[ys.length - 1]; S.y0 = Math.max(ys[0], S.y1 - 3);
      if (!slots().length) S.y0 = ys[0];
    }
  }
  // Restaurar simulacro guardado
  const seed = q.get('seed');
  drawShell(main);
  if (seed) {
    const ids = seed.split('.');
    const legacy = (id) => (/^e\d+$/.test(id) ? units.ex[+id.slice(1)] : /^s\d+$/.test(id) ? units.sec[+id.slice(1)] : null);
    S.items = ids.map((id) => units.byId.get(id) || legacy(id)).filter(Boolean).map((u) => ({ unit: u, slot: slotOf(u) }));
    if (S.items.length) { S.mode = S.items[0].unit.mode; drawConfig(); drawSheet(); return; }
  }
  drawConfig();
  drawSheet();
}

function backLink() { return `<div class="eyebrow"><a href="#/simulacro">Simulacro</a></div>`; }

function renderPicker(main) {
  document.title = 'Simulacro · Archivo PAU Andalucía';
  main.innerHTML = `
  <div class="page-head rv"><div><div class="eyebrow">${icon('dice')}Generador</div><h1>Crea un simulacro</h1>
    <p>Elige asignatura: generamos un examen nuevo con ejercicios reales de distintos años, respetando la estructura (bloque A con un ejercicio de bloque A, etc.).</p></div></div>
  ${subjectPicker((s) => `#/simulacro?s=${s.id}`, (s) => (TEXT_SUBJECTS.has(s.id) ? 'Por bloques / opciones' : 'Por ejercicios'))}`;
}

// ---------------------------------------------------------------- huecos
function slotOf(u) {
  if (u.mode === 'sec') return u.kind === 'opcion' ? 'OPC' : 'B' + (u.sec || '?');
  return 'N' + u.num;
}
function slotLabel(key, pool) {
  if (key === 'OPC') return 'Opción completa';
  if (key.startsWith('B')) return 'Bloque ' + key.slice(1);
  const n = key.slice(1);
  // Sección más frecuente para ese número (p. ej. "Bloque A")
  const secs = {}; pool.forEach((u) => { if (u.sec) secs[u.sec] = (secs[u.sec] || 0) + 1; });
  const top = Object.entries(secs).sort((a, b) => b[1] - a[1])[0];
  return `Ejercicio ${n}` + (top && top[1] / pool.length > 0.7 ? ` · bloque ${top[0]}` : '');
}
function pool() {
  return S.units[S.mode].filter((u) => u.y >= S.y0 && u.y <= S.y1 && (!S.topic || (u.tp || []).includes(S.topic)));
}
function slots() {
  const groups = new Map();
  for (const u of pool()) {
    const k = slotOf(u);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(u);
  }
  // descarta huecos raros (aparecen en menos del 25% de los exámenes del pool)
  const nDocs = new Set(pool().map((u) => u.d)).size || 1;
  const order = (k) => (k === 'OPC' ? 0 : k.startsWith('B') ? 1 + '1234ABCDI'.indexOf(k[1]) / 10 : 2 + +k.slice(1));
  return [...groups.entries()]
    .filter(([, us]) => S.topic || new Set(us.map((u) => u.d)).size / nDocs >= 0.25)
    .sort((a, b) => order(a[0]) - order(b[0]))
    .map(([key, us]) => ({ key, units: us, label: slotLabel(key, us), docs: new Set(us.map((u) => u.d)).size }));
}

// ---------------------------------------------------------------- generación
function generate() {
  const ss = slots().filter((x) => !S.disabled.has(x.key));
  if (!ss.length) { toast('Selecciona al menos un hueco'); return; }
  const usedDocs = new Set();
  const items = [];
  for (const sl of ss) {
    const per = S.mode === 'sec' && sl.key === 'OPC' ? 1 : S.perSlot;
    for (let k = 0; k < per; k++) items.push({ slot: sl.key, unit: choose(sl.units, usedDocs) });
  }
  S.items = items.filter((x) => x.unit);
  stopTimer(); S.timer = null;
  const seed = S.items.map((x) => x.unit.id).join('.');
  store.addSim({ id: Date.now().toString(36), s: S.sid, seed, n: S.items.length, ts: Date.now() });
  history.replaceState(null, '', `#/simulacro?s=${S.sid}&seed=${seed}`);
  drawSheet();
}

function choose(units, usedDocs, exclude = null) {
  let cand = units.filter((u) => u !== exclude);
  if (S.avoidDone) { const nd = cand.filter((u) => !store.isDone(u.d)); if (nd.length) cand = nd; }
  const fresh = cand.filter((u) => !usedDocs.has(u.d));
  const u = pick(fresh.length ? fresh : cand);
  if (u) usedDocs.add(u.d);
  return u;
}

// ---------------------------------------------------------------- UI
function drawShell(main) {
  const s = S.s;
  main.innerHTML = `
  ${subjectHead(s, 'si')}
  <div class="steps">
    <aside class="config card card--pad" id="config"></aside>
    <div id="sheet"></div>
  </div>`;
  bindSubjectHead(main);
}

function drawConfig() {
  const el = $('#config');
  const ss = slots();
  const hasEx = S.units.ex.length > 0, hasSec = S.units.sec.length > 0;
  el.innerHTML = `
    <label class="field">Asignatura
      <select class="select" id="cS">${db.subjects.map((x) => `<option value="${x.id}" ${x.id === S.sid ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
    </label>
    <div class="field" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--ink-2)">Unidad
      <div class="seg" id="cMode">
        <button class="${S.mode === 'ex' ? 'is-on' : ''}" data-m="ex" ${hasEx ? '' : 'disabled'}>Ejercicios sueltos</button>
        <button class="${S.mode === 'sec' ? 'is-on' : ''}" data-m="sec" ${hasSec ? '' : 'disabled'}>Bloques / opciones</button>
      </div>
    </div>
    <div class="field" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--ink-2)">Años de origen
      <div class="chips" id="cPreset">${PRESETS.map(([k, l, f]) => { const [a, b] = f(S.years); return `<button class="chip ${S.y0 === Math.max(a, S.years[0]) && S.y1 === Math.min(b, S.years[S.years.length - 1]) ? 'is-on' : ''}" data-a="${a}" data-b="${b}">${l}</button>`; }).join('')}</div>
      <div class="range">
        <select class="select" id="cY0">${S.years.map((y) => `<option ${y === S.y0 ? 'selected' : ''}>${y}</option>`).join('')}</select>
        <span class="muted">–</span>
        <select class="select" id="cY1">${S.years.map((y) => `<option ${y === S.y1 ? 'selected' : ''}>${y}</option>`).join('')}</select>
      </div>
      <span class="muted small" style="font-weight:400">La estructura del examen cambia con los años: para un simulacro fiel, usa años del mismo formato.</span>
    </div>
    ${topicsOf(S.sid).length ? `<div class="field" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--ink-2)">Tema (opcional)
      <div class="chips" id="cTopic"><button class="chip ${!S.topic ? 'is-on' : ''}" data-t="">Todos</button>${topicsOf(S.sid).filter(([id]) => S.units[S.mode].some((u) => (u.tp || []).includes(id))).map(([id, l]) => `<button class="chip ${S.topic === id ? 'is-on' : ''}" data-t="${id}">${esc(l)}</button>`).join('')}</div>
      ${S.topic ? '<span class="muted small" style="font-weight:400">Simulacro monográfico: solo ejercicios de ese tema.</span>' : ''}</div>` : ''}
    <div class="field" style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:var(--ink-2)">Huecos del examen
      <div class="slot-list" id="cSlots">${ss.length ? ss.map((x) => `<label class="slot-row"><input type="checkbox" data-k="${x.key}" ${S.disabled.has(x.key) ? '' : 'checked'}><span>${esc(x.label)}</span><span class="n">${x.units.length} en ${x.docs} exámenes</span></label>`).join('') : '<span class="muted small">No hay ejercicios en ese rango.</span>'}</div>
    </div>
    ${S.mode === 'ex' ? `<label class="field">Ejercicios por hueco
      <div class="seg" id="cPer"><button class="${S.perSlot === 1 ? 'is-on' : ''}" data-n="1">1</button><button class="${S.perSlot === 2 ? 'is-on' : ''}" data-n="2">2 (a elegir)</button></div></label>` : ''}
    <label class="row small" style="gap:8px"><input type="checkbox" id="cAvoid" ${S.avoidDone ? 'checked' : ''} style="accent-color:var(--brand)">Evitar exámenes que ya he hecho</label>
    <label class="field">Duración (minutos)<input class="input" id="cMin" type="number" min="5" max="240" step="5" value="${S.minutes}"></label>
    <button class="btn btn--primary btn--lg" id="cGen">${icon('dice')}Generar simulacro</button>`;

  $('#cS', el).onchange = (e) => go('/simulacro', { s: e.target.value });
  $('#cMode', el).onclick = (e) => { const b = e.target.closest('[data-m]'); if (b && !b.disabled) { S.mode = b.dataset.m; S.topic = ''; S.disabled.clear(); drawConfig(); } };
  $('#cPreset', el).onclick = (e) => {
    const b = e.target.closest('[data-a]'); if (!b) return;
    S.y0 = Math.max(+b.dataset.a, S.years[0]); S.y1 = Math.min(+b.dataset.b, S.years[S.years.length - 1]);
    if (S.y0 > S.y1) S.y0 = S.y1;
    drawConfig();
  };
  const ct = $('#cTopic', el); if (ct) ct.onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { S.topic = b.dataset.t; S.disabled.clear(); drawConfig(); } };
  $('#cY0', el).onchange = (e) => { S.y0 = Math.min(+e.target.value, S.y1); drawConfig(); };
  $('#cY1', el).onchange = (e) => { S.y1 = Math.max(+e.target.value, S.y0); drawConfig(); };
  $('#cSlots', el).onchange = (e) => { const k = e.target.dataset.k; if (k) { if (e.target.checked) S.disabled.delete(k); else S.disabled.add(k); } };
  const per = $('#cPer', el); if (per) per.onclick = (e) => { const b = e.target.closest('[data-n]'); if (b) { S.perSlot = +b.dataset.n; drawConfig(); } };
  $('#cAvoid', el).onchange = (e) => { S.avoidDone = e.target.checked; };
  $('#cMin', el).onchange = (e) => { S.minutes = Math.max(5, +e.target.value || 90); };
  $('#cGen', el).onclick = generate;
}

const sourceLabel = unitSource;

function drawSheet() {
  const el = $('#sheet');
  if (!S.items.length) {
    el.innerHTML = `<div class="empty" style="padding:70px 24px">
      <div class="feature__icon" style="margin:0 auto 16px">${icon('dice')}</div>
      <h3>Configura y pulsa «Generar simulacro»</h3>
      <p>Cada hueco se rellena con un ejercicio real de un examen distinto. Puedes cambiar cualquiera, cronometrarte, ver la solución y descargarlo en PDF.</p></div>`;
    return;
  }
  const s = S.s;
  el.innerHTML = `
  <div class="exam-sheet">
    <div class="sheet-head">
      <div style="flex:1;min-width:200px">
        <div class="eyebrow">Simulacro PAU Andalucía</div>
        <h2>${esc(s.name)}</h2>
        <div class="muted small">${S.items.length} ${S.mode === 'sec' ? 'bloques' : 'ejercicios'} · ejercicios de ${new Set(S.items.map((x) => x.unit.d)).size} exámenes distintos</div>
      </div>
      <div class="timer" id="simTimer">${fmtTime(S.timer ? S.timer.left : S.minutes * 60)}</div>
      <div class="row">
        <button class="btn btn--sm" id="tStart">${icon(S.timer?.run ? 'pause' : 'play')}${S.timer?.run ? 'Pausa' : 'Empezar'}</button>
        <button class="btn btn--sm" id="regen" title="Generar otro">${icon('refresh')}Otro</button>
        <button class="btn btn--sm" id="toggleSol">${icon('key')}Soluciones</button>
        <button class="btn btn--sm" id="pdfBtn">${icon('download')}PDF</button>
        <button class="btn btn--sm btn--ghost" id="printBtn" title="Imprimir">${icon('print')}</button>
      </div>
    </div>
    ${S.items.map((it, i) => `
      <div class="ex-item" data-i="${i}">
        <div class="ex-head">
          <span class="ex-num">${i + 1}</span>
          <div style="min-width:0"><div class="ex-title">${esc(slotLabel(it.slot, [it.unit]))}</div>
          <div class="ex-src">Fuente: ${esc(sourceLabel(it.unit))}</div><div class="chips ex-tp">${topicChips(it.unit)}</div></div>
          <span class="spacer"></span>
          <button class="btn btn--xs" data-act="swap" title="Cambiar por otro del mismo hueco">${icon('refresh')}Cambiar</button>
          <button class="btn btn--xs" data-act="sol">${icon('key')}Solución</button>
          ${it.unit.sm?.length ? `<button class="btn btn--xs btn--ghost" data-act="sim" title="Ejercicios parecidos">${icon('layers')}</button>` : ''}
          <button class="btn btn--xs btn--ghost" data-act="orig" title="Abrir el examen original">${icon('external')}</button>
        </div>
        <div class="ex-canvas" data-canvas><div class="skeleton" style="height:180px;margin:8px"></div></div>
        <div class="ex-sol" hidden></div>
      </div>`).join('')}
  </div>`;

  S.items.forEach((it, i) => renderUnit(it.unit, $(`.ex-item[data-i="${i}"] [data-canvas]`, el)));

  el.onclick = (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const box = b.closest('.ex-item'); const i = +box.dataset.i; const it = S.items[i];
    if (b.dataset.act === 'swap') {
      const sl = slots().find((x) => x.key === it.slot);
      const used = new Set(S.items.filter((_, j) => j !== i).map((x) => x.unit.d));
      const u = sl ? choose(sl.units, used, it.unit) : null;
      if (!u || u === it.unit) { toast('No hay más ejercicios para ese hueco'); return; }
      it.unit = u;
      history.replaceState(null, '', `#/simulacro?s=${S.sid}&seed=${S.items.map((x) => x.unit.id).join('.')}`);
      $('.ex-src', box).textContent = 'Fuente: ' + sourceLabel(u);
      $('.ex-tp', box).innerHTML = topicChips(u);
      const sol = $('.ex-sol', box); sol.hidden = true; sol.innerHTML = '';
      renderUnit(u, $('[data-canvas]', box));
    } else if (b.dataset.act === 'sol') {
      toggleSolution(it.unit, $('.ex-sol', box));
    } else if (b.dataset.act === 'sim') {
      showSimilar(it.unit, {
        onOpen: (id, p) => view(id, p),
        onUse: (u) => { it.unit = u; history.replaceState(null, '', `#/simulacro?s=${S.sid}&seed=${S.items.map((x) => x.unit.id).join('.')}`); drawSheet(); },
      });
    } else if (b.dataset.act === 'orig') {
      view(it.unit.d, it.unit.segs[0]?.p || 1);
    }
  };
  $('#regen', el).onclick = generate;
  $('#tStart', el).onclick = toggleTimer;
  $('#printBtn', el).onclick = () => window.print();
  $('#toggleSol', el).onclick = () => {
    const boxes = $$('.ex-item', el);
    const anyHidden = boxes.some((b) => $('.ex-sol', b).hidden);
    boxes.forEach((b) => { const sol = $('.ex-sol', b); if (anyHidden === sol.hidden) toggleSolution(S.items[+b.dataset.i].unit, sol); });
  };
  $('#pdfBtn', el).onclick = exportPdf;
}

const renderUnit = (u, holder) => drawUnit(u, holder);

function toggleSolution(u, box) {
  if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false;
  renderSolution(u, box, (id, p) => view(id, p));
}

// ---------------------------------------------------------------- cronómetro
let tInt = null;
function toggleTimer() {
  if (!S.timer) S.timer = { left: S.minutes * 60, run: false };
  S.timer.run = !S.timer.run;
  stopTimer();
  if (S.timer.run) {
    let lastTs = Date.now();
    tInt = setInterval(() => {
      const el = document.getElementById('simTimer');
      if (!el) { stopTimer(); return; }
      const now = Date.now(); S.timer.left -= (now - lastTs) / 1000; lastTs = now;
      el.textContent = fmtTime(S.timer.left);
      el.classList.toggle('warn', S.timer.left < 300);
      if (S.timer.left <= 0) { stopTimer(); S.timer.run = false; toast('¡Tiempo! Compara con las soluciones.'); }
    }, 500);
  }
  const b = document.getElementById('tStart');
  if (b) b.innerHTML = `${icon(S.timer.run ? 'pause' : 'play')}${S.timer.run ? 'Pausa' : 'Seguir'}`;
}
function stopTimer() { clearInterval(tInt); tInt = null; }

// ---------------------------------------------------------------- PDF
async function exportPdf() {
  const btn = document.getElementById('pdfBtn');
  const orig = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="spinner" style="width:14px;height:14px;border-width:2px"></span>Generando…`;
  try {
    const { PDFDocument, StandardFonts, rgb } = await pdfLib();
    const out = await PDFDocument.create();
    const font = await out.embedFont(StandardFonts.Helvetica);
    const bold = await out.embedFont(StandardFonts.HelveticaBold);
    const W = 595.28, H = 841.89, M = 42, CW = W - 2 * M;
    let page = out.addPage([W, H]); let y = H - M;
    const safe = (t) => String(t).replace(/[^\x20-\x7E -ÿ·–—]/g, '');
    page.drawText(safe('Simulacro PAU Andalucía'), { x: M, y: y - 10, size: 9, font, color: rgb(0.06, 0.48, 0.36) });
    page.drawText(safe(S.s.name), { x: M, y: y - 32, size: 20, font: bold, color: rgb(0.1, 0.12, 0.11) });
    page.drawText(safe(`${S.items.length} ${S.mode === 'sec' ? 'bloques' : 'ejercicios'} · Duración orientativa: ${S.minutes} min`), { x: M, y: y - 48, size: 9.5, font, color: rgb(0.4, 0.45, 0.42) });
    y -= 66;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.6, color: rgb(0.85, 0.84, 0.8) });
    y -= 14;

    const addBlock = async (title, sub, docId, segs) => {
      const pdf = await openPdf(getDoc(docId).u);
      const c = await renderSegments(pdf, segs, 2.6);
      const png = await out.embedPng(c.toDataURL('image/png'));
      let w = CW, h = (c.height / c.width) * w;
      const maxH = H - 2 * M - 30;
      if (h > maxH) { h = maxH; w = (c.width / c.height) * h; }
      if (y - 30 - h < M) { page = out.addPage([W, H]); y = H - M; }
      page.drawText(safe(title), { x: M, y: y - 11, size: 11, font: bold, color: rgb(0.1, 0.12, 0.11) });
      page.drawText(safe(sub), { x: M, y: y - 23, size: 8, font, color: rgb(0.45, 0.48, 0.46) });
      y -= 30;
      page.drawImage(png, { x: M, y: y - h, width: w, height: h });
      y -= h + 16;
    };
    for (let i = 0; i < S.items.length; i++) {
      const it = S.items[i];
      await addBlock(`${i + 1}. ${slotLabel(it.slot, [it.unit])}`, 'Fuente: ' + sourceLabel(it.unit), it.unit.d, it.unit.segs);
    }
    // Soluciones al final (cuando están segmentadas)
    const sols = S.items.map((it, i) => ({ it, i })).filter(({ it }) => it.unit.sol);
    if (sols.length) {
      page = out.addPage([W, H]); y = H - M;
      page.drawText('Soluciones / criterios de correccion', { x: M, y: y - 16, size: 16, font: bold, color: rgb(0.1, 0.12, 0.11) });
      y -= 34;
      for (const { it, i } of sols) await addBlock(`Solución ${i + 1}`, sourceLabel(it.unit), it.unit.sol.d, it.unit.sol.segs);
    }
    const pending = S.items.filter((it) => !it.unit.sol).map((it) => getDoc(it.unit.d)).filter((d) => d.pr);
    const bytes = await out.save();
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const a = document.createElement('a'); a.href = url; a.download = `simulacro-${S.sid}-${new Date().toISOString().slice(0, 10)}.pdf`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(pending.length ? 'PDF listo. Algunas soluciones están en los criterios originales.' : 'PDF listo');
  } catch (e) {
    console.error(e); toast('No se pudo generar el PDF');
  } finally { btn.disabled = false; btn.innerHTML = orig; }
}
