// Análisis por temas: mapa de calor tema × año, palabras clave frecuentes y
// volumen de exámenes. Todo se calcula en el navegador sobre el texto extraído.
import { esc, icon, norm, $, toast } from './util.js?v=20261202c';
import { db, subj, examsOf } from './data.js?v=20261202c';
const extraStop = () => new Set(db.catalog.stop || []);
import { store } from './store.js?v=20261202c';
import { normTexts } from './search.js?v=20261202c';
import { view, go, subjectIcon, subjectHead, subjectPicker, bindSubjectHead } from './app.js?v=20261202c';
import { loadUnits, topicsOf } from './units.js?v=20261202c';

// Temas sugeridos por asignatura. "a|b" = sinónimos; se busca sin tildes.
const TOPICS = {
  matematicas: ['límite|limite', 'continuidad|continua', 'derivada|derivable', 'asíntota|asintota', 'recta tangente', 'máximo|minimo|extremo', 'integral|primitiva', 'área|area', 'matriz|matrices', 'determinante', 'rango', 'sistema', 'plano', 'recta', 'distancia', 'simétrico|simetrico', 'probabilidad', 'binomial', 'normal'],
  matematicas_aplicadas: ['matriz|matrices', 'programación lineal|region factible', 'función|funcion', 'derivada', 'integral', 'probabilidad', 'teorema de bayes|bayes', 'muestra|muestral', 'intervalo de confianza', 'contraste|hipotesis', 'normal', 'binomial'],
  fisica: ['gravita', 'satélite|satelite|orbita', 'campo eléctrico|campo electrico', 'campo magnético|campo magnetico', 'inducción|induccion|faraday|lenz', 'onda', 'sonido', 'lente|espejo', 'refracción|refraccion|snell', 'fotoeléctrico|fotoelectrico', 'radiactiv', 'fisión|fision|fusion', 'relatividad', 'oscilador|armonico|muelle', 'de broglie'],
  quimica: ['configuración electrónica|configuracion electronica', 'enlace', 'hibridación|hibridacion|trepev', 'entalpía|entalpia', 'entropía|entropia|espontane', 'velocidad de reacción|velocidad de reaccion|cinetica', 'equilibrio', 'kc|kp', 'ácido|acido|base', 'ph', 'hidrólisis|hidrolisis', 'solubilidad|kps', 'redox|oxidacion|reduccion', 'electrólisis|electrolisis', 'pila|potencial', 'isomer', 'polímero|polimero'],
  biologia: ['glúcido|glucido', 'lípido|lipido', 'proteína|proteina', 'enzima', 'adn|arn', 'mitosis', 'meiosis', 'fotosíntesis|fotosintesis', 'glucólisis|glucolisis|krebs', 'mutación|mutacion', 'mendel|herencia', 'transcripción|transcripcion|traduccion', 'virus', 'bacteria', 'anticuerpo|inmun', 'biotecnología|biotecnologia|transgenic|clonacion', 'membrana', 'mitocondria|cloroplasto'],
  historia_espana: ['al-ándalus|al-andalus|al andalus', 'reconquista', 'reyes católicos|reyes catolicos', 'austrias', 'borbones', 'ilustración|ilustracion', 'cortes de cádiz|cortes de cadiz|1812', 'isabel ii', 'sexenio', 'restauración|restauracion', '1898', 'primo de rivera', 'segunda república|segunda republica', 'guerra civil', 'franquismo|dictadura franquista', 'transición|transicion', 'constitución de 1978|constitucion de 1978'],
  historia_filosofia: ['platón|platon', 'aristóteles|aristoteles', 'agustín|agustin', 'tomás de aquino|tomas de aquino', 'descartes', 'hume', 'locke', 'rousseau', 'kant', 'marx', 'nietzsche', 'ortega', 'mill', 'arendt', 'zambrano', 'wittgenstein', 'beauvoir'],
  lengua_castellana: ['comentario crítico|comentario critico|valoracion critica', 'sintáctic|sintactic', 'subordinad', 'coherencia|cohesion', 'adecuación|adecuacion', 'generación del 27|generacion del 27', 'novela', 'teatro', 'poesía|poesia', 'machado', 'lorca', 'valle-inclán|valle-inclan|valle inclan', 'unamuno', 'buero vallejo', 'martín gaite|martin gaite', 'delibes'],
  historia_arte: ['románic|romanic', 'gótic|gotic', 'renacimiento', 'barroco', 'neoclásic|neoclasic', 'impresionismo', 'cubismo', 'surrealismo', 'velázquez|velazquez', 'goya', 'picasso', 'gaudí|gaudi', 'miguel ángel|miguel angel', 'bernini', 'arquitectura', 'escultura', 'pintura'],
  geografia: ['clima', 'relieve', 'vegetación|vegetacion', 'ríos|rios|hidrograf', 'población|poblacion', 'migración|migracion|inmigracion', 'urban|ciudad', 'agrari|agricultura', 'industria', 'turismo', 'transporte', 'unión europea|union europea', 'medio ambiente|sostenib', 'pirámide|piramide', 'mapa'],
  ingles: ['passive', 'reported speech|indirect speech', 'conditional', 'relative', 'gerund|infinitive', 'modal', 'phrasal', 'synonym', 'opinion|essay', 'true or false|true/false', 'technology|internet', 'environment|climate'],
  latin: ['traduc', 'análisis morfológico|analisis morfologico|morfolog', 'sintáctic|sintactic', 'etimolog', 'evolución fonética|evolucion fonetica', 'literatura', 'épica|epica', 'historiografía|historiografia', 'lírica|lirica', 'teatro', 'oratoria', 'césar|cesar', 'cicerón|ciceron', 'salustio', 'virgilio', 'ovidio'],
  griego: ['traduc', 'morfolog', 'sintáctic|sintactic', 'etimolog', 'épica|epica', 'lírica|lirica', 'teatro|tragedia|comedia', 'historiografía|historiografia', 'oratoria', 'homero', 'jenofonte', 'esopo', 'lisias', 'apolodoro'],
  dibujo_tecnico: ['tangencia', 'cónica|conica|elipse|parabola|hiperbola', 'homología|homologia|afinidad', 'diédrico|diedrico', 'axonometr', 'isométric|isometric', 'caballera', 'perspectiva', 'sección|seccion', 'abatimiento', 'normalización|normalizacion|acotacion|vistas'],
};

const STOP = new Set(('a al algo algun alguna algunas alguno algunos ambos ante antes aquel aquella aquellas aquellos aqui asi aun aunque bajo bien cada casi como con contra cual cuales cualquier cuando cuanto de del desde donde dos durante el ella ellas ellos en entre era eran es esa esas ese eso esos esta estas este esto estos fue fueron ha han hasta hay la las le les lo los mas me mediante mi mientras muy ni no nos o otra otras otro otros para pero poco por porque que quien se sea segun ser si sido sin sobre son su sus tambien tan tanto te tiene tienen todo todos tras tu un una unas uno unos y ya ' +
  'ejercicio ejercicios pregunta preguntas cuestion cuestiones opcion opciones bloque bloques punto puntos puntuacion maxima calificacion calificara instrucciones examen alumno alumnado debera deberan responder responda conteste contestar realizar realice elegir elija escoger escoja siguiente siguientes apartado apartados valor tiempo minutos hora duracion universidad universidades andalucia prueba pruebas evaluacion acceso bachillerato curso convocatoria criterios correccion indique explique justifique razone razonando respuesta respuestas cada calculadora pagina utilizar permitida programable grafica ' +
  'the and of to in a is that for it as with on are be this by an or which from at not have can was were their there they his her its these those you your what when how will would should could about into than then them other some such only also more most very any each all both use used using text answer answers question questions write words following according sentence sentences').split(/\s+/));

const termCache = new Map();
function termCounts(texts, docs, term) {
  const alts = term.split('|').map((t) => norm(t.trim())).filter(Boolean);
  const hits = new Map();
  for (const d of docs) {
    const pages = texts[d.id];
    if (!pages) continue;
    for (let i = 0; i < pages.length; i++) {
      if (alts.some((a) => pages[i].n.includes(a))) { hits.set(d.id, i + 1); break; }
    }
  }
  return hits; // docId -> primera página con coincidencia
}

export async function renderAnalysis(main, sid, q) {
  if (!sid) return renderPicker(main);
  const s = subj(sid);
  if (!s) { main.innerHTML = '<div class="empty">Asignatura no encontrada</div>'; return; }
  document.title = `Análisis · ${s.name}`;
  main.innerHTML = `<div class="loading-screen"><div class="spinner"></div><p>Analizando ${esc(s.name)}…</p></div>`;
  const texts = await normTexts(sid);
  if (!document.body.contains(main)) return;
  const exams = examsOf(sid).filter((d) => texts[d.id]);
  const allExams = examsOf(sid);
  const years = [...new Set(allExams.map((d) => d.y))].sort((a, b) => a - b);
  const perYear = Object.fromEntries(years.map((y) => [y, exams.filter((d) => d.y === y)]));
  let terms = store.terms(sid) || TOPICS[sid] || topKeywords(texts, exams).slice(0, 12).map((k) => k.w);
  const keywords = topKeywords(texts, exams);
  const noText = allExams.length - exams.length;

  main.innerHTML = `
  ${subjectHead(s, 'an', { sub: `¿Qué cae? Frecuencia de cada tema en los ${exams.length} exámenes con texto (${years[0]}–${years[years.length - 1]}).` })}

  <div class="analysis-grid">
    ${s.topics ? '<div class="card card--pad trend-card" id="trend"><div class="skeleton" style="height:220px"></div></div>' : ''}
    <div class="card card--pad">
      <div class="row" style="margin-bottom:14px">
        <h3>Mapa de calor: palabras por año</h3><span class="spacer"></span>
        <form id="addTerm" class="row" style="gap:6px">
          <input class="input" name="t" placeholder="Añadir tema (usa | para sinónimos)" style="height:34px;width:260px" aria-label="Añadir tema">
          <button class="btn btn--sm btn--primary">Añadir</button>
        </form>
        <button class="btn btn--sm btn--ghost" id="resetTerms" title="Restaurar temas sugeridos">${icon('refresh')}</button>
      </div>
      <div class="heat-wrap" id="heat"></div>
      <div class="row" style="margin-top:12px">
        <div class="legend">Menos <i style="background:var(--heat-0)"></i><i style="background:var(--heat-1)"></i><i style="background:var(--heat-2)"></i><i style="background:var(--heat-3)"></i><i style="background:var(--heat-4)"></i> Más (proporción de exámenes del año)</div>
        <span class="spacer"></span>
        ${noText ? `<span class="muted small">${noText} exámenes escaneados sin texto no se cuentan.</span>` : ''}
      </div>
      <div class="drill" id="drill"></div>
    </div>

    <div class="card card--pad">
      <h3 style="margin-bottom:4px">Palabras más repetidas</h3>
      <p class="muted small" style="margin-bottom:12px">Términos que aparecen en más exámenes. Pulsa para añadirlos al mapa.</p>
      <div class="kw-cloud" id="kw">${keywords.slice(0, 50).map((k) => `<button class="kw" data-w="${esc(k.w)}">${esc(k.w)}<small>${k.n}</small></button>`).join('')}</div>
    </div>

    <div class="card card--pad">
      <h3>Exámenes por año</h3>
      <div class="bars">${years.map((y) => { const n = allExams.filter((d) => d.y === y).length; const max = Math.max(...years.map((yy) => allExams.filter((d) => d.y === yy).length)); return `<div class="bar" title="${y}: ${n} exámenes"><b>${n}</b><i style="height:${Math.max(3, n / max * 100)}%"></i><span>${String(y).slice(2)}</span></div>`; }).join('')}</div>
    </div>
  </div>`;

  const drawHeat = () => {
    const rows = terms.map((t) => {
      const hits = termCounts(texts, exams, t);
      const cells = years.map((y) => {
        const tot = perYear[y].length;
        const n = perYear[y].filter((d) => hits.has(d.id)).length;
        return { y, n, tot, r: tot ? n / tot : 0 };
      });
      const total = [...hits.keys()].length;
      const last = [...years].reverse().find((y) => perYear[y].some((d) => hits.has(d.id)));
      return { t, cells, total, last, hits };
    });
    $('#heat', main).innerHTML = `<table class="heat"><thead><tr><th></th>${years.map((y) => `<th>${String(y).slice(2)}</th>`).join('')}<th title="Exámenes totales con el tema">Total</th><th>Última</th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr><th class="term">${esc(r.t.split('|')[0])}<button class="term-remove" data-rm="${i}" title="Quitar">×</button></th>
        ${r.cells.map((c) => c.tot ? `<td class="h${heat(c.r)}" data-term="${i}" data-y="${c.y}" title="${esc(r.t.split('|')[0])} · ${c.y}: ${c.n} de ${c.tot} exámenes">${c.n || ''}</td>` : '<td class="na">·</td>').join('')}
        <td class="total">${Math.round(r.total / Math.max(1, exams.length) * 100)}%</td><td class="total">${r.last ? (r.last === years[years.length - 1] ? '<span class="badge badge--ok">' + r.last + '</span>' : `<span class="badge ${years[years.length - 1] - r.last >= 3 ? 'badge--accent' : ''}">${r.last}</span>`) : '—'}</td></tr>`).join('')}</tbody></table>`;
    $('#heat', main).onclick = (e) => {
      const rm = e.target.closest('[data-rm]');
      if (rm) { terms = terms.filter((_, i) => i !== +rm.dataset.rm); store.setTerms(sid, terms); return drawHeat(); }
      const td = e.target.closest('td[data-term]'); if (!td) return;
      const r = rows[+td.dataset.term], y = +td.dataset.y;
      const list = perYear[y].filter((d) => r.hits.has(d.id));
      $('#drill', main).innerHTML = `<div class="row" style="margin:6px 0 10px"><b>«${esc(r.t.split('|')[0])}» en ${y}</b><span class="muted small">${list.length} de ${perYear[y].length} exámenes</span></div>
        ${list.length ? `<div class="drill-list">${list.map((d) => `<button class="extra" data-doc="${d.id}" data-p="${r.hits.get(d.id)}" style="cursor:pointer;text-align:left">${icon('eye')}<span class="name">${esc(d.cl)}</span><span class="muted small">pág. ${r.hits.get(d.id)}</span></button>`).join('')}</div>` : '<p class="muted small">Ningún examen de ese año contiene el tema.</p>'}`;
      $('#drill', main).scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    };
  };
  bindSubjectHead(main);
  drawHeat();
  if (s.topics) drawTrends(sid, texts, $('#trend', main));
  $('#drill', main).onclick = (e) => { const b = e.target.closest('[data-doc]'); if (b) view(b.dataset.doc, +b.dataset.p); };
  $('#addTerm', main).onsubmit = (e) => {
    e.preventDefault(); const t = e.target.t.value.trim(); if (!t) return;
    if (!terms.includes(t)) { terms = [...terms, t]; store.setTerms(sid, terms); drawHeat(); }
    e.target.t.value = '';
  };
  $('#resetTerms', main).onclick = () => { terms = TOPICS[sid] || keywords.slice(0, 12).map((k) => k.w); store.setTerms(sid, null); drawHeat(); toast('Temas restaurados'); };
  $('#kw', main).onclick = (e) => {
    const b = e.target.closest('[data-w]'); if (!b) return;
    if (!terms.includes(b.dataset.w)) { terms = [...terms, b.dataset.w]; store.setTerms(sid, terms); drawHeat(); toast(`«${b.dataset.w}» añadido al mapa`); }
  };
}

// ---------------------------------------------------------------- tendencias por tema
// Se basa en los ejercicios etiquetados por tema (build.py) y en las Orientaciones 2026-27.
async function drawTrends(sid, texts, el) {
  const units = await loadUnits(sid);
  if (!document.body.contains(el)) return;
  const all = [...units.ex, ...units.sec];
  const docsByYear = new Map();
  for (const u of all) { if (!docsByYear.has(u.y)) docsByYear.set(u.y, new Set()); docsByYear.get(u.y).add(u.d); }
  const years = [...docsByYear.keys()].sort((a, b) => a - b);
  if (years.length < 3) { el.remove(); return; }
  const last = years[years.length - 1];
  const recentYs = years.slice(-3);
  const orDocs = db.docs.filter((d) => d.s === sid && d.k === 'or' && texts[d.id]);
  const orText = orDocs.map((d) => texts[d.id].map((p) => p.n).join(' ')).join(' ');
  const rows = topicsOf(sid).map(([id, label, pats]) => {
    const hit = new Map();
    for (const u of all) if ((u.tp || []).includes(id)) { if (!hit.has(u.y)) hit.set(u.y, new Set()); hit.get(u.y).add(u.d); }
    const rate = (y) => (hit.get(y)?.size || 0) / docsByYear.get(y).size;
    const rs = years.map(rate);
    const freq = rs.reduce((a, b) => a + b, 0) / rs.length;
    const recent = recentYs.map(rate).reduce((a, b) => a + b, 0) / recentYs.length;
    const seenYs = years.filter((y) => hit.has(y));
    const lastSeen = seenYs[seenYs.length - 1];
    const gap = lastSeen ? last - lastSeen : null;
    let inOr = false;
    if (orText) { try { inOr = pats.some((p) => new RegExp('(?<![a-z])' + p).test(orText)); } catch (e) { /* patrón no compatible */ } }
    let tag, cls;
    if (!lastSeen) { tag = 'Nunca detectado'; cls = ''; }
    else if (recent >= 0.75) { tag = 'Sale casi siempre'; cls = 'hot'; }
    else if (freq >= 0.25 && gap >= 2) { tag = `Lleva ${gap} años sin salir`; cls = 'due'; }
    else if (recent > freq * 1.4 && recent >= 0.3) { tag = 'En alza'; cls = 'up'; }
    else if (freq < 0.12) { tag = 'Poco habitual'; cls = 'low'; }
    else { tag = 'Habitual'; cls = ''; }
    const score = 0.45 * recent + 0.35 * freq + (gap >= 2 ? 0.25 * freq * Math.min(gap, 4) / 2 : 0) + (inOr ? 0.08 : 0);
    return { id, label, rs, freq, recent, lastSeen, gap, inOr, tag, cls, score, n: [...hit.values()].reduce((a, s) => a + s.size, 0) };
  }).filter((r) => r.n > 0).sort((a, b) => b.score - a.score);
  const max = Math.max(...rows.flatMap((r) => r.rs), 0.01);
  // Si casi todos los temas salen en las Orientaciones, la marca no aporta: se indica una vez
  const orAll = orDocs.length && rows.filter((r) => r.inOr).length >= rows.length * 0.8;
  if (orAll) rows.forEach((r) => { r.inOr = false; });
  el.innerHTML = `
    <div class="row" style="margin-bottom:6px;flex-wrap:wrap"><h3>${icon('trend')} ¿Qué puede caer en ${last + 1}?</h3><span class="spacer"></span>
      ${orDocs.length ? `<button class="btn btn--xs btn--ghost" data-or="${orDocs[0].id}">${icon('file')}Orientaciones ${esc(String(orDocs[0].y))}-${String(orDocs[0].y + 1).slice(2)}</button>` : ''}</div>
    <p class="muted small" style="margin-bottom:14px">Tendencia según los ejercicios de ${years[0]}–${last}: frecuencia, últimos 3 años y años sin salir${orDocs.length ? ', y si el tema aparece en las Orientaciones oficiales' : ''}. ${orAll ? ' Casi todos los temas aparecen en las Orientaciones de este curso.' : ''} Es estadística, no una predicción: estudia todo el temario.</p>
    <div class="trend">${rows.map((r) => `
      <div class="trend__i ${r.cls ? 'trend__i--' + r.cls : ''}">
        <div class="trend__top"><b>${esc(r.label)}</b>${r.inOr ? `<span class="badge badge--brand" title="Mencionado en las Orientaciones 2026-27">Orientaciones</span>` : ''}</div>
        <div class="spark" title="Proporción de exámenes de cada año con este tema">${r.rs.map((v, i) => `<i style="height:${Math.max(4, v / max * 100)}%" class="${v ? '' : 'z'}" title="${years[i]}: ${Math.round(v * 100)}%"></i>`).join('')}</div>
        <div class="trend__meta"><span class="trend__tag">${esc(r.tag)}</span><span class="muted small">${Math.round(r.freq * 100)}% de exámenes · última vez ${r.lastSeen || '—'}</span></div>
        <a class="btn btn--xs" href="#/practica/${sid}?t=${r.id}">${icon('brain')}Practicar</a>
      </div>`).join('')}</div>`;
  el.onclick = (e) => { const b = e.target.closest('[data-or]'); if (b) view(b.dataset.or); };
}

const heat = (r) => (r <= 0 ? 0 : r < 0.25 ? 1 : r < 0.5 ? 2 : r < 0.75 ? 3 : 4);

function topKeywords(texts, exams) {
  const df = new Map();
  const gen = extraStop();
  for (const d of exams) {
    const seen = new Set();
    for (const p of texts[d.id] || []) {
      for (const w of p.n.match(/[a-zñç]{5,}/g) || []) if (!STOP.has(w) && !gen.has(w)) seen.add(w);
    }
    seen.forEach((w) => df.set(w, (df.get(w) || 0) + 1));
  }
  const N = exams.length || 1;
  return [...df.entries()].filter(([, n]) => n >= 3 && n / N < 0.8).map(([w, n]) => ({ w, n })).sort((a, b) => b.n - a.n);
}

function renderPicker(main) {
  document.title = '¿Qué puede caer? · Archivo PAU Andalucía';
  main.innerHTML = `
  <div class="page-head rv"><div><div class="eyebrow">${icon('trend')}Análisis</div><h1>¿Qué cae en la PAU?</h1>
    <p>Elige una asignatura para ver qué temas aparecen cada año, cuáles se repiten y cuáles llevan tiempo sin salir.</p></div></div>
  ${subjectPicker((s) => `#/analisis/${s.id}`, (s) => (s.topics ? `${s.topics.length} temas etiquetados` : TOPICS[s.id] ? 'Temas sugeridos' : 'Palabras clave automáticas'))}`;
}
