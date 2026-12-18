// Dota pane (demo spike). Run in an Antigravity terminal:  node ~/.claude/dota/pane.js
// 26 rows: 24 hero rows (48 px) + 1 ground row + 1 label row. Width follows the terminal.
// State comes from ~/.claude/dota/state ("<state> <epoch>"), written by hook.js.
const fs = require('fs'), path = require('path'), os = require('os');
const DIR = __dirname;
const STATE_FILE = path.join(os.homedir(), '.claude', 'dota', 'state');
const FPS = +process.env.DOTA_FPS || 30;
const SIM = !!process.env.DOTA_SIM;            // headless measurement mode
const MIN_ROWS = 26, SH = 48, GY = 48, HW = 44;   // sprite height, ground y, hero width used for spacing

// ---------- sprites ----------
const FRAMES = ['idle', 'walkA', 'walkB', 'atk1', 'atk2', 'die1', 'die2'];
function loadFrame(d, pal, f) {
  const p = path.join(d, f + '.txt'); if (!fs.existsSync(p)) return null;
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/); while (lines.length && !lines[lines.length - 1]) lines.pop();
  const rows = lines.map(l => { if (l.includes('|')) { const [x, y] = l.split('|'); return x.padEnd(17, '.').slice(0, 17) + y.padEnd(7, '.').slice(0, 7); } return l; });
  const gw = Math.max(24, ...rows.map(r => r.length));
  const full = rows.map(r => r.padEnd(gw, '.')); while (full.length < SH) full.unshift('.'.repeat(gw));
  const list = []; full.slice(-SH).forEach((row, gy) => [...row].forEach((ch, gx) => { if (ch !== '.' && pal[ch]) list.push([gx, gy, pal[ch]]); }));
  return { list, gw };
}
const BUILTIN = [{ id: 'axe', name: 'Axe', bolt: [255, 110, 50] }, { id: 'necrolyte', name: 'Necrophos', bolt: [150, 230, 70] }];
function loadHero(e) {
  const d = path.join(DIR, 'sprites', e.id), pal = JSON.parse(fs.readFileSync(path.join(d, 'palette.json'), 'utf8'));
  const frames = { idle: loadFrame(d, pal, 'idle') }; if (!frames.idle || !frames.idle.list.length) throw new Error('no idle frame');
  for (const f of FRAMES) if (f !== 'idle') frames[f] = loadFrame(d, pal, f) || frames.idle;     // missing frame -> idle
  let x0 = 1e9, x1 = -1, top = 1e9; for (const [gx, gy] of frames.idle.list) { if (gx < x0) x0 = gx; if (gx > x1) x1 = gx; if (gy < top) top = gy; }
  return { id: e.id, name: e.name || e.id, bolt: Array.isArray(e.bolt) && e.bolt.length === 3 ? e.bolt : [255, 255, 255], frames, cx: (x0 + x1) / 2, top: Math.min(top, 36), kit: ABIL[e.id] || [BOLT] };
}
// roster: sprites/roster.json = [{id,name,bolt:[r,g,b],abilities:[...]}]. Tolerant: bad/missing entries are skipped; falls back to the two built-ins.
function loadRoster() {
  let list = null; try { list = JSON.parse(fs.readFileSync(path.join(DIR, 'sprites', 'roster.json'), 'utf8')); } catch (e) { }
  const out = [], seen = {};
  for (const e of Array.isArray(list) ? list : []) {
    if (!e || typeof e.id !== 'string' || !/^[\w-]+$/.test(e.id) || seen[e.id]) continue;
    try { out.push(loadHero(e)); seen[e.id] = 1; } catch (err) { }
  }
  if (out.length < 2) { out.length = 0; for (const e of BUILTIN) out.push(loadHero(e)); }
  return out;
}

// ---------- scene buffer ----------
let W = 100, PH = GY + 2, bg = null, buf = null, stat = null, envCache = [];
function build(w) {
  W = w; bg = new Uint8Array(W * PH * 3); buf = new Uint8Array(W * PH * 3);
  for (let y = 0; y < PH; y++) for (let x = 0; x < W; x++) {
    let c;
    if (y >= GY) c = y === GY ? [64, 120, 52] : [92, 66, 40];                      // lane: grass edge, dirt
    else {
      const t = y / GY;
      c = [Math.round(28 + 70 * t), Math.round(40 + 90 * t), Math.round(88 + 70 * t)]; // sky
      const hill = 28 + 4 * Math.sin(x / 9) + 3 * Math.sin(x / 4.3);                  // far hills
      if (y > hill) c = [34 + (y % 2) * 2, 70, 58];
      const hill2 = 38 + 3 * Math.sin(x / 6 + 2);                                     // near hills
      if (y > hill2) c = [44, 94, 60];
      if (y > 42 && ((x * 7 + y * 3) % 11 === 0)) c = [58, 112, 66];                   // grass flecks
    }
    const i = (y * W + x) * 3; bg[i] = c[0]; bg[i + 1] = c[1]; bg[i + 2] = c[2];
  }
  buf = new Uint8Array(bg);                      // static layer = sky + hills + lane + ancient bodies
  ancientBody(Math.floor(W * 0.02), 0); ancientBody(W - 50 - Math.floor(W * 0.02), 1);
  stat = buf.slice();
  envCache = new Array(240);
}
function put(x, y, c, a) {
  if (x < 0 || x >= W || y < 0 || y >= PH) return;
  const i = (y * W + x) * 3;
  if (a === undefined || a >= 1) { buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; }
  else { buf[i] += (c[0] - buf[i]) * a; buf[i + 1] += (c[1] - buf[i + 1]) * a; buf[i + 2] += (c[2] - buf[i + 2]) * a; }
}
// draw a hero grid centred on cx (idle body centre). o: flip, frame, dy, alpha, mw/mc (colour mix 0..1), desat (0..1)
const SC = [0, 0, 0];
function drawHero(h, cx, o) {
  const fr = h.frames[o.frame] || h.frames.idle, a = o.alpha === undefined ? 1 : o.alpha, dy = o.dy || 0, mw = o.mw || 0, mc = o.mc || WHITE, ds = o.desat || 0, ox = Math.round(cx - h.cx);
  for (const [gx, gy, c] of fr.list) {
    let r = c[0], g = c[1], b = c[2];
    if (ds) { const y = r * 0.3 + g * 0.59 + b * 0.11; r += (y - r) * ds; g += (y - g) * ds; b += (y - b) * ds; }
    if (mw) { r += (mc[0] - r) * mw; g += (mc[1] - g) * mw; b += (mc[2] - b) * mw; }
    SC[0] = r; SC[1] = g; SC[2] = b;
    put(o.flip ? Math.round(cx + h.cx - gx) : ox + gx, gy + dy, SC, a);
  }
}
function creep(x, team, swing, hurt) {
  const body = team ? [200, 70, 64] : [76, 170, 92], dark = team ? [120, 36, 36] : [40, 100, 56], skin = [232, 200, 160], dir = team ? -1 : 1, K = 1.5;
  const hb = swing ? 1 : 0;
  const X = lx => x + Math.round(lx * K), Y = ly => GY - Math.round((32 - ly) * K);
  const R = (lx, ly, w, h, c) => { for (let py = Y(ly); py < Y(ly + h); py++) for (let px = X(lx); px < X(lx + w); px++) put(px, py, c); };
  R(0, 22 + hb, 4, 3, hurt ? [255, 255, 255] : skin);
  R(0, 25 + hb, 1, 4, dark); R(4, 25 + hb, 1, 4, dark); R(1, 25 + hb, 3, 4, body);
  R(1, 29, 1, 3, dark); R(3, 29, 1, 3, dark);
  const wx = dir > 0 ? 5 : -1;
  if (swing) R(dir > 0 ? wx : wx - 3, 26, 4, 1, [214, 214, 224]);
  else R(wx, 23, 1, 5, [214, 214, 224]);
}
const TOWER = [
  '......o......', '.....oTo.....', '....oTTTo....', '...oTTTTTo...', '..ooooooooo..', '....oGGGo....', '....oGwGo....', '....oGGGo....',
  '..ooooooooo..', '.oSSSSSSSSSo.', '.oSLLSSSSSDo.', '...oSLSSSDo..', '...oSLSbSDo..', '...oSLSSSDo..', '...oSLbSSDo..', '...oSLSSSDo..',
  '...oSLSSbDo..', '...oSLSSSDo..', '...oSLbSSDo..', '...oSLSSSDo..', '...oSLSSSDo..', '..ooSLSSSDoo.', '.oSSSSSSSSSDo', '.oSLSSSSSSDo.',
  'oSSLLSSSSSSDo', 'oSSSSSSSSSSDo', 'ooooooooooooo'];
const TPAL = [ // 0 radiant, 1 dire
  { o: [30, 50, 34], S: [196, 206, 178], L: [226, 236, 206], D: [140, 152, 126], T: [70, 170, 90], G: [120, 230, 130], b: [120, 130, 106], w: [255, 255, 255] },
  { o: [24, 12, 14], S: [110, 86, 92], L: [140, 110, 116], D: [70, 52, 58], T: [190, 50, 40], G: [255, 110, 70], b: [60, 44, 50], w: [255, 230, 200] }];
function towerState(T, off) {   // 24 s cycle: attacked 0-16, rubble 16-19, regrow 19-23, full 23-24
  const ph = (T + off) % 24;
  if (ph < 16) return { hp: 1 - ph / 16, mode: 'hit' };
  if (ph < 19) return { hp: 0, mode: 'rubble', k: (ph - 16) / 3 };
  if (ph < 23) return { hp: (ph - 19) / 4, mode: 'regen' };
  return { hp: 1, mode: 'full' };
}
const TK = 1.7;
function tower(x, team, st, T) {
  const pal = TPAL[team], H = TOWER.length, vis = st.hp <= 0 ? 0 : 3 + Math.round((H - 3) * st.hp), TW = Math.round(13 * TK), TH = Math.round(H * TK);
  const pulse = 0.5 + 0.5 * Math.sin(2 * Math.PI * T / 1.2), fl = 0.35 + 0.25 * Math.sin(2 * Math.PI * T / 0.4);
  for (let ty = 0; ty < TH; ty++) {
    const i = Math.min(H - 1, Math.floor(ty / TK)); if (H - i > vis) continue;
    for (let tx = 0; tx < TW; tx++) {
      const ch = TOWER[i][Math.min(12, Math.floor(tx / TK))]; if (!ch || ch === '.') continue;
      let c = pal[ch]; if (!c) continue;
      if (ch === 'G') c = [c[0] * (0.7 + 0.3 * pulse), c[1] * (0.7 + 0.3 * pulse), c[2] * (0.7 + 0.3 * pulse)];
      if (st.mode === 'regen') c = [c[0] + (255 - c[0]) * fl, c[1] + (255 - c[1]) * fl, c[2] + (255 - c[2]) * fl];
      put(x + tx, GY - TH + ty, c);
    }
  }
  const vh = Math.round(vis * TK);
  if (st.mode === 'hit' && st.hp < 0.5) for (let k = 0; k < 4; k++) put(x + 7 + ((k * 4) % 8), GY - 1 - Math.round(vh * (k + 1) / 5), pal.o);  // cracks
  if (st.mode === 'rubble' || (st.mode === 'regen' && st.hp < 0.2)) {
    for (let j = 0; j < TW; j++) { const h2 = 1 + ((j * 7) % 5); for (let k = 0; k < h2; k++) put(x + j, GY - 1 - k, k === 0 ? pal.D : pal.S); }
    if (st.mode === 'rubble') for (let k = 0; k < 6; k++) put(x + 6 + (k * 5) % 10, GY - 6 - Math.round(((T * 7 + k * 3) % 20)), [150, 150, 150], 0.7 - k * 0.08);   // smoke
  }
}
const APAL = [ { r: [150, 160, 140], l: [196, 208, 184], c: [90, 230, 120] }, { r: [64, 48, 54], l: [96, 72, 78], c: [255, 90, 60] } ];
// Ancients: Radiant = pale marble temple with towers and a gold-capped spire, Dire = dark spiked fortress with a lava gate.
// Both are 50 wide, drawn once into the static layer, dimmed a little for distance. The crystal floats above (ancientCrystal).
const ANC = [
  { stone: [204, 212, 196], light: [232, 238, 222], dark: [134, 146, 130], trim: [232, 196, 90], door: [38, 54, 46], line: [120, 132, 118] },
  { stone: [84, 66, 76], light: [118, 94, 106], dark: [44, 32, 42], trim: [255, 100, 58], door: [20, 8, 12], line: [34, 24, 32] }];
function ancientBody(x, team) {
  const P = ANC[team], A = 0.7;
  const px = (lx, y, c) => put(x + lx, y, c, A);
  const rs = (x0, y0, x1, y1, cols = true) => {            // shaded block: light left, dark right, optional column lines
    const w = x1 - x0 + 1;
    for (let y = y0; y <= y1; y++) for (let lx = x0; lx <= x1; lx++) {
      const f = (lx - x0) / w; let c = f < 0.3 ? P.light : f > 0.72 ? P.dark : P.stone;
      if (cols && (lx - x0) % 6 === 3 && y > y0 + 1) c = P.line;
      px(lx, y, c);
    }
  };
  const tri = (ax, ay, bx, by, cx, cy, c, c2) => {
    const x0 = Math.floor(Math.min(ax, bx, cx)), x1 = Math.ceil(Math.max(ax, bx, cx)), y0 = Math.floor(Math.min(ay, by, cy)), y1 = Math.ceil(Math.max(ay, by, cy));
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    for (let y = y0; y <= y1; y++) for (let lx = x0; lx <= x1; lx++) {
      const u = ((by - cy) * (lx + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / d, v = ((cy - ay) * (lx + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / d;
      if (u >= 0 && v >= 0 && u + v <= 1) px(lx, y, (lx + 0.5) < (ax + bx + cx) / 3 ? c : (c2 || c));
    }
  };
  const R = (x0, y0, x1, y1, c) => { for (let y = y0; y <= y1; y++) for (let lx = x0; lx <= x1; lx++) px(lx, y, c); };
  if (team === 0) {
    rs(0, 44, 49, 47, false); rs(3, 41, 46, 43, false);                       // stepped base
    rs(1, 27, 9, 40); rs(40, 27, 48, 40);                                      // side towers
    tri(0, 27, 10, 27, 5, 19, P.trim, P.dark); tri(39, 27, 49, 27, 44, 19, P.trim, P.dark);
    rs(10, 28, 39, 40);                                                        // main hall
    R(10, 27, 39, 28, P.trim);                                                 // gold cornice
    for (let k = 0; k < 4; k++) { R(13 + k * 7, 30, 14 + k * 7, 33, P.door); } // windows
    R(21, 33, 28, 40, P.door); for (let lx = 22; lx <= 27; lx++) px(lx, 32, P.door); px(21, 32, P.door); px(28, 32, P.door);   // arched door
    rs(15, 19, 34, 26); R(14, 18, 35, 19, P.trim);                             // upper tier + gold ledge
    for (let k = 0; k < 3; k++) R(18 + k * 6, 21, 19 + k * 6, 23, P.door);
    rs(21, 10, 28, 17, false); R(20, 14, 29, 14, P.trim);                      // spire under the crystal
    R(23, 9, 26, 9, P.trim);
  } else {
    rs(0, 44, 49, 47, false);
    tri(0, 41, 12, 41, 4, 14, P.stone, P.dark); tri(37, 41, 49, 41, 45, 14, P.stone, P.dark);   // outer spikes
    tri(9, 41, 21, 41, 14, 24, P.stone, P.dark); tri(28, 41, 40, 41, 35, 24, P.stone, P.dark);  // inner spikes
    rs(10, 29, 39, 41, false);
    for (let k = 0; k < 7; k++) R(11 + k * 4, 26, 12 + k * 4, 29, P.stone);                      // battlements
    tri(17, 29, 32, 29, 24.5, 10, P.stone, P.dark);                                              // central spire
    R(24, 12, 25, 28, P.trim);                                                                   // lava seam up the spire
    R(20, 33, 29, 41, P.door); R(21, 32, 28, 32, P.door); R(22, 35, 27, 41, P.trim);             // glowing gate
    for (let k = 0; k < 5; k++) { px(3 + k, 36 - k * 4, P.trim); px(45 - k, 33 - k * 3, P.trim); px(13 + (k * 5) % 22, 44, P.trim); }   // lava cracks
  }
}
function ancientCrystal(x, team, T) {
  const pal = team ? APAL[1] : APAL[0], g = 0.55 + 0.35 * Math.sin(2 * Math.PI * T / 3 + team);
  for (let yy = 0; yy < 11; yy++) for (let dx = -4; dx <= 4; dx++) if (Math.abs(dx) * 1.4 + Math.abs(yy - 5) <= 6) put(x + 24 + dx, yy, pal.c, g);
}
function bolt(x, y, col, dir) {
  for (let k = 0; k < 9; k++) { put(x - dir * k, y, col, 1 - k * 0.1); put(x - dir * k, y + 1, col, 0.8 - k * 0.09); }
  put(x, y - 1, col); put(x, y + 2, col); put(x + dir, y, [255, 255, 255]); put(x + dir, y + 1, [255, 255, 255]);
}
const Q = ['01110', '10001', '00010', '00100', '00100', '00000', '00100'];
function bubble(x, y) {
  for (let yy = 0; yy < 11; yy++) for (let xx = 0; xx < 9; xx++) put(x + xx, y + yy, (xx === 0 || xx === 8 || yy === 0 || yy === 9) ? [40, 40, 50] : [250, 250, 240]);
  put(x + 3, y + 10, [250, 250, 240]);
  for (let yy = 0; yy < 7; yy++) for (let xx = 0; xx < 5; xx++) if (Q[yy][xx] === '1') put(x + 2 + xx, y + 1 + yy + 0, [200, 40, 40]);
}
function sparks(x, t, col) {
  for (let k = 0; k < 6; k++) { const a = t * 4 + k * 1.05; put(Math.round(x + 20 + Math.cos(a) * 20), Math.round(24 + Math.sin(a) * 18), col); }
}


// ---------- ability and item effects ----------
// Drawn in frame() on top of the cached environment, only while active. Two tables: ABIL (per hero id, the kit) and ITEMS.
// An effect is { id, label, mod(X,t), fx(X,t) }. t is seconds relative to the moment of impact (negative = windup).
// mod() nudges the two hero records (X.c caster, X.v victim: dx, dy, flip, mw/mc colour mix, desat) before they are drawn;
// fx() paints pixels after. X = { c, v, dir (caster->victim, -1/+1), dist, hold (true in the kill chain: keep the pull) }.
// To add a hero's abilities: ABIL.<id> = [ { id, label, mod?, fx } ]; heroes with no entry use the generic BOLT.
const TAU = Math.PI * 2, WHITE = [255, 255, 255];
const RED = [255, 70, 50], ORG = [255, 170, 80], STEEL = [226, 232, 246], DRED = [150, 30, 36];
const GRN = [110, 230, 80], LGRN = [212, 255, 150], DGRN = [40, 120, 60], PUR = [160, 70, 235], PW = [232, 214, 255];
const TEAL = [90, 220, 210], LTEAL = [176, 255, 246], ICE = [160, 210, 255], ICEW = [236, 248, 255], SHAD = [8, 16, 12];
const cl01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const ph = (t, a, b) => cl01((t - a) / (b - a));
const rnd = i => { const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return s - Math.floor(s); };
const P = (x, y, c, a) => put(Math.round(x), Math.round(y), c, a);
function ring(cx, cy, rx, ry, c1, c2, a) {
  if (a <= 0.02) return;
  const n = Math.max(16, Math.round(Math.max(rx, ry) * 4));
  for (let i = 0; i < n; i++) { const an = i * TAU / n; P(cx + Math.cos(an) * rx, cy + Math.sin(an) * ry, i % 3 ? c1 : c2, a); }
}
function arc(cx, cy, rx, ry, a0, a1, c1, c2, a, th) {      // trail fading toward a0, bright head at a1
  const n = Math.max(6, Math.round(Math.abs(a1 - a0) * Math.max(rx, ry) * 1.6));
  for (let i = 0; i <= n; i++) {
    const f = i / n, an = a0 + (a1 - a0) * f, x = cx + Math.cos(an) * rx, y = cy + Math.sin(an) * ry, col = f > 0.8 ? c2 : c1, al = a * (0.15 + 0.85 * f);
    P(x, y, col, al); if (th) { P(x, y + 1, col, al * 0.7); P(x + 1, y, col, al * 0.5); }
  }
}
function glow(cx, cy, r, c, a) {
  if (a <= 0.02) return; cx = Math.round(cx); cy = Math.round(cy);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.sqrt(x * x + y * y) / r; if (d < 1) put(cx + x, cy + y, c, a * (1 - d) * (1 - d)); }
}
function disc(cx, cy, rx, ry, c, a) {
  if (a <= 0.01) return; cx = Math.round(cx); cy = Math.round(cy);
  for (let y = -ry; y <= ry; y++) for (let x = -rx; x <= rx; x++) if (x * x / (rx * rx) + y * y / (ry * ry) <= 1) put(cx + x, cy + y, c, a);
}
function line(x0, y0, x1, y1, c, a) {
  const n = Math.max(1, Math.round(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
  for (let i = 0; i <= n; i++) P(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, c, a);
}
function blade(x0, y0, x1, y1, c1, c2, a) {                  // 3 px wide blade: edge, core, edge
  const dx = x1 - x0, dy = y1 - y0, l = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / l, ny = dx / l;
  line(x0 + nx, y0 + ny, x1 + nx, y1 + ny, c1, a); line(x0 - nx, y0 - ny, x1 - nx, y1 - ny, c1, a); line(x0, y0, x1, y1, c2, a);
}
function wash(cx, half, c, a) {                              // tint a soft-edged vertical band (the "screen flash" around the victim)
  if (a <= 0.02) return; const x0 = Math.max(0, Math.round(cx - half)), x1 = Math.min(W - 1, Math.round(cx + half));
  for (let x = x0; x <= x1; x++) { const e = 1 - Math.abs(x - cx) / half, aa = a * Math.min(1, e * 2.5); for (let y = 0; y < GY; y++) put(x, y, c, aa); }
}
function motes(cx, cy, spread, rise, t, n, c1, c2, a, seed) {
  for (let i = 0; i < n; i++) { let f = (t * 0.8 + rnd(i + seed)) % 1; if (f < 0) f += 1; P(cx + (rnd(i * 3 + seed + 1) - 0.5) * spread + Math.sin(f * 7 + i) * 2, cy - f * rise, i % 2 ? c1 : c2, a * (1 - f)); }
}
function burst(cx, cy, r, n, c1, c2, a, seed) {
  for (let i = 0; i < n; i++) { const an = rnd(i + seed) * TAU, rr = r * (0.55 + 0.45 * rnd(i * 7 + seed)); P(cx + Math.cos(an) * rr, cy + Math.sin(an) * rr * 0.8, i % 2 ? c1 : c2, a); }
}
function bmp2(x, y, rows, pal, a) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const c = pal[rows[j][i]]; if (c) { P(x + i * 2, y + j * 2, c, a); P(x + i * 2 + 1, y + j * 2, c, a); P(x + i * 2, y + j * 2 + 1, c, a); P(x + i * 2 + 1, y + j * 2 + 1, c, a); } } }
function bmp(x, y, rows, pal, a) { for (let j = 0; j < rows.length; j++) for (let i = 0; i < rows[j].length; i++) { const c = pal[rows[j][i]]; if (c) P(x + i, y + j, c, a); } }
const HUNGER = ['.rrrrr.', 'rrrrrrr', 'rwrrrwr', 'rrwrwrr', '.rrrrr.'], HPAL = { r: RED, w: [255, 235, 220] };
const HEART = ['.gg.gg.', 'glggggg', 'ggggggg', '.ggggg.', '..ggg..', '...g...'], HRT = { g: GRN, l: LGRN };
const SWING0 = [-1.107, -2.034];                             // overhead start angle for a chop toward -x / +x

const BOLT = { id: 'bolt', label: 'Bolt',
  fx(X, t) { if (t > -0.8 && t < 0) { const c = X.c, f = (t + 0.8) / 0.8; bolt(Math.round(c.cx + X.dir * 14 + (X.v.cx - X.dir * 6 - c.cx - X.dir * 14) * f), 24, c.h.bolt, X.dir); } } };

const HTK = [-0.3, 0.05, 0.4, 0.75];
const ABIL = {
  axe: [
    { id: 'berserker', label: "Berserker's Call",
      mod(X, t) { X.c.mw = 0.5 * ph(t, -1.2, -0.7) * (1 - ph(t, -0.4, 0)); X.c.mc = RED; X.v.dx += -X.dir * 5 * ph(t, -0.35, 0.1) * (X.hold ? 1 : 1 - ph(t, 1.2, 1.7)); },
      fx(X, t) {
        const c = X.c, sp = X.dist / 0.7, lim = X.dist * 1.4;
        for (let j = 0; j < 3; j++) { const r = (t + 0.7 - j * 0.16) * sp; if (r > 2 && r < lim) ring(c.cx, c.my + 2, r, Math.min(r * 0.5, 24), RED, ORG, 0.9 * (1 - r / lim)); }
        if (t > -0.9 && t < -0.2) glow(c.cx, c.my, 14, RED, 0.35 * Math.sin((t + 0.9) / 0.7 * Math.PI));
        if (t > -0.05 && t < 0.35) burst(X.v.cx, X.v.my, 8 + t * 70, 12, ORG, STEEL, 1 - t / 0.35, 5);
      } },
    { id: 'hunger', label: 'Battle Hunger',
      mod(X, t) { let w = 0; for (let i = 0; i < 4; i++) { const d = t - HTK[i]; if (d >= 0 && d < 0.2) w = Math.max(w, 0.45 * (1 - d / 0.2)); } X.v.mw = w; X.v.mc = RED; },
      fx(X, t) {
        const v = X.v, A = ph(t, -0.9, -0.5) * (1 - ph(t, 1.3, 2.0)), pul = Math.sin(t * 9);
        ring(v.cx, v.my + 2, 20 + pul * 2, 27 + pul * 2, RED, ORG, 0.55 * A); ring(v.cx, v.my + 2, 24 + pul * 2, 31 + pul * 2, DRED, RED, 0.3 * A);
        bmp(v.cx - 3, v.top - 9 + Math.round(pul), HUNGER, HPAL, A);
        for (let i = 0; i < 4; i++) { const d = t - HTK[i]; if (d > 0 && d < 0.5) for (let j = 0; j < 4; j++) P(v.cx + (j - 1.5) * 6, v.top + 12 - d * 34 - (j & 1) * 4, j & 1 ? ORG : RED, 1 - d / 0.5); }
        if (t > -0.9 && t < -0.3) motes(X.c.cx, X.c.my + 14, 24, 30, t, 6, RED, ORG, 0.8, 11);
      } },
    { id: 'helix', label: 'Counter Helix',
      mod(X, t) { if (t > -0.5 && t < 0.6 && Math.floor((t + 0.5) * 10) % 2) X.c.flip = !X.c.flip; if (t > -0.5 && t < 0.6) X.c.frame = Math.floor((t + 0.5) * 10) % 3 ? 'atk2' : 'atk1'; },
      fx(X, t) {
        const c = X.c, A = ph(t, -0.5, -0.3) * (1 - ph(t, 0.35, 0.6));
        if (A > 0.02) { const head = (t + 0.5) * TAU * 3.2; arc(c.cx, c.my + 4, 27, 15, head - 2.4, head, RED, STEEL, A, true); arc(c.cx, c.my + 4, 22, 12, head + 2.6 - 2.0, head + 2.6, DRED, ORG, A * 0.8, false); }
        if (t > -0.8 && t < 0) { const f = (t + 0.8) / 0.8, x = c.cx + X.dir * 16 + (X.v.cx - c.cx - X.dir * 22) * f; for (let k = 0; k < 7; k++) { P(x - X.dir * k * 0.6, 22 + Math.abs(k - 3) * 0.7 * (X.dir > 0 ? 1 : 1), k < 2 ? STEEL : RED, 1 - k * 0.1); P(x - X.dir * k * 0.6, 26 - Math.abs(k - 3) * 0.7, k < 2 ? STEEL : RED, 1 - k * 0.1); } }
        if (t > -0.02 && t < 0.3) burst(X.v.cx, X.v.my, 6 + t * 80, 10, STEEL, ORG, 1 - t / 0.3, 31);
      } },
    { id: 'culling', label: 'Culling Blade',
      mod(X, t) { X.v.mw = Math.max(X.v.mw, 0.35 * ph(t, -0.4, 0)); X.v.mc = WHITE; },
      fx(X, t) {
        const v = X.v, D = X.dir, s = -D, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.1, 0.55));
        if (A > 0.02) {
          const f0 = ph(t, -0.3, 0), a0 = D < 0 ? SWING0[0] : SWING0[1], px = v.cx + s * 32, py = 24, L = 38;
          for (let g = 3; g >= 0; g--) { const ff = Math.max(0, f0 - g * 0.08), an = a0 + D * 2.5 * ff * ff, ca = Math.cos(an), sa = Math.sin(an); blade(px + ca * 12, py + sa * 12, px + ca * L, py + sa * L, g ? DRED : RED, g ? ORG : STEEL, A * (g ? 0.28 / g : 1)); }
          if (f0 < 1) for (let k = 0; k < 5; k++) P(px + (rnd(k) - 0.5) * 30 * (1 - f0), 4 + rnd(k + 9) * 24, k & 1 ? STEEL : RED, A * 0.6 * (1 - f0));   // glints while raised
        }
        if (t > 0 && t < 0.25) wash(v.cx, 40, WHITE, 0.85 * (1 - t / 0.25));
        if (t > 0 && t < 0.9) { const a = 1 - t / 0.9; line(v.cx + s * 22, v.my - 14, v.cx - s * 22, v.my + 16, RED, a); line(v.cx + s * 22 + 1, v.my - 14, v.cx - s * 22 + 1, v.my + 16, ORG, a * 0.8); burst(v.cx, v.my, 10 + t * 50, 14, STEEL, RED, a, 41); }
      } },
  ],
  necrolyte: [
    { id: 'pulse', label: 'Death Pulse',
      mod(X, t) { X.c.mw = 0.45 * ph(t, -1.0, -0.6) * (1 - ph(t, -0.4, 0)); X.c.mc = GRN; const g = 0.35 * (1 - ph(t, 0, 0.4)) * ph(t, -0.05, 0); if (g > X.v.mw) { X.v.mw = g; X.v.mc = GRN; } },
      fx(X, t) {
        const c = X.c, sp = X.dist / 0.8, lim = X.dist * 1.4;
        for (let j = 0; j < 2; j++) { const r = (t + 0.8 - j * 0.2) * sp; if (r > 2 && r < lim) ring(c.cx, c.my + 2, r, Math.min(r * 0.5, 26), GRN, LGRN, 0.9 * (1 - r / lim)); }
        if (t > -0.9 && t < 0.7) { motes(c.cx, c.my + 16, 36, 40, t, 10, GRN, LGRN, 0.9, 7); motes(X.v.cx, X.v.my + 16, 30, 40, t, 6, DGRN, GRN, 0.9 * ph(t, -0.1, 0.1), 23); }
        if (t > -0.9 && t < -0.2) glow(c.cx, c.my, 12, GRN, 0.35);
      } },
    { id: 'shroud', label: 'Ghost Shroud',
      fx(X, t) {
        const c = X.c, A = ph(t, -0.9, -0.5) * (1 - ph(t, 0.9, 1.4)), rx = 26 + 1.5 * Math.sin(t * 9), ry = 30;
        if (t > -0.8 && t < 0) bolt(Math.round(c.cx + X.dir * 18 + (X.v.cx - c.cx - X.dir * 24) * (t + 0.8) / 0.8), 24, c.h.bolt, X.dir);
        if (A < 0.02) return;
        disc(c.cx, c.my + 2, rx, ry, TEAL, 0.16 * A); ring(c.cx, c.my + 2, rx, ry, LTEAL, WHITE, 0.75 * A); ring(c.cx, c.my + 2, rx - 2, ry - 2, TEAL, LTEAL, 0.3 * A);
        arc(c.cx - 4, c.my - 6, rx - 6, ry - 8, 3.5, 4.4, WHITE, WHITE, 0.8 * A, false);
        motes(c.cx, c.my + 26, 36, 50, t, 7, LTEAL, WHITE, 0.8 * A, 17);
      } },
    { id: 'heartstopper', label: 'Heartstopper Aura',
      mod(X, t) { X.v.desat = 0.75 * ph(t, -0.9, 0.1) * (X.hold ? 1 : 1 - ph(t, 1.3, 1.9)); },
      fx(X, t) {
        const v = X.v, A = ph(t, -0.9, -0.6) * (1 - ph(t, 1.3, 2.2)), p = Math.sin(t * 7), q = Math.sin(t * 7 + 2.2);
        ring(v.cx, v.my + 2, 24 + p * 4, 30 + p * 4, GRN, LGRN, 0.75 * A); ring(v.cx, v.my + 2, 17 + q * 3, 22 + q * 3, DGRN, GRN, 0.45 * A);
        motes(v.cx, GY - 2, 40, 46, t, 9, GRN, LGRN, 0.9 * A, 3);
        if (A > 0.02) bmp(v.cx - 3, v.top - 9 + (p > 0.4 ? -1 : 0), HEART, HRT, A);
        if (t > -0.9 && t < -0.3) { const c = X.c; glow(c.cx, c.my + 4, 10, GRN, 0.25); }
      } },
    { id: 'scythe', label: "Reaper's Scythe",
      mod(X, t) { X.c.mw = 0.5 * ph(t, -1.0, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = PUR; if (t > 0) { X.v.mw = Math.max(X.v.mw, 0.6 * (1 - ph(t, 0, 0.3))); X.v.mc = PW; } },
      fx(X, t) {
        const v = X.v, D = X.dir, s = -D;
        if (t > -0.9 && t < -0.3) { const g = ph(t, -0.9, -0.3); for (let i = 0; i < 14; i++) { const an = rnd(i) * TAU, r = 34 * (1 - g) + 3; P(v.cx + Math.cos(an) * r, v.my - 4 + Math.sin(an) * r * 0.8, i & 1 ? GRN : PUR, g); } }
        const A = ph(t, -0.5, -0.3) * (1 - ph(t, 0.1, 0.6));
        if (A > 0.02) {
          const f = ph(t, -0.3, 0.02), an = (D < 0 ? SWING0[0] : SWING0[1]) + D * 3.7 * f * f, tail = an - D * (0.5 + 1.7 * f), cx = v.cx, cy = v.my - 2;
          arc(cx, cy, 31, 27, tail, an, GRN, LGRN, A, true); arc(cx, cy, 28, 24, tail, an, DGRN, GRN, A * 0.8, false); arc(cx, cy, 34, 30, tail + D * 0.5, an, PUR, PW, A * 0.7, false);
          const ca = Math.cos(an), sa = Math.sin(an);
          line(cx + ca * 6, cy + sa * 6, cx + ca * 27, cy + sa * 23, [96, 64, 118], A * 0.7); blade(cx + ca * 26, cy + sa * 22, cx + ca * 38, cy + sa * 34, PUR, PW, A);
        }
        if (t > 0 && t < 0.22) wash(v.cx, 40, PW, 0.75 * (1 - t / 0.22));
        if (t > 0 && t < 1.0) { const a = 1 - t / 1.0; line(v.cx + s * 24, v.my - 18, v.cx - s * 24, v.my + 18, PW, a); line(v.cx + s * 24 + 1, v.my - 18, v.cx - s * 24 + 1, v.my + 18, GRN, a * 0.8); motes(v.cx, v.my + 14, 30, 36, t, 8, GRN, PW, a, 29); }
      } },
  ],
};
// ---- kits for the roster's other heroes (same effect API as axe / necrolyte above) ----
const BLUE = [90, 170, 255], LBLUE = [196, 228, 255], GOLD = [255, 214, 96], PINK = [255, 112, 150], BRN = [140, 104, 64], TOX = [150, 196, 64], FROST = [214, 244, 255], FLAME = [255, 120, 40];
const HOOKB = ['.s.s.', 's...s', 's...s', '.s.s.', '..s..'], HKP = { s: STEEL };
const WARD = ['..gg..', '.gGGg.', '..gg..', '..bb..', '..bb..', '..bb..', '.bbbb.'], WPAL = { g: LGRN, G: GRN, b: [120, 86, 52] };
const zig = (x0, y0, x1, y1, c, a, seed) => { let px = x0, py = y0; const n = 7; for (let i = 1; i <= n; i++) { const x = x0 + (x1 - x0) * i / n + (i < n ? (rnd(i + seed) - 0.5) * 9 : 0), y = y0 + (y1 - y0) * i / n; line(px, py, x, y, c, a); px = x; py = y; } };
const flyBolt = (X, t, col, y) => { if (t > -0.8 && t < 0) { const c = X.c, f = (t + 0.8) / 0.8; bolt(Math.round(c.cx + X.dir * 18 + (X.v.cx + X.v.dx - c.cx - X.dir * 24) * f), y || 24, col, X.dir); } };
const fadeV = (X, col, a) => { if (a > X.v.mw) { X.v.mw = a; X.v.mc = col; } };

ABIL.pudge = [
  { id: 'hook', label: 'Meat Hook',
    mod(X, t) { X.v.dx += -X.dir * 14 * ph(t, 0, 0.4) * (X.hold ? 1 : 1 - ph(t, 1.2, 1.7)); fadeV(X, WHITE, 0.4 * ph(t, -0.05, 0) * (1 - ph(t, 0, 0.25))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, x0 = c.cx + D * 16, y = 26, x1 = t < 0 ? x0 + (v.cx - D * 4 - x0) * ph(t, -0.8, 0) : v.cx + v.dx - D * 4, A = 1 - ph(t, 0.6, 1.0);
      if (t < -0.85 || A < 0.02) return;
      const n = Math.max(2, Math.round(Math.abs(x1 - x0) / 2));
      for (let i = 0; i <= n; i++) P(x0 + (x1 - x0) * i / n, y + Math.round(Math.sin(i * 0.9 + t * 14)), i & 1 ? STEEL : BRN, A);
      bmp(Math.round(x1) - 2, y - 2, HOOKB, HKP, A);
      if (t > -0.05 && t < 0.3) burst(v.cx, v.my, 6 + t * 60, 10, RED, STEEL, 1 - t / 0.3, 51);
    } },
  { id: 'rot', label: 'Rot',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.6) * (1 - ph(t, 0.2, 0.6)); X.c.mc = TOX; fadeV(X, TOX, 0.45 * ph(t, -0.1, 0.1) * (1 - ph(t, 0.3, 0.8))); },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.5) * (1 - ph(t, 0.6, 1.1));
      if (A > 0.02) { glow(c.cx, c.my + 8, 26, TOX, 0.32 * A); ring(c.cx, c.my + 8, 28 + 2 * Math.sin(t * 8), 20, TOX, BRN, 0.6 * A); motes(c.cx, GY - 2, 50, 50, t, 12, TOX, BRN, 0.9 * A, 61); }
      flyBolt(X, t, TOX); if (t > 0 && t < 0.8) motes(X.v.cx, X.v.my + 14, 28, 40, t, 8, TOX, BRN, 1 - t / 0.8, 67);
    } },
  { id: 'heap', label: 'Flesh Heap',
    mod(X, t) { X.c.mw = 0.5 * ph(t, -0.8, -0.4) * (1 - ph(t, -0.3, 0.1)); X.c.mc = PINK; },
    fx(X, t) {
      const c = X.c;
      for (let j = 0; j < 2; j++) { const r = (t + 0.8 - j * 0.25) * 34; if (r > 2 && r < 40) ring(c.cx, c.my + 4, r, r * 0.6, PINK, RED, 0.8 * (1 - r / 40)); }
      if (t > -0.8 && t < 0.4) for (let i = 0; i < 5; i++) { const f = ((t + 0.8) * 0.9 + i * 0.2) % 1, x = c.cx + (i - 2) * 7, y = c.my - 6 - f * 26; P(x, y, PINK, 1 - f); P(x - 1, y, PINK, 1 - f); P(x + 1, y, PINK, 1 - f); P(x, y - 1, PINK, 1 - f); P(x, y + 1, PINK, 1 - f); }
      flyBolt(X, t, [200, 120, 80]);
    } },
  { id: 'dismember', label: 'Dismember',
    mod(X, t) { let w = 0; for (let i = 0; i < 4; i++) { const d = t - HTK[i]; if (d >= 0 && d < 0.2) w = Math.max(w, 0.5 * (1 - d / 0.2)); } fadeV(X, RED, w); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.5) * (1 - ph(t, 1.3, 2.0));
      if (A > 0.02) { const x0 = c.cx + D * 14, x1 = v.cx - D * 8, n = Math.max(2, Math.round(Math.abs(x1 - x0) / 2)); for (let i = 0; i <= n; i++) P(x0 + (x1 - x0) * i / n, 26 + Math.sin(i * 0.8 - t * 12) * 2, i & 1 ? PUR : RED, A * 0.9); glow(v.cx, v.my, 16, PUR, 0.25 * A); }
      for (let i = 0; i < 4; i++) { const d = t - HTK[i]; if (d > 0 && d < 0.25) { const an = 0.7 + i * 1.1, r = 20 * (1 - d / 0.25 * 0.3); line(v.cx - Math.cos(an) * r, v.my - Math.sin(an) * r, v.cx + Math.cos(an) * r, v.my + Math.sin(an) * r, i & 1 ? WHITE : RED, 1 - d / 0.25); } }
    } },
];

ABIL.sven = [
  { id: 'hammer', label: 'Storm Hammer',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.7) * (1 - ph(t, -0.6, -0.3)); X.c.mc = BLUE; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.8 && t < 0) { const f = (t + 0.8) / 0.8, x = c.cx + D * 18 + (v.cx - c.cx - D * 24) * f, y = 24 + Math.sin(t * 30) * 1.5; glow(x, y, 7, BLUE, 0.7); for (let k = 0; k < 4; k++) { const an = t * 25 + k * 1.57; P(x + Math.cos(an) * 3, y + Math.sin(an) * 3, k & 1 ? WHITE : LBLUE, 1); } for (let k = 1; k < 8; k++) P(x - D * k * 1.4, y + (rnd(k + 3) - 0.5) * 3, BLUE, 1 - k * 0.12); }
      if (t > 0 && t < 0.35) { zig(v.cx + 4, 0, v.cx, v.my - 6, WHITE, 1 - t / 0.35, 71); zig(v.cx - 6, 2, v.cx - 2, v.my, LBLUE, 1 - t / 0.35, 83); wash(v.cx, 30, LBLUE, 0.5 * (1 - t / 0.35)); }
      if (t > 0.1 && t < 1.8) { const A = 1 - ph(t, 1.3, 1.8); for (let i = 0; i < 4; i++) { const an = t * 6 + i * 1.57; P(v.cx + Math.cos(an) * 9, v.top - 3 + Math.sin(an) * 2.5, GOLD, A); P(v.cx + Math.cos(an) * 9 + 1, v.top - 3 + Math.sin(an) * 2.5, WHITE, A); } }
    } },
  { id: 'cleave', label: 'Great Cleave',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.8, -0.4) * (1 - ph(t, -0.3, 0)); X.c.mc = GOLD; fadeV(X, WHITE, 0.35 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.25))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.5, -0.3) * (1 - ph(t, 0.1, 0.5));
      if (A > 0.02) { const f = ph(t, -0.3, 0.02), an = (D < 0 ? SWING0[0] : SWING0[1]) + D * 3.2 * f * f, tail = an - D * (0.5 + 1.6 * f), cx = c.cx + D * 6, cy = c.my + 2; arc(cx, cy, 36, 30, tail, an, ORG, STEEL, A, true); arc(cx, cy, 31, 26, tail, an, GOLD, WHITE, A * 0.8, false); arc(cx, cy, 40, 34, tail + D * 0.4, an, DRED, ORG, A * 0.6, false); }
      if (t > 0 && t < 0.3) burst(v.cx, v.my, 8 + t * 70, 14, GOLD, WHITE, 1 - t / 0.3, 91);
      flyBolt(X, t, BLUE);
    } },
  { id: 'warcry', label: 'Warcry',
    mod(X, t) { X.c.mw = 0.35 * ph(t, -0.9, -0.5) * (1 - ph(t, 0.4, 0.9)); X.c.mc = GOLD; },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.6, 1.2)), p = Math.sin(t * 10);
      if (A > 0.02) { disc(c.cx, c.my + 2, 24, 30, GOLD, 0.1 * A); ring(c.cx, c.my + 2, 24 + p, 30 + p, GOLD, WHITE, 0.8 * A); ring(c.cx, c.my + 2, 30 + p * 2, 36 + p * 2, ORG, GOLD, 0.4 * A); motes(c.cx, GY - 2, 44, 52, t, 10, GOLD, WHITE, 0.9 * A, 101); }
      for (let j = 0; j < 2; j++) { const r = (t + 0.7 - j * 0.2) * X.dist / 0.7; if (r > 2 && r < X.dist * 1.3) ring(c.cx, c.my + 2, r, Math.min(r * 0.5, 24), GOLD, WHITE, 0.6 * (1 - r / (X.dist * 1.3))); }
      flyBolt(X, t, BLUE);
    } },
  { id: 'godstr', label: "God's Strength",
    mod(X, t) { X.c.mw = 0.5 * ph(t, -1.0, -0.5) * (1 - ph(t, 0.2, 0.8)); X.c.mc = FLAME; fadeV(X, WHITE, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.25))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -1.0, -0.6) * (1 - ph(t, 0.5, 1.2));
      if (A > 0.02) { glow(c.cx, c.my + 4, 30, FLAME, 0.3 * A); for (let i = 0; i < 16; i++) { const f = ((t + 1.0) * 1.1 + rnd(i) ) % 1, x = c.cx + (rnd(i + 20) - 0.5) * 36, y = GY - 4 - f * 44; P(x, y, f < 0.5 ? GOLD : FLAME, A * (1 - f)); P(x + 1, y, RED, A * (1 - f) * 0.7); } }
      if (t > -0.3 && t < 0.4) { const f = ph(t, -0.3, 0.02); line(c.cx + D * 12, c.my - 18 + f * 34, v.cx, v.my - 12 + f * 28, ORG, 1 - ph(t, 0.1, 0.4)); line(c.cx + D * 12, c.my - 17 + f * 34, v.cx, v.my - 11 + f * 28, WHITE, 0.8 * (1 - ph(t, 0.1, 0.4))); }
      if (t > 0 && t < 0.3) burst(v.cx, v.my, 8 + t * 80, 16, FLAME, GOLD, 1 - t / 0.3, 111);
    } },
];

ABIL.crystal_maiden = [
  { id: 'nova', label: 'Crystal Nova',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.4, 0)); X.c.mc = ICE; fadeV(X, ICE, 0.5 * ph(t, 0, 0.1) * (1 - ph(t, 0.4, 1.0))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.8 && t < 0) { const c = X.c, f = (t + 0.8) / 0.8, x = c.cx + X.dir * 18 + (v.cx - c.cx - X.dir * 24) * f; glow(x, 24, 6, ICE, 0.8); P(x, 24, WHITE, 1); for (let k = 1; k < 6; k++) P(x - X.dir * k * 1.5, 24 + (k & 1 ? 1 : -1), FROST, 1 - k * 0.14); }
      if (t > 0 && t < 0.9) { const r = t / 0.9 * 34, a = 1 - t / 0.9; ring(v.cx, v.my + 4, r, r * 0.55, ICE, ICEW, a); ring(v.cx, v.my + 4, r * 0.7, r * 0.4, FROST, ICE, a * 0.6); for (let i = 0; i < 12; i++) { const an = i * TAU / 12 + 0.2, h = 4 + rnd(i) * 7; line(v.cx + Math.cos(an) * r, v.my + 4 + Math.sin(an) * r * 0.55, v.cx + Math.cos(an) * r, v.my + 4 + Math.sin(an) * r * 0.55 - h, ICEW, a); } motes(v.cx, v.my + 14, 40, 36, t, 8, ICEW, ICE, a, 121); }
    } },
  { id: 'frostbite', label: 'Frostbite',
    mod(X, t) { fadeV(X, ICE, 0.35 * ph(t, 0, 0.2) * (1 - ph(t, 1.2, 1.8))); },
    fx(X, t) {
      const v = X.v, A = 1 - ph(t, 1.3, 1.9), g = ph(t, -0.3, 0.15);
      if (t > -0.8 && t < 0) { const c = X.c, f = (t + 0.8) / 0.8; bolt(Math.round(c.cx + X.dir * 18 + (v.cx - c.cx - X.dir * 24) * f), 24, ICE, X.dir); }
      if (g > 0 && A > 0.02) for (let i = 0; i < 9; i++) { const x = v.cx + (i - 4) * 5 + (rnd(i) - 0.5) * 3, h = (8 + rnd(i + 4) * 22) * g, lean = (i % 2 ? 2 : -2) * (rnd(i + 9) + 0.3); line(x, GY - 1, x + lean, GY - 1 - h, ICEW, A); line(x + 1, GY - 1, x + 1 + lean, GY - 1 - h * 0.85, ICE, A * 0.8); P(x + lean, GY - 2 - h, WHITE, A); }
      if (t > 0 && t < 0.3) burst(v.cx, v.my, 6 + t * 60, 10, ICEW, ICE, 1 - t / 0.3, 131);
    } },
  { id: 'arcane', label: 'Arcane Aura',
    mod(X, t) { X.c.mw = 0.35 * ph(t, -0.9, -0.5) * (1 - ph(t, 0.5, 1.0)); X.c.mc = PUR; },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.5) * (1 - ph(t, 0.7, 1.3));
      if (A > 0.02) { const h = t * 6; arc(c.cx, c.my + 2, 24, 30, h, h + 2.4, PUR, LBLUE, A, true); arc(c.cx, c.my + 2, 24, 30, h + 3.1, h + 5.5, BLUE, WHITE, A, false); ring(c.cx, c.my + 2, 28, 34, PUR, LBLUE, 0.3 * A); motes(c.cx, GY - 2, 40, 52, t, 10, PUR, LBLUE, 0.9 * A, 141); glow(c.cx, c.my, 14, PUR, 0.2 * A); }
      flyBolt(X, t, ICE);
    } },
  { id: 'field', label: 'Freezing Field',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -1.0, -0.6) * (1 - ph(t, 0.8, 1.3)); X.c.mc = ICE; fadeV(X, ICE, 0.45 * ph(t, 0, 0.2) * (1 - ph(t, 1.2, 1.9))); },
    fx(X, t) {
      const v = X.v, A = ph(t, -0.9, -0.5) * (1 - ph(t, 1.2, 1.8));
      if (A < 0.02) return;
      const r = 20 + 18 * ph(t, -0.9, 0.2);
      ring(v.cx, GY - 3, r, 5, ICE, ICEW, 0.6 * A); ring(v.cx, GY - 3, r * 0.7, 3.5, FROST, ICE, 0.35 * A); wash(v.cx, 46, ICE, 0.12 * A);
      for (let i = 0; i < 26; i++) { const f = ((t + 0.9) * 1.3 + rnd(i + 2)) % 1, x = v.cx + (rnd(i) - 0.5) * 2 * r, y = f * (GY - 3); line(x, y, x - 2, y - 6, i & 1 ? ICEW : ICE, A * (0.4 + 0.6 * f)); }
      if (t > 0.05 && t < 0.15 || t > 0.45 && t < 0.55) burst(v.cx, v.my, 14, 10, ICEW, WHITE, 0.9, 151 + Math.floor(t * 10));
    } },
];

ABIL.juggernaut = [
  { id: 'fury', label: 'Blade Fury',
    mod(X, t) { if (t > -0.5 && t < 0.6) { if (Math.floor((t + 0.5) * 12) % 2) X.c.flip = !X.c.flip; X.c.frame = Math.floor((t + 0.5) * 12) % 3 ? 'atk2' : 'atk1'; } fadeV(X, WHITE, 0.3 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.2))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.5, -0.3) * (1 - ph(t, 0.35, 0.6));
      if (A > 0.02) { const h = (t + 0.5) * TAU * 3.6; for (let i = 0; i < 6; i++) { const an = h + i * TAU / 6, x = c.cx + Math.cos(an) * 27, y = c.my + 4 + Math.sin(an) * 15; blade(x, y, x + Math.cos(an + 1.2) * 7, y + Math.sin(an + 1.2) * 4, GOLD, WHITE, A); } ring(c.cx, c.my + 4, 27, 15, ORG, GOLD, 0.35 * A); }
      flyBolt(X, t, GOLD); if (t > -0.02 && t < 0.3) burst(v.cx, v.my, 6 + t * 80, 10, STEEL, GOLD, 1 - t / 0.3, 161);
    } },
  { id: 'ward', label: 'Healing Ward',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.4, 0)); X.c.mc = GRN; },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.6) * (1 - ph(t, 1.0, 1.5)), wx = c.cx + X.dir * 40, rise = 1 - ph(t, -0.9, -0.5);
      if (A > 0.02) { glow(wx, GY - 18, 20, GRN, 0.4 * A); bmp2(Math.round(wx) - 6, GY - 16 + Math.round(rise * 14), WARD, WPAL, A); ring(wx, GY - 3, 14 + Math.sin(t * 7) * 2, 4, GRN, LGRN, 0.6 * A); motes(wx, GY - 12, 16, 30, t, 6, LGRN, GRN, 0.9 * A, 171); P(c.cx, c.my - 20 - ((t + 0.9) * 14) % 12, LGRN, A); }
      flyBolt(X, t, GOLD);
    } },
  { id: 'dance', label: 'Blade Dance',
    mod(X, t) { fadeV(X, GOLD, 0.45 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      flyBolt(X, t, STEEL);
      if (t > 0 && t < 0.5) { const a = 1 - t / 0.5; wash(v.cx, 34, GOLD, 0.6 * a * ph(t, 0, 0.1)); for (let i = 0; i < 8; i++) { const an = i * TAU / 8 + 0.2, r1 = 4 + t * 20, r2 = 14 + t * 60; line(v.cx + Math.cos(an) * r1, v.my + Math.sin(an) * r1, v.cx + Math.cos(an) * r2, v.my + Math.sin(an) * r2, i & 1 ? WHITE : GOLD, a); } line(v.cx - 22, v.my - 12, v.cx + 22, v.my + 14, WHITE, a); line(v.cx + 22, v.my - 12, v.cx - 22, v.my + 14, GOLD, a); }
    } },
  { id: 'omni', label: 'Omnislash',
    mod(X, t) {
      const jump = ph(t, -0.5, -0.4) * (1 - ph(t, 0.7, 0.95)); X.c.dx += X.dir * (X.dist - 36) * jump; X.c.flip = jump > 0.5 ? X.dir < 0 : X.c.flip;
      if (t > -0.4 && t < 0.8) { X.c.frame = Math.floor((t + 0.4) * 14) % 2 ? 'atk1' : 'atk2'; X.c.alpha = 0.55 + 0.45 * ((Math.floor(t * 14) & 1) ? 1 : 0); }
      fadeV(X, GOLD, 0.35 * ((Math.floor(t * 14) & 1) ? 1 : 0.4) * ph(t, -0.3, -0.2) * (1 - ph(t, 0.7, 0.9)));
    },
    fx(X, t) {
      const v = X.v;
      if (t > -0.5 && t < -0.35) blinkFx(X.c.cx, X.c.my, (t + 0.5) / 0.15);
      if (t > -0.3 && t < 0.8) for (let i = 0; i < 5; i++) { const k = Math.floor((t + 0.3) * 12) - i; if (k < 0) continue; const age = (t + 0.3) * 12 - Math.floor((t + 0.3) * 12) + i, a = Math.max(0, 1 - age / 4.5), an = rnd(k + 301) * Math.PI, r = 16 + rnd(k + 5) * 12; line(v.cx - Math.cos(an) * r, v.my - Math.sin(an) * r, v.cx + Math.cos(an) * r, v.my + Math.sin(an) * r, i ? GOLD : WHITE, a); }
      if (t > 0.75 && t < 1.1) { const a = 1 - (t - 0.75) / 0.35; wash(v.cx, 40, WHITE, 0.7 * a); burst(v.cx, v.my, 10 + (t - 0.75) * 120, 18, GOLD, WHITE, a, 181); }
    } },
];
const LASER = [255, 60, 60], FIRE2 = [255, 200, 90], LGHT = [255, 246, 200], BOLTB = [150, 190, 255];
const muzzle = (c, D, a) => { const mx = c.cx + D * 32, my = 28; glow(mx, my, 8, FIRE2, 0.8 * a); for (let k = 0; k < 4; k++) { const an = (k - 1.5) * 0.5; line(mx, my, mx + D * (6 + k) * Math.cos(an), my + (6 + k) * Math.sin(an), k & 1 ? WHITE : FIRE2, a); } };

ABIL.lina = [
  { id: 'slave', label: 'Dragon Slave',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.4, 0)); X.c.mc = FLAME; fadeV(X, FLAME, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < 0.5) { const f = ph(t, -0.7, 0), x0 = c.cx + D * 22, x1 = x0 + (v.cx - D * 8 - x0) * f, n = Math.max(2, Math.round(Math.abs(x1 - x0))), a = 1 - ph(t, 0.1, 0.5);
        for (let i = 0; i <= n; i += 1) { const u = i / n, sp = 2 + u * 15, x = x0 + (x1 - x0) * u; for (let k = -2; k <= 2; k += 0.5) { const y = 28 + k * sp / 2.4 + Math.sin(i * 0.6 + t * 20 + k) * 1.2, col = Math.abs(k) < 1 ? LGHT : Math.abs(k) < 2 ? FIRE2 : FLAME; if ((i * 3 + k * 2) % 5 !== 0) P(x, y, col, a * (0.55 + 0.45 * u)); } } }
      if (t > 0 && t < 0.35) burst(v.cx, v.my, 8 + t * 80, 16, FLAME, LGHT, 1 - t / 0.35, 191);
    } },
  { id: 'lsa', label: 'Light Strike Array',
    mod(X, t) { fadeV(X, LGHT, 0.5 * ph(t, 0, 0.08) * (1 - ph(t, 0.1, 0.5))); },
    fx(X, t) {
      const v = X.v, g = ph(t, -0.9, -0.1), r = 12 + 14 * g;
      if (t > -0.9 && t < 0.9) { const a = 1 - ph(t, 0.5, 0.9); ring(v.cx, GY - 3, r, 4 + 2 * g, FIRE2, LGHT, 0.8 * a * (0.4 + 0.6 * g)); ring(v.cx, GY - 3, r * 0.6, 2.5, FLAME, FIRE2, 0.6 * a); for (let k = 0; k < 8; k++) { const an = k * TAU / 8 + t * 3; P(v.cx + Math.cos(an) * r * 0.8, GY - 3 + Math.sin(an) * 3, LGHT, a * g); } }
      if (t > 0 && t < 0.5) { const a = 1 - t / 0.5, w = 9 * (1 - t / 0.5) + 3; for (let y = 0; y < GY; y++) for (let x = -Math.round(w); x <= Math.round(w); x++) P(v.cx + x, y, Math.abs(x) < w * 0.4 ? LGHT : FIRE2, a * (1 - Math.abs(x) / (w + 1)) * 0.9); burst(v.cx, GY - 6, 10 + t * 50, 14, FLAME, LGHT, a, 197); }
      flyBolt(X, t, FLAME);
    } },
  { id: 'soul', label: 'Fiery Soul',
    mod(X, t) { X.c.mw = 0.35 * ph(t, -0.9, -0.5) * (1 - ph(t, 0.5, 1.0)); X.c.mc = FLAME; },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.5) * (1 - ph(t, 0.6, 1.2));
      if (A > 0.02) { glow(c.cx, c.my + 2, 24, FLAME, 0.28 * A); for (let i = 0; i < 20; i++) { const f = ((t + 0.9) * 1.2 + rnd(i)) % 1, x = c.cx + (rnd(i + 30) - 0.5) * 34 + Math.sin(f * 9 + i) * 2, y = GY - 3 - f * 46; P(x, y, f < 0.4 ? LGHT : f < 0.7 ? FIRE2 : FLAME, A * (1 - f)); } ring(c.cx, c.my + 2, 20 + Math.sin(t * 9) * 2, 26, FLAME, FIRE2, 0.4 * A); }
      flyBolt(X, t, FLAME);
    } },
  { id: 'laguna', label: 'Laguna Blade',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.4, 0)); X.c.mc = BOLTB; fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.5 && t < -0.05) { glow(c.cx + D * 24, 26, 6 + 8 * ph(t, -0.5, -0.05), BOLTB, 0.7); for (let k = 0; k < 6; k++) { const an = t * 20 + k * 1.05; P(c.cx + D * 24 + Math.cos(an) * 8, 26 + Math.sin(an) * 8, WHITE, 0.9); } }
      if (t > -0.05 && t < 0.55) { const a = 1 - ph(t, 0.15, 0.55), x0 = c.cx + D * 24, x1 = v.cx - D * 4; for (let j = 0; j < 3; j++) zig(x0, 26, x1, v.my - 4 + j * 2, j ? BOLTB : WHITE, a, 211 + j * 5 + Math.floor(t * 30)); wash(v.cx, 36, BOLTB, 0.45 * a); burst(v.cx, v.my, 10 + t * 70, 16, WHITE, BOLTB, a, 223); }
    } },
];

ABIL.sniper = [
  { id: 'shrapnel', label: 'Shrapnel',
    mod(X, t) { fadeV(X, STEEL, 0.25 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.8 && t < -0.7) muzzle(c, D, 1 - (t + 0.8) / 0.1);
      if (t > -0.8 && t < -0.1) { const f = ph(t, -0.8, -0.1), x = c.cx + D * 34 + (v.cx - c.cx - D * 34) * f, y = 28 - Math.sin(f * Math.PI) * 24; P(x, y, WHITE, 1); P(x - D, y + 1, FIRE2, 0.7); P(x - D * 2, y + 2, FLAME, 0.4); }
      const A = ph(t, -0.1, 0.1) * (1 - ph(t, 1.4, 2.0));
      if (A > 0.02) { ring(v.cx, GY - 3, 30, 6, STEEL, WHITE, 0.55 * A); for (let i = 0; i < 28; i++) { const f = ((t + 0.1) * 2.2 + rnd(i)) % 1, x = v.cx + (rnd(i + 60) - 0.5) * 56, y = f * (GY - 3); P(x, y, i & 1 ? STEEL : FIRE2, A * (0.5 + 0.5 * f)); P(x - 1, y - 2, i & 1 ? STEEL : FIRE2, A * 0.4); } }
      if (t > -0.1 && t < 0.25) burst(v.cx, v.top - 6, 10 + t * 70, 12, FIRE2, WHITE, 1 - t / 0.25, 233);
    } },
  { id: 'headshot', label: 'Headshot',
    mod(X, t) { X.v.dx += -X.dir * 5 * ph(t, 0, 0.12) * (X.hold ? 1 : 1 - ph(t, 0.8, 1.2)); fadeV(X, WHITE, 0.5 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.2))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.12 && t < 0.02) muzzle(c, D, 1);
      if (t > -0.12 && t < 0) { const x0 = c.cx + D * 34, x1 = v.cx + v.dx, f = ph(t, -0.12, 0), x = x0 + (x1 - x0) * f; for (let k = 0; k < 14; k++) P(x - D * k * 2, 28 + (v.top + 6 - 28) * (f - k * 0.02 > 0 ? f - k * 0.02 : 0), k < 2 ? WHITE : FIRE2, 1 - k * 0.07); }
      if (t > 0 && t < 0.5) { glow(v.cx + v.dx, v.top + 6, 12 + t * 30, RED, 0.8 * (1 - t / 0.5)); burst(v.cx + v.dx, v.top + 6, 4 + t * 60, 18, RED, WHITE, 1 - t / 0.5, 241); ring(v.cx + v.dx, v.top + 6, 3 + t * 40, 3 + t * 30, WHITE, FIRE2, 1 - t / 0.5); }
    } },
  { id: 'aim', label: 'Take Aim',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = LASER; fadeV(X, WHITE, 0.4 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.25))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, g = ph(t, -0.8, -0.1), r = 26 - 14 * g, a = ph(t, -0.8, -0.6) * (1 - ph(t, 0, 0.3)), cx = v.cx, cy = v.my - 4;
      if (a > 0.02) { ring(cx, cy, r, r, LASER, ORG, 0.85 * a); line(cx - r - 6, cy, cx + r + 6, cy, LASER, 0.7 * a); line(cx, cy - r - 6, cx, cy + r + 6, LASER, 0.7 * a); P(cx, cy, WHITE, a); line(c.cx + D * 34, 28, cx, cy, LASER, 0.25 * a); }
      if (t > -0.05 && t < 0.02) muzzle(c, D, 1);
      if (t > 0 && t < 0.3) burst(cx, cy, 6 + t * 70, 12, LASER, WHITE, 1 - t / 0.3, 251);
    } },
  { id: 'assassinate', label: 'Assassinate',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.2, 0)); X.c.mc = LASER; fadeV(X, WHITE, 0.7 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); X.v.dx += -X.dir * 8 * ph(t, 0, 0.15); X.v.dy -= Math.round(4 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, g = ph(t, -0.9, -0.15), a = ph(t, -0.9, -0.7) * (1 - ph(t, 0, 0.3)), cx = v.cx, cy = v.my - 4;
      if (a > 0.02) { line(c.cx + D * 34, 28, cx, cy, LASER, 0.5 * a); const r = 34 - 22 * g; ring(cx, cy, r, r, LASER, ORG, 0.9 * a); ring(cx, cy, r * 0.55, r * 0.55, LASER, WHITE, 0.7 * a); line(cx - r - 8, cy, cx + r + 8, cy, LASER, 0.8 * a); line(cx, cy - r - 8, cx, cy + r + 8, LASER, 0.8 * a); }
      if (t > -0.06 && t < 0.04) muzzle(c, D, 1);
      if (t > 0 && t < 0.25) { const aa = 1 - t / 0.25; wash(cx, 44, WHITE, 0.8 * aa); for (let k = 0; k < 9; k++) P(c.cx + D * 34 + (cx - c.cx - D * 34) * (k / 8), 28 + (cy - 28) * (k / 8), WHITE, aa); }
      if (t > 0 && t < 0.9) burst(cx, cy, 10 + t * 60, 18, RED, ORG, 1 - t / 0.9, 257);
    } },
];


// ---------------- batch 2: Drow Ranger, Earthshaker, Phantom Assassin, Zeus ----------------
const DUST = [196, 164, 118], SKY = [190, 214, 255];
const arrow = (x, y, D, col, a) => { line(x - D * 11, y, x, y, col, a); P(x + D, y, WHITE, a); P(x - D * 11, y - 1, col, a * 0.6); P(x - D * 11, y + 1, col, a * 0.6); P(x - D * 10, y - 1, col, a * 0.6); P(x - D * 10, y + 1, col, a * 0.6); };
const arrowTo = (X, t, col, y0, spread) => { const c = X.c, v = X.v, D = X.dir, f = ph(t, -0.5, -0.04), x0 = c.cx + D * 30, x1 = v.cx + v.dx, y1 = (spread || 0) + v.my - 4; if (t > -0.5 && t < -0.02) arrow(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, D, col, 1); };
const groundCrack = (x0, x1, f, col, glowC, a) => { const D = x1 > x0 ? 1 : -1, n = Math.floor(Math.abs(x1 - x0) * f); for (let i = 0; i < n; i++) { const x = x0 + D * i, y = GY - 2 + Math.round(Math.sin(i * 0.9) * 1.5 + (rnd(i) - 0.5) * 2); P(x, y, col, a); P(x, y + 1, col, a); P(x, y - 1, glowC, a * 0.9); P(x, y - 2, glowC, a * 0.4); if (i % 4 === 0) P(x, y + 2, glowC, a * 0.5); } };

ABIL.drow_ranger = [
  { id: 'frost', label: 'Frost Arrows',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.3, 0)); X.c.mc = FROST; fadeV(X, FROST, 0.55 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.9))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.12 && t < 0.02) muzzle(c, D, 0.7);
      arrowTo(X, t, FROST, 28);
      if (t > -0.5 && t < -0.02) { const f = ph(t, -0.5, -0.04), x = c.cx + D * 30 + (v.cx + v.dx - c.cx - D * 30) * f; glow(x, 28 + (v.my - 4 - 28) * f, 6, LBLUE, 0.6); }
      if (t > 0 && t < 0.5) { burst(v.cx, v.my - 4, 4 + t * 50, 12, FROST, WHITE, 1 - t / 0.5, 301); ring(v.cx, v.my - 4, 3 + t * 30, 3 + t * 20, LBLUE, FROST, 1 - t / 0.5); }
      if (t > 0 && t < 1.8) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.2, 1.8)); for (let i = 0; i < 5; i++) { const x = v.cx - 8 + i * 4, h = 3 + (i * 7 % 5); line(x, GY - 3, x, GY - 3 - h, FROST, A); P(x, GY - 4 - h, WHITE, A); } }
    } },
  { id: 'gust', label: 'Gust',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.3, 0)); X.c.mc = SKY; fadeV(X, SKY, 0.35 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.4))); X.v.dx += -X.dir * 5 * ph(t, 0, 0.2) * (X.hold ? 1 : 1 - ph(t, 0.9, 1.3)); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      arrowTo(X, t, TEAL, 28);
      if (t > -0.3 && t < 0.5) { const f = ph(t, -0.3, 0.1), wx = c.cx + D * 24 + (v.cx - c.cx - D * 24) * f, A = 1 - ph(t, 0.1, 0.5); for (let k = 0; k < 3; k++) for (let j = -13; j <= 13; j++) P(wx - D * (j * j / 18 + k * 5), 26 + j * 1.5, k ? LBLUE : WHITE, A * (1 - k * 0.3) * (1 - Math.abs(j) / 16)); }
      if (t > 0 && t < 1.6) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.2, 1.6)); for (let i = 0; i < 6; i++) { const an = t * 7 + i * 1.05; P(v.cx + Math.cos(an) * 11, v.top - 2 + Math.sin(an) * 3, i & 1 ? WHITE : SKY, A); P(v.cx + Math.cos(an) * 11 + 1, v.top - 2 + Math.sin(an) * 3, SKY, A * 0.6); } }
    } },
  { id: 'multishot', label: 'Multishot',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.4, 0)); X.c.mc = FROST; fadeV(X, WHITE, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.45 && t < 0.02) muzzle(c, D, 0.8);
      for (let k = -2; k <= 2; k++) { const f = ph(t - k * 0.03, -0.5, -0.04); if (f > 0 && f < 1) { const x = c.cx + D * 30 + (v.cx + v.dx - c.cx - D * 30) * f, y = 28 + (v.my - 4 + k * 5 - 28) * f + Math.sin(f * Math.PI) * k * 4; arrow(x, y, D, k & 1 ? LBLUE : FROST, 1); } }
      if (t > -0.02 && t < 0.35) for (let k = -2; k <= 2; k++) burst(v.cx + k * 3, v.my - 4 + k * 5, 3 + t * 40, 5, FROST, WHITE, 1 - t / 0.35, 311 + k);
    } },
  { id: 'marksman', label: 'Marksmanship',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.2, 0)); X.c.mc = GOLD; fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); X.v.dx += -X.dir * 4 * ph(t, 0, 0.12); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0.2));
      if (A > 0.02) { ring(c.cx, c.my, 22 + Math.sin(t * 9) * 2, 28, GOLD, ORG, 0.6 * A); motes(c.cx, c.my + 8, 20, 30, t, 8, GOLD, WHITE, A, 321); }
      if (t > -0.1 && t < 0.02) muzzle(c, D, 1);
      if (t > -0.1 && t < 0) { const f = ph(t, -0.1, 0), x = c.cx + D * 30 + (v.cx + v.dx - c.cx - D * 30) * f; line(x - D * 24, 28 + (v.my - 32) * f, x, 28 + (v.my - 32) * f, GOLD, 1); arrow(x, 28 + (v.my - 32) * f, D, WHITE, 1); }
      if (t > 0 && t < 0.45) { wash(v.cx, 34, GOLD, 0.5 * (1 - t / 0.45)); burst(v.cx, v.my - 4, 5 + t * 70, 16, GOLD, WHITE, 1 - t / 0.45, 331); }
    } },
];

ABIL.earthshaker = [
  { id: 'fissure', label: 'Fissure',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.3, 0)); X.c.mc = ORG; X.v.dy -= Math.round(6 * ph(t, 0, 0.12) * (1 - ph(t, 0.12, 0.5))); fadeV(X, WHITE, 0.35 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.25))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      const f = ph(t, -0.8, -0.05), A = 1 - ph(t, 1.2, 2.0);
      if (f > 0 && A > 0.02) { groundCrack(c.cx + D * 24, v.cx, f, [50, 28, 22], ORG, A); for (let i = 0; i < 10 * f; i++) { const x = c.cx + D * (28 + i * 4), h = 6 + (i * 5 % 7); if (Math.abs(x - v.cx) < 4 + i) line(x, GY - 3, x, GY - 3 - h * ph(t, -0.4 + i * 0.03, -0.1 + i * 0.03), BRN, A); } }
      if (t > 0 && t < 0.5) { burst(v.cx, GY - 6, 5 + t * 50, 16, DUST, BRN, 1 - t / 0.5, 341); wash(v.cx, 26, ORG, 0.3 * (1 - t / 0.5)); }
    } },
  { id: 'totem', label: 'Enchant Totem',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = GOLD; fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); X.v.dx += -X.dir * 6 * ph(t, 0, 0.15) * (X.hold ? 1 : 1 - ph(t, 0.8, 1.2)); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1));
      if (A > 0.02) { glow(c.cx + D * 30, c.my - 18, 12 + Math.sin(t * 12) * 2, GOLD, 0.6 * A); motes(c.cx + D * 30, c.my - 4, 10, 26, t, 6, GOLD, WHITE, A, 351); }
      if (t > 0 && t < 0.5) { ring(c.cx + D * 32, GY - 3, 4 + t * 70, 3 + t * 18, DUST, GOLD, 1 - t / 0.5); wash(v.cx, 30, GOLD, 0.45 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 5 + t * 60, 14, GOLD, WHITE, 1 - t / 0.5, 353); }
    } },
  { id: 'aftershock', label: 'Aftershock',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.3, 0)); X.c.mc = ORG; fadeV(X, DUST, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.4))); X.v.dy -= Math.round(3 * Math.abs(Math.sin(t * 24)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      for (let k = 0; k < 3; k++) { const f = ph(t, -0.9 + k * 0.28, -0.1 + k * 0.1); if (f > 0 && f < 1) ring(c.cx, GY - 3, 6 + f * 70, 3 + f * 13, DUST, ORG, 0.9 * (1 - f)); }
      if (t > -0.15 && t < 0.4) { for (let i = 0; i < 8; i++) { const x = v.cx - 14 + i * 4, y = GY - 3 - Math.abs(Math.sin((t + 0.15) * 14 + i)) * 7; P(x, y, BRN, 1); P(x + 1, y, DUST, 1); } }
      if (t > 0 && t < 0.4) burst(v.cx, GY - 6, 5 + t * 40, 10, DUST, BRN, 1 - t / 0.4, 361);
    } },
  { id: 'echo', label: 'Echo Slam',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = ORG; X.v.dy -= Math.round(8 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5))); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.8 && t < 0.1) { const f = ph(t, -0.8, 0), A = 1 - ph(t, -0.1, 0.1), x = c.cx + D * 28 + (v.cx - c.cx - D * 28) * f; ring(x, GY - 3, 8 + f * 6, 4, DUST, ORG, 0.9 * A); line(c.cx + D * 24, GY - 3, x, GY - 3, ORG, 0.6 * A); glow(x, GY - 6, 10, ORG, 0.35 * A); }
      for (let k = 0; k < 3; k++) { const f = ph(t, 0.05 + k * 0.18, 0.55 + k * 0.18); if (f > 0 && f < 1) ring(v.cx, GY - 3, 4 + f * 50, 3 + f * 15, ORG, WHITE, 0.9 * (1 - f)); }
      if (t > 0 && t < 0.5) { wash(v.cx, 50, ORG, 0.5 * (1 - t / 0.5)); burst(v.cx, GY - 8, 6 + t * 70, 22, DUST, ORG, 1 - t / 0.5, 371); }
    } },
];

ABIL.phantom_assassin = [
  { id: 'dagger', label: 'Stifling Dagger',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = TEAL; fadeV(X, TEAL, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.7))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.6 && t < -0.02) { const f = ph(t, -0.6, -0.04), x = c.cx + D * 30 + (v.cx + v.dx - c.cx - D * 30) * f, y = 28 + (v.my - 4 - 28) * f, an = t * 40; line(x - Math.cos(an) * 4, y - Math.sin(an) * 4, x + Math.cos(an) * 4, y + Math.sin(an) * 4, STEEL, 1); P(x + Math.cos(an) * 5, y + Math.sin(an) * 5, WHITE, 1); for (let k = 1; k < 6; k++) P(x - D * k * 2, y - (y - 28) * 0.1 * k, TEAL, 0.6 - k * 0.1); }
      if (t > 0 && t < 0.35) burst(v.cx, v.my - 4, 3 + t * 40, 8, TEAL, WHITE, 1 - t / 0.35, 381);
      if (t > 0 && t < 1.8) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.3, 1.8)); ring(v.cx, GY - 3, 14, 3, TEAL, BLUE, 0.7 * A); for (let i = 0; i < 3; i++) P(v.cx - 6 + i * 6, GY - 4 - (t * 6 + i * 2) % 6, TEAL, A); }
    } },
  { id: 'strike', label: 'Phantom Strike',
    mod(X, t) { X.c.alpha = 1 - 0.55 * ph(t, -0.6, -0.4) * (1 - ph(t, -0.15, 0)); X.c.mw = 0.3 * ph(t, -0.5, -0.3) * (1 - ph(t, -0.15, 0)); X.c.mc = TEAL; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.6 && t < -0.1) { const A = ph(t, -0.6, -0.5) * (1 - ph(t, -0.3, -0.1)); line(c.cx + D * 26, c.my, v.cx - D * 8, v.my - 4, TEAL, 0.8 * A); wash(v.cx, 20, TEAL, 0.3 * A); glow(v.cx - D * 8, v.my - 4, 12, TEAL, 0.5 * A); }
      if (t > 0 && t < 0.35) { const A = 1 - t / 0.35; line(v.cx - 12, v.top + 4, v.cx + 12, v.my + 4, WHITE, A); line(v.cx + 12, v.top + 6, v.cx - 12, v.my + 6, TEAL, A); burst(v.cx, v.my - 4, 3 + t * 40, 10, TEAL, WHITE, A, 391); }
    } },
  { id: 'blur', label: 'Blur',
    mod(X, t) { X.c.alpha = 1 - 0.6 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.2, 0)); X.c.mw = 0.25 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.2, 0)); X.c.mc = SKY; fadeV(X, WHITE, 0.45 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.2, 0.1));
      if (A > 0.02) { for (let i = 0; i < 14; i++) { const f = ((t * 1.5 + rnd(i)) % 1), x = c.cx + (rnd(i + 20) - 0.5) * 30, y = GY - f * 44; P(x, y, i & 1 ? SKY : LBLUE, A * (1 - f)); P(x + 1, y, SKY, A * (1 - f) * 0.6); } ring(c.cx, c.my, 20, 26, SKY, WHITE, 0.4 * A); }
      if (t > 0 && t < 0.3) { line(v.cx - 10, v.top + 8, v.cx + 10, v.my + 2, WHITE, 1 - t / 0.3); burst(v.cx, v.my - 4, 3 + t * 40, 8, STEEL, WHITE, 1 - t / 0.3, 401); }
    } },
  { id: 'coup', label: 'Coup de Grace',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = RED; X.v.dx += -X.dir * 8 * ph(t, 0, 0.15); X.v.dy -= Math.round(4 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.4))); fadeV(X, RED, 0.7 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1));
      if (A > 0.02) { glow(c.cx + D * 30, c.my - 4, 14 + Math.sin(t * 14) * 3, RED, 0.5 * A); motes(c.cx, c.my + 6, 14, 30, t, 7, RED, ORG, A, 411); }
      if (t > 0 && t < 0.5) { const A2 = 1 - t / 0.5; wash(v.cx, 40, RED, 0.5 * A2); for (let k = -1; k <= 1; k++) line(v.cx - 18, v.top + 2 + k * 3, v.cx + 18, v.my + 8 + k * 3, k ? RED : WHITE, A2); burst(v.cx, v.my - 4, 6 + t * 80, 22, RED, WHITE, A2, 413); }
    } },
];

ABIL.zuus = [
  { id: 'arc', label: 'Arc Lightning',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.3, 0)); X.c.mc = LBLUE; fadeV(X, LBLUE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.3 && t < 0.4) { const A = ph(t, -0.3, -0.2) * (1 - ph(t, 0.2, 0.4)), sx = c.cx + D * 34, sy = 20; zig(sx, sy, v.cx, v.my - 6, WHITE, A, Math.floor(t * 30) + 431); zig(sx, sy, v.cx, v.my - 6, LBLUE, A * 0.7, Math.floor(t * 30) + 437); zig(v.cx, v.my - 6, v.cx - D * 16, GY - 3, BOLTB, A * 0.8, Math.floor(t * 30) + 443); glow(sx, sy, 8, LBLUE, 0.6 * A); }
      if (t > 0 && t < 0.35) burst(v.cx, v.my - 4, 4 + t * 50, 10, LBLUE, WHITE, 1 - t / 0.35, 449);
    } },
  { id: 'bolt', label: 'Lightning Bolt',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.3, 0)); X.c.mc = LBLUE; fadeV(X, WHITE, 0.7 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.35))); X.v.dy -= Math.round(3 * ph(t, 0, 0.08) * (1 - ph(t, 0.08, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.9 && t < 0) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0)); ring(v.cx, GY - 3, 14 + Math.sin(t * 10) * 2, 3, BOLTB, LBLUE, 0.7 * A); ring(v.cx, GY - 3, 8, 2, WHITE, LBLUE, 0.6 * A); }
      if (t > 0 && t < 0.4) { const A = 1 - t / 0.4; wash(v.cx, 60, SKY, 0.55 * A); for (let k = 0; k < 3; k++) zig(v.cx + (k - 1) * 4, 0, v.cx, v.my - 4, k ? LBLUE : WHITE, A, Math.floor(t * 40) * 7 + k * 13 + 461); burst(v.cx, v.my - 4, 5 + t * 70, 18, WHITE, LBLUE, A, 463); }
    } },
  { id: 'jump', label: 'Heavenly Jump',
    mod(X, t) { X.c.dy -= Math.round(16 * Math.sin(Math.PI * ph(t, -0.8, -0.05))); X.c.mw = 0.25 * ph(t, -0.8, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = LBLUE; fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.8 && t < -0.04) { const f = ph(t, -0.8, -0.05), y = c.my - 16 * Math.sin(Math.PI * f); for (let k = 0; k < 3; k++) zig(c.cx + (rnd(k + Math.floor(t * 20)) - 0.5) * 20, y, c.cx + (rnd(k + 9) - 0.5) * 40, y + 16 + k * 3, k ? LBLUE : WHITE, 0.8, Math.floor(t * 25) + 471 + k); ring(c.cx, GY - 3, 12 * (1 - Math.abs(f - 0.5) * 1.6), 2, SKY, LBLUE, 0.5); }
      if (t > 0 && t < 0.45) { const A = 1 - t / 0.45; ring(v.cx, GY - 3, 4 + t * 80, 3 + t * 14, WHITE, LBLUE, A); zig(v.cx, 0, v.cx, v.my - 4, WHITE, A, 481); wash(v.cx, 40, SKY, 0.4 * A); burst(v.cx, v.my - 4, 5 + t * 60, 14, LBLUE, WHITE, A, 483); }
    } },
  { id: 'wrath', label: "Thundergod's Wrath",
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = WHITE; fadeV(X, WHITE, 0.8 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.45))); X.v.dy -= Math.round(4 * ph(t, 0, 0.08) * (1 - ph(t, 0.08, 0.35))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.9 && t < 0) { const A = ph(t, -0.9, -0.5); wash(W / 2, W / 2, SKY, 0.18 * A); for (let k = 0; k < 4; k++) { const f = (t * 0.9 + k * 0.25) % 1; P((c.cx + k * 37 + f * 9) % W, f * 14, WHITE, A * 0.6); } glow(c.cx, c.my - 20, 18 + Math.sin(t * 14) * 3, WHITE, 0.4 * A); }
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6; wash(W / 2, W / 2, WHITE, 0.55 * A); const xs = [v.cx, Math.round(W * 0.2), Math.round(W * 0.8), Math.round(W * 0.5)]; xs.forEach((x, k) => { if (t > k * 0.05) zig(x, 0, x, GY - 3, k ? LBLUE : WHITE, A, Math.floor(t * 30) + k * 17 + 491); }); burst(v.cx, v.my - 4, 6 + t * 80, 24, WHITE, LBLUE, A, 493); }
    } },
];


// ---------------- batch 3: Tidehunter, Bristleback, Luna, Rubick ----------------
const WATR = [90, 210, 230], GOO = [150, 230, 70], MOON = [196, 214, 255], LIME = [176, 255, 80], VIO = [176, 120, 255];
const lobTo = (X, t, col, r, y0) => { const c = X.c, v = X.v, D = X.dir, f = ph(t, -0.7, -0.04); if (t > -0.7 && t < -0.02) { const x0 = c.cx + D * 28, x1 = v.cx + v.dx, x = x0 + (x1 - x0) * f, y = (y0 || 24) + (v.my - 4 - (y0 || 24)) * f - Math.sin(f * Math.PI) * 10; glow(x, y, r + 3, col, 0.5); for (let k = 0; k < 9; k++) { const an = k * 0.7 + t * 14; P(x + Math.cos(an) * r * 0.6, y + Math.sin(an) * r * 0.6, k & 1 ? WHITE : col, 1); } for (let k = 1; k < 7; k++) P(x - D * k * 2, y + k * 0.8, col, 0.7 - k * 0.1); } };

ABIL.tidehunter = [
  { id: 'gush', label: 'Gush',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = WATR; fadeV(X, WATR, 0.45 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); X.v.dx += -X.dir * 4 * ph(t, 0, 0.12) * (X.hold ? 1 : 1 - ph(t, 0.9, 1.3)); },
    fx(X, t) {
      const v = X.v;
      lobTo(X, t, WATR, 5);
      if (t > 0 && t < 0.5) { burst(v.cx, v.my - 4, 5 + t * 60, 18, WATR, WHITE, 1 - t / 0.5, 501); wash(v.cx, 30, WATR, 0.3 * (1 - t / 0.5)); }
      if (t > 0 && t < 1.8) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.3, 1.8)); ring(v.cx, GY - 3, 14, 3, WATR, WHITE, 0.7 * A); for (let i = 0; i < 4; i++) P(v.cx - 7 + i * 5, GY - 4 - (t * 5 + i * 2) % 7, WATR, A); }
    } },
  { id: 'shell', label: 'Kraken Shell',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = WATR; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.0, 0.3));
      if (A > 0.02) { ring(c.cx, c.my, 24, 30, WATR, WHITE, 0.7 * A); ring(c.cx, c.my, 20, 26, TEAL, WATR, 0.5 * A); for (let i = 0; i < 8; i++) { const an = t * 4 + i * 0.785; P(c.cx + Math.cos(an) * 24, c.my + Math.sin(an) * 30, WHITE, A); } }
      if (t > 0 && t < 0.5) { ring(c.cx + D * 30, GY - 3, 4 + t * 70, 3 + t * 20, WATR, WHITE, 1 - t / 0.5); wash(v.cx, 30, WATR, 0.4 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 5 + t * 60, 14, WATR, WHITE, 1 - t / 0.5, 511); }
    } },
  { id: 'smash', label: 'Anchor Smash',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = STEEL; X.v.dy -= Math.round(6 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.4))); fadeV(X, WHITE, 0.65 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6; ring(v.cx, GY - 3, 4 + t * 90, 3 + t * 24, DUST, WHITE, A); wash(v.cx, 44, STEEL, 0.5 * A); burst(v.cx, GY - 8, 6 + t * 70, 22, DUST, WATR, A, 521); for (let k = 0; k < 5; k++) line(v.cx - 12 + k * 6, GY - 3, v.cx - 14 + k * 7, GY - 10 - (k % 2) * 5, STEEL, A * 0.7); }
    } },
  { id: 'ravage', label: 'Ravage',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = WATR; X.v.dy -= Math.round(14 * ph(t, 0, 0.18) * (1 - ph(t, 0.18, 0.55))); fadeV(X, WATR, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.9 && t < 0.2) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0.2)); ring(c.cx, GY - 3, 8 + ph(t, -0.9, 0) * W * 0.5, 3 + ph(t, -0.9, 0) * 8, WATR, TEAL, 0.8 * A); }
      if (t > -0.5 && t < 0.9) { const A = ph(t, -0.5, -0.3) * (1 - ph(t, 0.4, 0.9)); for (let k = 0; k < 8; k++) { const x = Math.round(W * (0.12 + k * 0.11)), h = (18 + (k * 7 % 11)) * ph(t, -0.5 + k * 0.03, -0.1 + k * 0.03), sway = Math.sin(t * 6 + k) * 3; for (let y = 0; y < h; y++) { const px = x + Math.sin(y * 0.25 + k) * 2 + sway * (y / 30); P(px, GY - 3 - y, TEAL, A); P(px + 1, GY - 3 - y, WATR, A); P(px - 1, GY - 3 - y, DGRN, A * 0.7); if (y % 4 === 0) P(px + 2, GY - 3 - y, WHITE, A * 0.8); } } }
      if (t > 0 && t < 0.5) { wash(v.cx, 50, WATR, 0.4 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 6 + t * 70, 20, WATR, WHITE, 1 - t / 0.5, 531); }
    } },
];

ABIL.bristleback = [
  { id: 'goo', label: 'Viscous Nasal Goo',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = GOO; fadeV(X, GOO, 0.45 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 1.0))); },
    fx(X, t) {
      const v = X.v;
      lobTo(X, t, GOO, 4);
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 50, 12, GOO, LGRN, 1 - t / 0.4, 541);
      if (t > 0 && t < 2.0) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.4, 2.0)); for (let i = 0; i < 5; i++) { const x = v.cx - 8 + i * 4, d = ((t * 8 + i * 3) % 9); P(x, v.top + 14 + d, GOO, A); P(x, v.top + 15 + d, LGRN, A * 0.7); } ring(v.cx, GY - 3, 12, 3, GOO, LGRN, 0.6 * A); }
    } },
  { id: 'quill', label: 'Quill Spray',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.2, 0)); X.c.mc = GOLD; fadeV(X, WHITE, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.4 && t < 0) { const f = ph(t, -0.4, 0); for (let k = -4; k <= 4; k++) { const x0 = c.cx - D * 4, y0 = c.my - 4, x1 = v.cx + v.dx + (rnd(k + 5) - 0.5) * 12, y1 = v.my - 4 + k * 5, x = x0 + (x1 - x0) * f, y = y0 + (y1 - y0) * f; line(x - D * 8, y - (y1 - y0) * 0.1, x, y, GOLD, 1); P(x + D, y, WHITE, 1); } }
      if (t > 0 && t < 0.35) { burst(v.cx, v.my - 4, 4 + t * 50, 12, GOLD, WHITE, 1 - t / 0.35, 551); }
      if (t > 0 && t < 1.8) { const A = 1 - ph(t, 1.2, 1.8); for (let k = 0; k < 7; k++) { const x = v.cx - 9 + (k * 5 % 18), y = v.top + 10 + (k * 11 % 26); line(x, y, x - X.dir * 4, y - 2, GOLD, A); P(x, y, WHITE, A); } }
    } },
  { id: 'back', label: 'Bristleback',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = GOLD; fadeV(X, WHITE, 0.45 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0, 0.3));
      if (A > 0.02) { for (let k = 0; k < 14; k++) { const an = k * 0.45 + t * 3, r = 20 + (k % 3) * 3 + Math.sin(t * 8 + k) * 2; line(c.cx - D * 6 + Math.cos(an) * (r - 6), c.my + Math.sin(an) * (r - 6), c.cx - D * 6 + Math.cos(an) * r, c.my + Math.sin(an) * r, GOLD, 0.8 * A); } ring(c.cx - D * 6, c.my, 22, 26, ORG, GOLD, 0.4 * A); }
      flyBolt(X, t, GOLD);
      if (t > 0 && t < 0.35) { burst(v.cx, v.my - 4, 5 + t * 60, 14, GOLD, WHITE, 1 - t / 0.35, 561); }
    } },
  { id: 'warpath', label: 'Warpath',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = RED; fadeV(X, RED, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); X.v.dx += -X.dir * 6 * ph(t, 0, 0.12); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.05, 0.2));
      if (A > 0.02) { glow(c.cx, c.my, 26, RED, 0.35 * A); motes(c.cx, c.my + 10, 20, 34, t, 10, ORG, RED, A, 571); ring(c.cx, c.my, 18 + Math.sin(t * 12) * 2, 24, RED, ORG, 0.6 * A); }
      flyBolt(X, t, ORG);
      if (t > 0 && t < 0.5) { wash(v.cx, 40, RED, 0.5 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 6 + t * 80, 20, RED, WHITE, 1 - t / 0.5, 573); line(v.cx - 16, v.top + 4, v.cx + 16, v.my + 6, WHITE, 1 - t / 0.5); }
    } },
];

ABIL.luna = [
  { id: 'beam', label: 'Lucent Beam',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = MOON; fadeV(X, MOON, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.8 && t < 0) { const A = ph(t, -0.8, -0.5); ring(v.cx, GY - 3, 12 - A * 4, 3, VIO, MOON, 0.7 * A); }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; for (let dx = -3; dx <= 3; dx++) line(v.cx + dx, 0, v.cx + dx, GY - 3, Math.abs(dx) < 2 ? WHITE : MOON, A * (1 - Math.abs(dx) * 0.2)); wash(v.cx, 30, MOON, 0.45 * A); ring(v.cx, GY - 3, 4 + t * 60, 3 + t * 14, VIO, MOON, A); burst(v.cx, v.my - 4, 4 + t * 50, 12, MOON, WHITE, A, 581); }
    } },
  { id: 'glaive', label: 'Moon Glaive',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = MOON; fadeV(X, MOON, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      const spin = (x, y, a, A) => { for (let k = 0; k < 4; k++) { const an = a + k * 1.57; P(x + Math.cos(an) * 5, y + Math.sin(an) * 5, k & 1 ? WHITE : MOON, A); P(x + Math.cos(an) * 4, y + Math.sin(an) * 4, MOON, A); } glow(x, y, 7, MOON, 0.35 * A); };
      if (t > -0.6 && t < -0.02) { const f = ph(t, -0.6, -0.04), x = c.cx + D * 30 + (v.cx + v.dx - c.cx - D * 30) * f, y = 26 + (v.my - 4 - 26) * f; spin(x, y, t * 30, 1); for (let k = 1; k < 6; k++) P(x - D * k * 2, y - (y - 26) * 0.1 * k, MOON, 0.6 - k * 0.1); }
      if (t > 0 && t < 0.5) { const f = ph(t, 0, 0.5), x = v.cx + (-D) * 0 + D * 30 * f, y = v.my - 4 - 18 * f; spin(x, y, t * 30, 1 - f); burst(v.cx, v.my - 4, 3 + t * 40, 8, MOON, WHITE, 1 - t / 0.5, 591); }
    } },
  { id: 'blessing', label: 'Lunar Blessing',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = MOON; fadeV(X, MOON, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.0, 0.3));
      if (A > 0.02) { for (let r = 0; r < 3; r++) ring(c.cx, c.my, 14 + r * 7 + Math.sin(t * 6 + r) * 2, 18 + r * 9, r ? MOON : VIO, WHITE, 0.45 * A); motes(c.cx, c.my + 12, 22, 40, t, 10, MOON, WHITE, A, 601); for (let k = 0; k < 4; k++) P(c.cx - 16 + k * 10, c.top - 3 - (t * 8 + k * 3) % 8, WHITE, A); }
      flyBolt(X, t, MOON);
      if (t > 0 && t < 0.35) burst(X.v.cx, X.v.my - 4, 5 + t * 60, 14, MOON, WHITE, 1 - t / 0.35, 603);
    } },
  { id: 'eclipse', label: 'Eclipse',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = VIO; fadeV(X, MOON, 0.7 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.9 && t < 0.6) { const A = ph(t, -0.9, -0.5) * (1 - ph(t, 0.3, 0.6)); wash(W / 2, W / 2, [20, 24, 70], 0.4 * A); glow(c.cx, 6, 14, MOON, 0.6 * A); }
      if (t > -0.4 && t < 0.5) { for (let k = 0; k < 5; k++) { const x = k === 2 ? v.cx : Math.round(v.cx + (k - 2) * 20), tk = t + 0.4 - k * 0.1; if (tk > 0 && tk < 0.5) { const A = 1 - tk / 0.5; for (let dx = -2; dx <= 2; dx++) line(x + dx, 0, x + dx, GY - 3, Math.abs(dx) < 1 ? WHITE : MOON, A * 0.9); ring(x, GY - 3, 4 + tk * 30, 3 + tk * 8, VIO, MOON, A); } } }
      if (t > 0 && t < 0.5) burst(v.cx, v.my - 4, 5 + t * 70, 18, MOON, WHITE, 1 - t / 0.5, 611);
    } },
];

ABIL.rubick = [
  { id: 'tk', label: 'Telekinesis',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = LIME; X.v.dy -= Math.round(16 * ph(t, -0.5, -0.1) * (1 - ph(t, 0.0, 0.12))); fadeV(X, LIME, 0.35 * ph(t, -0.5, -0.1) * (1 - ph(t, -0.05, 0.05))); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.9 && t < 0.02) { const A = ph(t, -0.9, -0.5); line(c.cx + X.dir * 30, 22, v.cx, v.my - 20 * ph(t, -0.5, -0.1), LIME, 0.5 * A); ring(v.cx, GY - 3, 10, 3, LIME, VIO, 0.7 * A); for (let k = 0; k < 6; k++) P(v.cx - 10 + k * 4, v.top - (t * 14 + k * 3) % 18 + 14, k & 1 ? LIME : VIO, A); }
      if (t > 0 && t < 0.4) { ring(v.cx, GY - 3, 4 + t * 70, 3 + t * 16, LIME, WHITE, 1 - t / 0.4); burst(v.cx, GY - 8, 5 + t * 60, 16, DUST, LIME, 1 - t / 0.4, 621); }
    } },
  { id: 'fade', label: 'Fade Bolt',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = LIME; fadeV(X, LIME, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.5 && t < 0) { const f = ph(t, -0.5, -0.02); zig(c.cx + D * 32, 26, c.cx + D * 32 + (v.cx - c.cx - D * 32) * f, 26 + (v.my - 30) * f, LIME, 0.9, Math.floor(t * 25) + 631); zig(c.cx + D * 32, 26, c.cx + D * 32 + (v.cx - c.cx - D * 32) * f, 26 + (v.my - 30) * f, WHITE, 0.5, Math.floor(t * 25) + 637); }
      if (t > 0 && t < 0.5) { zig(v.cx, v.my - 6, v.cx - D * 22, v.my + 6, LIME, 1 - t / 0.5, 641); burst(v.cx, v.my - 4, 4 + t * 50, 12, LIME, WHITE, 1 - t / 0.5, 643); }
    } },
  { id: 'arcane', label: 'Arcane Supremacy',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = VIO; fadeV(X, VIO, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.0, 0.3));
      if (A > 0.02) { ring(c.cx, GY - 3, 22, 5, VIO, LIME, 0.8 * A); for (let k = 0; k < 6; k++) { const an = t * 3 + k * 1.047; P(c.cx + Math.cos(an) * 22, GY - 3 + Math.sin(an) * 5, WHITE, A); } glow(c.cx, c.my, 20, VIO, 0.3 * A); motes(c.cx, GY - 4, 18, 40, t, 10, LIME, VIO, A, 651); }
      flyBolt(X, t, LIME);
      if (t > 0 && t < 0.4) burst(X.v.cx, X.v.my - 4, 5 + t * 70, 16, VIO, LIME, 1 - t / 0.4, 653);
    } },
  { id: 'steal', label: 'Spell Steal',
    mod(X, t) { X.c.mw = 0.28 * ph(t, -0.5, -0.1) * (1 - ph(t, -0.05, 0.1)); X.c.mc = LIME; fadeV(X, LIME, 0.45 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.4, -0.2))); fadeV(X, WHITE, 0.55 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < -0.1) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, -0.1)); ring(v.cx, v.my - 4, 14, 18, LIME, WHITE, 0.7 * A); for (let k = 0; k < 9; k++) { const f = ((t * 1.4 + k / 9) % 1 + 1) % 1; P(v.cx + (c.cx - v.cx) * f + Math.sin(f * 9 + k) * 4, v.my - 4 + (c.my - v.my) * f, k & 1 ? LIME : VIO, A); } }
      flyBolt(X, t, LIME);
      if (t > 0 && t < 0.4) { wash(v.cx, 30, LIME, 0.35 * (1 - t / 0.4)); burst(v.cx, v.my - 4, 5 + t * 60, 14, LIME, WHITE, 1 - t / 0.4, 661); }
    } },
];


// ---------------- batch 4: Kunkka, Windranger, Ogre Magi, Shadow Fiend ----------------
const GHOST = [150, 255, 232], SOUL = [255, 90, 70];

ABIL.kunkka = [
  { id: 'torrent', label: 'Torrent',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = WATR; X.v.dy -= Math.round(10 * ph(t, 0, 0.14) * (1 - ph(t, 0.14, 0.5))); fadeV(X, WATR, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.9 && t < 0) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0)); ring(v.cx, GY - 3, 10 + Math.sin(t * 10) * 2, 3, WATR, WHITE, 0.8 * A); }
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6, h = GY - 3, w = 5 + Math.round(t * 8); for (let y = 0; y < h * ph(t, 0, 0.12); y++) for (let dx = -w; dx <= w; dx++) P(v.cx + dx, GY - 3 - y, Math.abs(dx) > w - 2 ? WHITE : (y % 5 === 0 ? LTEAL : WATR), A * 0.85); burst(v.cx, GY - 10, 6 + t * 60, 18, WATR, WHITE, A, 701); }
    } },
  { id: 'tide', label: 'Tidebringer',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = WATR; fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); X.v.dx += -X.dir * 5 * ph(t, 0, 0.12); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.4, -0.2) * (1 - ph(t, 0.1, 0.45));
      if (A > 0.02) { for (let k = 0; k < 3; k++) for (let i = 0; i < 26; i++) { const an = (-1.2 + i * 0.1 + k * 0.05) * D + (D < 0 ? Math.PI : 0); P(c.cx + D * 6 + Math.cos(an) * (30 + k * 4), c.my + 2 + Math.sin(an) * (24 + k * 3), k ? WATR : WHITE, A * (i / 26)); } }
      if (t > 0 && t < 0.45) { wash(v.cx, 30, WATR, 0.4 * (1 - t / 0.45)); burst(v.cx, v.my - 4, 5 + t * 70, 18, WATR, WHITE, 1 - t / 0.45, 711); }
    } },
  { id: 'x', label: 'X Marks the Spot',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = RED; X.v.dx += -X.dir * 6 * ph(t, 0, 0.12); fadeV(X, WHITE, 0.45 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.9 && t < 0.6) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.3, 0.6)), x = v.cx, y = v.my - 2; line(x - 8, y - 8, x + 8, y + 8, RED, A); line(x - 8, y + 8, x + 8, y - 8, RED, A); line(x - 7, y - 8, x + 9, y + 8, ORG, A * 0.5); ring(x, GY - 3, 12, 3, RED, ORG, 0.6 * A); }
      if (t > 0 && t < 0.4) { ring(v.cx, v.my - 4, 3 + t * 70, 3 + t * 50, WATR, WHITE, 1 - t / 0.4); burst(v.cx, v.my - 4, 5 + t * 60, 14, WATR, WHITE, 1 - t / 0.4, 721); }
    } },
  { id: 'ghost', label: 'Ghostship',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.2, 0)); X.c.mc = GHOST; X.v.dx += -X.dir * 10 * ph(t, 0, 0.14); X.v.dy -= Math.round(6 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.4))); fadeV(X, GHOST, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.4) { const f = ph(t, -0.9, 0), x = c.cx + D * 40 + (v.cx - c.cx - D * 40) * f * 0 + (v.cx - D * (W * 0.7) * (1 - f)), A = 0.8 * (1 - ph(t, 0.1, 0.4)), y = 18; wash(W / 2, W / 2, [10, 30, 40], 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, 0.1, 0.4))); c.hull = 0; for (let i = -22; i <= 22; i++) { const hh = 7 - Math.abs(i) * 0.16; for (let j = 0; j < hh; j++) P(x + i, y + 10 - j + (i > 18 ? -(i - 18) : 0), j < 2 ? GHOST : [40, 80, 90], A); } line(x, y + 4, x, y - 14, GHOST, A); for (let j = 0; j < 12; j++) for (let i = -8; i <= 8; i++) if (Math.abs(i) < 8 - j * 0.4) P(x + i + 2, y - 12 + j, (i + j) % 3 ? [150, 200, 200] : GHOST, A * 0.55); }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; wash(v.cx, 50, GHOST, 0.5 * A); ring(v.cx, GY - 3, 4 + t * 90, 3 + t * 20, GHOST, WHITE, A); burst(v.cx, v.my - 4, 6 + t * 80, 22, GHOST, WHITE, A, 731); }
    } },
];

ABIL.windrunner = [
  { id: 'shackle', label: 'Shackleshot',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = GOLD; fadeV(X, GOLD, 0.35 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.5))); },
    fx(X, t) {
      const v = X.v, D = X.dir;
      arrowTo(X, t, GOLD, 28);
      if (t > 0 && t < 1.8) { const A = ph(t, 0, 0.08) * (1 - ph(t, 1.3, 1.8)), tx = v.cx - D * 22; for (let k = 0; k < 9; k++) { const f = k / 8, x = v.cx + (tx - v.cx) * f, y = v.my - 6 + Math.sin(f * 6) * 3; P(x, y, k & 1 ? GOLD : STEEL, A); P(x + 1, y, STEEL, A * 0.7); } for (let i = 0; i < 3; i++) { const an = t * 8 + i * 2.1; P(v.cx + Math.cos(an) * 8, v.top - 3 + Math.sin(an) * 2.5, GOLD, A); P(v.cx + Math.cos(an) * 8 + 1, v.top - 3 + Math.sin(an) * 2.5, WHITE, A); } }
      if (t > 0 && t < 0.35) burst(v.cx, v.my - 4, 4 + t * 50, 10, GOLD, WHITE, 1 - t / 0.35, 741);
    } },
  { id: 'power', label: 'Powershot',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1)); X.c.mc = GOLD; fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); X.v.dx += -X.dir * 6 * ph(t, 0, 0.14); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1));
      if (A > 0.02) { glow(c.cx + D * 32, 28, 6 + 9 * ph(t, -0.9, -0.1), GOLD, 0.55 * A); motes(c.cx + D * 30, 36, 12, 20, t, 6, GOLD, WHITE, A, 751); }
      if (t > -0.05 && t < 0.4) { const A2 = 1 - ph(t, 0.1, 0.4); for (let dy = -2; dy <= 2; dy++) line(c.cx + D * 30, 28 + dy, D > 0 ? W : 0, 28 + dy + Math.round((v.my - 32) * 0.3 * 0), Math.abs(dy) < 1 ? WHITE : GOLD, A2 * 0.9); wash(v.cx, 30, GOLD, 0.35 * A2); burst(v.cx, 28, 5 + t * 60, 16, GOLD, WHITE, A2, 753); }
    } },
  { id: 'windrun', label: 'Windrun',
    mod(X, t) { X.c.alpha = 1 - 0.5 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.2, 0)); X.c.mw = 0.2 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.2, 0)); X.c.mc = LGRN; fadeV(X, WHITE, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, D = X.dir, A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.15, 0.2));
      if (A > 0.02) for (let k = 0; k < 12; k++) { const y = 8 + (k * 3.7 % 38), f = ((t * 2 + k * 0.37) % 1), x = c.cx - D * 18 + D * (-26 + f * 52), len = 8 + k % 4 * 3; line(x - D * len, y, x, y, k & 1 ? LGRN : WHITE, A * (1 - f) * 0.9); }
      flyBolt(X, t, LGRN);
      if (t > 0 && t < 0.3) burst(X.v.cx, X.v.my - 4, 4 + t * 50, 10, LGRN, WHITE, 1 - t / 0.3, 761);
    } },
  { id: 'focus', label: 'Focus Fire',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1)); X.c.mc = RED; fadeV(X, RED, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.3) { const A = ph(t, -0.9, -0.7) * (1 - ph(t, 0.1, 0.3)); ring(v.cx, v.my - 4, 16, 20, RED, ORG, 0.7 * A); line(v.cx - 22, v.my - 4, v.cx + 22, v.my - 4, RED, 0.5 * A); line(v.cx, v.my - 26, v.cx, v.my + 18, RED, 0.5 * A); }
      for (let k = 0; k < 6; k++) { const tt = t + 0.5 - k * 0.1, f = ph(tt, 0, 0.12); if (f > 0 && f < 1) { const x = c.cx + D * 30 + (v.cx + v.dx - c.cx - D * 30) * f, y = 28 + (v.my - 4 - 28) * f; arrow(x, y, D, k & 1 ? ORG : GOLD, 1); } }
      if (t > -0.02 && t < 0.35) burst(v.cx, v.my - 4, 4 + t * 70, 16, RED, WHITE, 1 - t / 0.35, 771);
    } },
];

ABIL.ogre_magi = [
  { id: 'fireblast', label: 'Fireblast',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = ORG; fadeV(X, FIRE2, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const v = X.v;
      lobTo(X, t, FLAME, 6, 26);
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; glow(v.cx, v.my - 4, 14 + t * 20, FLAME, 0.6 * A); burst(v.cx, v.my - 4, 5 + t * 70, 20, FLAME, FIRE2, A, 781); }
      if (t > 0 && t < 1.8) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.2, 1.8)); for (let i = 0; i < 4; i++) { const an = t * 9 + i * 1.57; P(v.cx + Math.cos(an) * 9, v.top - 3 + Math.sin(an) * 2.5, GOLD, A); P(v.cx + Math.cos(an) * 9 + 1, v.top - 3 + Math.sin(an) * 2.5, WHITE, A); } }
    } },
  { id: 'ignite', label: 'Ignite',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = ORG; fadeV(X, FLAME, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 1.5))); },
    fx(X, t) {
      const v = X.v;
      lobTo(X, t, FIRE2, 4, 26);
      if (t > 0 && t < 2.2) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.7, 2.2)); for (let i = 0; i < 16; i++) { const f = ((t * 1.8 + rnd(i)) % 1), x = v.cx + (rnd(i + 30) - 0.5) * 24, y = v.my + 6 - f * 34; P(x, y, i & 1 ? FLAME : FIRE2, A * (1 - f)); P(x, y - 1, GOLD, A * (1 - f) * 0.7); } glow(v.cx, v.my - 4, 18, FLAME, 0.25 * A); }
    } },
  { id: 'lust', label: 'Bloodlust',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = RED; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.0, 0.3));
      if (A > 0.02) { glow(c.cx, c.my, 28, RED, 0.35 * A); ring(c.cx, c.my, 22 + Math.sin(t * 12) * 2, 28, RED, ORG, 0.6 * A); motes(c.cx, c.my + 12, 20, 36, t, 10, RED, ORG, A, 791); for (let k = 0; k < 4; k++) line(c.cx - 14 + k * 9, c.top - 2, c.cx - 12 + k * 9, c.top - 8 - k % 2 * 3, RED, A); }
      flyBolt(X, t, ORG);
      if (t > 0 && t < 0.4) burst(X.v.cx, X.v.my - 4, 5 + t * 70, 18, RED, WHITE, 1 - t / 0.4, 793);
    } },
  { id: 'multicast', label: 'Multicast',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, 0.3, 0.6)); X.c.mc = GOLD; fadeV(X, FIRE2, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.6) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.3, 0.6)); for (let k = 0; k < 3; k++) { P(c.cx - 4 + k * 4, c.top - 6, GOLD, A); P(c.cx - 4 + k * 4, c.top - 7, WHITE, A); P(c.cx - 3 + k * 4, c.top - 6, GOLD, A); } ring(c.cx, c.my, 20, 26, GOLD, WHITE, 0.4 * A); }
      for (let k = 0; k < 3; k++) { const tt = t + 0.8 - k * 0.32; if (tt > -0.8 && tt < 0) { const f = (tt + 0.8) / 0.8, x = c.cx + D * 28 + (v.cx - c.cx - D * 28) * f, y = 24 + (v.my - 4 - 24) * f - Math.sin(f * Math.PI) * 8; glow(x, y, 8, FLAME, 0.6); P(x, y, WHITE, 1); for (let q = 1; q < 6; q++) P(x - D * q * 2, y + q * 0.7, FLAME, 0.7 - q * 0.1); } if (tt > 0 && tt < 0.4) burst(v.cx, v.my - 4, 4 + tt * 60, 14, FLAME, FIRE2, 1 - tt / 0.4, 801 + k); }
    } },
];

ABIL.nevermore = [
  { id: 'raze', label: 'Shadowraze',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = SOUL; X.v.dy -= Math.round(8 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.4))); fadeV(X, SOUL, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      for (let k = 0; k < 3; k++) { const x = k === 2 ? v.cx : Math.round(c.cx + D * (28 + k * 18)), tk = t + 0.7 - k * 0.25; if (tk > -0.35 && tk < 0.6) { const warn = ph(tk, -0.35, 0) * (1 - ph(tk, 0, 0.05)); if (warn > 0) ring(x, GY - 3, 8, 3, SOUL, DRED, 0.8 * warn); if (tk > 0) { const A = 1 - tk / 0.6; for (let y = 0; y < 30 * ph(tk, 0, 0.1); y++) for (let dx = -5; dx <= 5; dx++) P(x + dx, GY - 3 - y, Math.abs(dx) > 3 ? DRED : (y % 4 === 0 ? ORG : SOUL), A * 0.85 * (1 - y / 40)); ring(x, GY - 3, 4 + tk * 20, 3 + tk * 5, SOUL, ORG, A); } } }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 5 + t * 70, 18, SOUL, WHITE, 1 - t / 0.4, 811);
    } },
  { id: 'necro', label: 'Necromastery',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = SOUL; fadeV(X, SOUL, 0.45 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.7) * (1 - ph(t, -0.05, 0.2));
      if (A > 0.02) for (let k = 0; k < 12; k++) { const f = ((t * 1.3 + k / 12) % 1 + 1) % 1, an = k * 0.9, r = 34 * (1 - f); P(c.cx + Math.cos(an) * r, c.my + Math.sin(an) * r * 0.8, k & 1 ? SOUL : ORG, A * (0.4 + f * 0.6)); P(c.cx + Math.cos(an) * r + 1, c.my + Math.sin(an) * r * 0.8, SOUL, A * 0.4); }
      flyBolt(X, t, SOUL);
      if (t > 0 && t < 0.4) { wash(v.cx, 30, SOUL, 0.35 * (1 - t / 0.4)); burst(v.cx, v.my - 4, 5 + t * 60, 16, SOUL, WHITE, 1 - t / 0.4, 821); }
    } },
  { id: 'presence', label: 'Presence of the Dark Lord',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = DRED; X.v.desat = 0.6 * ph(t, -0.5, 0) * (1 - ph(t, 0.8, 1.4)); fadeV(X, SOUL, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.3, 0.6));
      if (A > 0.02) { for (let r = 0; r < 3; r++) ring(c.cx, c.my, 16 + r * 8 + ((t * 20) % 8), 22 + r * 10, SOUL, DRED, 0.45 * A * (1 - r * 0.25)); }
      flyBolt(X, t, SOUL);
      if (t > 0 && t < 1.6) { const B = ph(t, 0, 0.1) * (1 - ph(t, 1.1, 1.6)); for (let k = 0; k < 4; k++) { const x = v.cx - 9 + k * 6, y = v.top + 8 + k * 6; line(x, y, x + 4, y + 3, SOUL, B); line(x + 4, y, x, y + 3, SOUL, B); } ring(v.cx, GY - 3, 14, 3, SOUL, DRED, 0.7 * B); }
    } },
  { id: 'requiem', label: 'Requiem of Souls',
    mod(X, t) { X.c.mw = 0.35 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0.1)); X.c.mc = SOUL; X.v.dx += -X.dir * 6 * ph(t, 0, 0.14); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.9 && t < -0.05) { const A = ph(t, -0.9, -0.6), f = ph(t, -0.6, -0.05); wash(W / 2, W / 2, [60, 8, 12], 0.28 * A); glow(c.cx, c.my, 20 + 10 * A, SOUL, 0.5 * A); for (let k = 0; k < 16; k++) { const an = k * TAU / 16, r = 4 + f * 46; line(c.cx + Math.cos(an) * r * 0.6, c.my + Math.sin(an) * r * 0.5, c.cx + Math.cos(an) * r, c.my + Math.sin(an) * r * 0.8, k & 1 ? SOUL : ORG, 0.9 * (1 - f * 0.6)); } }
      if (t > -0.05 && t < 0.5) { const A = 1 - t / 0.5; wash(v.cx, 50, SOUL, 0.5 * A); for (let k = 0; k < 10; k++) { const an = k * TAU / 10 + 0.3; line(v.cx + Math.cos(an) * 24, v.my + Math.sin(an) * 20, v.cx, v.my - 4, k & 1 ? SOUL : WHITE, A * 0.8); } burst(v.cx, v.my - 4, 6 + t * 80, 24, SOUL, WHITE, A, 831); }
    } },
];


// ---------------- batch 5: Lich, Slark, Doom, Dragon Knight ----------------
const DARKP = [150, 90, 220];
const shards = (x, y, t, n, col, a, seed) => { for (let i = 0; i < n; i++) { const an = rnd(i + seed) * TAU, r = 4 + t * (30 + rnd(i + seed + 9) * 20); line(x + Math.cos(an) * r * 0.6, y + Math.sin(an) * r * 0.5, x + Math.cos(an) * (r + 4), y + Math.sin(an) * (r + 4) * 0.8, i & 1 ? col : WHITE, a); } };

ABIL.lich = [
  { id: 'blast', label: 'Frost Blast',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, 0)); X.c.mc = ICE; fadeV(X, ICE, 0.6 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 1.0))); },
    fx(X, t) {
      const v = X.v;
      lobTo(X, t, ICE, 5, 26);
      if (t > 0 && t < 0.5) { shards(v.cx, v.my - 4, t, 14, ICE, 1 - t / 0.5, 901); ring(v.cx, v.my - 4, 3 + t * 40, 3 + t * 30, ICEW, ICE, 1 - t / 0.5); }
      if (t > 0 && t < 1.8) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.2, 1.8)); for (let i = 0; i < 5; i++) { const x = v.cx - 8 + i * 4, h = 3 + (i * 7 % 5); line(x, GY - 3, x, GY - 3 - h, ICEW, A); P(x, GY - 4 - h, WHITE, A); } }
    } },
  { id: 'fshield', label: 'Frost Shield',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.05, 0.2)); X.c.mc = ICE; fadeV(X, ICE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.0, 0.3));
      if (A > 0.02) { ring(c.cx, c.my, 22, 28, ICE, ICEW, 0.8 * A); ring(c.cx, c.my, 19, 25, ICEW, ICE, 0.4 * A); for (let k = 0; k < 8; k++) { const an = t * 3 + k * 0.785; line(c.cx + Math.cos(an) * 22, c.my + Math.sin(an) * 28, c.cx + Math.cos(an) * 26, c.my + Math.sin(an) * 32, WHITE, A); } glow(c.cx, c.my, 26, ICE, 0.18 * A); }
      flyBolt(X, t, ICE);
      if (t > 0 && t < 0.4) { ring(v.cx, v.my - 4, 3 + t * 50, 3 + t * 40, ICEW, ICE, 1 - t / 0.4); shards(v.cx, v.my - 4, t, 10, ICE, 1 - t / 0.4, 911); }
    } },
  { id: 'gaze', label: 'Sinister Gaze',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = SOUL; X.v.dx += X.dir * 8 * ph(t, -0.5, -0.05) * (1 - ph(t, 0, 0.1)); fadeV(X, VIO, 0.4 * ph(t, -0.5, -0.1) * (1 - ph(t, -0.05, 0.05))); fadeV(X, WHITE, 0.5 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.05) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0.05)); for (let k = -1; k <= 1; k++) zig(c.cx + D * 18, c.top + 10 + k, v.cx, v.my - 8 + k * 3, k ? VIO : SOUL, 0.6 * A, Math.floor(t * 18) + 921 + k); glow(c.cx + D * 18, c.top + 10, 6, SOUL, 0.6 * A); ring(v.cx, v.my - 4, 14, 18, VIO, SOUL, 0.5 * A); }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 5 + t * 60, 14, VIO, WHITE, 1 - t / 0.4, 925);
    } },
  { id: 'chain', label: 'Chain Frost',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = ICE; fadeV(X, ICE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.8))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      lobTo(X, t, ICEW, 6, 26);
      if (t > 0 && t < 1.2) for (let k = 0; k < 4; k++) { const tk = t - k * 0.16; if (tk > 0 && tk < 0.5) { const f = tk / 0.5, sgn = k & 1 ? 1 : -1, x = v.cx + sgn * (10 + k * 9) * f, y = v.my - 4 - Math.sin(f * Math.PI) * 14; glow(x, y, 6, ICE, 0.55 * (1 - f)); P(x, y, WHITE, 1 - f); P(x + 1, y, ICE, 1 - f); if (f > 0.9) shards(x, y, 0.1, 5, ICE, 0.6, 931 + k); } }
      if (t > 0 && t < 0.5) { shards(v.cx, v.my - 4, t, 14, ICE, 1 - t / 0.5, 935); ring(v.cx, GY - 3, 4 + t * 60, 3 + t * 10, ICEW, ICE, 1 - t / 0.5); }
    } },
];

ABIL.slark = [
  { id: 'pact', label: 'Dark Pact',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.2, 0)); X.c.mc = DARKP; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      for (let k = 0; k < 2; k++) { const f = ph(t, -0.9 + k * 0.2, -0.3 + k * 0.1); if (f > 0 && f < 1) ring(c.cx, c.my, 8 + f * 26, 10 + f * 30, DARKP, VIO, 0.8 * (1 - f)); }
      if (t > -0.4 && t < 0) { const f = ph(t, -0.4, 0); line(c.cx + D * 24, c.my, v.cx, v.my - 4, DARKP, 0.7 * f); }
      if (t > 0 && t < 0.4) { line(v.cx - 12, v.top + 8, v.cx + 12, v.my + 4, WHITE, 1 - t / 0.4); burst(v.cx, v.my - 4, 4 + t * 50, 12, DARKP, WHITE, 1 - t / 0.4, 941); }
    } },
  { id: 'pounce', label: 'Pounce',
    mod(X, t) { X.c.dy -= Math.round(14 * Math.sin(Math.PI * ph(t, -0.6, -0.05))); X.c.mw = 0.2 * ph(t, -0.6, -0.3) * (1 - ph(t, -0.1, 0)); X.c.mc = DARKP; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); X.v.dx += -X.dir * 4 * ph(t, 0, 0.1); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.6 && t < -0.04) { const f = ph(t, -0.6, -0.05); for (let k = 1; k < 8; k++) { const ff = Math.max(0, f - k * 0.06); P(c.cx + D * ff * 30 - D * 4, c.my - 14 * Math.sin(Math.PI * ff), DARKP, 0.7 - k * 0.08); } ring(c.cx, GY - 3, 8, 2, DARKP, VIO, 0.4 * (1 - f)); }
      if (t > 0 && t < 0.35) { burst(v.cx, v.my - 4, 4 + t * 60, 12, DARKP, WHITE, 1 - t / 0.35, 951); line(v.cx - 10, v.top + 10, v.cx + 10, v.my + 4, WHITE, 1 - t / 0.35); }
    } },
  { id: 'essence', label: 'Essence Shift',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.3, 0.1) * (1 - ph(t, 0.4, 0.8)); X.c.mc = LGRN; fadeV(X, DARKP, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.9))); X.v.desat = 0.5 * ph(t, 0, 0.2) * (1 - ph(t, 0.8, 1.4)); },
    fx(X, t) {
      const c = X.c, v = X.v;
      flyBolt(X, t, DARKP);
      if (t > 0 && t < 1.3) { const A = ph(t, 0, 0.1) * (1 - ph(t, 0.9, 1.3)); for (let k = 0; k < 12; k++) { const f = ((t * 1.2 + k / 12) % 1 + 1) % 1; P(v.cx + (c.cx - v.cx) * f + Math.sin(f * 7 + k) * 3, v.my - 4 + (c.my - v.my) * f - Math.sin(f * Math.PI) * 6, k & 1 ? LGRN : GRN, A); } }
      if (t > 0 && t < 0.35) burst(v.cx, v.my - 4, 4 + t * 50, 10, DARKP, WHITE, 1 - t / 0.35, 961);
    } },
  { id: 'dance', label: 'Shadow Dance',
    mod(X, t) { X.c.alpha = 1 - 0.7 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0.1)); X.c.mw = 0.4 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0.1)); X.c.mc = [30, 16, 56]; fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2));
      if (A > 0.02) { wash(W / 2, W / 2, [22, 10, 44], 0.35 * A); for (let k = 0; k < 16; k++) { const f = ((t * 1.1 + rnd(k)) % 1), x = c.cx + (rnd(k + 20) - 0.5) * 34, y = GY - f * 44; P(x, y, k & 1 ? DARKP : [60, 30, 100], A * (1 - f)); P(x + 1, y, DARKP, A * (1 - f) * 0.6); } }
      if (t > 0 && t < 0.4) { line(v.cx - 12, v.top + 6, v.cx + 12, v.my + 6, WHITE, 1 - t / 0.4); burst(v.cx, v.my - 4, 4 + t * 60, 14, DARKP, WHITE, 1 - t / 0.4, 971); }
    } },
];

ABIL.doom_bringer = [
  { id: 'devour', label: 'Devour',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = GRN; X.v.alpha = 1 - 0.8 * ph(t, -0.1, 0.25); fadeV(X, GRN, 0.5 * ph(t, -0.3, 0)); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.6 && t < 0.4) { const A = ph(t, -0.6, -0.3) * (1 - ph(t, 0.15, 0.4)), r = 22 - 14 * ph(t, -0.4, 0); ring(v.cx, v.my - 4, r, r + 6, GRN, DGRN, 0.8 * A); for (let k = 0; k < 10; k++) { const an = k * TAU / 10, rr = r * (1 - 0.3 * ph(t, -0.2, 0.2)); line(v.cx + Math.cos(an) * rr, v.my - 4 + Math.sin(an) * (rr + 6), v.cx + Math.cos(an) * (rr + 4), v.my - 4 + Math.sin(an) * (rr + 10), k & 1 ? WHITE : GRN, A); } }
      if (t > 0 && t < 0.5) { wash(v.cx, 24, GRN, 0.35 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 3 + t * 30, 12, GRN, LGRN, 1 - t / 0.5, 981); }
    } },
  { id: 'scorch', label: 'Scorched Earth',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = ORG; fadeV(X, FLAME, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.7))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.5, 1.2));
      if (A > 0.02) { ring(c.cx, GY - 3, 30 + ph(t, -0.9, -0.3) * 14, 5, FLAME, FIRE2, 0.9 * A); for (let k = 0; k < 24; k++) { const f = ((t * 1.6 + rnd(k)) % 1), x = c.cx + (rnd(k + 10) - 0.5) * 80, y = GY - 4 - f * 16; P(x, y, k & 1 ? FLAME : FIRE2, A * (1 - f)); P(x, y - 1, GOLD, A * (1 - f) * 0.7); } }
      flyBolt(X, t, FLAME);
      if (t > 0 && t < 0.45) burst(v.cx, v.my - 4, 5 + t * 60, 16, FLAME, FIRE2, 1 - t / 0.45, 991);
    } },
  { id: 'iblade', label: 'Infernal Blade',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = FLAME; fadeV(X, FLAME, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.7))); X.v.dx += -X.dir * 5 * ph(t, 0, 0.12); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.4, -0.2) * (1 - ph(t, 0.1, 0.45));
      if (A > 0.02) { for (let k = 0; k < 3; k++) for (let i = 0; i < 26; i++) { const an = (-1.2 + i * 0.1 + k * 0.05) * D + (D < 0 ? Math.PI : 0); P(c.cx + D * 6 + Math.cos(an) * (30 + k * 4), c.my + 2 + Math.sin(an) * (24 + k * 3), k ? FLAME : FIRE2, A * (i / 26)); } }
      if (t > 0 && t < 0.5) { wash(v.cx, 30, FLAME, 0.4 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 5 + t * 70, 18, FLAME, FIRE2, 1 - t / 0.5, 1001); }
      if (t > 0 && t < 1.6) { const B = ph(t, 0, 0.1) * (1 - ph(t, 1.1, 1.6)); for (let i = 0; i < 8; i++) { const f = ((t * 2 + rnd(i)) % 1); P(v.cx + (rnd(i + 5) - 0.5) * 16, v.my + 4 - f * 26, i & 1 ? FLAME : FIRE2, B * (1 - f)); } }
    } },
  { id: 'doom', label: 'Doom',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = DRED; X.v.desat = 0.5 * ph(t, -0.5, 0); fadeV(X, DRED, 0.5 * ph(t, -0.5, -0.1) * (1 - ph(t, -0.05, 0.05))); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.9 && t < 0.2) { const A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.05, 0.2)); wash(W / 2, W / 2, [40, 4, 8], 0.35 * A); ring(v.cx, GY - 3, 18, 5, RED, ORG, 0.9 * A); ring(v.cx, GY - 3, 11, 3, ORG, WHITE, 0.7 * A); for (let k = 0; k < 6; k++) { const an = -t * 2 + k * 1.047; P(v.cx + Math.cos(an) * 18, GY - 3 + Math.sin(an) * 5, WHITE, A); } for (let k = 0; k < 10; k++) { const f = ((t * 1.2 + k / 10) % 1 + 1) % 1; P(v.cx + (rnd(k) - 0.5) * 24, GY - 3 - f * 40, k & 1 ? RED : ORG, A * (1 - f)); } }
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6; for (let y = 0; y < GY * ph(t, 0, 0.12); y++) for (let dx = -3; dx <= 3; dx++) P(v.cx + dx, GY - 3 - y, Math.abs(dx) > 1 ? RED : (y % 5 === 0 ? FIRE2 : ORG), A * 0.85); wash(v.cx, 44, RED, 0.5 * A); burst(v.cx, v.my - 4, 6 + t * 80, 22, RED, WHITE, A, 1011); }
    } },
];

ABIL.dragon_knight = [
  { id: 'breathe', label: 'Breathe Fire',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = ORG; fadeV(X, FLAME, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.6 && t < 0.3) { const A = ph(t, -0.6, -0.5) * (1 - ph(t, 0.1, 0.3)), f = ph(t, -0.6, -0.05), len = Math.abs(v.cx - c.cx - D * 30) * f; for (let k = 0; k < 40; k++) { const u = rnd(k) * len, w = u * 0.28 * (0.4 + rnd(k + 7)), x = c.cx + D * (30 + u), y = 28 + (rnd(k + 20) - 0.5) * w * 2; P(x, y, k & 1 ? FLAME : FIRE2, A * (1 - u / (len + 1) * 0.6)); P(x + D, y, GOLD, A * 0.6); } glow(c.cx + D * 34, 28, 8, FLAME, 0.5 * A); }
      if (t > 0 && t < 0.5) { wash(v.cx, 30, FLAME, 0.4 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 5 + t * 60, 18, FLAME, FIRE2, 1 - t / 0.5, 1021); }
    } },
  { id: 'tail', label: 'Dragon Tail',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.15, 0)); X.c.mc = GOLD; X.v.dx += -X.dir * 10 * ph(t, 0, 0.12); X.v.dy -= Math.round(5 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.4))); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      flyBolt(X, t, GOLD);
      if (t > 0 && t < 0.5) { ring(v.cx, v.my - 4, 3 + t * 60, 3 + t * 40, GOLD, WHITE, 1 - t / 0.5); wash(v.cx, 30, GOLD, 0.4 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 5 + t * 70, 18, GOLD, WHITE, 1 - t / 0.5, 1031); }
      if (t > 0 && t < 1.8) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.3, 1.8)); for (let i = 0; i < 4; i++) { const an = t * 7 + i * 1.57; P(v.cx + Math.cos(an) * 9, v.top - 3 + Math.sin(an) * 2.5, GOLD, A); P(v.cx + Math.cos(an) * 9 + 1, v.top - 3 + Math.sin(an) * 2.5, WHITE, A); } }
    } },
  { id: 'blood', label: 'Dragon Blood',
    mod(X, t) { X.c.mw = 0.28 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.05, 0.25)); X.c.mc = LGRN; fadeV(X, WHITE, 0.45 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.0, 0.3));
      if (A > 0.02) { ring(c.cx, c.my, 22, 28, GRN, GOLD, 0.7 * A); for (let k = 0; k < 14; k++) { const an = k * 0.45 + t * 2, r = 20 + (k % 3) * 2; P(c.cx + Math.cos(an) * r, c.my + Math.sin(an) * (r + 6), k & 1 ? GOLD : LGRN, A); P(c.cx + Math.cos(an) * r + 1, c.my + Math.sin(an) * (r + 6), GRN, A * 0.6); } glow(c.cx, c.my, 26, GRN, 0.18 * A); }
      flyBolt(X, t, GOLD);
      if (t > 0 && t < 0.35) burst(X.v.cx, X.v.my - 4, 5 + t * 60, 14, GOLD, WHITE, 1 - t / 0.35, 1041);
    } },
  { id: 'elder', label: 'Elder Dragon Form',
    mod(X, t) { X.c.mw = 0.4 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.05, 0.3)); X.c.mc = [255, 120, 50]; fadeV(X, FLAME, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.5))); X.v.dx += -X.dir * 6 * ph(t, 0, 0.12); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.4) { const A = ph(t, -0.9, -0.4) * (1 - ph(t, -0.05, 0.4)); glow(c.cx, c.my, 30, FLAME, 0.35 * A); for (let k = 0; k < 2; k++) { const sgn = k ? 1 : -1; c.top; line(c.cx, c.my - 6, c.cx + sgn * 26, c.top - 4 - Math.sin(t * 10) * 3, FLAME, 0.8 * A); line(c.cx + sgn * 26, c.top - 4, c.cx + sgn * 20, c.my + 4, FIRE2, 0.6 * A); } motes(c.cx, c.my + 10, 20, 38, t, 10, FLAME, FIRE2, A, 1051); }
      if (t > -0.4 && t < 0.3) { const A = ph(t, -0.4, -0.3) * (1 - ph(t, 0.1, 0.3)); for (let k = 0; k < 60; k++) { const u = rnd(k) * Math.abs(v.cx - c.cx), w = 3 + u * 0.12, x = c.cx + D * (30 + u * 0.9), y = 28 + (rnd(k + 30) - 0.5) * w * 2; P(x, y, k & 1 ? FLAME : FIRE2, A); P(x, y + 1, GOLD, A * 0.6); } }
      if (t > 0 && t < 0.5) { wash(v.cx, 44, FLAME, 0.5 * (1 - t / 0.5)); burst(v.cx, v.my - 4, 6 + t * 80, 24, FLAME, FIRE2, 1 - t / 0.5, 1061); }
    } },
];


// ---------------- batch 6: Anti-Mage, Mirana, Sand King, Clockwerk ----------------
const STAR = [255, 244, 170], SANDC = [226, 188, 112], TOXY = [196, 232, 72], ELEC = [150, 230, 255];

ABIL.antimage = [
  { id: 'break', label: 'Mana Break',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.2, 0)); X.c.mc = BLUE; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); fadeV(X, BLUE, 0.4 * ph(t, 0.1, 0.2) * (1 - ph(t, 0.2, 0.9))); },
    fx(X, t) {
      const v = X.v;
      flyBolt(X, t, BLUE);
      if (t > 0 && t < 0.4) { line(v.cx - 12, v.top + 6, v.cx + 12, v.my + 4, WHITE, 1 - t / 0.4); burst(v.cx, v.my - 4, 4 + t * 50, 12, BLUE, WHITE, 1 - t / 0.4, 1001); }
      if (t > 0.05 && t < 1.2) { const A = ph(t, 0.05, 0.2) * (1 - ph(t, 0.7, 1.2)); for (let i = 0; i < 9; i++) { const f = (t * 1.2 + rnd(i + 1010)) % 1; P(v.cx - 8 + rnd(i + 1020) * 16, v.my - 4 - f * 34, i & 1 ? BLUE : VIO, A * (1 - f)); } }
    } },
  { id: 'blink', label: 'Blink',
    mod(X, t) { X.c.alpha = 1 - 0.8 * ph(t, -0.7, -0.5) * (1 - ph(t, -0.25, -0.1)); X.c.mw = 0.3 * ph(t, -0.7, -0.4) * (1 - ph(t, -0.15, 0)); X.c.mc = BLUE; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < -0.1) { const A = ph(t, -0.7, -0.55) * (1 - ph(t, -0.3, -0.1)); ring(c.cx, c.my, 12, 18, BLUE, WHITE, 0.8 * A); line(c.cx + D * 20, c.my, v.cx - D * 10, v.my - 4, BLUE, 0.6 * A); burst(v.cx - D * 10, v.my - 4, 5 + (t + 0.7) * 20, 10, LBLUE, WHITE, A, 1031); }
      if (t > 0 && t < 0.35) { line(v.cx - 12, v.top + 4, v.cx + 12, v.my + 4, WHITE, 1 - t / 0.35); burst(v.cx, v.my - 4, 3 + t * 40, 10, BLUE, WHITE, 1 - t / 0.35, 1033); }
    } },
  { id: 'counter', label: 'Counterspell',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.15)); X.c.mc = LBLUE; fadeV(X, VIO, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.55) * (1 - ph(t, -0.1, 0.2));
      if (A > 0.02) { ring(c.cx, c.my, 20, 26, BLUE, LBLUE, 0.9 * A); ring(c.cx, c.my, 16, 22, LBLUE, BLUE, 0.4 * A); for (let k = 0; k < 6; k++) { const an = t * 5 + k * 1.047; P(c.cx + Math.cos(an) * 20, c.my + Math.sin(an) * 26, WHITE, A); } glow(c.cx, c.my, 18, BLUE, 0.25 * A); }
      if (t > -0.35 && t < 0.02) { const f = ph(t, -0.35, 0); bolt(Math.round(v.cx - X.dir * 24 + (c.cx - v.cx + X.dir * 24) * (1 - f)), 24, VIO, -X.dir); }
      if (t > 0 && t < 0.45) { burst(v.cx, v.my - 4, 5 + t * 60, 16, VIO, WHITE, 1 - t / 0.45, 1041); ring(v.cx, v.my - 4, 4 + t * 50, 4 + t * 40, VIO, WHITE, 1 - t / 0.45); }
    } },
  { id: 'void', label: 'Mana Void',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = BLUE; X.v.dy -= Math.round(5 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5))); fadeV(X, WHITE, 0.7 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1));
      if (A > 0.02) { glow(c.cx + D * 28, c.my - 8, 10 + Math.sin(t * 14) * 2, BLUE, 0.6 * A); motes(c.cx, c.my + 6, 12, 28, t, 7, BLUE, WHITE, A, 1051); }
      if (t > -0.35 && t < 0) { const f = ph(t, -0.35, 0); for (let k = 0; k < 3; k++) ring(v.cx, v.my - 4, 30 * (1 - f) + 4 + k * 3, 34 * (1 - f) + 4 + k * 3, VIO, BLUE, 0.5 + 0.5 * f); }
      if (t > 0 && t < 0.7) { const A2 = 1 - t / 0.7; wash(v.cx, 44, BLUE, 0.55 * A2); for (let k = 0; k < 3; k++) { const f = ph(t, k * 0.08, 0.5 + k * 0.08); if (f > 0 && f < 1) ring(v.cx, v.my - 4, 4 + f * 60, 4 + f * 52, k ? BLUE : WHITE, VIO, 0.9 * (1 - f)); } burst(v.cx, v.my - 4, 6 + t * 80, 24, BLUE, WHITE, A2, 1053); glow(v.cx, v.my - 4, 24 * A2, WHITE, 0.4 * A2); }
    } },
];

ABIL.mirana = [
  { id: 'star', label: 'Starstorm',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.2, 0)); X.c.mc = STAR; fadeV(X, STAR, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      const A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1)); if (A > 0.02) { glow(c.cx, c.top - 4, 10, STAR, 0.5 * A); for (let k = 0; k < 4; k++) P(c.cx - 12 + k * 8 + Math.sin(t * 8 + k) * 2, c.top - 10 - (k & 1) * 4, WHITE, A); }
      for (let k = 0; k < 5; k++) { const t0 = -0.5 + k * 0.1, f = ph(t, t0, t0 + 0.4); if (f > 0 && f < 1) { const x = v.cx - 14 + k * 7, y = f * (v.my - 4); line(x - 4, y - 12, x, y, STAR, 0.8); P(x, y, WHITE, 1); } }
      if (t > -0.1 && t < 0.5) { const A2 = 1 - Math.max(0, t) / 0.5; burst(v.cx, v.my - 4, 5 + Math.max(0, t) * 60, 18, STAR, WHITE, A2, 1061); wash(v.cx, 24, STAR, 0.3 * A2); }
    } },
  { id: 'arrow', label: 'Sacred Arrow',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = SKY; X.v.dx += -X.dir * 6 * ph(t, 0, 0.12); fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      arrowTo(X, t, [160, 210, 255]);
      if (t > 0 && t < 1.6) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.0, 1.6)); glow(v.cx, v.top - 6, 8, STAR, 0.5 * A); for (let k = 0; k < 3; k++) { const an = t * 7 + k * 2.09; P(v.cx + Math.cos(an) * 9, v.top - 6 + Math.sin(an) * 3, STAR, A); P(v.cx + Math.cos(an) * 9 + 1, v.top - 6 + Math.sin(an) * 3, WHITE, A); } }
      if (t > 0 && t < 0.35) burst(v.cx, v.my - 4, 3 + t * 50, 10, SKY, WHITE, 1 - t / 0.35, 1071);
    } },
  { id: 'leap', label: 'Leap',
    mod(X, t) { X.c.dy -= Math.round(16 * Math.sin(Math.PI * ph(t, -0.6, -0.04))); X.c.dx = (X.c.dx || 0) + 0; X.c.mw = 0.15 * ph(t, -0.6, -0.3) * (1 - ph(t, -0.1, 0)); X.c.mc = PW; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); X.v.dx += -X.dir * 5 * ph(t, 0, 0.12); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.6 && t < -0.04) { const f = ph(t, -0.6, -0.05); for (let k = 1; k < 8; k++) { const ff = Math.max(0, f - k * 0.06); P(c.cx + D * ff * 24, c.my - 16 * Math.sin(Math.PI * ff), k & 1 ? PW : STAR, 0.7 - k * 0.08); } ring(c.cx, GY - 3, 8, 2, DUST, PW, 0.5); }
      if (t > 0 && t < 0.35) { ring(v.cx - D * 6, GY - 3, 4 + t * 70, 3 + t * 12, DUST, PW, 1 - t / 0.35); burst(v.cx, v.my - 4, 4 + t * 50, 12, PW, WHITE, 1 - t / 0.35, 1081); line(v.cx - 10, v.top + 8, v.cx + 10, v.my + 4, WHITE, 1 - t / 0.35); }
    } },
  { id: 'shadow', label: 'Moonlight Shadow',
    mod(X, t) { X.c.alpha = 1 - 0.4 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.15, 0)); X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = PW; fadeV(X, PW, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); X.v.dx += -X.dir * 4 * ph(t, 0, 0.14); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.5) * (1 - ph(t, 0.3, 1.2));
      if (A > 0.02) { wash(W / 2, W / 2, [12, 14, 44], 0.5 * A); glow(W - 24, 12, 14, PW, 0.7 * A); glow(W - 24, 12, 7, WHITE, 0.8 * A); for (let k = 0; k < 14; k++) P(rnd(k + 1090) * W, 3 + rnd(k + 1100) * 20, WHITE, A * (0.4 + 0.5 * Math.abs(Math.sin(t * 5 + k)))); ring(c.cx, c.my, 18, 24, PW, PUR, 0.5 * A); }
      flyBolt(X, t, PW);
      if (t > 0 && t < 0.45) { burst(v.cx, v.my - 4, 4 + t * 60, 16, PW, WHITE, 1 - t / 0.45, 1111); wash(v.cx, 26, PW, 0.35 * (1 - t / 0.45)); }
    } },
];

ABIL.sand_king = [
  { id: 'burrow', label: 'Burrowstrike',
    mod(X, t) { X.c.dy += Math.round(10 * ph(t, -0.8, -0.6) * (1 - ph(t, -0.1, 0))); X.c.alpha = 1 - 0.7 * ph(t, -0.8, -0.6) * (1 - ph(t, -0.15, -0.05)); X.v.dy -= Math.round(12 * ph(t, 0, 0.12) * (1 - ph(t, 0.12, 0.5))); fadeV(X, WHITE, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.8 && t < 0.2) { const f = ph(t, -0.7, -0.05), x = c.cx + D * 20 + (v.cx - c.cx - D * 20) * f; for (let i = 0; i < 12 * f; i++) { const xx = c.cx + D * (20 + i * 5) ; if (Math.abs(xx - x) < 40) { P(xx, GY - 3 - (i % 3), SANDC, 0.8); P(xx + 1, GY - 4 - (i % 2), BRN, 0.7); } } burst(x, GY - 5, 4 + f * 10, 8, SANDC, BRN, 1 - ph(t, -0.1, 0.2), 1121); }
      if (t > 0 && t < 0.55) { const A = 1 - t / 0.55; burst(v.cx, GY - 8, 6 + t * 70, 22, SANDC, BRN, A, 1123); ring(v.cx, GY - 3, 4 + t * 60, 3 + t * 12, DUST, SANDC, A); for (let k = -2; k <= 2; k++) line(v.cx + k * 4, GY - 3, v.cx + k * 4, GY - 3 - 14 * ph(t, 0, 0.12) * A, SANDC, A); }
    } },
  { id: 'storm', label: 'Sand Storm',
    mod(X, t) { X.c.alpha = 1 - 0.55 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.15, 0)); X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = SANDC; fadeV(X, SANDC, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.55) * (1 - ph(t, -0.1, 0.1));
      if (A > 0.02) { wash(c.cx, 34, SANDC, 0.3 * A); for (let i = 0; i < 22; i++) { const an = t * 6 + i * 0.7, r = 10 + (i % 5) * 5; P(c.cx + Math.cos(an) * r, c.my + Math.sin(an) * r * 0.8 - 4, i & 1 ? SANDC : BRN, A * 0.9); } ring(c.cx, GY - 3, 22, 4, DUST, SANDC, 0.5 * A); }
      flyBolt(X, t, SANDC);
      if (t > 0 && t < 0.4) { burst(v.cx, v.my - 4, 4 + t * 60, 16, SANDC, DUST, 1 - t / 0.4, 1131); wash(v.cx, 22, SANDC, 0.4 * (1 - t / 0.4)); }
    } },
  { id: 'caustic', label: 'Caustic Finale',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = TOXY; fadeV(X, TOXY, 0.45 * ph(t, 0.0, 0.1) * (1 - ph(t, 0.1, 1.0))); fadeV(X, WHITE, 0.45 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.2))); },
    fx(X, t) {
      const v = X.v;
      lobTo(X, t, TOXY, 4, 24);
      if (t > 0 && t < 1.3) { const A = ph(t, 0, 0.1) * (1 - ph(t, 0.8, 1.3)); for (let i = 0; i < 10; i++) { const f = (t * 1.1 + rnd(i + 1140)) % 1, x = v.cx - 9 + rnd(i + 1150) * 18, y = v.my + 4 - f * 40; P(x, y, i & 1 ? TOXY : LGRN, A * (1 - f)); if (i % 3 == 0) P(x + 1, y, WHITE, A * (1 - f) * 0.6); } ring(v.cx, GY - 3, 14, 3, TOXY, GRN, 0.6 * A); }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 60, 16, TOXY, WHITE, 1 - t / 0.4, 1161);
    } },
  { id: 'epicenter', label: 'Epicenter',
    mod(X, t) { X.c.mw = 0.28 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = SANDC; X.v.dy -= Math.round(4 * Math.abs(Math.sin(t * 22)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.8))); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.05) { for (let k = 0; k < 4; k++) { const f = ph(t, -0.9 + k * 0.2, -0.3 + k * 0.1); if (f > 0 && f < 1) ring(c.cx, GY - 3, 6 + f * 40, 2 + f * 7, DUST, SANDC, 0.9 * (1 - f)); } if (t > -0.5) groundCrack(c.cx + D * 10, v.cx, ph(t, -0.5, 0), [60, 36, 20], SANDC, 1); }
      if (t > 0 && t < 0.8) { const A = 1 - t / 0.8; for (let k = 0; k < 3; k++) { const f = ph(t, k * 0.1, 0.6 + k * 0.1); if (f > 0 && f < 1) ring(v.cx, GY - 3, 4 + f * 70, 3 + f * 16, SANDC, WHITE, 0.9 * (1 - f)); } wash(v.cx, 50, SANDC, 0.5 * A); burst(v.cx, GY - 8, 6 + t * 70, 22, SANDC, BRN, A, 1171); }
    } },
];

ABIL.rattletrap = [
  { id: 'battery', label: 'Battery Assault',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.3)); X.c.mc = ELEC; fadeV(X, ELEC, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); X.v.dx += Math.round(2 * Math.sin(t * 40)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.6)); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, A = ph(t, -0.9, -0.5) * (1 - ph(t, 0.2, 0.5));
      if (A > 0.02) { for (let k = 0; k < 4; k++) { const an = t * 9 + k * 1.57; zig(c.cx + Math.cos(an) * 10, c.my + Math.sin(an) * 12, c.cx + Math.cos(an) * 20, c.my + Math.sin(an) * 22, k & 1 ? ELEC : GOLD, 0.8 * A, Math.floor(t * 20) + 1181 + k); } glow(c.cx, c.my, 14, ELEC, 0.3 * A); }
      if (t > -0.3 && t < 0.6) for (let k = 0; k < 3; k++) { const tk = ((t + 0.3 - k * 0.12) % 0.36); if (tk > 0 && tk < 0.24) zig(c.cx + D * 24, c.my - 6, v.cx, v.my - 6 + k * 3, k & 1 ? GOLD : ELEC, 0.9, Math.floor(t * 30) + 1191 + k); }
      if (t > 0 && t < 0.6) burst(v.cx, v.my - 4, 4 + t * 50, 14, ELEC, GOLD, 1 - t / 0.6, 1195);
    } },
  { id: 'cogs', label: 'Power Cogs',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = GOLD; X.v.dx += -X.dir * 5 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.4)); fadeV(X, GOLD, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.8 && t < 1.1) { const A = ph(t, -0.8, -0.4) * (1 - ph(t, 0.7, 1.1)), rr = 30 * ph(t, -0.8, -0.3) + 6 * (1 - ph(t, -0.8, -0.3)); for (let k = 0; k < 8; k++) { const an = t * 2 + k * 0.785, x = v.cx + Math.cos(an) * rr, y = v.my - 4 + Math.sin(an) * rr * 0.8; glow(x, y, 8, GOLD, 0.3 * A); ring(x, y, 4, 4, GOLD, GOLD, A); ring(x, y, 2, 2, STEEL, GOLD, 0.8 * A); for (let q = 0; q < 8; q++) { const a2 = t * 5 + q * 0.785; line(x + Math.cos(a2) * 4, y + Math.sin(a2) * 4, x + Math.cos(a2) * 6.5, y + Math.sin(a2) * 6.5, GOLD, A); } P(x, y, WHITE, A); } }
      if (t > -0.3 && t < 0.4) zig(c.cx + X.dir * 24, c.my - 4, v.cx, v.my - 4, ELEC, 0.7 * ph(t, -0.3, -0.1) * (1 - ph(t, 0.1, 0.4)), Math.floor(t * 24) + 1201);
      if (t > 0 && t < 0.35) burst(v.cx, v.my - 4, 3 + t * 50, 12, GOLD, WHITE, 1 - t / 0.35, 1205);
    } },
  { id: 'flare', label: 'Rocket Flare',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.2, 0)); X.c.mc = ORG; X.v.dx += -X.dir * 6 * ph(t, 0, 0.14); fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.25))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.55 && t < -0.02) { const f = ph(t, -0.55, -0.03), x = c.cx + D * 28 + (v.cx - c.cx - D * 28) * f, y = 26 + (v.my - 6 - 26) * f; line(x - D * 8, y - (y - 26) * 0.12, x, y, ORG, 1); P(x + D, y, WHITE, 1); for (let k = 1; k < 10; k++) { const a2 = 0.7 - k * 0.07; P(x - D * k * 2, y - (y - 26) * 0.02 * k + (k & 1), k < 4 ? ORG : DUST, a2); } glow(x, y, 5, ORG, 0.5); }
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6; glow(v.cx, v.my - 6, 26 * A, ORG, 0.5 * A); glow(v.cx, v.my - 6, 12 * A, WHITE, 0.6 * A); ring(v.cx, v.my - 6, 4 + t * 50, 4 + t * 44, ORG, RED, A); burst(v.cx, v.my - 6, 5 + t * 70, 22, ORG, WHITE, A, 1211); wash(v.cx, 28, ORG, 0.4 * A); }
    } },
  { id: 'hookshot', label: 'Hookshot',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = GOLD; X.v.dx += X.dir * -14 * ph(t, 0.05, 0.3) * (1 - ph(t, 0.3, 0.6)); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < 0.4) { const f = t < 0 ? ph(t, -0.7, -0.02) : 1, x0 = c.cx + D * 24, x1 = x0 + (v.cx + v.dx - x0) * f, A = 1 - ph(t, 0.2, 0.4); line(x0, 29, x1, 29, STEEL, A); line(x0, 30, x1, 30, WHITE, A); line(x0, 31, x1, 31, STEEL, A); for (let i = 0; i < Math.abs(x1 - x0); i += 4) { const x = x0 + D * i; P(x, 28, GOLD, 0.9 * A); P(x, 32, GOLD, 0.9 * A); P(x + D, 27 + (i & 4 ? 0 : 6), GOLD, 0.5 * A); } for (let k = -4; k <= 4; k++) { P(x1 + D * (4 - Math.abs(k)), 30 + k * 2, GOLD, A); P(x1 + D * (5 - Math.abs(k)), 30 + k * 2, WHITE, A * 0.6); } glow(x1, 30, 7, GOLD, 0.4 * A); }
      if (t > 0 && t < 0.45) { burst(v.cx, v.my - 4, 4 + t * 60, 16, GOLD, WHITE, 1 - t / 0.45, 1221); ring(v.cx, v.my - 4, 4 + t * 40, 4 + t * 30, GOLD, WHITE, 1 - t / 0.45); wash(v.cx, 20, GOLD, 0.3 * (1 - t / 0.45)); }
    } },
];

// ---------------- batch 7: Invoker, Vengeful Spirit, Templar Assassin, Warlock ----------------
const SUN7 = [255, 160, 50], TORN7 = [170, 232, 255], VENG7 = [255, 84, 110], PSI7 = [255, 124, 208], WLK7 = [196, 60, 96];

ABIL.invoker = [
  { id: 'snap', label: 'Cold Snap',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = ICE; fadeV(X, ICE, 0.55 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 1.1))); },
    fx(X, t) {
      const v = X.v;
      lobTo(X, t, ICE, 5, 26);
      if (t > 0 && t < 0.5) { shards(v.cx, v.my - 4, t, 14, ICE, 1 - t / 0.5, 1301); ring(v.cx, v.my - 4, 3 + t * 40, 3 + t * 30, ICEW, ICE, 1 - t / 0.5); }
      if (t > 0 && t < 1.5) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.0, 1.5)); for (let i = 0; i < 7; i++) { const x = v.cx - 12 + i * 4, h = 5 + (i * 7 % 6); line(x, GY - 3, x, GY - 3 - h, ICEW, A); P(x, GY - 4 - h, WHITE, A); } }
    } },
  { id: 'tornado', label: 'Tornado',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = TORN7; X.v.dy -= Math.round(16 * Math.sin(Math.PI * ph(t, 0, 0.8))); X.v.dx += Math.round(2 * Math.sin(t * 30)) * ph(t, 0, 0.1) * (1 - ph(t, 0.7, 0.9)); fadeV(X, TORN7, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.8))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < 0) { const f = ph(t, -0.7, 0), x = c.cx + D * 26 + (v.cx - c.cx - D * 26) * f; for (let k = 0; k < 4; k++) ring(x, GY - 6 - k * 5, 3 + k * 1.2, 1.6, TORN7, WHITE, 0.8); }
      if (t > -0.05 && t < 1.1) { const A = ph(t, -0.05, 0.1) * (1 - ph(t, 0.8, 1.1)); for (let k = 0; k < 9; k++) ring(v.cx + Math.sin(t * 9 + k) * 2, GY - 3 - k * 5.5, 3 + k * 1.6, 1.8 + k * 0.1, k & 1 ? TORN7 : WHITE, TORN7, 0.8 * A); }
    } },
  { id: 'sunstrike', label: 'Sun Strike',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = SUN7; fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.7 && t < 0) { const f = ph(t, -0.7, 0); ring(v.cx, GY - 3, 14 - 4 * f, 3, SUN7, WHITE, 0.4 + 0.5 * f); ring(v.cx, GY - 3, 8, 2, WHITE, SUN7, 0.4 * f); for (let k = 0; k < 6; k++) P(v.cx + Math.cos(t * 9 + k) * 10, GY - 3 + Math.sin(t * 9 + k) * 2, SUN7, 0.8); }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5, w = 7 * (1 - ph(t, 0.2, 0.5)) + 2; for (let k = -Math.floor(w); k <= Math.floor(w); k++) line(v.cx + k, 0, v.cx + k, GY - 3, Math.abs(k) < w * 0.4 ? WHITE : SUN7, A); glow(v.cx, v.my - 6, 22 * A, SUN7, 0.5 * A); burst(v.cx, GY - 6, 5 + t * 60, 20, SUN7, WHITE, A, 1311); wash(v.cx, 30, SUN7, 0.4 * A); }
    } },
  { id: 'meteor', label: 'Chaos Meteor',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = FLAME; X.v.dx += -X.dir * 7 * ph(t, 0, 0.15); fadeV(X, FLAME, 0.6 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.65 && t < 0) { const f = ph(t, -0.65, -0.02), x = v.cx - 50 + 50 * f, y = -8 + (v.my - 4 + 8) * f; for (let k = 0; k < 10; k++) { const ff = Math.max(0, f - k * 0.04); glow(v.cx - 50 + 50 * ff, -8 + (v.my + 4) * ff, 8 - k * 0.6, k < 4 ? FLAME : [255, 80, 30], 0.5 - k * 0.04); } glow(x, y, 7, WHITE, 0.7); glow(x, y, 11, FLAME, 0.6); }
      if (t > 0 && t < 0.8) { const A = 1 - t / 0.8; burst(v.cx, v.my - 4, 6 + t * 80, 26, FLAME, WHITE, A, 1321); ring(v.cx, GY - 3, 4 + t * 70, 3 + t * 14, FLAME, ORG, A); wash(v.cx, 34, FLAME, 0.45 * A); }
      if (t > 0.1 && t < 1.4) { const A = ph(t, 0.1, 0.2) * (1 - ph(t, 0.9, 1.4)); for (let i = 0; i < 12; i++) { const x = v.cx - 24 + i * 4, h = 3 + Math.abs(Math.sin(t * 12 + i)) * 6; line(x, GY - 3, x, GY - 3 - h, i & 1 ? FLAME : ORG, A); } }
    } },
];

ABIL.vengefulspirit = [
  { id: 'missile', label: 'Magic Missile',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = VENG7; X.v.dx += -X.dir * 5 * ph(t, 0, 0.12); fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      flyBolt(X, t, VENG7, 26);
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 3 + t * 50, 12, VENG7, WHITE, 1 - t / 0.4, 1331);
      if (t > 0 && t < 1.5) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.0, 1.5)); for (let k = 0; k < 3; k++) { const an = t * 8 + k * 2.09; P(v.cx + Math.cos(an) * 9, v.top - 6 + Math.sin(an) * 3, STAR, A); P(v.cx + Math.cos(an) * 9 + 1, v.top - 6 + Math.sin(an) * 3, WHITE, A); } }
    } },
  { id: 'wave', label: 'Wave of Terror',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = VENG7; fadeV(X, VENG7, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < 0.35) { const f = ph(t, -0.7, 0.1), x = c.cx + D * 24 + (v.cx - c.cx - D * 24 + D * 16) * f, A = 1 - ph(t, 0.05, 0.35); for (let k = 0; k < 3; k++) ring(x - D * k * 4, v.my - 4, 3 + k, 26, k ? VENG7 : WHITE, VENG7, 0.9 * A); glow(x, v.my - 4, 14, VENG7, 0.35 * A); }
      if (t > 0 && t < 0.45) { burst(v.cx, v.my - 4, 4 + t * 60, 16, VENG7, WHITE, 1 - t / 0.45, 1341); wash(v.cx, 26, VENG7, 0.4 * (1 - t / 0.45)); }
    } },
  { id: 'aura', label: 'Vengeance Aura',
    mod(X, t) { X.c.mw = 0.28 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1)); X.c.mc = VENG7; fadeV(X, VENG7, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.55) * (1 - ph(t, -0.1, 0.2));
      if (A > 0.02) { glow(c.cx, c.my, 24, VENG7, 0.28 * A); ring(c.cx, c.my, 18 + Math.sin(t * 10) * 2, 24, VENG7, WHITE, 0.8 * A); motes(c.cx, c.my + 8, 14, 30, t, 8, VENG7, WHITE, A, 1351); }
      flyBolt(X, t, VENG7);
      if (t > 0 && t < 0.4) { burst(v.cx, v.my - 4, 4 + t * 60, 16, VENG7, WHITE, 1 - t / 0.4, 1353); ring(v.cx, v.my - 4, 4 + t * 50, 4 + t * 40, VENG7, WHITE, 1 - t / 0.4); }
    } },
  { id: 'swap', label: 'Nether Swap',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.05, 0.1)); X.c.mc = PUR; X.v.dx += X.dir * -10 * ph(t, -0.1, 0.1) * (1 - ph(t, 0.1, 0.3)); fadeV(X, PUR, 0.5 * ph(t, -0.5, -0.1) * (1 - ph(t, 0, 0.2))); fadeV(X, WHITE, 0.6 * ph(t, 0.1, 0.14) * (1 - ph(t, 0.14, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.8 && t < 0.15) { const A = ph(t, -0.8, -0.5) * (1 - ph(t, -0.05, 0.15)); ring(c.cx, c.my, 14, 22, PUR, VIO, 0.8 * A); ring(v.cx, v.my, 14, 22, PUR, VIO, 0.8 * A); for (let k = 0; k < 3; k++) zig(c.cx, c.my - 6 + k * 6, v.cx, v.my - 6 + k * 6, k ? PUR : VIO, 0.6 * A, Math.floor(t * 16) + 1361 + k); }
      if (t > 0.05 && t < 0.5) { const A = 1 - (t - 0.05) / 0.45; burst(v.cx, v.my - 4, 5 + (t - 0.05) * 70, 18, PUR, WHITE, A, 1365); burst(c.cx, c.my - 4, 5 + (t - 0.05) * 70, 18, VIO, WHITE, A, 1367); }
    } },
];

ABIL.templar_assassin = [
  { id: 'refract', label: 'Refraction',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = PSI7; fadeV(X, PSI7, 0.45 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.55) * (1 - ph(t, -0.05, 0.25));
      if (A > 0.02) { ring(c.cx, c.my, 20, 26, PSI7, WHITE, 0.9 * A); ring(c.cx, c.my, 17, 23, WHITE, PSI7, 0.4 * A); for (let k = 0; k < 6; k++) { const an = t * 4 + k * 1.047; const x = c.cx + Math.cos(an) * 20, y = c.my + Math.sin(an) * 26; P(x, y, WHITE, A); P(x + 1, y, PSI7, A); } glow(c.cx, c.my, 20, PSI7, 0.2 * A); }
      flyBolt(X, t, PSI7);
      if (t > 0 && t < 0.4) { burst(v.cx, v.my - 4, 4 + t * 60, 16, PSI7, WHITE, 1 - t / 0.4, 1371); line(v.cx - 12, v.top + 6, v.cx + 12, v.my + 4, WHITE, 1 - t / 0.4); }
    } },
  { id: 'meld', label: 'Meld',
    mod(X, t) { X.c.alpha = 1 - 0.65 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0)); X.c.desat = 0.5 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0)); fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < -0.1) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, -0.1)); for (let i = 0; i < 10; i++) { const f = (t * 1.3 + rnd(i + 1380)) % 1; P(c.cx - 8 + rnd(i + 1390) * 16, c.my + 10 - f * 36, i & 1 ? PSI7 : PW, A * (1 - f)); } }
      if (t > 0 && t < 0.4) { const A = 1 - t / 0.4; line(v.cx - 14, v.top + 4, v.cx + 14, v.my + 6, PSI7, A); line(v.cx - 14, v.top + 6, v.cx + 14, v.my + 8, WHITE, A); burst(v.cx, v.my - 4, 4 + t * 60, 18, STEEL, PSI7, A, 1381); for (let k = 0; k < 5; k++) { const an = rnd(k + 1395) * TAU; P(v.cx + Math.cos(an) * (6 + t * 40), v.my - 4 + Math.sin(an) * (6 + t * 30), WHITE, A); } }
    } },
  { id: 'psi', label: 'Psi Blades',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = PSI7; fadeV(X, PSI7, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.35 && t < 0.35) { const f = ph(t, -0.35, 0), A = 1 - ph(t, 0.1, 0.35); for (let k = -1; k <= 1; k++) { const x0 = c.cx + D * 28, x1 = x0 + (v.cx + D * 46 - x0) * f; blade(x0, v.my - 6 + k * 4, x1, v.my - 6 + k * 4, PSI7, WHITE, A); } }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; burst(v.cx, v.my - 4, 5 + t * 70, 20, PSI7, WHITE, A, 1391); glow(v.cx, v.my - 4, 18 * A, PSI7, 0.5 * A); wash(v.cx, 26, PSI7, 0.35 * A); }
    } },
  { id: 'trap', label: 'Psionic Trap',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = PSI7; X.v.dy -= Math.round(5 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5))); fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.8 && t < 0) { const f = ph(t, -0.8, -0.1); ring(v.cx, GY - 3, 8 + 6 * f, 3, PSI7, WHITE, 0.4 + 0.5 * f); for (let k = 0; k < 6; k++) { const an = k * 1.047 + t * 2; line(v.cx + Math.cos(an) * 4, GY - 3 + Math.sin(an) * 1.5, v.cx + Math.cos(an) * 12, GY - 3 + Math.sin(an) * 3, PSI7, 0.7 * f); } }
      if (t > 0 && t < 0.7) { const A = 1 - t / 0.7; for (let k = -3; k <= 3; k++) line(v.cx + k * 3, GY - 3, v.cx + k * 3 + Math.sin(t * 14 + k) * 3, GY - 3 - 28 * ph(t, 0, 0.12) * A, k & 1 ? PSI7 : WHITE, A); ring(v.cx, GY - 3, 4 + t * 50, 3 + t * 12, PSI7, WHITE, A); burst(v.cx, v.my - 4, 5 + t * 60, 18, PSI7, WHITE, A, 1401); }
    } },
];

ABIL.warlock = [
  { id: 'bonds', label: 'Fatal Bonds',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = WLK7; fadeV(X, WLK7, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.7))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < 0.4) { const f = t < 0 ? ph(t, -0.7, -0.05) : 1, A = 1 - ph(t, 0.15, 0.4), x0 = c.cx + D * 24, x1 = x0 + (v.cx - x0) * f; for (let i = 0; i < Math.abs(x1 - x0); i += 6) { const x = x0 + D * i, y = 28 + Math.sin(i * 0.5 + t * 6) * 3; ring(x, y, 2.4, 1.6, WLK7, WHITE, 0.9 * A); } }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; for (let k = 0; k < 6; k++) { const an = k * 1.047; ring(v.cx + Math.cos(an) * 10, v.my - 4 + Math.sin(an) * 12, 2.4, 1.6, WLK7, WHITE, A); } burst(v.cx, v.my - 4, 4 + t * 60, 16, WLK7, WHITE, A, 1411); }
    } },
  { id: 'word', label: 'Shadow Word',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = LGRN; fadeV(X, GRN, 0.45 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 1.0))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.55) * (1 - ph(t, -0.1, 0.2));
      if (A > 0.02) { glow(c.cx, c.my, 18, GRN, 0.25 * A); motes(c.cx, c.my + 8, 10, 28, t, 6, LGRN, WHITE, A, 1421); }
      lobTo(X, t, GRN, 4, 26);
      if (t > 0 && t < 1.4) { const A2 = ph(t, 0, 0.1) * (1 - ph(t, 0.9, 1.4)); ring(v.cx, GY - 3, 16, 3, GRN, DGRN, 0.8 * A2); for (let i = 0; i < 9; i++) { const f = (t * 1.1 + rnd(i + 1430)) % 1; P(v.cx - 10 + rnd(i + 1440) * 20, v.my + 4 - f * 40, i & 1 ? GRN : LGRN, A2 * (1 - f)); } }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 60, 14, GRN, WHITE, 1 - t / 0.4, 1445);
    } },
  { id: 'upheaval', label: 'Upheaval',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = PUR; X.v.dy -= Math.round(4 * Math.abs(Math.sin(t * 16)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.6))); fadeV(X, PUR, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.8))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.7 && t < 1.0) { const A = ph(t, -0.7, -0.3) * (1 - ph(t, 0.6, 1.0)), up = ph(t, -0.7, 0.2); for (let k = 0; k < 8; k++) ring(v.cx + Math.sin(t * 6 + k) * 2, GY - 3 - k * 5 * up, 4 + (8 - k) * 1.6, 2 + (8 - k) * 0.4, k & 1 ? PUR : VIO, [40, 14, 70], 0.8 * A); wash(v.cx, 28, [30, 10, 50], 0.4 * A); }
      if (t > 0 && t < 0.45) burst(v.cx, v.my - 4, 5 + t * 60, 16, PUR, WHITE, 1 - t / 0.45, 1451);
    } },
  { id: 'offering', label: 'Chaotic Offering',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = WLK7; X.v.dx += -X.dir * 8 * ph(t, 0, 0.14); X.v.dy -= Math.round(3 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.4))); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir, mx = (c.cx + v.cx) / 2 + D * 6;
      if (t > -0.9 && t < 0.9) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.5, 0.9)); ring(mx, GY - 3, 16, 4, WLK7, ORG, 0.9 * A); ring(mx, GY - 3, 11, 3, ORG, WHITE, 0.6 * A); for (let k = -4; k <= 4; k++) line(mx + k * 2, GY - 3, mx + k * 2 + Math.sin(t * 12 + k) * 2, GY - 3 - (14 + 12 * ph(t, -0.7, -0.2)) * A, k & 1 ? ORG : FLAME, 0.7 * A); }
      if (t > -0.4 && t < 0.35) { const f = ph(t, -0.4, 0), x = mx + (v.cx - mx) * f, A = 1 - ph(t, 0.1, 0.35); for (let k = 0; k < 4; k++) glow(x, GY - 8 - k * 7 - 3 * Math.sin(f * 3), 13 - k * 2, k ? WLK7 : DRED, 0.7 * A); glow(x, GY - 38, 5, ORG, 0.8 * A); }
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6; burst(v.cx, v.my - 4, 6 + t * 80, 24, WLK7, WHITE, A, 1461); ring(v.cx, GY - 3, 4 + t * 60, 3 + t * 12, WLK7, ORG, A); wash(v.cx, 34, WLK7, 0.45 * A); }
    } },
];

// ---------------- batch 8: Spirit Breaker, Death Prophet, Queen of Pain, Shadow Shaman ----------------
const BUL8 = [110, 150, 255], DPG8 = [150, 255, 176], QPR8 = [224, 60, 104], SSG8 = [120, 255, 160];

ABIL.spirit_breaker = [
  { id: 'charge', label: 'Charge of Darkness',
    mod(X, t) { X.c.dx += Math.round((X.v.cx - X.c.cx - X.dir * 36) * ph(t, -0.55, -0.05)); X.c.mw = 0.25 * ph(t, -0.9, -0.55) * (1 - ph(t, -0.05, 0.1)); X.c.mc = BUL8; fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); X.v.dx += -X.dir * 8 * ph(t, 0, 0.14); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.6 && t < 0) { const f = ph(t, -0.55, -0.05); for (let k = 0; k < 8; k++) line(c.cx - D * 10 - k * 4 * D, c.my - 14 + k * 4, c.cx - D * 30 - k * 4 * D, c.my - 14 + k * 4, k & 1 ? BUL8 : WHITE, 0.6 * f); ring(c.cx, GY - 3, 10, 3, DUST, BUL8, 0.5 * f); }
      if (t > 0 && t < 0.45) { const A = 1 - t / 0.45; burst(v.cx, v.my - 4, 5 + t * 70, 20, BUL8, WHITE, A, 1501); ring(v.cx, v.my - 4, 4 + t * 50, 4 + t * 40, BUL8, WHITE, A); }
    } },
  { id: 'bulldoze', label: 'Bulldoze',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1)); X.c.mc = GOLD; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.55) * (1 - ph(t, -0.05, 0.2));
      if (A > 0.02) { ring(c.cx, c.my, 18, 24, GOLD, WHITE, 0.8 * A); ring(c.cx, GY - 3, 20, 4, DUST, GOLD, 0.6 * A); for (let i = 0; i < 8; i++) P(c.cx - 14 + i * 4, GY - 4 - Math.abs(Math.sin(t * 14 + i)) * 6, DUST, A); }
      flyBolt(X, t, GOLD);
      if (t > 0 && t < 0.4) { burst(v.cx, v.my - 4, 4 + t * 60, 16, GOLD, WHITE, 1 - t / 0.4, 1511); ring(v.cx, GY - 3, 4 + t * 50, 3 + t * 10, DUST, GOLD, 1 - t / 0.4); }
    } },
  { id: 'bash', label: 'Greater Bash',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.55) * (1 - ph(t, -0.1, 0)); X.c.mc = BUL8; X.v.dx += -X.dir * 14 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5)); X.v.dy -= Math.round(5 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5))); fadeV(X, WHITE, 0.65 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const v = X.v;
      flyBolt(X, t, BUL8);
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6; for (let k = 0; k < 3; k++) { const f = ph(t, k * 0.07, 0.4 + k * 0.07); if (f > 0 && f < 1) ring(v.cx, v.my - 4, 4 + f * 56, 4 + f * 50, k ? BUL8 : WHITE, BUL8, 0.9 * (1 - f)); } line(v.cx - 18, v.top + 2, v.cx + 18, v.my + 8, WHITE, A); burst(v.cx, v.my - 4, 6 + t * 80, 24, BUL8, WHITE, A, 1521); wash(v.cx, 30, BUL8, 0.4 * A); }
      if (t > 0.05 && t < 1.2) { const A = ph(t, 0.05, 0.15) * (1 - ph(t, 0.7, 1.2)); for (let k = 0; k < 3; k++) { const an = t * 8 + k * 2.09; P(v.cx + Math.cos(an) * 9, v.top - 6 + Math.sin(an) * 3, STAR, A); } }
    } },
  { id: 'nether', label: 'Nether Strike',
    mod(X, t) { X.c.alpha = 1 - 0.8 * ph(t, -0.7, -0.5) * (1 - ph(t, -0.25, -0.1)); X.c.mw = 0.3 * ph(t, -0.7, -0.4) * (1 - ph(t, -0.15, 0)); X.c.mc = VIO; X.v.dy -= Math.round(8 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5))); fadeV(X, WHITE, 0.7 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < -0.1) { const A = ph(t, -0.7, -0.55) * (1 - ph(t, -0.3, -0.1)); ring(c.cx, c.my, 12, 18, VIO, BUL8, 0.8 * A); ring(v.cx - D * 12, v.my - 4, 14 * (1 - ph(t, -0.7, -0.15)) + 4, 18 * (1 - ph(t, -0.7, -0.15)) + 4, VIO, WHITE, 0.9 * A); }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; for (let k = -1; k <= 1; k++) line(v.cx - 16, v.top + 2 + k * 3, v.cx + 16, v.my + 8 + k * 3, k ? VIO : WHITE, A); burst(v.cx, v.my - 4, 6 + t * 80, 26, VIO, WHITE, A, 1531); wash(v.cx, 34, VIO, 0.45 * A); glow(v.cx, v.my - 4, 20 * A, WHITE, 0.4 * A); }
    } },
];

ABIL.death_prophet = [
  { id: 'swarm', label: 'Crypt Swarm',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = DPG8; fadeV(X, DPG8, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.65 && t < 0) { const f = ph(t, -0.65, -0.02); for (let k = 0; k < 14; k++) { const ff = Math.max(0, f - (k % 5) * 0.05), x = c.cx + D * 24 + (v.cx - c.cx - D * 24) * ff, y = 28 + (v.my - 8 - 28) * ff + (k - 7) * 1.6 * (1 - ff) + Math.sin(t * 20 + k) * 1.5; P(x, y, k & 1 ? DPG8 : LGRN, 0.9); P(x - D, y, DPG8, 0.5); } }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 60, 16, DPG8, WHITE, 1 - t / 0.4, 1541);
    } },
  { id: 'silence', label: 'Silence',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = PUR; fadeV(X, PUR, 0.45 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 1.0))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < 0.3) { const f = ph(t, -0.7, 0), x = c.cx + D * 24 + (v.cx - c.cx - D * 24) * f; ring(x, GY - 6, 10, 20, PUR, DPG8, 0.8 * (1 - ph(t, 0, 0.3))); glow(x, GY - 6, 12, PUR, 0.3); }
      if (t > 0 && t < 1.5) { const A = ph(t, 0, 0.1) * (1 - ph(t, 1.0, 1.5)), y = v.top - 6; ring(v.cx, y, 5, 5, PUR, WHITE, A); line(v.cx - 3, y - 3, v.cx + 3, y + 3, RED, A); line(v.cx - 3, y + 3, v.cx + 3, y - 3, RED, A); ring(v.cx, v.my - 4, 16, 22, PUR, VIO, 0.5 * A); }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 60, 14, PUR, WHITE, 1 - t / 0.4, 1551);
    } },
  { id: 'siphon', label: 'Spirit Siphon',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, 0.1, 0.4)); X.c.mc = DPG8; fadeV(X, DPG8, 0.5 * ph(t, -0.4, -0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.8 && t < 0.4) { const A = ph(t, -0.8, -0.5) * (1 - ph(t, 0.05, 0.4)), x0 = c.cx + D * 22, x1 = v.cx; line(x0, 28, x1, 28, DPG8, 0.6 * A); for (let i = 0; i < 7; i++) { const f = ((t * 1.4 + i / 7) % 1 + 1) % 1, x = x1 + (x0 - x1) * f, y = 28 + Math.sin(f * 9 + t * 8) * 3; glow(x, y, 3, DPG8, 0.6 * A); P(x, y, WHITE, A); } }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 60, 16, DPG8, WHITE, 1 - t / 0.4, 1561);
    } },
  { id: 'exorcism', label: 'Exorcism',
    mod(X, t) { X.c.mw = 0.28 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = DPG8; fadeV(X, DPG8, 0.6 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.7))); X.v.dx += Math.round(2 * Math.sin(t * 40)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.6)); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0) { const A = ph(t, -0.9, -0.6), f = ph(t, -0.4, -0.02); for (let k = 0; k < 10; k++) { const an = t * 4 + k * 0.628, r = 16 + (k % 3) * 4, x = c.cx + Math.cos(an) * r + (v.cx - c.cx) * f * (k % 3) / 2, y = c.my + Math.sin(an) * r * 0.7 + (v.my - c.my) * f * (k % 3) / 2; glow(x, y, 4, DPG8, 0.5 * A); P(x, y, WHITE, A); P(x - D, y + 1, DPG8, A * 0.6); } }
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6; burst(v.cx, v.my - 4, 6 + t * 80, 26, DPG8, WHITE, A, 1571); ring(v.cx, v.my - 4, 4 + t * 60, 4 + t * 50, DPG8, WHITE, A); wash(v.cx, 34, DPG8, 0.45 * A); }
    } },
];

ABIL.queenofpain = [
  { id: 'strike', label: 'Shadow Strike',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = QPR8; fadeV(X, QPR8, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 1.0))); },
    fx(X, t) {
      const v = X.v;
      lobTo(X, t, QPR8, 4, 26);
      if (t > 0 && t < 1.3) { const A = ph(t, 0, 0.1) * (1 - ph(t, 0.8, 1.3)); for (let i = 0; i < 8; i++) { const f = (t * 1.1 + rnd(i + 1580)) % 1; P(v.cx - 8 + rnd(i + 1590) * 16, v.my + 2 - f * 36, i & 1 ? QPR8 : PINK, A * (1 - f)); } }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 60, 14, QPR8, WHITE, 1 - t / 0.4, 1595);
    } },
  { id: 'blink', label: 'Blink',
    mod(X, t) { X.c.alpha = 1 - 0.8 * ph(t, -0.7, -0.5) * (1 - ph(t, -0.25, -0.1)); X.c.mw = 0.3 * ph(t, -0.7, -0.4) * (1 - ph(t, -0.15, 0)); X.c.mc = QPR8; fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < -0.1) { const A = ph(t, -0.7, -0.55) * (1 - ph(t, -0.3, -0.1)); ring(c.cx, c.my, 12, 18, QPR8, WHITE, 0.8 * A); line(c.cx + D * 20, c.my, v.cx - D * 10, v.my - 4, QPR8, 0.6 * A); burst(v.cx - D * 10, v.my - 4, 5 + (t + 0.7) * 20, 10, PINK, WHITE, A, 1601); }
      if (t > 0 && t < 0.35) { line(v.cx - 12, v.top + 4, v.cx + 12, v.my + 4, WHITE, 1 - t / 0.35); burst(v.cx, v.my - 4, 3 + t * 40, 10, QPR8, WHITE, 1 - t / 0.35, 1603); }
    } },
  { id: 'scream', label: 'Scream of Pain',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = QPR8; X.v.dx += Math.round(2 * Math.sin(t * 40)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5)); fadeV(X, QPR8, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.5))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.8 && t < 0.4) { for (let k = 0; k < 4; k++) { const f = ph(t, -0.8 + k * 0.1, -0.1 + k * 0.1); if (f > 0 && f < 1) ring(c.cx + D * (8 + f * 70), c.my - 4, 3 + f * 8, 8 + f * 22, k & 1 ? QPR8 : WHITE, QPR8, 0.9 * (1 - f)); } }
      if (t > 0 && t < 0.45) { burst(v.cx, v.my - 4, 5 + t * 60, 18, QPR8, WHITE, 1 - t / 0.45, 1611); wash(v.cx, 26, QPR8, 0.35 * (1 - t / 0.45)); }
    } },
  { id: 'wave', label: 'Sonic Wave',
    mod(X, t) { X.c.mw = 0.28 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = QPR8; X.v.dx += -X.dir * 10 * ph(t, 0, 0.14); X.v.dy -= Math.round(5 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5))); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.6 && t < 0.35) { const f = ph(t, -0.6, 0.05), A = 1 - ph(t, 0.05, 0.35); for (let k = 0; k < 4; k++) { const x = c.cx + D * 26 + (v.cx - c.cx - D * 26 + D * 14) * f - D * k * 5; ring(x, v.my - 6, 4 + k, 32, k ? QPR8 : WHITE, QPR8, 0.9 * A * (1 - k * 0.2)); } glow(c.cx + D * 26 + (v.cx - c.cx - D * 26) * f, v.my - 6, 20, QPR8, 0.25 * A); }
      if (t > 0 && t < 0.6) { const A = 1 - t / 0.6; burst(v.cx, v.my - 4, 6 + t * 80, 26, QPR8, WHITE, A, 1621); wash(v.cx, 36, QPR8, 0.5 * A); }
    } },
];

ABIL.shadow_shaman = [
  { id: 'shock', label: 'Ether Shock',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = SSG8; fadeV(X, SSG8, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); fadeV(X, WHITE, 0.5 * ph(t, 0, 0.03) * (1 - ph(t, 0.03, 0.2))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.25 && t < 0.3) { const A = ph(t, -0.25, -0.1) * (1 - ph(t, 0.1, 0.3)); for (let k = -1; k <= 1; k++) zig(c.cx + D * 26, 26 + k * 2, v.cx, v.my - 6 + k * 6, k ? SSG8 : WHITE, 0.9 * A, Math.floor(t * 30) + 1631 + k); }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 60, 16, SSG8, WHITE, 1 - t / 0.4, 1635);
    } },
  { id: 'hex', label: 'Hex',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = SSG8; X.v.desat = 0.6 * ph(t, 0, 0.1) * (1 - ph(t, 0.8, 1.2)); fadeV(X, SSG8, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.8))); },
    fx(X, t) {
      const v = X.v;
      flyBolt(X, t, SSG8);
      if (t > 0 && t < 1.2) { const A = ph(t, 0, 0.08) * (1 - ph(t, 0.7, 1.2)); for (let k = 0; k < 14; k++) { const an = t * 3 + k * 0.45, r = 8 + (k % 4) * 5 + t * 6; const x = v.cx + Math.cos(an) * r, y = v.my - 4 + Math.sin(an) * r * 0.8; glow(x, y, 4, k & 1 ? SSG8 : PUR, 0.35 * A); P(x, y, k & 1 ? LGRN : VIO, A); } ring(v.cx, v.my - 4, 18, 22, SSG8, PUR, 0.5 * A); }
    } },
  { id: 'shackles', label: 'Shackles',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, 0.2, 0.5)); X.c.mc = GOLD; fadeV(X, GOLD, 0.35 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.8))); X.v.dx += Math.round(Math.sin(t * 40)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.8)); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < 0.8) { const f = t < 0 ? ph(t, -0.7, -0.05) : 1, A = 1 - ph(t, 0.5, 0.8), x0 = c.cx + D * 24, x1 = x0 + (v.cx - x0) * f; line(x0, 26, x1, 26, SSG8, 0.8 * A); line(x0, 28, x1, 28, GOLD, 0.6 * A); for (let i = 0; i < Math.abs(x1 - x0); i += 6) { const x = x0 + D * i; P(x, 27, WHITE, 0.7 * A); } }
      if (t > 0 && t < 1.0) { const A = ph(t, 0, 0.08) * (1 - ph(t, 0.6, 1.0)); for (let k = 0; k < 3; k++) { const y = v.top + 10 + k * 12; ring(v.cx, y, 12, 3, GOLD, WHITE, 0.9 * A); } for (let k = -1; k <= 1; k += 2) line(v.cx + k * 12, v.top + 6, v.cx + k * 12, GY - 3, GOLD, 0.6 * A); }
      if (t > 0 && t < 0.35) burst(v.cx, v.my - 4, 4 + t * 50, 12, GOLD, WHITE, 1 - t / 0.35, 1645);
    } },
  { id: 'ward', label: 'Mass Serpent Ward',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = SSG8; X.v.dx += Math.round(2 * Math.sin(t * 36)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.7)); fadeV(X, SSG8, 0.6 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.5) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, 0.2, 0.5)); for (let k = 0; k < 3; k++) { const x = c.cx + D * (22 + k * 9) + (v.cx - c.cx - D * 36) * 0.15 * k, h = 14 * ph(t, -0.9 + k * 0.1, -0.55 + k * 0.1); line(x, GY - 3, x, GY - 3 - h, [60, 90, 60], A); glow(x, GY - 3 - h, 5, SSG8, 0.6 * A); P(x, GY - 4 - h, WHITE, A); if (t > -0.3 && t < 0.3) line(x, GY - 3 - h, v.cx, v.my - 6, SSG8, 0.8 * A); } }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; burst(v.cx, v.my - 4, 6 + t * 70, 22, SSG8, WHITE, A, 1651); wash(v.cx, 28, SSG8, 0.4 * A); }
    } },
];

// ---------------- batch 9: Tiny, Medusa, Bounty Hunter, Enigma ----------------
const ROCK9 = [176, 174, 184], MOSS9 = [108, 172, 50], MSN9 = [120, 255, 120], BHG9 = [255, 200, 70], VOID9 = [176, 96, 244];

ABIL.tiny = [
  { id: 'avalanche', label: 'Avalanche',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = ROCK9; X.v.dy -= Math.round(3 * Math.abs(Math.sin(t * 26)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.8))); fadeV(X, ROCK9, 0.4 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.3 && t < 1.0) { const A = ph(t, -0.3, -0.1) * (1 - ph(t, 0.7, 1.0)); for (let i = 0; i < 14; i++) { const f = ((t * 2.2 + rnd(i + 1700)) % 1), x = v.cx - 14 + rnd(i + 1710) * 28, y = f * (GY - 4); const col = i & 1 ? ROCK9 : DUST; P(x, y, col, A); P(x + 1, y, col, A); P(x, y + 1, col, A * 0.7); } }
      if (t > 0 && t < 0.7) { const A = 1 - t / 0.7; ring(v.cx, GY - 3, 4 + t * 50, 3 + t * 10, DUST, ROCK9, A); burst(v.cx, GY - 8, 5 + t * 60, 18, DUST, ROCK9, A, 1721); }
    } },
  { id: 'toss', label: 'Toss',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = ROCK9; X.v.dy -= Math.round(26 * Math.sin(Math.PI * ph(t, 0, 0.7))); X.v.dx += -X.dir * 14 * ph(t, 0, 0.7); fadeV(X, WHITE, 0.4 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.2))); },
    fx(X, t) {
      const v = X.v;
      if (t > 0 && t < 0.7) { for (let k = 1; k < 7; k++) { const f = Math.max(0, ph(t, 0, 0.7) - k * 0.05); P(v.cx - X.dir * 0 + (-X.dir * 14) * f * 0 + 0, v.my - 26 * Math.sin(Math.PI * f), k & 1 ? DUST : WHITE, 0.6 - k * 0.08); } }
      if (t > 0.65 && t < 1.2) { const f = (t - 0.65) / 0.55, A = 1 - f; ring(v.cx - X.dir * 14, GY - 3, 4 + f * 50, 3 + f * 10, DUST, ROCK9, A); burst(v.cx - X.dir * 14, GY - 8, 5 + f * 60, 18, DUST, ROCK9, A, 1731); wash(v.cx - X.dir * 14, 28, DUST, 0.35 * A); }
    } },
  { id: 'tree', label: 'Tree Grab',
    mod(X, t) { X.c.mw = 0.15 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = MOSS9; X.v.dx += -X.dir * 8 * ph(t, 0, 0.12); fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.6 && t < 0.15) { const f = ph(t, -0.6, 0), A = 1 - ph(t, 0.0, 0.15), an = -1.3 + f * 2.2; for (let k = 0; k < 16; k++) { const r = 8 + k * 1.8, x = c.cx + D * (24 + Math.cos(an) * r * 0.9), y = c.my - 8 + Math.sin(an) * r; P(x, y, k > 10 ? MOSS9 : BRN, A); P(x + D, y, k > 10 ? LGRN : BRN, A * 0.8); } }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; burst(v.cx, v.my - 4, 5 + t * 70, 22, MOSS9, BRN, A, 1741); for (let i = 0; i < 6; i++) P(v.cx - 10 + rnd(i + 1745) * 20 + t * 10, v.my - 12 + t * 30 * (0.5 + rnd(i + 1750)), LGRN, A); }
    } },
  { id: 'grow', label: 'Grow',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = MOSS9; X.v.dy -= Math.round(6 * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.5))); X.v.dx += -X.dir * 10 * ph(t, 0, 0.14); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.35))); },
    fx(X, t) {
      const c = X.c, v = X.v;
      if (t > -0.9 && t < 0) { const A = ph(t, -0.9, -0.5); for (let k = 0; k < 3; k++) { const f = ((t + 0.9) * 1.6 + k * 0.33) % 1; ring(c.cx, GY - 3 - f * 20, 14 + f * 8, 3, MOSS9, LGRN, 0.8 * A * (1 - f)); } glow(c.cx, c.my, 24, MOSS9, 0.25 * A); motes(c.cx, c.my + 10, 14, 34, t, 8, MOSS9, WHITE, A, 1761); }
      if (t > 0 && t < 0.7) { const A = 1 - t / 0.7; for (let k = 0; k < 3; k++) { const f = ph(t, k * 0.08, 0.5 + k * 0.08); if (f > 0 && f < 1) ring(v.cx, GY - 3, 4 + f * 60, 3 + f * 14, ROCK9, WHITE, 0.9 * (1 - f)); } burst(v.cx, GY - 8, 6 + t * 80, 24, DUST, ROCK9, A, 1765); wash(v.cx, 34, DUST, 0.4 * A); }
    } },
];

ABIL.medusa = [
  { id: 'split', label: 'Split Shot',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = MSN9; X.v.dx += -X.dir * 5 * ph(t, 0, 0.1); fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      arrowTo(X, t, [180, 240, 140], 0, -10); arrowTo(X, t, [180, 240, 140], 0, 0); arrowTo(X, t, [180, 240, 140], 0, 10);
      if (t > 0 && t < 0.4) { burst(v.cx, v.my - 4, 3 + t * 60, 16, [200, 240, 140], WHITE, 1 - t / 0.4, 1771); line(v.cx - 12, v.top + 8, v.cx + 12, v.my + 4, WHITE, 1 - t / 0.4); }
    } },
  { id: 'snake', label: 'Mystic Snake',
    mod(X, t) { X.c.mw = 0.18 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = MSN9; fadeV(X, MSN9, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.7))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.7 && t < 0) { const f = ph(t, -0.7, -0.03), x0 = c.cx + D * 26, x1 = v.cx; for (let k = 0; k < 10; k++) { const ff = Math.max(0, f - k * 0.035), x = x0 + (x1 - x0) * ff, y = 28 + (v.my - 8 - 28) * ff + Math.sin(ff * 14) * 5; glow(x, y, 4 - k * 0.25, MSN9, 0.6 - k * 0.05); P(x, y, k ? MSN9 : WHITE, 1 - k * 0.07); } }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; burst(v.cx, v.my - 4, 5 + t * 60, 20, MSN9, WHITE, A, 1781); ring(v.cx, v.my - 4, 4 + t * 50, 4 + t * 40, MSN9, WHITE, A); }
    } },
  { id: 'shield', label: 'Mana Shield',
    mod(X, t) { X.c.mw = 0.22 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.2)); X.c.mc = TEAL; fadeV(X, WHITE, 0.45 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.55) * (1 - ph(t, -0.05, 0.25));
      if (A > 0.02) { ring(c.cx, c.my, 20, 26, TEAL, LTEAL, 0.9 * A); ring(c.cx, c.my, 17, 23, LTEAL, TEAL, 0.4 * A); glow(c.cx, c.my, 20, TEAL, 0.2 * A); for (let k = 0; k < 6; k++) { const an = t * 4 + k * 1.047; P(c.cx + Math.cos(an) * 20, c.my + Math.sin(an) * 26, WHITE, A); } }
      arrowTo(X, t, [180, 240, 140]);
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 3 + t * 60, 14, [200, 240, 140], WHITE, 1 - t / 0.4, 1791);
    } },
  { id: 'gaze', label: 'Stone Gaze',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = RED; X.v.desat = 1.0 * ph(t, -0.2, 0.15) * (1 - ph(t, 1.0, 1.4)); fadeV(X, [150, 150, 160], 0.5 * ph(t, -0.2, 0.15) * (1 - ph(t, 1.0, 1.4))); fadeV(X, WHITE, 0.5 * ph(t, 0.15, 0.2) * (1 - ph(t, 0.2, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.2) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0.2)); glow(c.cx + D * 6, c.top + 8, 12, RED, 0.5 * A); line(c.cx + D * 8, c.top + 8, v.cx, v.top + 12, RED, 0.8 * A); line(c.cx + D * 8, c.top + 9, v.cx, v.top + 13, [255, 180, 120], 0.6 * A); }
      if (t > -0.2 && t < 1.4) { const A = ph(t, -0.2, 0.1) * (1 - ph(t, 1.0, 1.4)); for (let i = 0; i < 7; i++) { const x = v.cx - 10 + i * 3.4, y = v.top + 10 + (i * 11 % 30); line(x, y, x + 3, y + 6 - (i & 1) * 8, [90, 90, 100], 0.8 * A); } }
      if (t > 0.1 && t < 0.5) burst(v.cx, v.my - 4, 5 + (t - 0.1) * 60, 16, ROCK9, WHITE, 1 - (t - 0.1) / 0.4, 1801);
    } },
];

ABIL.bounty_hunter = [
  { id: 'shuriken', label: 'Shuriken Toss',
    mod(X, t) { X.c.mw = 0.12 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = STEEL; X.v.dx += -X.dir * 5 * ph(t, 0, 0.1); fadeV(X, WHITE, 0.5 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.55 && t < -0.02) { const f = ph(t, -0.55, -0.03), x = c.cx + D * 28 + (v.cx - c.cx - D * 28) * f, y = 28 + (v.my - 4 - 28) * f, an = t * 50; for (let k = 0; k < 4; k++) { const a2 = an + k * 1.571; line(x, y, x + Math.cos(a2) * 5, y + Math.sin(a2) * 5, STEEL, 1); } P(x, y, WHITE, 1); for (let k = 1; k < 6; k++) P(x - D * k * 2, y - (y - 28) * 0.1 * k, STEEL, 0.5 - k * 0.07); }
      if (t > 0 && t < 0.4) { burst(v.cx, v.my - 4, 3 + t * 50, 14, STEEL, WHITE, 1 - t / 0.4, 1811); line(v.cx - 12, v.top + 6, v.cx + 12, v.my + 4, WHITE, 1 - t / 0.4); }
    } },
  { id: 'jinada', label: 'Jinada',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = BHG9; X.v.dx += -X.dir * 9 * ph(t, 0, 0.14); fadeV(X, BHG9, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.4))); },
    fx(X, t) {
      const c = X.c, v = X.v, A = ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0.1));
      if (A > 0.02) { glow(c.cx + X.dir * 28, c.my - 4, 12 + Math.sin(t * 14) * 3, BHG9, 0.5 * A); motes(c.cx, c.my + 6, 12, 28, t, 6, BHG9, WHITE, A, 1821); }
      if (t > 0 && t < 0.5) { const A2 = 1 - t / 0.5; wash(v.cx, 36, BHG9, 0.4 * A2); for (let k = -1; k <= 1; k++) line(v.cx - 18, v.top + 2 + k * 3, v.cx + 18, v.my + 8 + k * 3, k ? BHG9 : WHITE, A2); burst(v.cx, v.my - 4, 6 + t * 80, 22, BHG9, WHITE, A2, 1825); for (let i = 0; i < 6; i++) { const f = ph(t, 0, 0.5); P(v.cx - 12 + i * 5, v.my - 8 - f * 26 * (0.5 + rnd(i + 1830)), BHG9, A2); P(v.cx - 12 + i * 5 + 1, v.my - 8 - f * 26 * (0.5 + rnd(i + 1830)), WHITE, A2); } }
    } },
  { id: 'walk', label: 'Shadow Walk',
    mod(X, t) { X.c.alpha = 1 - 0.75 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.12, -0.02)); X.c.desat = 0.6 * ph(t, -0.9, -0.6) * (1 - ph(t, -0.1, 0)); fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < -0.05) { const A = ph(t, -0.9, -0.6) * (1 - ph(t, -0.3, -0.05)); for (let i = 0; i < 12; i++) { const f = (t * 1.4 + rnd(i + 1840)) % 1; glow(c.cx - 10 + rnd(i + 1850) * 20, GY - 4 - f * 30, 5, [40, 30, 50], 0.35 * A * (1 - f)); } ring(c.cx, GY - 3, 16, 3, [60, 50, 80], VIO, 0.5 * A); }
      if (t > 0 && t < 0.4) { const A = 1 - t / 0.4; line(v.cx - 14, v.top + 4, v.cx + 14, v.my + 6, WHITE, A); line(v.cx - 14, v.top + 6, v.cx + 14, v.my + 8, RED, A); burst(v.cx, v.my - 4, 4 + t * 60, 16, STEEL, RED, A, 1841); }
    } },
  { id: 'track', label: 'Track',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = RED; fadeV(X, RED, 0.45 * ph(t, -0.5, -0.1) * (1 - ph(t, 0, 0.3))); fadeV(X, BHG9, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.5))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.75 && t < 0.1) { const f = ph(t, -0.75, -0.1), A = 1 - ph(t, 0, 0.1), r = 26 - 14 * f; ring(v.cx, v.my - 4, r, r * 1.2, RED, WHITE, 0.9 * A); line(v.cx - r - 6, v.my - 4, v.cx + r + 6, v.my - 4, RED, 0.6 * A); line(v.cx, v.my - 4 - r * 1.2 - 6, v.cx, v.my - 4 + r * 1.2 + 6, RED, 0.6 * A); }
      flyBolt(X, t, BHG9);
      if (t > 0 && t < 0.8) { const A = 1 - t / 0.8; burst(v.cx, v.my - 4, 5 + t * 60, 18, BHG9, WHITE, A, 1851); for (let i = 0; i < 8; i++) { const f = ph(t, 0, 0.8); P(v.cx - 14 + i * 4, v.my - 4 - f * 34 * (0.4 + rnd(i + 1855)), BHG9, A); P(v.cx - 14 + i * 4 + 1, v.my - 4 - f * 34 * (0.4 + rnd(i + 1855)), WHITE, A); } }
    } },
];

ABIL.enigma = [
  { id: 'malefice', label: 'Malefice',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = VOID9; fadeV(X, VOID9, 0.4 * ph(t, -0.4, -0.1) * (1 - ph(t, 0.0, 0.2))); X.v.dx += Math.round(2 * Math.sin(t * 40)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.6)); fadeV(X, WHITE, 0.55 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.75 && t < 0.3) { const f = ph(t, -0.75, 0), A = 1 - ph(t, 0.05, 0.3), y = v.top - 8; ring(v.cx, y, 7, 4, VOID9, WHITE, 0.9 * A * f); glow(v.cx, y, 9, VOID9, 0.5 * A * f); P(v.cx, y, WHITE, A * f); for (let k = 0; k < 3; k++) { const f2 = ph(t, -0.45 + k * 0.12, -0.3 + k * 0.12); if (f2 > 0 && f2 < 1) ring(v.cx, v.my - 4, 4 + f2 * 24, 4 + f2 * 30, VOID9, WHITE, 0.9 * (1 - f2)); } }
      if (t > 0 && t < 0.45) burst(v.cx, v.my - 4, 5 + t * 60, 18, VOID9, WHITE, 1 - t / 0.45, 1861);
    } },
  { id: 'demonic', label: 'Demonic Conversion',
    mod(X, t) { X.c.mw = 0.25 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = RED; fadeV(X, VOID9, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.6))); },
    fx(X, t) {
      const c = X.c, v = X.v, D = X.dir;
      if (t > -0.9 && t < 0.05) { const A = ph(t, -0.9, -0.6), f = ph(t, -0.4, -0.02); for (let k = 0; k < 4; k++) { const bx = c.cx + D * (22 + k * 8), by = GY - 12 - (k & 1) * 6; const x = bx + (v.cx - bx) * f, y = by + (v.my - 6 - by) * f; glow(x, y, 6, RED, 0.5 * A); ring(x, y, 3, 3, VOID9, WHITE, 0.9 * A); P(x, y, WHITE, A); P(x - D, y, RED, A * 0.6); } ring(c.cx + D * 30, GY - 3, 14, 3, RED, VOID9, 0.6 * (1 - f)); }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; burst(v.cx, v.my - 4, 5 + t * 70, 22, RED, VOID9, A, 1871); wash(v.cx, 26, VOID9, 0.35 * A); }
    } },
  { id: 'pulse', label: 'Midnight Pulse',
    mod(X, t) { X.c.mw = 0.2 * ph(t, -0.9, -0.5) * (1 - ph(t, -0.1, 0)); X.c.mc = VOID9; X.v.dy -= Math.round(3 * Math.abs(Math.sin(t * 20)) * ph(t, 0, 0.1) * (1 - ph(t, 0.1, 0.7))); fadeV(X, VOID9, 0.5 * ph(t, 0, 0.05) * (1 - ph(t, 0.05, 0.8))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.7 && t < 1.2) { const A = ph(t, -0.7, -0.3) * (1 - ph(t, 0.8, 1.2)); ring(v.cx, GY - 3, 26, 5, VOID9, [20, 10, 50], 0.9 * A); ring(v.cx, GY - 3, 20, 4, [20, 10, 50], VOID9, 0.6 * A); for (let i = 0; i < 12; i++) { const f = ((t * 1.3 + rnd(i + 1880)) % 1), an = rnd(i + 1890) * TAU; P(v.cx + Math.cos(an) * 20 * (1 - f * 0.6), GY - 4 - f * 18, i & 1 ? VOID9 : WHITE, A * (1 - f)); } wash(v.cx, 30, [20, 10, 50], 0.35 * A); }
      if (t > 0 && t < 0.4) burst(v.cx, v.my - 4, 4 + t * 50, 14, VOID9, WHITE, 1 - t / 0.4, 1895);
    } },
  { id: 'blackhole', label: 'Black Hole',
    mod(X, t) { X.c.mw = 0.3 * ph(t, -0.9, -0.4) * (1 - ph(t, -0.1, 0)); X.c.mc = VOID9; X.v.alpha = 1 - 0.55 * ph(t, -0.1, 0.2); X.v.dx += -X.dir * 6 * ph(t, -0.1, 0.12) * (X.dir ? 1 : 0); fadeV(X, VOID9, 0.5 * ph(t, -0.2, 0.05) * (1 - ph(t, 0.05, 0.6))); fadeV(X, WHITE, 0.6 * ph(t, 0, 0.04) * (1 - ph(t, 0.04, 0.3))); },
    fx(X, t) {
      const v = X.v;
      if (t > -0.8 && t < 0.9) { const f = ph(t, -0.8, -0.1), A = 1 - ph(t, 0.4, 0.9), r = 6 + 16 * f, cy = v.my - 6; wash(v.cx, 50, [10, 6, 30], 0.5 * A * f); glow(v.cx, cy, r + 8, VOID9, 0.4 * A); for (let k = 0; k < 4; k++) ring(v.cx, cy, r - k * 3 + 2, (r - k * 3 + 2) * 0.55, k & 1 ? VOID9 : WHITE, VOID9, 0.8 * A); ring(v.cx, cy, r * 0.7, r * 0.4, [10, 6, 30], [10, 6, 30], A); for (let i = 0; i < 18; i++) { const an = t * 7 + i * 0.35, rr = r + 4 + (i % 5) * 5 * (1 - f * 0.4); P(v.cx + Math.cos(an) * rr, cy + Math.sin(an) * rr * 0.55, i & 1 ? VOID9 : WHITE, A); } }
      if (t > 0 && t < 0.5) { const A = 1 - t / 0.5; burst(v.cx, v.my - 6, 6 + t * 80, 26, VOID9, WHITE, A, 1901); }
    } },
];
function blinkFx(cx, cy, s) {                                 // Blink Dagger flash at one end of the jump, s 0..1
  if (s <= 0 || s >= 1) return; const a = 1 - s;
  glow(cx, cy, 22, ICEW, 0.9 * a); ring(cx, cy, 4 + 26 * s, 3 + 20 * s, ICE, ICEW, a);
  for (let i = 0; i < 8; i++) { const an = i * TAU / 8 + 0.4, r = 6 + 26 * s; P(cx + Math.cos(an) * r, cy + Math.sin(an) * r * 0.8, i & 1 ? ICEW : ICE, a); }
}
const ITEMS = {
  blink: { id: 'blink', label: 'Blink Dagger' },               // used as the walker's entrance (see frame())
  eul: { id: 'eul', label: "Eul's Scepter",                     // te = seconds since cast: lift 0.4-0.8, hold, drop 1.2-1.5
    mod(X, te) {
      const v = X.v, lift = ph(te, 0.4, 0.8) * (1 - ph(te, 1.2, 1.5));
      v.dy -= Math.round(10 * lift); if (te > 0.4 && te < 1.5 && Math.floor((te - 0.4) * 8) % 2) v.flip = !v.flip;
      v.mw = Math.max(v.mw, 0.28 * ph(te, 0.2, 0.5) * (1 - ph(te, 1.4, 1.8))); v.mc = ICE;
    },
    fx(X, te) {
      const v = X.v, A = ph(te, 0.25, 0.6) * (1 - ph(te, 1.5, 1.9)), lift = ph(te, 0.4, 0.8) * (1 - ph(te, 1.2, 1.5));
      if (A < 0.02) return;
      disc(v.cx, GY - 1, Math.round(14 - 5 * lift), 2, SHAD, 0.4 * A);
      const yT = Math.max(3, v.top - 4), N = 34;
      for (let i = 0; i < N; i++) {
        const s = i / N, an = i * 0.9 + te * 16, dep = Math.sin(an), rad = 5 + 15 * s + dep * 2;
        P(v.cx + Math.cos(an) * rad, GY - 2 - s * (GY - 2 - yT), dep > 0 ? ICEW : ICE, A * (0.45 + 0.35 * dep));
      }
      for (let j = 0; j < 3; j++) { const s = 0.2 + j * 0.3; ring(v.cx, GY - 2 - s * (GY - 2 - yT), 5 + 15 * s, 3, ICE, ICEW, 0.35 * A); }
    } },
};
const HEROES = loadRoster();

// ---------- simulation ----------
let state = 'idle', tc = (+process.env.DOTA_CYC || 0) * 16, ti = 0, last = Date.now(), stateAt = 0, lastRead = 0;
function readState() {
  try { const s = fs.readFileSync(STATE_FILE, 'utf8').trim().split(/\s+/); if (s[0]) { state = s[0]; stateAt = +s[1] || 0; } } catch (e) { if (!SIM) state = 'idle'; }
  if (process.env.DOTA_STATE) state = process.env.DOTA_STATE;
}
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
let label = '';
function drawEnv(E) {
  const aR = Math.floor(W * 0.02), aD = W - 50 - Math.floor(W * 0.02);
  const xR = Math.floor(W * 0.17), xD = Math.floor(W * 0.83) - 22;
  ancientCrystal(aR, 0, E); ancientCrystal(aD, 1, E);
  const sR = towerState(E, 12), sD = towerState(E, 0);   // Radiant tower is hit by Dire creeps and vice versa
  tower(xR, 0, sR, E); tower(xD, 1, sD, E);
  const sw = Math.floor(E * 3) % 2 === 0;
  if (sD.mode === 'hit') { creep(xD - 20, 0, sw, false); creep(xD - 31, 0, !sw, false); } else { creep(xD - 20, 0, false, false); creep(xD - 31, 0, false, false); }
  if (sR.mode === 'hit') { creep(xR + 30, 1, sw, false); creep(xR + 41, 1, !sw, false); } else { creep(xR + 30, 1, false, false); creep(xR + 41, 1, false, false); }
}
// Cycle is still 16 s. Timeline (u = seconds into the cycle): walker walks in until ARR (3.6) or, on Blink cycles, walks 1 s,
// blinks out at 1.2 and in at 1.6; on Eul cycles the killer lifts the walker 3.8-5.6; killer winds up from IMP-1.5, the
// finishing ability lands at IMP (7.1), walker falls and fades by IMP+3.3, killer walks off from IMP+1 and is gone at 16.
const CYCLE = 16, IMP = 7.1, ARR = 3.6, BL0 = 1.0, EUL0 = 3.8;
const rW = {}, rK = {}, X = { c: null, v: null, dir: -1, dist: 72, hold: true };
function rec(r, h, cx, flip, frame, dy) {
  r.h = h; r.cx = cx; r.flip = flip; r.frame = frame; r.dy = dy; r.dx = 0; r.mw = 0; r.mc = WHITE; r.desat = 0; r.alpha = 1; r.vis = true; r.top = h.top; r.my = (h.top + GY) >> 1;
  return r;
}
let planK = -1; const plan = { ab: BOLT, blink: false, eul: false, text: '' };
function planFor(k) {
  if (k === planK) return; planK = k; const N = HEROES.length, kil = HEROES[(k + 1) % N];
  plan.ab = kil.kit[Math.floor(k / N) % kil.kit.length]; const m = process.env.DOTA_ITEM ? { none: 0, blink: 1, eul: 2 }[process.env.DOTA_ITEM] : Math.floor(rnd(k + 0.5) * 3); plan.blink = m === 1; plan.eul = m === 2;   // DOTA_ITEM forces one (testing)
  plan.text = '[' + (plan.blink ? ITEMS.blink.label + ' + ' : '') + (plan.eul ? ITEMS.eul.label + ' + ' : '') + plan.ab.label + ']';
}
function frame(now) {
  const dt = Math.min(0.2, (now - last) / 1000); last = now;
  if (now - lastRead > 300) { readState(); lastRead = now; }
  const T = now / 1000;
  const moving = state === 'working' || state === 'tool';
  if (moving) tc += dt; else ti += dt;

  // environment (ancients, towers under attack, creeps): drawn once per 0.1 s step of a 24 s loop, then replayed
  const ekey = Math.floor((T % 24) * 10) % 240;
  let env = envCache[ekey];
  if (!env) { buf.set(stat); drawEnv(ekey / 10); env = envCache[ekey] = buf.slice(); }
  buf.set(env);

  if (moving || state === 'permission') {
    const k = Math.floor(tc / CYCLE), u = tc % CYCLE, N = HEROES.length, wH = HEROES[k % N], kH = HEROES[(k + 1) % N]; planFor(k);
    const stopC = Math.max(4, Math.floor(W * 0.22)) + 25, killC = Math.min(W - 27, stopC + HW + 28);
    const wk = Math.floor(T * 6) % 2 ? 'walkA' : 'walkB', bob = Math.floor(T * 6) % 2, t = u - IMP, ab = plan.ab;
    const w = rec(rW, wH, stopC, false, 'idle', 0), kr = rec(rK, kH, killC, true, 'idle', 0);
    const wc = uu => lerp(-26, stopC, uu / ARR), ox = wc(BL0);
    // walker: walks in (or blinks in), takes the hit, falls, fades
    if (plan.blink) {
      if (u < BL0) { w.cx = wc(u); w.frame = wk; w.dy = bob; }
      else if (u < 1.2) { w.cx = ox; w.mw = 0.8 * (u - BL0) / 0.2; w.mc = ICEW; }
      else if (u < 1.6) w.vis = false;
      else { w.mw = 0.8 * (1 - ph(u, 1.6, 2.0)); w.mc = ICEW; }
    } else if (u < ARR) { w.cx = wc(u); w.frame = wk; w.dy = bob; }
    if (u >= IMP) {
      const d = u - IMP;
      if (d < 0.15) w.mw = 0.7; else if (d < 0.75) w.frame = 'die1';
      else if (d < 3.3) { w.frame = 'die2'; w.alpha = d < 2.3 ? 1 : 1 - (d - 2.3); } else w.vis = false;
    }
    // killer: fades in, (Eul's cast), winds up, strikes, then walks off to the right
    if (u < IMP + 1) {
      kr.alpha = cl01(u);
      kr.frame = u < IMP - 1.5 ? 'idle' : u < IMP - 0.8 ? 'atk1' : u < IMP + 0.1 ? 'atk2' : 'idle';
      if (plan.eul && u >= EUL0 && u < EUL0 + 0.7) kr.frame = u < EUL0 + 0.3 ? 'atk1' : 'atk2';
    } else { kr.flip = false; kr.cx = lerp(killC, W + HW, (u - IMP - 1) / (CYCLE - IMP - 1)); kr.frame = wk; kr.dy = bob; }
    X.c = kr; X.v = w; X.dir = -1; X.dist = killC - stopC; X.hold = true;
    const te = u - EUL0, eulOn = plan.eul && te > 0 && te < 2.2, abOn = t > -1.6 && t < 3.4;
    if (eulOn) ITEMS.eul.mod(X, te);
    if (abOn && ab.mod) ab.mod(X, t);
    drawHero(kr.h, Math.round(kr.cx + kr.dx), kr); drawHero(w.h, Math.round(w.cx + w.dx), w);
    if (plan.blink && u > 1.2 && u < 1.7) { blinkFx(ox, w.my, (u - 1.2) / 0.5); blinkFx(stopC, w.my, (u - 1.6) / 0.5); }
    if (eulOn) ITEMS.eul.fx(X, te);
    if (abOn && ab.fx) ab.fx(X, t);
    if (state === 'tool') sparks(Math.round((u < IMP ? w.cx : kr.cx) - 20), T, [255, 230, 120]);
    if (state === 'permission' && Math.floor(T * 2) % 2 === 0) bubble(Math.round(w.cx) - 4, 0);
    label = `${state === 'tool' ? 'casting' : state === 'permission' ? 'needs you' : 'working'}  ${wH.name.toLowerCase()} -> ${kH.name.toLowerCase()}  ${plan.text}`;
  } else {
    // idle skirmish: roster[0] and roster[1] stand and cast their abilities at each other (harmless)
    const xa = Math.max(4, Math.floor(W * 0.24)) + 25, xb = Math.min(W - 27, xa + HW + 26);
    const n = Math.floor(ti / 3), p = ti % 3, who = n % 2, t = p - 1.0;
    const A = rec(rW, HEROES[0], xa, false, 'idle', Math.floor(T * 1.5) % 2), B = rec(rK, HEROES[1], xb, true, 'idle', Math.floor(T * 1.5 + 1) % 2);
    const c = who ? B : A, v = who ? A : B, ab = c.h.kit[Math.floor(n / 2) % c.h.kit.length];
    c.frame = p > 0.2 && p < 0.5 ? 'atk1' : p >= 0.5 && p < 1.1 ? 'atk2' : 'idle';
    if (t >= 0 && t < 0.2) v.mw = 0.5;
    X.c = c; X.v = v; X.dir = v.cx < c.cx ? -1 : 1; X.dist = Math.abs(v.cx - c.cx); X.hold = false;
    if (ab.mod) ab.mod(X, t);
    drawHero(A.h, Math.round(A.cx + A.dx), A); drawHero(B.h, Math.round(B.cx + B.dx), B);
    if (ab.fx) ab.fx(X, t);
    label = 'idle  skirmish  [' + ab.label + ']';
  }
}

// ---------- output ----------
let prevQ = null, prevLabel = '';
function draw() {
  const R = PH / 2;
  if (!prevQ || prevQ.length !== W * R * 6) { prevQ = new Int16Array(W * R * 6).fill(-1); }
  const parts = []; let curR = -1, curX = -1, lf = '', lb = '';
  for (let r = 0; r < R; r++) {
    for (let x = 0; x < W; x++) {
      const q = (r * W + x) * 6, ti = (2 * r * W + x) * 3, bi = ((2 * r + 1) * W + x) * 3;
      const v0 = buf[ti] | 0, v1 = buf[ti + 1] | 0, v2 = buf[ti + 2] | 0, v3 = buf[bi] | 0, v4 = buf[bi + 1] | 0, v5 = buf[bi + 2] | 0;
      if (prevQ[q] === v0 && prevQ[q + 1] === v1 && prevQ[q + 2] === v2 && prevQ[q + 3] === v3 && prevQ[q + 4] === v4 && prevQ[q + 5] === v5) continue;
      prevQ[q] = v0; prevQ[q + 1] = v1; prevQ[q + 2] = v2; prevQ[q + 3] = v3; prevQ[q + 4] = v4; prevQ[q + 5] = v5;
      if (curR !== r || curX !== x) parts.push('\x1b[' + (r + 1) + ';' + (x + 1) + 'H');
      const f = v0 + ';' + v1 + ';' + v2, bk = v3 + ';' + v4 + ';' + v5;
      if (f !== lf) { parts.push('\x1b[38;2;' + f + 'm'); lf = f; }
      if (bk !== lb) { parts.push('\x1b[48;2;' + bk + 'm'); lb = bk; }
      parts.push('\u2580'); curR = r; curX = x + 1;
    }
  }
  const l = (' ' + label).padEnd(W).slice(0, W);
  if (l !== prevLabel) { parts.push('\x1b[0m\x1b[' + (R + 1) + ';1H\x1b[2m' + l + '\x1b[0m'); prevLabel = l; }
  if (parts.length) { parts.push('\x1b[0m'); process.stdout.write('\x1b[?2026h' + parts.join('') + '\x1b[?2026l'); }
}
function size() {
  const cols = process.stdout.columns || +process.env.DOTA_COLS || 120, rows = process.stdout.rows || 40;
  return { cols, rows };
}
function relayout() {
  const { cols, rows } = size();
  if (rows < MIN_ROWS) { process.stdout.write(`\x1b[2J\x1b[H make this panel taller: need ${MIN_ROWS} rows, have ${rows}`); prevQ = null; prevLabel = ''; tooSmall = true; return; }
  tooSmall = false; build(Math.max(90, Math.min(cols - 1, 240))); prevQ = null; prevLabel = ''; process.stdout.write('\x1b[2J');
}
let tooSmall = false;
if (!SIM) process.stdout.write('\x1b[?1049h\x1b[?25l\x1b[?7l\x1b[2J');
relayout();
process.stdout.on('resize', relayout);
// DOTA_DUMP=<file.html> writes the final frame (and, with DOTA_SHOTS="6.5,7,7.3", one frame per listed second) as HTML canvases
const shots = [], shotAt = (process.env.DOTA_SHOTS || '').split(',').filter(Boolean).map(Number);
function snap() { const d = []; for (let y = 0; y < PH; y++) { const r = []; for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; r.push([buf[i] | 0, buf[i + 1] | 0, buf[i + 2] | 0]); } d.push(r); } return d; }
function dump() {
  if (!process.env.DOTA_DUMP) return;
  const P = 8, all = shots.length ? shots : [snap()];
  fs.writeFileSync(process.env.DOTA_DUMP, '<!DOCTYPE html><body style="background:#111;margin:10px">' + all.map((d, i) => '<canvas id=c' + i + ' width=' + W + ' height=' + PH + ' style="display:block;margin-bottom:6px;width:' + W * P + 'px;height:' + PH * P + 'px;image-rendering:pixelated"></canvas><script>{const d=' + JSON.stringify(d) + ';const c=document.getElementById("c' + i + '").getContext("2d");d.forEach((r,y)=>r.forEach((p,x)=>{c.fillStyle="rgb("+p+")";c.fillRect(x,y,1,1)}))}</script>').join(''));
}
const cleanup = () => { dump(); if (!SIM) process.stdout.write('\x1b[?7h\x1b[?25h\x1b[?1049l'); process.exit(0); };
process.on('SIGINT', cleanup); process.on('SIGTERM', cleanup);
const t0 = Date.now(), maxSecs = +process.env.DOTA_SECS || 0;
const FIXED = +process.env.DOTA_FPS || 0;
const fpsFor = st => FIXED || (st === 'working' || st === 'tool' ? 30 : st === 'permission' ? 8 : 5);
function tick() {
  const start = Date.now();
  if (maxSecs && start - t0 > maxSecs * 1000) return cleanup();
  if (!tooSmall) { frame(start); draw(); if (shotAt.length && (start - t0) / 1000 >= shotAt[shots.length]) shots.push(snap()); }
  setTimeout(tick, Math.max(1, Math.round(1000 / fpsFor(state)) - (Date.now() - start)));
}
tick();
