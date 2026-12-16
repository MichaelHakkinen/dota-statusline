// Draws Axe and Necrophos at 48 px tall, all frames, from pose numbers. Writes sprites/<hero>/*.txt and palette.json,
// and an HTML contact sheet. Usage: node gen/heroes.js [sheet.html]
// Fan pixel art, facing right. Colours follow the in-game look: Axe red-skinned with a black beard and steel pauldron,
// Necrophos a gaunt green-grey figure in a dark hooded robe with lime trim and a scythe.
const fs = require('fs'), path = require('path');
const { Canvas, CW, CH, ik, xf, mix } = require('./rig');
const root = path.join(__dirname, '..', 'sprites');
const lerp = (a, b, t) => a + (b - a) * t;

// ======================================================= AXE =======================================================
function drawAxe(P, alloc) {
  const c = new Canvas(), cx = 19, b = P.bob || 0, ln = P.lean || 0, hy = P.hipY || 30;
  const skin = c.mat('skin', [188, 94, 66]), hair = c.mat('hair', [44, 38, 50]), steel = c.mat('steel', [152, 160, 178]), red = c.mat('red', [166, 34, 38]),
    leath = c.mat('leath', [98, 64, 44]), gold = c.mat('gold', [232, 182, 70]), wood = c.mat('wood', [126, 84, 50]), pants = c.mat('pants', [74, 46, 54]),
    chain = c.mat('chain', [122, 128, 144]), white = c.mat('white', [246, 242, 232], { flat: true }), dark = c.mat('dark', [18, 10, 12], { flat: true }),
    glow = c.mat('glow', [255, 96, 56], { flat: true });
  const sB = [cx - 9 + ln, 15 + b], sF = [cx + 8 + ln, 16 + b], hipF = [cx + 3, hy], hipB = [cx - 3, hy];
  const leg = (hip, foot, front) => {
    const kn = ik(hip[0], hip[1], foot[0], foot[1], 10.5, 10.5, -1);
    c.cap(hip[0], hip[1], kn[0], kn[1], 4.6, 3.9, pants); c.cap(kn[0], kn[1], foot[0], foot[1], 3.7, 3.1, pants);
    const t = a => [lerp(kn[0], foot[0], a), lerp(kn[1], foot[1], a)], g0 = t(0.45), g1 = t(0.92);
    c.cap(g0[0], g0[1], g1[0], g1[1], 3.1, 2.9, steel, { bias: -0.3 });
    c.ell(foot[0] + 1.8, foot[1] + 1.8, 5.2, 3.1, leath);
  };
  const arm = (s, hand, r, dir) => {
    const el = ik(s[0], s[1], hand[0], hand[1], 9.5, 9.5, dir);
    c.cap(s[0], s[1], el[0], el[1], 4.0, 3.5, skin); c.cap(el[0], el[1], hand[0], hand[1], 3.3, 2.7, skin);
    const a = [lerp(el[0], hand[0], 0.55), lerp(el[1], hand[1], 0.55)];
    c.cap(a[0], a[1], hand[0], hand[1], 3.2, 2.9, steel, { bias: -0.3 });
  };
  // back arm, back leg, back kilt
  arm(sB, P.handB, 0, +1);
  leg(hipB, P.footB, false);
  c.poly([[cx - 9, hy + 3], [cx + 3, hy + 3], [cx + 4, hy + 11], [cx - 1, hy + 12.5], [cx - 5, hy + 10.5], [cx - 10, hy + 12]], red, { tone: 1.6 });
  // weapon (behind the torso)
  const gx = P.handF[0], gy = P.handF[1], A = P.wAng || 0;
  if (!P.noWeapon) {
    const hf = xf([[0, 17], [0, -20]], gx, gy, A);
    c.cap(hf[0][0], hf[0][1], hf[1][0], hf[1][1], 1.8, 1.8, wood, { edge: false });
    const half = [[1.4, -26], [6, -27.5], [10.5, -25], [12, -19], [10, -12], [6, -9.5], [4, -14], [1.4, -15]];
    c.poly(xf(half, gx, gy, A), steel, { tone: 2.4, g: [1, -0.4] });
    c.poly(xf(half.map(([x, y]) => [-x, y]), gx, gy, A), steel, { tone: 1.8, g: [-1, -0.4] });
    const e1 = xf([[4, -25], [10.5, -22]], gx, gy, A), e2 = xf([[-4, -25], [-10.5, -22]], gx, gy, A);
    c.cap(e1[0][0], e1[0][1], e1[1][0], e1[1][1], 0.7, 0.7, glow, { edge: false, dither: false }); c.cap(e2[0][0], e2[0][1], e2[1][0], e2[1][1], 0.7, 0.7, glow, { edge: false, dither: false });
    const s0 = xf([[0, -21], [0, -14]], gx, gy, A); c.cap(s0[0][0], s0[0][1], s0[1][0], s0[1][1], 2.6, 2.6, leath);
    const wr = xf([[0, -2], [0, 4]], gx, gy, A); c.cap(wr[0][0], wr[0][1], wr[1][0], wr[1][1], 2.2, 2.2, leath, { edge: false });
  }
  // torso
  c.ell(cx + ln * 0.6, 28 + b * 0.6, 9.2, 6.8, skin);
  c.ell(cx + ln, 20 + b, 11.8, 9.8, skin);
  c.poly([[cx - 8 + ln, 11 + b], [cx - 4 + ln, 10 + b], [cx + 10 + ln, 27.5 + b], [cx + 6 + ln, 30 + b]], red, { tone: 2, g: [-0.6, -0.6] });   // harness strap
  c.ell(cx + 2 + ln, 19 + b, 2.2, 2.2, gold);
  c.poly([[cx - 9.5, hy], [cx + 10.5, hy], [cx + 10.5, hy + 3.5], [cx - 9.5, hy + 3.5]], leath, { tone: 2 });                                // belt
  c.ell(cx + 1, hy + 1.8, 3.4, 2.7, gold);
  c.ell(cx + 1, hy + 1.8, 1.1, 1.1, dark, { edge: false, dither: false });
  // front kilt
  c.poly([[cx - 9, hy + 3.5], [cx + 10.5, hy + 3.5], [cx + 11.5, hy + 12], [cx + 7, hy + 14], [cx + 2, hy + 11.5], [cx - 3, hy + 14], [cx - 9, hy + 11.5]], red, { tone: 2, g: [-0.5, -0.9] });
  c.poly([[cx - 9, hy + 9], [cx + 11.5, hy + 9], [cx + 11.5, hy + 12], [cx + 7, hy + 14], [cx + 2, hy + 11.5], [cx - 3, hy + 14], [cx - 9, hy + 11.5]], chain, { tone: 2, edge: false });
  leg(hipF, P.footF, true);
  // front arm and fist over the haft (drawn before the head so the beard stays visible)
  c.ell(sF[0], sF[1], 4.8, 4.8, skin);
  arm(sF, P.handF, 0, P.armDir || -1);
  c.ell(gx, gy, 3.3, 3.1, skin);
  c.px(gx, gy + 1, skin, 1);
  // back pauldron + neck
  const bp = [cx - 9.5 + ln, 14 + b];
  c.poly([[bp[0] - 3, bp[1] - 3], [bp[0] - 5, bp[1] - 11], [bp[0] + 1, bp[1] - 5]], steel, { tone: 2.2 });
  c.ell(bp[0], bp[1], 8, 5.8, steel, { rot: -0.25 });
  c.px(bp[0] - 3, bp[1] - 0.5, gold, 3); c.px(bp[0] + 2, bp[1] + 1, gold, 3); c.px(bp[0] - 5, bp[1] + 1.5, gold, 3);
  c.ell(cx + 4 + ln, 12 + b, 4.4, 4, skin);
  // head
  const hc = [cx + 4 + ln, 7.5 + b];
  c.poly([[cx - 4, 3 + b], [cx - 11, 1 + b], [cx - 8, 8 + b], [cx - 3, 8 + b]], hair, { tone: 1.5 });   // swept-back hair spikes
  c.poly([[cx - 3, 8 + b], [cx - 10, 11 + b], [cx - 6, 15 + b], [cx - 1, 12 + b]], hair, { tone: 1.2 });
  c.ell(hc[0] - 3, hc[1] + 0.5, 7, 8, hair);
  c.ell(hc[0], hc[1], 6.9, 7.2, skin);
  c.ell(hc[0] + 1, hc[1] - 5.8, 7.4, 3, hair);                                                         // hair on top
  c.poly([[hc[0] - 5.5, hc[1] - 1], [hc[0] - 1, hc[1] + 3], [hc[0] + 7, hc[1] + 4.5], [hc[0] + 8.5, hc[1] + 7], [hc[0] + 5, hc[1] + 12.5], [hc[0] + 0.5, hc[1] + 11.5], [hc[0] - 3, hc[1] + 8]], hair, { tone: 2, g: [-1, -0.5], gk: 1.8 });   // beard
  c.poly([[hc[0] + 1, hc[1] + 3.6], [hc[0] + 9, hc[1] + 3.4], [hc[0] + 11, hc[1] + 6.5], [hc[0] + 5, hc[1] + 5.6], [hc[0] + 1.5, hc[1] + 5.4]], hair, { tone: 2.6 });   // moustache
  c.cap(hc[0] + 0.5, hc[1] - 3.4, hc[0] + 6.5, hc[1] - 2.2, 1.1, 1, dark, { edge: false, dither: false });                                   // brow
  c.px(hc[0] + 2, hc[1] - 1, white); c.px(hc[0] + 3, hc[1] - 1, white); c.px(hc[0] + 4, hc[1] - 1, dark); c.px(hc[0] + 6, hc[1] - 1, white); c.px(hc[0] + 7, hc[1] - 1, dark);
  c.ell(hc[0] + 7, hc[1] + 0.8, 1.8, 2, skin, { bias: 0.5 });
  c.outline();
  return c.export(alloc);
}
const axeStand = { footF: [25, 42.5], footB: [14, 42.5], handB: [8, 29], handF: [35, 29], wAng: 0.1 };
const AXE = {
  idle: { ...axeStand },
  walkA: { ...axeStand, footF: [30, 41], footB: [11, 43], handB: [13, 25], bob: 0 },
  walkB: { ...axeStand, footF: [18, 43], footB: [27, 41], handB: [5, 29], bob: -1 },
  atk1: { ...axeStand, lean: -2, handF: [30, 25], wAng: -0.95, footF: [26, 43], footB: [12, 43], handB: [10, 25] },
  atk2: { ...axeStand, lean: 3, hipY: 31, handF: [34, 23], wAng: 1.55, footF: [30, 43], footB: [12, 43], handB: [14, 22] },
  die1: { ...axeStand, lean: 4, bob: 9, hipY: 39, footF: [27, 44], footB: [13, 45], handF: [36, 43], wAng: 1.5, handB: [14, 36], noWeapon: false },
};

// ===================================================== NECROPHOS =====================================================
function drawNecro(P, alloc) {
  const c = new Canvas(), cx = 18, b = P.bob || 0, ln = P.lean || 0, sq = P.squash || 0;
  const robe = c.mat('robe', [56, 78, 70]), robeD = c.mat('robeD', [34, 48, 48]), lime = c.mat('lime', [130, 208, 62]), skin = c.mat('skin', [138, 172, 160]),
    white = c.mat('white', [246, 252, 255], { flat: true }), dark = c.mat('dark', [10, 16, 14], { flat: true }), wood = c.mat('wood', [92, 68, 46]),
    steel = c.mat('steel', [200, 210, 218]), glow = c.mat('glow', [160, 244, 80], { flat: true }), bone = c.mat('bone', [222, 226, 206]);
  const top = 14 + b + sq, hem = 46;
  const sway = P.sway || 0;
  const hemPts = (xl, xr) => { const n = 7, pts = []; for (let i = 0; i <= n; i++) pts.push([lerp(xr, xl, i / n) + (i % 2 ? sway : -sway) * 0.6, hem - (i % 2 ? 0 : 2.5) + (i === 0 ? 0 : 0)]); return pts; };
  const hf = xf([[0, 21], [0, -24]], P.handF[0], P.handF[1], P.wAng || 0);
  // back arm (skeletal sleeve)
  const sB = [cx - 8 + ln, 17 + b + sq], el = ik(sB[0], sB[1], P.handB[0], P.handB[1], 9, 9, +1);
  c.cap(sB[0], sB[1], el[0], el[1], 3.6, 3.2, robeD); c.cap(el[0], el[1], P.handB[0], P.handB[1], 3.2, 2.2, robeD); c.ell(P.handB[0], P.handB[1], 2.2, 2.6, skin);
  // scythe (behind robe front)
  const gx = P.handF[0], gy = P.handF[1], A = P.wAng || 0;
  if (!P.noWeapon) {
    c.cap(hf[0][0], hf[0][1], hf[1][0], hf[1][1], 1.6, 1.6, wood, { edge: false });
    const blade = [[0.5, -24], [5, -28], [11, -28.5], [17, -25], [20.5, -19], [21, -13], [18.5, -9.5], [17.5, -14], [15, -19], [10, -22], [4, -22.5], [0.5, -20]];
    c.poly(xf(blade, gx, gy, A), steel, { tone: 2.6, g: [0.6, -1], gk: 1.6 });
    const edge = xf([[3, -23.5], [10, -24.5], [15.5, -21], [18.5, -15]], gx, gy, A);
    for (let i = 0; i < 3; i++) c.cap(edge[i][0], edge[i][1], edge[i + 1][0], edge[i + 1][1], 0.6, 0.6, glow, { edge: false, dither: false });
  }
  // robe body: tall, slightly hunched, tattered hem
  const tl = cx - 10 + ln, tr = cx + 10 + ln;
  const hp = hemPts(cx - 14, cx + 14);
  c.poly([[tl + 2, top], [tr - 1, top], [cx + 14, hem - 18], ...hp, [cx - 14, hem - 18]], robe, { tone: 2, g: [-0.8, -0.2], gk: 1.8 });
  c.poly([[cx - 2 + ln, top + 4], [cx + 8 + ln, top + 4], [cx + 11, hem - 3], [cx + 3, hem - 2.5], [cx + 1, hem - 6]], robeD, { tone: 1.6, edge: false });  // front fold shadow
  for (let i = 0; i < 4; i++) c.cap(cx - 8 + i * 5 + ln * 0.3, top + 8, cx - 11 + i * 6.2, hem - 4, 0.45, 0.45, robeD, { edge: false, dither: false });   // fold lines
  c.poly([[cx - 11, hem - 14], [cx + 12, hem - 14], [cx + 13, hem - 11], [cx - 12, hem - 11]], lime, { tone: 2, edge: false });                  // lime sash
  c.ell(cx + 1, hem - 12.5, 1.8, 1.8, glow, { edge: false, dither: false });
  // feet peeking out
  if (P.feet) for (const f of P.feet) c.ell(f[0], 46, 3.4, 1.6, robeD);
  // lime mantle
  c.ell(cx + ln, 15 + b + sq, 11.5, 4.6, lime, { rot: 0.08 });
  c.ell(cx - 7 + ln, 16 + b + sq, 4, 3, lime, { bias: -0.4 });
  // hood and face
  const hc = [cx + 4 + ln, 8.5 + b + sq * 1.2];
  c.poly([[hc[0] - 4, hc[1] - 4], [hc[0] - 9, hc[1] - 11], [hc[0] - 14, hc[1] - 7], [hc[0] - 10, hc[1] + 2]], robeD, { tone: 1.4 });   // hood tail
  c.ell(hc[0] - 1, hc[1] + 1, 9.6, 10.8, robe);
  c.poly([[hc[0] - 4, hc[1] - 9], [hc[0] + 0.5, hc[1] - 15], [hc[0] + 3, hc[1] - 9]], robe, { tone: 2.6 });                              // hood point
  c.ell(hc[0] + 3.4, hc[1] + 0.6, 6.1, 7.6, lime);                                                                                           // lime lining
  c.ell(hc[0] + 4, hc[1] + 0.8, 4.9, 6.5, skin);                                                                                              // gaunt face
  c.ell(hc[0] + 7, hc[1] + 1.5, 1.7, 2.2, skin, { bias: 0.6 });                                                                              // nose
  for (const [ex, ey] of [[2, -1.6], [3, -1.6], [2, -0.6], [3, -0.6], [5, -1.6], [6, -1.6], [5, -0.6], [6, -0.6]]) c.px(hc[0] + ex, hc[1] + ey, white);   // glowing eyes
  c.px(hc[0] + 1, hc[1] - 1.6, glow); c.px(hc[0] + 4, hc[1] - 1.1, glow); c.px(hc[0] + 7, hc[1] - 1.6, glow);
  c.cap(hc[0] + 1.5, hc[1] - 3.6, hc[0] + 7, hc[1] - 3, 0.5, 0.5, dark, { edge: false, dither: false });
  c.ell(hc[0] + 5.5, hc[1] + 5, 2.6, 1.9, dark, { edge: false, dither: false });                                                           // open mouth
  c.px(hc[0] + 4.5, hc[1] + 4, bone, 3); c.px(hc[0] + 6.5, hc[1] + 4, bone, 3); c.px(hc[0] + 5.5, hc[1] + 6, bone, 3);
  // front arm
  const sF = [cx + 7 + ln, 17 + b + sq], el2 = ik(sF[0], sF[1], gx, gy, 9, 9, P.armDir || -1);
  c.cap(sF[0], sF[1], el2[0], el2[1], 3.8, 3.4, robe); c.cap(el2[0], el2[1], gx, gy, 3.4, 2.4, robe);
  c.ell(gx, gy, 2.6, 2.8, skin); c.px(gx, gy, dark, 0);
  // drifting spores
  if (P.spores) for (const [x, y] of P.spores) c.px(x, y, glow);
  c.outline();
  return c.export(alloc);
}
const nStand = { handB: [8, 33], handF: [29, 28], wAng: 0.04, feet: [[cx0(18) - 5], [cx0(18) + 5]].map(a => [a[0], 46]) };
function cx0(v) { return v; }
const NEC = {
  idle: { ...nStand },
  walkA: { ...nStand, sway: 1, feet: [[11, 46], [24, 46]], handB: [10, 31], bob: 0 },
  walkB: { ...nStand, sway: -1, feet: [[15, 46], [27, 46]], handB: [5, 33], bob: -1 },
  atk1: { ...nStand, lean: -2, handF: [26, 24], wAng: -0.85, handB: [10, 28] },
  atk2: { ...nStand, lean: 3, handF: [31, 21], wAng: 1.45, handB: [13, 26], sway: 1 },
  die1: { ...nStand, bob: 8, squash: 3, lean: 3, handF: [34, 43], wAng: 1.5, handB: [12, 38] },
};

// ===================================================== output =====================================================
function rotCCW(grid) { const H = grid.length, W = grid[0].length, out = []; for (let r = 0; r < W; r++) { let s = ''; for (let c = 0; c < H; c++) s += grid[c][W - 1 - r]; out.push(s); } return out; }
function cropTrim(grid) {   // drop empty rows at the top and empty columns at the right; keep left origin
  let rows = grid.slice(); while (rows.length && /^\.*$/.test(rows[0])) rows.shift(); while (rows.length && /^\.*$/.test(rows[rows.length - 1])) rows.pop();
  const w = Math.max(...rows.map(r => r.replace(/\.+$/, '').length)); return rows.map(r => r.slice(0, w));
}
function build(name, draw, poses) {
  const dir = path.join(root, name); fs.mkdirSync(dir, { recursive: true });
  const frames = {}, alloc = { pal: {}, key: {}, n: 0 }, pal = alloc.pal;
  for (const [f, P] of Object.entries(poses)) { const r = draw(P, alloc); frames[f] = r.grid; }
  // lying pose: the buckled frame without its weapon, turned on its back
  const lying = draw({ ...poses.idle, noWeapon: true }, alloc);
  frames.die2 = rotCCW(lying.grid);
  for (const [f, g] of Object.entries(frames)) {
    const keep = f === 'die2' ? cropTrim(g) : (() => { const w = Math.max(...g.map(r => r.replace(/\.+$/, '').length)); return g.map(r => r.slice(0, w)); })();
    fs.writeFileSync(path.join(dir, f + '.txt'), keep.join('\n') + '\n');
  }
  fs.writeFileSync(path.join(dir, 'palette.json'), JSON.stringify(pal));
  return { frames, pal };
}
const out = { axe: build('axe', drawAxe, AXE), necrolyte: build('necrolyte', drawNecro, NEC) };
console.log('wrote', Object.keys(out).join(', '));
