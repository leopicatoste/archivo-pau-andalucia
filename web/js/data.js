// Carga del catálogo generado por tools/build.py y utilidades de consulta.
import { getJSON } from './util.js?v=20261202c';

export const KIND = {
  ex: { label: 'Examen', plural: 'Exámenes' },
  cr: { label: 'Criterios / soluciones', plural: 'Criterios y soluciones' },
  or: { label: 'Orientaciones', plural: 'Orientaciones' },
  au: { label: 'Audio', plural: 'Audios' },
  ot: { label: 'Otro material', plural: 'Otros materiales' },
};

export const AREAS = [
  ['comun', 'Materias comunes'],
  ['ciencias', 'Ciencias y Tecnología'],
  ['sociales', 'Humanidades y Ciencias Sociales'],
  ['lenguas', 'Lenguas extranjeras'],
  ['artes', 'Artes'],
];

export const db = {
  ready: false,
  catalog: null,
  subjects: [],
  subjectById: new Map(),
  docs: [],
  docById: new Map(),
  docsBySubject: new Map(),
  years: [],
};

export async function loadCatalog() {
  if (db.ready) return db;
  const c = await getJSON('data/catalog.json');
  db.catalog = c;
  db.subjects = c.subjects;
  db.years = c.years;
  for (const s of c.subjects) { db.subjectById.set(s.id, s); db.docsBySubject.set(s.id, []); }
  db.docs = c.docs;
  for (const d of c.docs) {
    db.docById.set(d.id, d);
    db.docsBySubject.get(d.s)?.push(d);
  }
  db.ready = true;
  return db;
}

export const subj = (id) => db.subjectById.get(id);
export const doc = (id) => db.docById.get(id);
export const pack = (s, y) => db.catalog.packs[`${y}/${s}`];

export function docTitle(d, { withSubject = false, withYear = true } = {}) {
  const parts = [];
  if (withSubject) parts.push(subj(d.s)?.name);
  if (withYear) parts.push(d.y);
  parts.push(d.cl);
  return parts.filter(Boolean).join(' · ');
}

// Exámenes "canónicos" (k = ex) de una asignatura, ordenados por año desc y convocatoria.
export function examsOf(s) {
  return (db.docsBySubject.get(s) || []).filter((d) => d.k === 'ex')
    .sort((a, b) => b.y - a.y || a.co - b.co || a.t.localeCompare(b.t));
}

export const exercisesOf = (s) => getJSON(`data/ex/${s}.json`).catch(() => ({ ex: [], sec: [] }));
export const textsOf = (s) => getJSON(`data/text/${s}.json`).catch(() => ({}));
