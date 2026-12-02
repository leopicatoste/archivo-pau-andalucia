// Identidad visual de cada asignatura: gradiente de dos colores y un glifo SVG.
// Se usa en tarjetas, cabeceras, paleta de comandos y gráficos.
import { esc } from './util.js?v=20261202c';

// Vidriados de la cerámica andaluza: [color del azulejo, canto oscuro]
const V = {
  cobalto: ['#2440b8', '#172b85'],
  triana: ['#1d5f99', '#13446f'],
  anil: ['#36328a', '#232064'],
  turquesa: ['#0b7774', '#075452'],
  verde: ['#17703f', '#0e4f2b'],
  oliva: ['#5a6a1c', '#3f4b11'],
  melado: ['#a0650c', '#744805'],
  tierra: ['#8a5629', '#633c1a'],
  almagra: ['#a8321f', '#7a2314'],
  carmesi: ['#98183a', '#6d0f29'],
  nazareno: ['#5b2c83', '#3f1c5e'],
  manganeso: ['#6a2f5c', '#4a1f40'],
  grafito: ['#3a4462', '#262d44'],
};
const PAL = {
  lengua_castellana: V.almagra,
  historia_espana: V.carmesi,
  historia_filosofia: V.nazareno,
  ingles: V.cobalto,
  frances: V.triana,
  aleman: V.grafito,
  italiano: V.verde,
  portugues: V.oliva,
  matematicas: V.cobalto,
  matematicas_aplicadas: V.triana,
  fisica: V.anil,
  quimica: V.turquesa,
  biologia: V.verde,
  dibujo_tecnico: V.grafito,
  tecnnologia_ingenieria: V.melado,
  geologia_ciencias_ambientales: V.tierra,
  ciencias_tierra: V.oliva,
  ciencias_generales: V.turquesa,
  geografia: V.triana,
  historia_arte: V.carmesi,
  latin: V.almagra,
  griego: V.anil,
  empresa_diseno: V.melado,
  dibujo_artistico: V.carmesi,
  dibujo_tecnico_aplicado: V.grafito,
  diseno: V.manganeso,
  fundamentos_arte: V.nazareno,
  fundamentos_artisticos: V.tierra,
  historia_musica: V.manganeso,
  analisis_musical: V.anil,
  artes_escenicas: V.carmesi,
  coro_tecnica: V.turquesa,
  literatura_dramatica: V.nazareno,
  movimientos_culturales: V.melado,
  tecnicas_expresion_grafica: V.manganeso,
};
const AREA_PAL = { comun: V.almagra, ciencias: V.cobalto, sociales: V.melado, lenguas: V.triana, artes: V.nazareno };

// Glifos (viewBox 48×48, trazo). `t:` = texto.
const G = {
  matematicas: '<path d="M27 5.5c-4.4-.9-6.6 1.6-7.3 6.2L16.3 36c-.7 4.6-2.9 7-7.3 6.2"/><path d="M27 29c2.2-4.6 4-7 6.2-7 2.6 0 3 4.6 5.6 4.6 1.6 0 2.8-1.4 3.8-3.4"/>',
  matematicas_aplicadas: '<path d="M4 41h40"/><path d="M5 39c8 0 10.5-27 19-27s11 27 19 27"/><path d="M24 12v27" stroke-dasharray="2.5 3.5"/>',
  fisica: '<circle cx="24" cy="24" r="3.2" fill="currentColor" stroke="none"/><ellipse cx="24" cy="24" rx="20" ry="7.5"/><ellipse cx="24" cy="24" rx="20" ry="7.5" transform="rotate(60 24 24)"/><ellipse cx="24" cy="24" rx="20" ry="7.5" transform="rotate(120 24 24)"/>',
  quimica: '<path d="M18 5h12M20.5 5v12.5L9 37.5A3.4 3.4 0 0 0 12 42.5h24a3.4 3.4 0 0 0 3-5L27.5 17.5V5"/><path d="M13.5 30h21"/><circle cx="20" cy="36" r="1.6" fill="currentColor"/><circle cx="27.5" cy="34" r="2.2"/>',
  biologia: '<path d="M14 4c0 10 20 11 20 20S14 34 14 44"/><path d="M34 4c0 10-20 11-20 20s20 10 20 20"/><path d="M17.5 10.5h13M15.5 17h17M15.5 31h17M17.5 37.5h13"/>',
  dibujo_tecnico: '<circle cx="24" cy="8" r="3"/><path d="M22.6 10.7 12 43M25.4 10.7 36 43M15.5 32.5h17"/><path d="M6 40a21 21 0 0 1 36 0" stroke-dasharray="2.5 3.5"/>',
  tecnnologia_ingenieria: '<circle cx="24" cy="24" r="6"/><circle cx="24" cy="24" r="13"/><path d="M24 4v7M24 37v7M4 24h7M37 24h7M9.9 9.9l5 5M33.1 33.1l5 5M9.9 38.1l5-5M33.1 14.9l5-5"/>',
  geologia_ciencias_ambientales: '<path d="M3 41 17 14l8 13 5-7 15 21z"/><path d="M9 33h12M26 35h12M14 25l4 3"/>',
  ciencias_tierra: '<circle cx="24" cy="24" r="19"/><path d="M7 19c6 0 8 4 12 4s4 6 0 8-2 8-2 12M30 6c-2 4 0 7 4 8s6 4 8.6 3"/>',
  ciencias_generales: '<path d="M24 5l4.2 13.8L42 23l-13.8 4.2L24 41l-4.2-13.8L6 23l13.8-4.2z"/><path d="M39 5v6M36 8h6"/>',
  lengua_castellana: 't:Ñ',
  historia_espana: '<path d="M6 42V14h5v4.5h5V14h5v4.5h6V14h5v4.5h5V14h5v28z"/><path d="M19 42v-8a5 5 0 0 1 10 0v8"/><path d="M12 26h3M33 26h3"/>',
  historia_filosofia: '<path d="M9 9.5c0-2.4 2-4 4.5-4h21c2.5 0 4.5 1.6 4.5 4H9z"/><path d="M11 14h26M7 43h34M10 38.5h28"/><path d="M15 14v24.5M21 14v24.5M27 14v24.5M33 14v24.5"/>',
  ingles: 't:EN', frances: 't:FR', aleman: 't:DE', italiano: 't:IT', portugues: 't:PT',
  geografia: '<circle cx="24" cy="24" r="19"/><ellipse cx="24" cy="24" rx="8.5" ry="19"/><path d="M5 24h38M8 14h32M8 34h32"/>',
  historia_arte: '<rect x="5" y="7" width="38" height="34" rx="2.5"/><rect x="11" y="13" width="26" height="22" rx="1"/><path d="M11 31l7.5-8.5 6 6 4-4 8.5 8"/><circle cx="30" cy="19" r="2.4"/>',
  latin: 't:SPQR',
  griego: 't:Ω',
  empresa_diseno: '<path d="M17 32c0-4-6-7.5-6-15a13 13 0 0 1 26 0c0 7.5-6 11-6 15z"/><path d="M18 37h12M20 42h8M24 24v8M20.5 21l3.5 3 3.5-3"/>',
  dibujo_artistico: '<path d="M8 40l4-12L34 6l8 8-22 22z"/><path d="M30 10l8 8M12 28l8 8"/>',
  dibujo_tecnico_aplicado: '<path d="M6 42V7l35 35z"/><path d="M12.5 35.5V22.5l13 13z"/><path d="M6 14h4M6 21h4M6 28h4"/>',
  diseno: '<path d="M8 38C14 13 34 35 40 10"/><rect x="4" y="34" width="8" height="8" rx="1.5"/><rect x="36" y="6" width="8" height="8" rx="1.5"/><path d="M8 38 21 21M40 10 27 27" stroke-dasharray="2.5 3"/>',
  fundamentos_arte: '<path d="M24 5C13 5 5 13.5 5 24s8 19 17 19c3 0 4-2 4-4s-2-3-2-5 2-4 5-4h5c4 0 9-3 9-9C43 12 35 5 24 5z"/><circle cx="15" cy="20" r="2.6"/><circle cx="23" cy="13.5" r="2.6"/><circle cx="32" cy="16.5" r="2.6"/><circle cx="14" cy="29" r="2.6"/>',
  historia_musica: '<path d="M18 36V10l22-5v26"/><circle cx="13" cy="36" r="5"/><circle cx="35" cy="31" r="5"/><path d="M18 17l22-5"/>',
  analisis_musical: '<path d="M4 15h40M4 21h40M4 27h40M4 33h40M4 39h40"/><ellipse cx="15" cy="33" rx="4.2" ry="3.2"/><path d="M19.2 33V8"/><ellipse cx="31" cy="27" rx="4.2" ry="3.2"/><path d="M35.2 27V4"/>',
  artes_escenicas: '<path d="M6 7h20v14c0 7-4 12-10 12S6 28 6 21z"/><path d="M11 16h3M18 16h3M11.5 24c3 2.4 6 2.4 9 0"/><path d="M29 14h13v14c0 7-4 12-10 12-3 0-5-1-7-3"/><path d="M32 22h2.5M37 22h2.5M32.5 33c2-2 5-2 7 0"/>',
  coro_tecnica: '<rect x="17" y="4" width="14" height="22" rx="7"/><path d="M10 21a14 14 0 0 0 28 0M24 35v8M17 43h14"/>',
  literatura_dramatica: '<path d="M24 12c-5-4-12-5-19-4v30c7-1 14 0 19 4 5-4 12-5 19-4V8c-7-1-14 0-19 4z"/><path d="M24 12v30M10 16h8M10 22h8M30 16h8M30 22h8"/>',
  movimientos_culturales: '<circle cx="24" cy="24" r="7"/><path d="M24 4v8M24 36v8M4 24h8M36 24h8M9.9 9.9l5.7 5.7M32.4 32.4l5.7 5.7M9.9 38.1l5.7-5.7M32.4 15.6l5.7-5.7"/>',
  tecnicas_expresion_grafica: '<path d="M41 5 22.5 25.5"/><path d="M22 25.5c-4-2-9 0-10 5-.8 4-3 7-6 8 6 2.2 14 1 17-3 3-3 3-7.2-1-10z"/>',
};
G.fundamentos_artisticos = G.fundamentos_arte;

export function pal(s) {
  const id = typeof s === 'string' ? s : s?.id;
  return PAL[id] || AREA_PAL[s?.area] || V.cobalto;
}

// Variables CSS de color de una asignatura (para style="")
export function vars(s) {
  const [a, b] = pal(s);
  return `--a:${a};--b:${b}`;
}

// Glifo SVG
export function glyph(s, cls = '') {
  const id = typeof s === 'string' ? s : s?.id;
  const g = G[id];
  if (!g) {
    const name = (typeof s === 'string' ? s : s?.name) || '?';
    return glyphText(name.slice(0, 2), cls);
  }
  if (g.startsWith('t:')) return glyphText(g.slice(2), cls);
  return `<svg class="glyph ${cls}" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${g}</svg>`;
}
function glyphText(t, cls) {
  const size = t.length >= 4 ? 13 : t.length === 3 ? 17 : t.length === 2 ? 22 : 32;
  return `<svg class="glyph glyph--t ${cls}" viewBox="0 0 48 48" aria-hidden="true"><text x="24" y="${24 + size * 0.36}" text-anchor="middle" font-size="${size}" font-weight="800" fill="currentColor" style="font-family:var(--font-display);letter-spacing:-.02em">${esc(t)}</text></svg>`;
}

// Insignia cuadrada (azulejo) con glifo
export function badge(s, size = 44) {
  return `<span class="sbadge" style="${vars(s)};--sz:${size}px">${glyph(s)}</span>`;
}

// Tipo de convocatoria a partir de la etiqueta del documento
export function convo(cl) {
  const c = String(cl || '');
  if (/^(Ordinaria|Junio)/.test(c)) return { k: 'ord', label: 'Ordinaria' };
  if (/^(Extraordinaria|Septiembre)/.test(c)) return { k: 'ext', label: 'Extraordinaria' };
  if (/^Reserva/.test(c)) return { k: 'res', label: 'Reserva' };
  if (/^Modelo/.test(c)) return { k: 'mod', label: 'Modelo' };
  return { k: 'otr', label: 'Otro' };
}
// Etiqueta corta para una baldosa de examen: "ORD · T", "EXT · S1", "RES A", "MOD 3"
export function shortLabel(cl) {
  const c = String(cl || '');
  const parts = c.split(' · ');
  const { k } = convo(c);
  const head = { ord: 'ORD', ext: 'EXT', res: 'RES', mod: 'MOD', otr: '' }[k];
  const sub = (parts[1] || '').replace(/^Titular.*/, 'T').replace(/^Suplente\s*(\d?).*/, 'S$1').replace(/^Reserva\s*(\S*).*/, 'R$1').replace(/^Modelo\s*(\S*).*/, 'M$1');
  const first = parts[0].replace(/^(Ordinaria|Junio|Extraordinaria|Septiembre)$/, '').replace(/^Reserva\s*/, '').replace(/^Modelo\s*/, '');
  const bits = [head, first, sub.length <= 3 ? sub : ''].filter(Boolean);
  return bits.join(' ').slice(0, 9) || c.slice(0, 6);
}
