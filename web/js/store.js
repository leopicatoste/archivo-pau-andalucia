// Estado personal del estudiante (en localStorage): hechos, favoritos, notas,
// recientes, términos de análisis y simulacros guardados.

const KEY = 'pau.study.v1';
const empty = () => ({ done: {}, fav: {}, notes: {}, recent: [], terms: {}, sims: [], srs: {}, log: [], adm: null, my: [], prefs: {} });

// Avisa a la interfaz de puntos ganados (XP) para animaciones y celebraciones.
const xp = (n, label) => { try { window.dispatchEvent(new CustomEvent('pau:xp', { detail: { xp: n, label } })); } catch (e) { /* */ } };

let state = empty();
try {
  const raw = localStorage.getItem(KEY);
  if (raw) state = Object.assign(empty(), JSON.parse(raw));
} catch (e) { /* almacenamiento no disponible: se trabaja en memoria */ }

const listeners = new Set();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { /* ignorar */ }
  listeners.forEach((fn) => fn(state));
}

export const store = {
  get: () => state,
  onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },

  isDone: (id) => !!state.done[id],
  toggleDone(id) {
    if (state.done[id]) delete state.done[id]; else state.done[id] = Date.now();
    save();
    if (state.done[id]) xp(100, 'Examen completado');
    return !!state.done[id];
  },

  isFav: (id) => !!state.fav[id],
  toggleFav(id) { if (state.fav[id]) delete state.fav[id]; else state.fav[id] = Date.now(); save(); return !!state.fav[id]; },

  note: (id) => state.notes[id]?.text || '',
  setNote(id, text) {
    if (text.trim()) state.notes[id] = { text, ts: Date.now() }; else delete state.notes[id];
    save();
  },

  addRecent(id) {
    state.recent = [id, ...state.recent.filter((x) => x !== id)].slice(0, 12);
    save();
  },

  terms: (subject) => state.terms[subject],
  setTerms(subject, list) { state.terms[subject] = list; save(); },

  addSim(sim) { state.sims = [sim, ...state.sims].slice(0, 30); save(); xp(30, 'Simulacro generado'); },
  removeSim(id) { state.sims = state.sims.filter((s) => s.id !== id); save(); },

  // Repaso espaciado (Leitner): srs[unitId] = { b: caja 0-5, due: ms, n: veces, r: última nota, s: asignatura, ts }
  card: (id) => state.srs[id],
  rate(id, sid, r) {
    const BOX_DAYS = [0, 1, 3, 7, 16, 35];
    const c = state.srs[id] || { b: 0, n: 0, s: sid };
    if (r === 'bien') c.b = Math.min(5, c.b + 1);
    else if (r === 'regular') c.b = Math.max(1, c.b);
    else c.b = 0;
    const now = Date.now();
    c.due = c.b === 0 ? now + 10 * 60e3 : now + BOX_DAYS[c.b] * 864e5 * (r === 'regular' ? 0.6 : 1);
    c.n += 1; c.r = r; c.ts = now; c.s = sid;
    state.srs[id] = c;
    state.log = [...state.log, [now, sid, r]].slice(-5000);
    save();
    xp(r === 'bien' ? 15 : r === 'regular' ? 10 : 5, r === 'bien' ? '¡Bien!' : r === 'regular' ? 'Sigue así' : 'Error = aprendizaje');
    return c;
  },
  resetSrs(sid) { for (const [k, v] of Object.entries(state.srs)) if (v.s === sid) delete state.srs[k]; save(); },

  // Mis asignaturas (las que el estudiante se examina)
  my: () => state.my || [],
  isMine: (sid) => (state.my || []).includes(sid),
  toggleMine(sid) {
    const m = state.my || [];
    state.my = m.includes(sid) ? m.filter((x) => x !== sid) : [...m, sid];
    save(); return state.my.includes(sid);
  },
  setMine(list) { state.my = [...list]; save(); },

  // Preferencias: meta diaria (ejercicios), fecha de la PAU
  prefs: () => state.prefs || {},
  setPref(k, v) { state.prefs = { ...(state.prefs || {}), [k]: v }; save(); },

  adm: () => state.adm,
  setAdm(v) { state.adm = v; save(); },

  exportJSON: () => JSON.stringify(state, null, 2),
  importJSON(text) { state = Object.assign(empty(), JSON.parse(text)); save(); },
  reset() { state = empty(); save(); },
};
