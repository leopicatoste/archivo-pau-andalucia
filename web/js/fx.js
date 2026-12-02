// Efectos visuales: confeti, contadores animados, inclinación 3D de tarjetas,
// aparición al hacer scroll, anillos de progreso y mapa de actividad.
import { esc } from './util.js?v=20261202c';

export const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------- confeti
let cv = null, ctx = null, parts = [], raf = 0;
const COLORS = ['#2440b8', '#f0b429', '#0b7a4f', '#5b2c83', '#1d5f99', '#ffffff'];
export function confetti({ x = innerWidth / 2, y = innerHeight / 3, n = 120, spread = 1 } = {}) {
  if (reduced()) return;
  if (!cv) {
    cv = document.createElement('canvas');
    cv.className = 'fx-confetti'; cv.setAttribute('aria-hidden', 'true');
    document.body.appendChild(cv); ctx = cv.getContext('2d');
  }
  const dpr = Math.min(devicePixelRatio || 1, 2);
  cv.width = innerWidth * dpr; cv.height = innerHeight * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1 * spread;
    const v = 6 + Math.random() * 9;
    parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.4,
      w: 6 + Math.random() * 6, h: 8 + Math.random() * 8, c: COLORS[i % COLORS.length], life: 0 });
  }
  if (!raf) raf = requestAnimationFrame(tick);
}
function tick() {
  ctx.clearRect(0, 0, innerWidth, innerHeight);
  parts = parts.filter((p) => p.life < 200 && p.y < innerHeight + 40);
  for (const p of parts) {
    p.life++; p.vy += 0.28; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.r += p.vr;
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
    ctx.globalAlpha = Math.max(0, 1 - p.life / 200);
    ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.life / 8)));
    ctx.restore();
  }
  raf = parts.length ? requestAnimationFrame(tick) : 0;
  if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
}

// ---------------------------------------------------------------- "+15 XP" flotante
export function xpPop(n, label, at) {
  const el = document.createElement('div');
  el.className = 'xp-pop';
  el.innerHTML = `<b>+${n} XP</b>${label ? `<span>${esc(label)}</span>` : ''}`;
  const x = at?.x ?? innerWidth / 2, y = at?.y ?? innerHeight - 120;
  el.style.left = x + 'px'; el.style.top = y + 'px';
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1500);
}

// ---------------------------------------------------------------- contadores
export function countUp(root = document) {
  root.querySelectorAll('[data-count]').forEach((el) => {
    const to = +el.dataset.count; const dur = 900;
    if (reduced() || !to) { el.textContent = to.toLocaleString('es'); return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(to * e).toLocaleString('es');
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// ---------------------------------------------------------------- inclinación 3D
export function initTilt() {
  if (matchMedia('(hover: none)').matches) return;
  let cur = null;
  document.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('[data-tilt]');
    if (cur && cur !== el) { cur.style.transform = ''; cur.style.removeProperty('--mx'); cur = null; }
    if (!el || reduced()) return;
    cur = el;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
    el.style.transform = `perspective(700px) rotateX(${(0.5 - py) * 7}deg) rotateY(${(px - 0.5) * 9}deg) translateY(-3px)`;
    el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
    el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
  }, { passive: true });
  document.addEventListener('pointerleave', () => { if (cur) cur.style.transform = ''; cur = null; });
}

// ---------------------------------------------------------------- aparición
let io = null;
export function reveal(root = document) {
  const els = root.querySelectorAll('.rv:not(.rv-in)');
  if (reduced() || !('IntersectionObserver' in window)) { els.forEach((e) => e.classList.add('rv-in')); return; }
  io ||= new IntersectionObserver((ents) => ents.forEach((en) => { if (en.isIntersecting) { en.target.classList.add('rv-in'); io.unobserve(en.target); } }), { rootMargin: '0px 0px -40px 0px' });
  const vh = innerHeight;
  els.forEach((e, i) => {
    e.style.setProperty('--d', Math.min(i, 12) * 40 + 'ms');
    // Lo que ya está en pantalla aparece sin esperar al observador
    if (e.getBoundingClientRect().top < vh) e.classList.add('rv-in'); else io.observe(e);
  });
  // Red de seguridad: nada se queda invisible aunque el observador no dispare
  clearTimeout(rvT); rvT = setTimeout(() => root.querySelectorAll('.rv:not(.rv-in)').forEach((e) => { e.style.setProperty('--d', '0ms'); e.classList.add('rv-in'); }), 2500);
}
let rvT = 0;

// ---------------------------------------------------------------- anillo de progreso
export function ring(pct, { size = 56, stroke = 6, label = '', cls = '', grad = 'url(#gRing)' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, p = Math.max(0, Math.min(1, pct || 0));
  return `<span class="ring ${cls}" style="--sz:${size}px"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" class="ring__bg"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${stroke}" class="ring__fg" stroke="${grad}"
      stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - p)).toFixed(2)}" style="--c:${c.toFixed(2)}" stroke-linecap="round" transform="rotate(-90 ${size / 2} ${size / 2})"/>
  </svg>${label ? `<span class="ring__l">${label}</span>` : ''}</span>`;
}

// Definiciones SVG compartidas (gradientes)
export const SVG_DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="gRing" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--fill)"/><stop offset="1" style="stop-color:var(--brand)"/></linearGradient>
  <linearGradient id="gWarm" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f0b429"/><stop offset="1" stop-color="#d98a0b"/></linearGradient>
  <linearGradient id="gOk" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b7a4f"/><stop offset="1" stop-color="#18a06a"/></linearGradient>
</defs></svg>`;

// ---------------------------------------------------------------- mapa de actividad (estilo calendario)
// act: Map(dayKey -> n). weeks: columnas a mostrar.
export function heatCal(act, todayKey, weeks = 20, goal = 10) {
  // dayKey 0 = 1 ene 1970 (jueves). Lunes = 0
  const dow = (k) => (k + 3) % 7;
  const end = todayKey, start = end - dow(end) - (weeks - 1) * 7;
  const cells = [];
  let months = '';
  let lastM = -1;
  for (let w = 0; w < weeks; w++) {
    const first = start + w * 7;
    const m = new Date(first * 864e5).getUTCMonth();
    if (m !== lastM) { months += `<span style="grid-column:${w + 1}">${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][m]}</span>`; lastM = m; }
    for (let d = 0; d < 7; d++) {
      const k = first + d;
      if (k > end) { cells.push('<i class="hc-x"></i>'); continue; }
      const n = act.get(k) || 0;
      const lv = n === 0 ? 0 : n < goal * 0.34 ? 1 : n < goal * 0.67 ? 2 : n < goal ? 3 : 4;
      const date = new Date(k * 864e5).toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      cells.push(`<i class="hc-${lv}${k === end ? ' hc-today' : ''}" title="${date}: ${n} ejercicio${n === 1 ? '' : 's'}"></i>`);
    }
  }
  return `<div class="heatcal" style="--w:${weeks}"><div class="heatcal__m">${months}</div>
    <div class="heatcal__d"><span>L</span><span></span><span>X</span><span></span><span>V</span><span></span><span>D</span></div>
    <div class="heatcal__g">${cells.join('')}</div></div>`;
}
