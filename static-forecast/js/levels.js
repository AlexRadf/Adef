// The 2D space that lives in the page rather than the world: Below the Page.
// When the window is scrolled past the game, the operator drops out of the 3D view
// and becomes a small figure on the cliffs above the site's footer.
import { S, R, T, drawSolids } from './engine.js';

// ------------------------------------------------------------------ Below the Page (its own canvas)
export function below(G, viewW) {
  const w = Math.max(160, viewW);
  const L = { id: 'below', w, h: 220, gdir: 1, spawn: { x: 30, y: 30 }, external: true };
  const gap = w - 260;
  L.gap = gap;
  L.solids = [
    S(0, 50, 130, 10, 'cliff'), S(w - 130, 50, 130, 10, 'cliff'),
    S(w - 110, 92, 40, 6, 'cliff', { oneWay: true }), S(w - 60, 134, 40, 6, 'cliff', { oneWay: true }), S(w - 115, 176, 40, 6, 'cliff', { oneWay: true }),
    S(-4, 0, 4, 220, 'rock', { hidden: true }), S(w, 0, 4, 220, 'rock', { hidden: true }),
  ];
  for (const s of L.solids) if (s.kind === 'cliff') s.draw = (c, o) => { R(c, o.x, o.y, o.w, o.h, '#3b3f46'); R(c, o.x, o.y, o.w, 2, '#4f6b45'); for (let i = 4; i < o.w; i += 9) R(c, o.x + i, o.y + o.h, 1, 4 + (i * 7) % 9, '#6a5a3a'); };
  L.things = [];
  L.update = (G2) => {
    const p = G2.player;
    if (p.y > 230) {
      if (p.x > w - 140) G2.lost404();
      else { p.x = 30; p.y = 30; p.vx = p.vy = 0; G2.msg('You fall back up to the top of the cliff. Pages are like that.'); }
    }
  };
  L.draw = (ctx, G2) => {
    R(ctx, 0, 0, w, 220, '#141820');
    T(ctx, 'below the window', 8, 8, '#ffffff40', 6);
    if (gap > 44) T(ctx, `gap: ${Math.round(gap)}px — too far`, w / 2, 70, '#ffffff30', 5, 'center');
    drawSolids(ctx, L.solids, G2.time);
    T(ctx, '▼ footer', w - 95, 205, '#ffffff50', 5);
  };
  return L;
}
