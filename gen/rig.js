// Tiny pixel-art renderer: shaded ellipses, tapered capsules and polygons painted back to front,
// quantised to a few shades per material, with a selective outline. Used by gen/heroes.js.
// A hero frame is a function of a few pose numbers, so walk/attack/death frames share one drawing.
const CW = 64, CH = 48;                       // sprite canvas: up to 64 wide (swinging weapons), 48 tall (24 terminal rows)
const LIGHT = (() => { const v = [-0.45, -0.55, 0.7], n = Math.hypot(...v); return v.map(a => a / n); })();
const BAYER = [0, 2, 3, 1];                   // 2x2 ordered dither
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

class Canvas {
  constructor() { this.m = new Int16Array(CW * CH).fill(-1); this.t = new Int8Array(CW * CH); this.mats = []; this.byName = {}; }
  mat(name, base, o = {}) {
    if (this.byName[name] !== undefined) return this.byName[name];
    const sh = [24, 14, 40], hi = [255, 246, 214];
    const ramp = [mix(base, sh, 0.62), mix(base, sh, 0.32), base, mix(base, hi, 0.24), mix(base, hi, 0.52)];
    this.mats.push({ name, ramp, flat: !!o.flat });
    return this.byName[name] = this.mats.length - 1;
  }
  set(x, y, mi, tone) { if (x < 0 || y < 0 || x >= CW || y >= CH) return; this.m[y * CW + x] = mi; this.t[y * CW + x] = clamp(Math.round(tone), 0, 4); }
  // generic painter: inside(x,y) -> bool, shade(x,y) -> tone (0..4 float). edge darkens the shape's own border pixels.
  paint(inside, shade, mi, o = {}) {
    const x0 = o.x0 ?? 0, x1 = o.x1 ?? CW - 1, y0 = o.y0 ?? 0, y1 = o.y1 ?? CH - 1;
    const px = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!inside(x + 0.5, y + 0.5)) continue;
      let tn = shade(x + 0.5, y + 0.5);
      tn += (BAYER[(y & 1) * 2 + (x & 1)] / 4 - 0.375) * (o.dither === false ? 0 : 0.5);
      const edge = o.edge !== false && !(inside(x + 1.5, y + 0.5) && inside(x - 0.5, y + 0.5) && inside(x + 0.5, y + 1.5) && inside(x + 0.5, y - 0.5));
      px.push([x, y, edge ? tn - 1.1 : tn]);
    }
    for (const [x, y, tn] of px) this.set(x, y, mi, tn);
  }
  ell(cx, cy, rx, ry, mi, o = {}) {
    const rot = o.rot || 0, cs = Math.cos(rot), sn = Math.sin(rot), bias = o.bias || 0;
    const loc = (x, y) => { const dx = x - cx, dy = y - cy; return [(dx * cs + dy * sn) / rx, (-dx * sn + dy * cs) / ry]; };
    this.paint((x, y) => { const [u, v] = loc(x, y); return u * u + v * v <= 1; }, (x, y) => {
      const [u, v] = loc(x, y), nz = Math.sqrt(Math.max(0, 1 - u * u - v * v));
      const nx = u * cs - v * sn, ny = u * sn + v * cs;
      const l = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      return 1 + clamp(l, -1, 1) * 2.1 + bias;
    }, mi, { ...o, x0: Math.floor(cx - Math.max(rx, ry) - 1), x1: Math.ceil(cx + Math.max(rx, ry) + 1), y0: Math.floor(cy - Math.max(rx, ry) - 1), y1: Math.ceil(cy + Math.max(rx, ry) + 1) });
  }
  cap(ax, ay, bx, by, r1, r2, mi, o = {}) {
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1, bias = o.bias || 0;
    const near = (x, y) => { const t = clamp(((x - ax) * dx + (y - ay) * dy) / L2, 0, 1), qx = ax + dx * t, qy = ay + dy * t, r = r1 + (r2 - r1) * t; return [qx, qy, r, Math.hypot(x - qx, y - qy)]; };
    const m = Math.max(r1, r2) + 1;
    this.paint((x, y) => { const q = near(x, y); return q[3] <= q[2]; }, (x, y) => {
      const [qx, qy, r, d] = near(x, y), nx = (x - qx) / r, ny = (y - qy) / r, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      return 1 + clamp(nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2], -1, 1) * 2.1 + bias;
    }, mi, { ...o, x0: Math.floor(Math.min(ax, bx) - m), x1: Math.ceil(Math.max(ax, bx) + m), y0: Math.floor(Math.min(ay, by) - m), y1: Math.ceil(Math.max(ay, by) + m) });
  }
  poly(pts, mi, o = {}) {
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]), bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys);
    const tone = o.tone === undefined ? 2 : o.tone, gx = o.g ? o.g[0] : -1, gy = o.g ? o.g[1] : -1, gk = o.gk === undefined ? 1.4 : o.gk;
    const inside = (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    this.paint(inside, (x, y) => { const u = ((x - bx0) / (bx1 - bx0 || 1)) * 2 - 1, v = ((y - by0) / (by1 - by0 || 1)) * 2 - 1; return tone + (u * gx + v * gy) * 0.5 * gk; },
      mi, { ...o, x0: Math.floor(bx0), x1: Math.ceil(bx1), y0: Math.floor(by0), y1: Math.ceil(by1) });
  }
  px(x, y, mi, tone = 2) { this.set(Math.floor(x), Math.floor(y), mi, tone); }
  // selective outline: each empty pixel next to a painted one takes that material's darkest shade, darkened more
  outline() {
    const add = new Map();
    for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
      if (this.m[y * CW + x] >= 0) continue;
      let best = -1;
      for (const [dx, dy] of [[0, 1], [-1, 0], [1, 0], [0, -1]]) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= CW || yy >= CH) continue; const m = this.m[yy * CW + xx]; if (m >= 0) { best = m; break; } }
      if (best >= 0) add.set(y * CW + x, best);
    }
    for (const [i, m] of add) { const name = 'out:' + this.mats[m].name; const base = mix(this.mats[m].ramp[0], [8, 4, 12], 0.55); const mi = this.byName[name] ?? (this.mats.push({ name, ramp: [base, base, base, base, base], flat: true }), this.byName[name] = this.mats.length - 1); this.m[i] = mi; this.t[i] = 0; }
  }
  // -> { grid: string[], palette: {letter: [r,g,b]} }
  export(alloc) {
    const pool = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', pal = alloc.pal, key = alloc.key;
    const grid = [];
    for (let y = 0; y < CH; y++) {
      let row = '';
      for (let x = 0; x < CW; x++) {
        const m = this.m[y * CW + x]; if (m < 0) { row += '.'; continue; }
        const tn = this.mats[m].flat ? 2 : this.t[y * CW + x], col = this.mats[m].ramp[tn].map(v => Math.round(clamp(v, 0, 255))), k = col.join(',');
        if (!(k in key)) { if (alloc.n >= pool.length) throw new Error('palette overflow'); key[k] = pool[alloc.n++]; pal[key[k]] = col; }
        row += key[k];
      }
      grid.push(row);
    }
    return { grid, pal };
  }
}

// two-bone IK: returns the joint between a and b. dir picks which way the joint bends.
function ik(ax, ay, bx, by, l1, l2, dir) {
  let dx = bx - ax, dy = by - ay, d = Math.hypot(dx, dy) || 0.001; d = Math.min(d, l1 + l2 - 0.01);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a)), ux = dx / d, uy = dy / d;
  return [ax + ux * a + dir * h * -uy, ay + uy * a + dir * h * ux];
}
const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
// transform local points by angle then translate to (gx, gy)
const xf = (pts, gx, gy, a) => pts.map(([x, y]) => { const [rx, ry] = rot(x, y, a); return [gx + rx, gy + ry]; });

module.exports = { Canvas, CW, CH, ik, rot, xf, mix, clamp };
