// Motivación: puntos (XP), niveles, racha, meta diaria, actividad por día y
// cuenta atrás para la PAU. Todo se deriva del estado guardado en store.js.
import { store } from './store.js?v=20261202c';
import { examsOf } from './data.js?v=20261202c';

const DAY = 864e5;
const tzOff = () => new Date().getTimezoneOffset() * 6e4;
export const dayKey = (t) => Math.floor((t - tzOff()) / DAY);
export const today = () => dayKey(Date.now());

const RATE_XP = { bien: 15, regular: 10, mal: 5 };
export const EXAM_XP = 100, SIM_XP = 30, EXAM_UNITS = 5;

export const DEFAULT_GOAL = 10;
export const DEFAULT_PAU = '2027-06-01';

export function totalXP(st = store.get()) {
  let xp = 0;
  for (const [, , r] of st.log || []) xp += RATE_XP[r] || 0;
  xp += Object.keys(st.done || {}).length * EXAM_XP;
  xp += (st.sims || []).length * SIM_XP;
  return xp;
}

// Nivel n requiere 60·n·(n+1) XP acumulados
const need = (n) => 60 * n * (n + 1);
const TITLES = ['Aspirante', 'Aprendiz', 'Constante', 'Aplicado', 'Avanzado', 'Imparable', 'Experto', 'Maestro', 'Sabio', 'Leyenda PAU'];
export function level(xp = totalXP()) {
  let n = 0;
  while (need(n + 1) <= xp) n++;
  const lo = need(n), hi = need(n + 1);
  return { n: n + 1, title: TITLES[Math.min(n, TITLES.length - 1)], xp, into: xp - lo, span: hi - lo, pct: (xp - lo) / (hi - lo), next: hi - xp };
}

// Acciones por día: { dayKey: unidades } (1 por ejercicio puntuado, EXAM_UNITS por examen hecho)
export function activity(st = store.get()) {
  const out = new Map();
  const add = (t, n) => { const k = dayKey(t); out.set(k, (out.get(k) || 0) + n); };
  for (const [t] of st.log || []) add(t, 1);
  for (const t of Object.values(st.done || {})) add(t, EXAM_UNITS);
  return out;
}

export function streak(act = activity()) {
  let d = today(), n = 0;
  if (!act.has(d)) d -= 1;
  while (act.has(d)) { n++; d--; }
  return n;
}
export function bestStreak(act = activity()) {
  const days = [...act.keys()].sort((a, b) => a - b);
  let best = 0, cur = 0, prev = null;
  for (const d of days) { cur = prev !== null && d === prev + 1 ? cur + 1 : 1; best = Math.max(best, cur); prev = d; }
  return best;
}

export const goal = () => +(store.prefs().goal || DEFAULT_GOAL);
export function todayCount(act = activity()) { return act.get(today()) || 0; }

export function pauDate() {
  const v = store.prefs().pau || DEFAULT_PAU;
  const d = new Date(v + 'T09:00:00');
  return isNaN(d) ? new Date(DEFAULT_PAU + 'T09:00:00') : d;
}
export function daysToPau() { return Math.ceil((pauDate() - Date.now()) / DAY); }

// Repasos pendientes por asignatura
export function dueBySubject(st = store.get()) {
  const now = Date.now(), out = {};
  for (const c of Object.values(st.srs || {})) if (c.due <= now) out[c.s] = (out[c.s] || 0) + 1;
  return out;
}

// Resumen de una asignatura: exámenes hechos, ejercicios vistos y dominio (0–1)
export function subjectStats(sid, st = store.get()) {
  const ex = examsOf(sid);
  const done = ex.filter((d) => st.done[d.id]).length;
  let seen = 0, boxes = 0, due = 0, master = 0;
  const now = Date.now();
  for (const c of Object.values(st.srs || {})) {
    if (c.s !== sid) continue;
    seen++; boxes += c.b; if (c.due <= now) due++; if (c.b >= 4) master++;
  }
  return { total: ex.length, done, pct: ex.length ? done / ex.length : 0, seen, due, master, mastery: seen ? boxes / (seen * 5) : 0 };
}

const QUOTES = [
  'Cada ejercicio que haces hoy es un punto que no te quitan en junio.',
  'No hace falta ser perfecto: hace falta ser constante.',
  'El examen ya existe. Tú decides si lo ves por primera vez en junio o hoy.',
  'Equivocarte aquí es gratis. Aprovéchalo.',
  'Diez ejercicios al día son más de mil antes de la PAU.',
  'Lo que hoy cuesta, mañana sale solo.',
  'Estudia lo que cae. Practica lo que fallas.',
  'Un examen real vale más que diez resúmenes.',
  'La motivación te hace empezar; el hábito te hace llegar.',
  'Pequeños pasos, todos los días.',
];
export const quote = () => QUOTES[today() % QUOTES.length];

export function greeting() {
  const h = new Date().getHours();
  return h < 6 ? 'Buenas noches' : h < 14 ? 'Buenos días' : h < 21 ? 'Buenas tardes' : 'Buenas noches';
}
