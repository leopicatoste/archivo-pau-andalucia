// Deslizar con un dedo en horizontal (tarjetas de práctica, visor).
//
// Usa eventos touch, pasivos: el desplazamiento vertical sigue siendo del navegador. El gesto sólo
// cuenta como horizontal si los primeros ~12 px van claramente de lado; si entra un segundo dedo
// (pellizco) se anula.
//
//   onSwipe(el, {
//     canStart(e)   ¿empezar aquí? (p. ej. no sobre botones, no con zoom)
//     move(dx)      mientras se arrastra en horizontal
//     end(dir, dx)  al soltar: dir = -1 (izquierda), 1 (derecha) o 0 (no llega al umbral / cancelado)
//   })
export function onSwipe(el, { canStart = () => true, move, end, threshold = 0.28 } = {}) {
  let s = null;
  const finish = (dir) => {
    if (!s) return;
    const { dx, axis } = s;
    s = null;
    if (axis === 'x') end?.(dir, dx);
  };
  el.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) return finish(0);
    if (!canStart(e)) { s = null; return; }
    const t = e.touches[0];
    s = { x: t.clientX, y: t.clientY, t: Date.now(), dx: 0, axis: null, w: el.clientWidth || innerWidth };
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (!s) return;
    if (e.touches.length > 1) return finish(0);
    const t = e.touches[0];
    const dx = t.clientX - s.x, dy = t.clientY - s.y;
    if (!s.axis && Math.hypot(dx, dy) > 12) s.axis = Math.abs(dx) > Math.abs(dy) * 1.4 ? 'x' : 'y';
    if (s.axis === 'x') { s.dx = dx; move?.(dx); }
    else if (s.axis === 'y') s = null;
  }, { passive: true });
  el.addEventListener('touchend', () => {
    if (!s) return;
    const fast = Math.abs(s.dx) > 70 && Date.now() - s.t < 280; // un gesto rápido cuenta aunque sea corto
    finish(Math.abs(s.dx) > s.w * threshold || fast ? Math.sign(s.dx) : 0);
  }, { passive: true });
  el.addEventListener('touchcancel', () => finish(0), { passive: true });
}

export const isTouch = () => matchMedia('(hover: none) and (pointer: coarse)').matches;
