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
function loadHero(name, bolt) {
  const d = path.join(DIR, 'sprites', name), pal = JSON.parse(fs.readFileSync(path.join(d, 'palette.json'), 'utf8'));
  const frames = {}; for (const f of FRAMES) frames[f] = loadFrame(d, pal, f) || frames.idle;
  return { name, frames, bolt };
}
const HEROES = [loadHero('axe', [255, 110, 50]), loadHero('necrolyte', [150, 230, 70])];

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
// draw a hero grid. opts: flip, lying, alpha, white (0..1 flash), dy
function drawHero(h, x, o = {}) {
  const fr = h.frames[o.frame || 'idle'], a = o.alpha === undefined ? 1 : o.alpha, dy = o.dy || 0;
  for (const [gx, gy, c] of fr.list) {
    const px = x + (o.flip ? fr.gw - 1 - gx : gx), py = gy + dy;
    let col = c;
    if (o.white) col = [c[0] + (255 - c[0]) * o.white, c[1] + (255 - c[1]) * o.white, c[2] + (255 - c[2]) * o.white];
    put(Math.round(px), Math.round(py), col, a);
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

// ---------- simulation ----------
let state = 'idle', tc = 0, ti = 0, last = Date.now(), stateAt = 0, lastRead = 0;
const CYCLE = 16;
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
    const k = Math.floor(tc / CYCLE), u = tc % CYCLE, walker = HEROES[k % 2], killer = HEROES[(k + 1) % 2];
    const stopX = Math.max(4, Math.floor(W * 0.22)), killerX = Math.min(W - HW - 2, stopX + HW + 28);
    const bolt0 = killerX + 2, bolt1 = stopX + 38;
    const walk = Math.floor(T * 6) % 2 ? 'walkA' : 'walkB';
    // killer: stands, winds up (4.6-5.3), strikes (5.3-6.2), then walks off to the right
    if (u < 7) drawHero(killer, killerX, { flip: true, alpha: lerp(0, 1, u / 1), frame: u < 4.6 ? 'idle' : u < 5.3 ? 'atk1' : u < 6.2 ? 'atk2' : 'idle' });
    else drawHero(killer, Math.round(killerX + (W + HW - killerX) * ((u - 7) / 9)), { frame: walk, dy: Math.floor(T * 6) % 2 });
    // walker: walks in, takes the hit, buckles, lies down, fades
    if (u < 5) drawHero(walker, Math.round(lerp(-HW, stopX, u / 5)), { frame: walk, dy: Math.floor(T * 6) % 2 });
    else if (u < 6.1) drawHero(walker, stopX, { white: (u > 5.9) ? 0.7 : 0 });
    else if (u < 6.7) drawHero(walker, stopX, { frame: 'die1' });
    else if (u < 9) drawHero(walker, stopX, { frame: 'die2', alpha: u < 8 ? 1 : lerp(1, 0, u - 8) });
    // bolt
    if (u > 5.3 && u < 6.1) bolt(Math.round(lerp(bolt0, bolt1, (u - 5.3) / 0.8)), 24, killer.bolt, -1);
    if (state === 'tool') sparks(u < 6 ? Math.round(lerp(-HW, stopX, u / 5)) : killerX, T, [255, 230, 120]);
    if (state === 'permission' && Math.floor(T * 2) % 2 === 0) bubble(u < 5 ? Math.round(lerp(-HW, stopX, u / 5)) + 16 : stopX + 16, 0);
    label = `${state === 'tool' ? 'casting' : state === 'permission' ? 'needs you' : 'working'}  ${walker.name} -> ${killer.name}`;
  } else {
    // idle skirmish: both heroes stand and trade harmless bolts
    const xa = Math.max(4, Math.floor(W * 0.24)), xb = Math.min(W - HW - 2, xa + HW + 26);
    const n = Math.floor(ti / 3), p = (ti % 3), who = n % 2;
    const cast0 = who === 0 && p > 0.3 && p < 1.3, cast1 = who === 1 && p > 0.3 && p < 1.3;
    drawHero(HEROES[0], xa, { frame: cast0 ? (p < 0.7 ? 'atk1' : 'atk2') : 'idle', dy: Math.floor(T * 1.5) % 2, white: (who === 1 && p > 1.2 && p < 1.5) ? 0.5 : 0 });
    drawHero(HEROES[1], xb, { flip: true, frame: cast1 ? (p < 0.7 ? 'atk1' : 'atk2') : 'idle', dy: Math.floor(T * 1.5 + 1) % 2, white: (who === 0 && p > 1.2 && p < 1.5) ? 0.5 : 0 });
    if (p > 0.6 && p < 1.3) { const f = (p - 0.6) / 0.7; if (who === 0) bolt(Math.round(lerp(xa + 40, xb + 4, f)), 24, HEROES[0].bolt, 1); else bolt(Math.round(lerp(xb + 2, xa + 40, f)), 24, HEROES[1].bolt, -1); }
    label = 'idle  skirmish';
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
function dump() {
  if (!process.env.DOTA_DUMP) return;
  const P = 8, d = []; for (let y = 0; y < PH; y++) { const r = []; for (let x = 0; x < W; x++) { const i = (y * W + x) * 3; r.push([buf[i] | 0, buf[i + 1] | 0, buf[i + 2] | 0]); } d.push(r); }
  fs.writeFileSync(process.env.DOTA_DUMP, '<!DOCTYPE html><body style="background:#111;margin:10px"><canvas id=c width=' + W + ' height=' + PH + ' style="width:' + W * P + 'px;height:' + PH * P + 'px;image-rendering:pixelated"></canvas><script>const d=' + JSON.stringify(d) + ';const c=document.getElementById("c").getContext("2d");d.forEach((r,y)=>r.forEach((p,x)=>{c.fillStyle="rgb("+p+")";c.fillRect(x,y,1,1)}))</script>');
}
const cleanup = () => { dump(); if (!SIM) process.stdout.write('\x1b[?7h\x1b[?25h\x1b[?1049l'); process.exit(0); };
process.on('SIGINT', cleanup); process.on('SIGTERM', cleanup);
const t0 = Date.now(), maxSecs = +process.env.DOTA_SECS || 0;
const FIXED = +process.env.DOTA_FPS || 0;
const fpsFor = st => FIXED || (st === 'working' || st === 'tool' ? 30 : st === 'permission' ? 8 : 5);
function tick() {
  const start = Date.now();
  if (maxSecs && start - t0 > maxSecs * 1000) return cleanup();
  if (!tooSmall) { frame(start); draw(); }
  setTimeout(tick, Math.max(1, Math.round(1000 / fpsFor(state)) - (Date.now() - start)));
}
tick();
