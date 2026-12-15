// Dota pane (demo spike). Run in an Antigravity terminal:  node ~/.claude/dota/pane.js
// 18 rows: 16 hero rows + 1 ground row + 1 label row. Width follows the terminal.
// State comes from ~/.claude/dota/state ("<state> <epoch>"), written by hook.js.
// Demo caveat: heroes only have an idle grid; walking is bob + move, death is a rotated idle frame.
const fs = require('fs'), path = require('path'), os = require('os');
const DIR = __dirname;
const STATE_FILE = path.join(os.homedir(), '.claude', 'dota', 'state');
const FPS = +process.env.DOTA_FPS || 30;
const SIM = !!process.env.DOTA_SIM;            // headless measurement mode
const MIN_ROWS = 18;

// ---------- sprites ----------
const FRAMES = ['idle', 'walkA', 'walkB', 'atk1', 'atk2', 'die1', 'die2'];
function loadFrame(d, pal, f) {
  const p = path.join(d, f + '.txt'); if (!fs.existsSync(p)) return null;
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/); while (lines.length && !lines[lines.length - 1]) lines.pop();
  const rows = lines.map(l => { if (l.includes('|')) { const [x, y] = l.split('|'); return x.padEnd(17, '.').slice(0, 17) + y.padEnd(7, '.').slice(0, 7); } return l; });
  const gw = Math.max(24, ...rows.map(r => r.length));
  const full = rows.map(r => r.padEnd(gw, '.')); while (full.length < 32) full.unshift('.'.repeat(gw));
  const list = []; full.slice(-32).forEach((row, gy) => [...row].forEach((ch, gx) => { if (ch !== '.' && pal[ch]) list.push([gx, gy, pal[ch]]); }));
  return { list, gw };
}
function loadHero(name, bolt) {
  const d = path.join(DIR, 'sprites', name), pal = JSON.parse(fs.readFileSync(path.join(d, 'palette.json'), 'utf8'));
  const frames = {}; for (const f of FRAMES) frames[f] = loadFrame(d, pal, f) || frames.idle;
  return { name, frames, bolt };
}
const HEROES = [loadHero('brawler', [255, 150, 60]), loadHero('blightcaster', [150, 230, 70])];

// ---------- scene buffer ----------
let W = 100, PH = 34, bg = null, buf = null, stat = null, envCache = [];
function build(w) {
  W = w; bg = new Uint8Array(W * PH * 3); buf = new Uint8Array(W * PH * 3);
  for (let y = 0; y < PH; y++) for (let x = 0; x < W; x++) {
    let c;
    if (y >= 32) c = y === 32 ? [64, 120, 52] : [92, 66, 40];                      // lane: grass edge, dirt
    else {
      const t = y / 32;
      c = [Math.round(28 + 70 * t), Math.round(40 + 90 * t), Math.round(88 + 70 * t)]; // sky
      const hill = 20 + 3 * Math.sin(x / 9) + 2 * Math.sin(x / 4.3);                  // far hills
      if (y > hill) c = [34 + (y % 2) * 2, 70, 58];
      const hill2 = 25 + 2 * Math.sin(x / 6 + 2);                                     // near hills
      if (y > hill2) c = [44, 94, 60];
      if (y > 28 && ((x * 7 + y * 3) % 11 === 0)) c = [58, 112, 66];                   // grass flecks
    }
    const i = (y * W + x) * 3; bg[i] = c[0]; bg[i + 1] = c[1]; bg[i + 2] = c[2];
  }
  buf = new Uint8Array(bg);                      // static layer = sky + hills + lane + ancient bodies
  ancientBody(Math.floor(W * 0.02), 0); ancientBody(W - 25 - Math.floor(W * 0.02), 1);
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
  const body = team ? [200, 70, 64] : [76, 170, 92], dark = team ? [120, 36, 36] : [40, 100, 56], skin = [232, 200, 160], dir = team ? -1 : 1;
  const hb = swing ? 1 : 0;
  for (let yy = 0; yy < 3; yy++) for (let xx = 0; xx < 4; xx++) put(x + xx, 22 + hb + yy, hurt ? [255, 255, 255] : skin);
  for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 5; xx++) put(x + xx - 0, 25 + hb + yy, xx === 0 || xx === 4 ? dark : body);
  for (let yy = 0; yy < 3; yy++) { put(x + 1, 29 + yy, dark); put(x + 3, 29 + yy, dark); }
  const wx = dir > 0 ? x + 5 : x - 1;
  if (swing) for (let k = 0; k < 4; k++) put(wx + dir * k, 26, [214, 214, 224]);
  else for (let k = 0; k < 5; k++) put(wx, 23 + k, [214, 214, 224]);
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
function tower(x, team, st, T) {
  const pal = TPAL[team], H = TOWER.length, vis = st.hp <= 0 ? 0 : 3 + Math.round((H - 3) * st.hp);
  for (let i = 0; i < H; i++) {
    const fromBottom = H - i; if (fromBottom > vis) continue;
    for (let j = 0; j < 13; j++) {
      const ch = TOWER[i][j]; if (!ch || ch === '.') continue;
      let c = pal[ch]; if (!c) continue;
      if (ch === 'G') { const pulse = 0.5 + 0.5 * Math.sin(2 * Math.PI * T / 1.2); c = [c[0] * (0.7 + 0.3 * pulse), c[1] * (0.7 + 0.3 * pulse), c[2] * (0.7 + 0.3 * pulse)]; }
      if (st.mode === 'regen') { const f = 0.35 + 0.25 * Math.sin(2 * Math.PI * T / 0.4); c = [c[0] + (255 - c[0]) * f, c[1] + (255 - c[1]) * f, c[2] + (255 - c[2]) * f]; }
      put(x + j, 31 - H + 1 + i, c);
    }
  }
  if (st.mode === 'hit' && st.hp < 0.5) for (let k = 0; k < 4; k++) put(x + 4 + ((k * 3) % 5), 31 - Math.round(vis * (k + 1) / 5), pal.o);  // cracks
  if (st.mode === 'rubble' || (st.mode === 'regen' && st.hp < 0.2)) {
    for (let j = 0; j < 13; j++) { const h2 = 1 + ((j * 7) % 4); for (let k = 0; k < h2; k++) put(x + j, 31 - k, k === 0 ? pal.D : pal.S); }
    if (st.mode === 'rubble') for (let k = 0; k < 6; k++) put(x + 4 + (k * 5) % 7, 28 - Math.round(((T * 7 + k * 3) % 14)), [150, 150, 150], 0.7 - k * 0.08);   // smoke
  }
}
const APAL = [ { r: [150, 160, 140], l: [196, 208, 184], c: [90, 230, 120] }, { r: [64, 48, 54], l: [96, 72, 78], c: [255, 90, 60] } ];
function ancientBody(x, team) {   // big far-away structure, drawn dim (static, cached)
  const pal = team ? APAL[1] : APAL[0], rows = 26;
  for (let i = 0; i < rows; i++) {
    const half = i < 8 ? 1 + i * 0.5 : 5 + (i - 8) * 0.55, y = 31 - rows + 1 + i;
    for (let dx = -Math.ceil(half); dx <= Math.ceil(half); dx++) put(x + 12 + dx, y, (dx < 0 ? pal.l : pal.r), 0.55);
    if (i % 5 === 4) for (let dx = -Math.ceil(half); dx <= Math.ceil(half); dx++) put(x + 12 + dx, y, [20, 20, 30], 0.3);
  }
}
function ancientCrystal(x, team, T) {
  const pal = team ? APAL[1] : APAL[0], g = 0.55 + 0.35 * Math.sin(2 * Math.PI * T / 3 + team);
  for (let yy = 0; yy < 7; yy++) for (let dx = -2; dx <= 2; dx++) if (Math.abs(dx) + Math.abs(yy - 3) <= 3) put(x + 12 + dx, 2 + yy, pal.c, g);
}
function bolt(x, y, col, dir) {
  for (let k = 0; k < 6; k++) put(x - dir * k, y, col, 1 - k * 0.15);
  put(x, y - 1, col); put(x, y + 1, col); put(x + dir, y, [255, 255, 255]);
}
const Q = ['01110', '10001', '00010', '00100', '00100', '00000', '00100'];
function bubble(x, y) {
  for (let yy = 0; yy < 11; yy++) for (let xx = 0; xx < 9; xx++) put(x + xx, y + yy, (xx === 0 || xx === 8 || yy === 0 || yy === 9) ? [40, 40, 50] : [250, 250, 240]);
  put(x + 3, y + 10, [250, 250, 240]);
  for (let yy = 0; yy < 7; yy++) for (let xx = 0; xx < 5; xx++) if (Q[yy][xx] === '1') put(x + 2 + xx, y + 1 + yy + 0, [200, 40, 40]);
}
function sparks(x, t, col) {
  for (let k = 0; k < 6; k++) { const a = t * 4 + k * 1.05; put(Math.round(x + 12 + Math.cos(a) * 12), Math.round(16 + Math.sin(a) * 12), col); }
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
  const aR = Math.floor(W * 0.02), aD = W - 25 - Math.floor(W * 0.02);
  const xR = Math.floor(W * 0.17), xD = Math.floor(W * 0.83) - 13;
  ancientCrystal(aR, 0, E); ancientCrystal(aD, 1, E);
  const sR = towerState(E, 12), sD = towerState(E, 0);   // Radiant tower is hit by Dire creeps and vice versa
  tower(xR, 0, sR, E); tower(xD, 1, sD, E);
  const sw = Math.floor(E * 3) % 2 === 0;
  if (sD.mode === 'hit') { creep(xD - 12, 0, sw, false); creep(xD - 19, 0, !sw, false); } else { creep(xD - 12, 0, false, false); creep(xD - 19, 0, false, false); }
  if (sR.mode === 'hit') { creep(xR + 17, 1, sw, false); creep(xR + 24, 1, !sw, false); } else { creep(xR + 17, 1, false, false); creep(xR + 24, 1, false, false); }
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
    const stopX = Math.floor(W * 0.38), killerX = Math.min(W - 26, stopX + 44);
    const bolt0 = killerX + 2, bolt1 = stopX + 20;
    const walk = Math.floor(T * 6) % 2 ? 'walkA' : 'walkB';
    // killer: stands, winds up (4.6-5.3), strikes (5.3-6.2), then walks off to the right
    if (u < 7) drawHero(killer, killerX, { flip: true, alpha: lerp(0, 1, u / 1), frame: u < 4.6 ? 'idle' : u < 5.3 ? 'atk1' : u < 6.2 ? 'atk2' : 'idle' });
    else drawHero(killer, Math.round(killerX + (W + 24 - killerX) * ((u - 7) / 9)), { frame: walk, dy: Math.floor(T * 6) % 2 });
    // walker: walks in, takes the hit, buckles, lies down, fades
    if (u < 5) drawHero(walker, Math.round(lerp(-24, stopX, u / 5)), { frame: walk, dy: Math.floor(T * 6) % 2 });
    else if (u < 6.1) drawHero(walker, stopX, { white: (u > 5.9) ? 0.7 : 0 });
    else if (u < 6.7) drawHero(walker, stopX, { frame: 'die1' });
    else if (u < 9) drawHero(walker, stopX, { frame: 'die2', alpha: u < 8 ? 1 : lerp(1, 0, u - 8) });
    // bolt
    if (u > 5.3 && u < 6.1) bolt(Math.round(lerp(bolt0, bolt1, (u - 5.3) / 0.8)), 15, killer.bolt, -1);
    if (state === 'tool') sparks(u < 6 ? Math.round(lerp(-24, stopX, u / 5)) : killerX, T, [255, 230, 120]);
    if (state === 'permission' && Math.floor(T * 2) % 2 === 0) bubble(u < 5 ? Math.round(lerp(-24, stopX, u / 5)) + 14 : stopX + 14, 0);
    label = `${state === 'tool' ? 'casting' : state === 'permission' ? 'needs you' : 'working'}  ${walker.name} -> ${killer.name}`;
  } else {
    // idle skirmish: both heroes stand and trade harmless bolts
    const xa = Math.floor(W * 0.30), xb = Math.min(W - 26, Math.floor(W * 0.62));
    const n = Math.floor(ti / 3), p = (ti % 3), who = n % 2;
    const cast0 = who === 0 && p > 0.3 && p < 1.3, cast1 = who === 1 && p > 0.3 && p < 1.3;
    drawHero(HEROES[0], xa, { frame: cast0 ? (p < 0.7 ? 'atk1' : 'atk2') : 'idle', dy: Math.floor(T * 1.5) % 2, white: (who === 1 && p > 1.2 && p < 1.5) ? 0.5 : 0 });
    drawHero(HEROES[1], xb, { flip: true, frame: cast1 ? (p < 0.7 ? 'atk1' : 'atk2') : 'idle', dy: Math.floor(T * 1.5 + 1) % 2, white: (who === 0 && p > 1.2 && p < 1.5) ? 0.5 : 0 });
    if (p > 0.6 && p < 1.3) { const f = (p - 0.6) / 0.7; if (who === 0) bolt(Math.round(lerp(xa + 22, xb + 4, f)), 15, HEROES[0].bolt, 1); else bolt(Math.round(lerp(xb + 2, xa + 22, f)), 15, HEROES[1].bolt, -1); }
    label = 'idle  skirmish';
  }
}

// ---------- output ----------
let prevQ = null, prevLabel = '';
function draw() {
  const R = 17;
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
  if (l !== prevLabel) { parts.push('\x1b[0m\x1b[18;1H\x1b[2m' + l + '\x1b[0m'); prevLabel = l; }
  if (parts.length) { parts.push('\x1b[0m'); process.stdout.write('\x1b[?2026h' + parts.join('') + '\x1b[?2026l'); }
}
function size() {
  const cols = process.stdout.columns || +process.env.DOTA_COLS || 120, rows = process.stdout.rows || 40;
  return { cols, rows };
}
function relayout() {
  const { cols, rows } = size();
  if (rows < MIN_ROWS) { process.stdout.write(`\x1b[2J\x1b[H make this panel taller: need ${MIN_ROWS} rows, have ${rows}`); prevQ = null; prevLabel = ''; tooSmall = true; return; }
  tooSmall = false; build(Math.max(40, Math.min(cols - 1, 240))); prevQ = null; prevLabel = ''; process.stdout.write('\x1b[2J');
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
