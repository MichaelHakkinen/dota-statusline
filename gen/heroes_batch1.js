// Batch 1 of the hero roster at 48 px: Pudge, Sven, Crystal Maiden, Juggernaut. Same renderer and frame set as gen/heroes.js.
// Hand-built fan pixel art, facing right. Writes sprites/<id>/*.txt, palette.json, and sprites/roster.json.
// Usage: node gen/heroes_batch1.js
const fs = require('fs'), path = require('path');
const { Canvas, ik, xf } = require('./rig');
const root = path.join(__dirname, '..', 'sprites');
const lerp = (a, b, t) => a + (b - a) * t;

// ---- shared pose table (same numbers as Axe, tuned by body width where needed) ----
function poses(o = {}) {
  const cx = 19, st = { footF: [cx + 6, 42.5], footB: [cx - 5, 42.5], handB: [cx - 11, 29], handF: [o.gripX || 35, 29], wAng: o.wIdle === undefined ? 0.1 : o.wIdle, ...(o.stand || {}) };
  return {
    idle: { ...st },
    walkA: { ...st, footF: [cx + 11, 41], footB: [cx - 9, 43], handB: [cx - 6, 25] },
    walkB: { ...st, footF: [cx - 3, 43], footB: [cx + 8, 41], handB: [cx - 12, 29], bob: -1 },
    atk1: { ...st, lean: -2, handF: [o.windX || 30, 25], wAng: o.windA === undefined ? -0.95 : o.windA, footF: [cx + 7, 43], footB: [cx - 7, 43], handB: [cx - 9, 25] },
    atk2: { ...st, lean: 3, hipY: 31, handF: [34, 23], wAng: o.hitA === undefined ? 1.55 : o.hitA, footF: [cx + 11, 43], footB: [cx - 7, 43], handB: [cx - 5, 22] },
    die1: { ...st, lean: 4, bob: 9, hipY: 39, footF: [27, 44], footB: [13, 45], handF: [36, 43], wAng: 1.5, handB: [14, 36] },
  };
}

// ---- generic humanoid: legs, arms and layering are shared, the hero supplies materials and the four draw hooks ----
function humanoid(P, alloc, S) {
  const c = new Canvas(), m = S.mats(c), cx = 19, b = P.bob || 0, ln = P.lean || 0, hy = P.hipY || 30;
  const X = { c, m, cx, b, ln, hy, P, sB: [cx - S.sh + ln, 15 + b + (S.drop || 0)], sF: [cx + S.sh - 1 + ln, 16 + b + (S.drop || 0)], hipF: [cx + 3, hy], hipB: [cx - 3, hy], gx: P.handF[0], gy: P.handF[1], A: P.wAng || 0 };
  X.hc = [cx + 4 + ln, 7.5 + b + (S.headDy || 0) + (S.drop || 0)];
  const leg = (hip, foot) => {
    const kn = ik(hip[0], hip[1], foot[0], foot[1], S.legL || 10.5, S.legL || 10.5, -1);
    c.cap(hip[0], hip[1], kn[0], kn[1], S.legR, S.legR - 0.7, m.leg); c.cap(kn[0], kn[1], foot[0], foot[1], S.legR - 0.9, S.legR - 1.5, m.leg);
    if (S.greave) { const t = a => [lerp(kn[0], foot[0], a), lerp(kn[1], foot[1], a)], g0 = t(0.45), g1 = t(0.92); c.cap(g0[0], g0[1], g1[0], g1[1], S.legR - 1.4, S.legR - 1.6, m[S.greave], { bias: -0.3 }); }
    c.ell(foot[0] + 1.8, foot[1] + 1.8, S.footR || 5.2, 3.1, m.boot);
  };
  const arm = (s, hand, dir) => {
    const el = ik(s[0], s[1], hand[0], hand[1], S.armL || 9.5, S.armL || 9.5, dir);
    c.cap(s[0], s[1], el[0], el[1], S.armR, S.armR - 0.5, m.sleeve || m.skin); c.cap(el[0], el[1], hand[0], hand[1], S.armR - 0.7, S.armR - 1.3, m.sleeve || m.skin);
    if (S.bracer) { const a = [lerp(el[0], hand[0], 0.55), lerp(el[1], hand[1], 0.55)]; c.cap(a[0], a[1], hand[0], hand[1], S.armR - 1, S.armR - 1.3, m[S.bracer], { bias: -0.3 }); }
    c.ell(hand[0], hand[1], S.handR || 2.8, S.handR || 2.8, m.skin);
  };
  if (S.back) S.back(X);
  arm(X.sB, P.handB, +1);
  if (S.backHand) S.backHand(X);
  leg(X.hipB, P.footB);
  if (S.backSkirt) S.backSkirt(X);
  if (!P.noWeapon && S.weapon) S.weapon(X);
  S.body(X);
  leg(X.hipF, P.footF);
  if (S.legOver) S.legOver(X);
  c.ell(X.sF[0], X.sF[1], S.armR + 0.8, S.armR + 0.8, m.sleeve || m.skin);
  arm(X.sF, P.handF, P.armDir || -1);
  if (S.frontArm) S.frontArm(X);
  S.head(X);
  if (S.front) S.front(X);
  c.outline();
  return c.export(alloc);
}

// ================================================ PUDGE ================================================
const PUDGE = {
  sh: 12, armR: 5.2, legR: 5.4, footR: 5.8, handR: 3.2, greave: null,
  mats: c => ({
    skin: c.mat('skin', [204, 174, 148]), sleeve: c.mat('sleeve', [198, 166, 142]), leg: c.mat('leg', [66, 54, 64]), boot: c.mat('boot', [70, 48, 38]),
    apron: c.mat('apron', [104, 62, 46]), blood: c.mat('blood', [150, 30, 30], { flat: true }), green: c.mat('green', [86, 160, 62]), teeth: c.mat('teeth', [236, 218, 150]),
    dark: c.mat('dark', [20, 12, 12], { flat: true }), white: c.mat('white', [246, 242, 232], { flat: true }), steel: c.mat('steel', [156, 160, 170]), rust: c.mat('rust', [128, 92, 64]),
    wood: c.mat('wood', [112, 76, 46]), belt: c.mat('belt', [88, 58, 42]), gold: c.mat('gold', [226, 180, 70]), stitch: c.mat('stitch', [96, 56, 50], { flat: true }),
  }),
  weapon(X) {   // cleaver in the front hand
    const { c, m, gx, gy, A } = X, h = xf([[0, 11], [0, -7]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.9, 1.9, m.wood, { edge: false });
    c.poly(xf([[-3, -6], [-4, -22], [10, -25], [13, -9], [5, -6]], gx, gy, A), m.steel, { tone: 2.3, g: [1, -0.6] });
    c.poly(xf([[-3, -6], [-4, -9], [13, -12], [13, -9], [5, -6]], gx, gy, A), m.rust, { tone: 2, edge: false });
    const hole = xf([[1, -17], [2, -17], [1, -16], [2, -16]], gx, gy, A); for (const q of hole) c.px(q[0], q[1], m.dark);
    const bl = xf([[8, -21], [11, -15], [6, -12]], gx, gy, A); for (const q of bl) c.px(q[0], q[1], m.blood);
    const e = xf([[10, -24], [12, -10]], gx, gy, A); c.cap(e[0][0], e[0][1], e[1][0], e[1][1], 0.7, 0.7, m.white, { edge: false, dither: false });
  },
  backHand(X) {   // chain and hook dangling from the back hand
    const { c, m, P } = X, [hx, hy] = P.handB;
    for (let k = 0; k < 5; k++) c.px(hx - 1 - k * 0.5, hy + 3 + k * 1.6, m.steel, k % 2 ? 1 : 3);
    c.poly([[hx - 4, hy + 11], [hx - 1, hy + 11], [hx + 1, hy + 15], [hx - 1, hy + 19], [hx - 6, hy + 19], [hx - 8, hy + 15], [hx - 6, hy + 14], [hx - 5, hy + 16], [hx - 3, hy + 17], [hx - 2, hy + 15]], m.steel, { tone: 2.4 });
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 14.2, 11.8, m.skin);                       // belly
    c.ell(cx + ln, 19 + b, 13.4, 9.4, m.skin);                                         // chest
    c.poly([[cx - 8, 21 + b], [cx + 10, 21 + b], [cx + 13, 38], [cx + 7, 40], [cx + 1, 38], [cx - 5, 40], [cx - 11, 37]], m.apron, { tone: 2, g: [-0.5, -0.7] });   // butcher's apron
    for (const [ax, ay] of [[-3, 29], [2, 33], [5, 27], [-6, 35]]) c.px(cx + ax, ay + b * 0.5, m.blood);
    c.cap(cx - 2, 22 + b, cx + 3, 31 + b, 0.5, 0.5, m.stitch, { edge: false, dither: false });                                          // stitches
    for (let k = 0; k < 4; k++) { const t = k / 3, sx = cx - 2 + 5 * t, sy = 22 + b + 9 * t; c.px(sx - 1, sy, m.stitch); c.px(sx + 1, sy, m.stitch); }
    c.poly([[cx - 10, hy], [cx + 12, hy], [cx + 12, hy + 3.2], [cx - 10, hy + 3.2]], m.belt, { tone: 2 });
    c.ell(cx + 1, hy + 1.6, 3, 2.4, m.gold);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 1.5;
    c.poly([[hx - 5, hy2 - 5], [hx - 7, hy2 - 11], [hx - 3, hy2 - 8], [hx - 1, hy2 - 13], [hx + 2, hy2 - 8], [hx + 5, hy2 - 11], [hx + 6, hy2 - 5]], m.green, { tone: 2.2 });   // mohawk
    c.ell(hx - 4, hy2 + 1, 2.4, 3, m.skin, { bias: -0.2 });                                                                                                                   // ear
    c.ell(hx, hy2 + 1, 7.6, 7, m.skin);                                                                                                                                       // head
    c.ell(hx + 2.5, hy2 + 6.5, 7.4, 5, m.skin);                                                                                                                               // heavy jaw
    c.cap(hx + 0.5, hy2 - 2.8, hx + 8, hy2 - 3.6, 1, 1.2, m.dark, { edge: false, dither: false });                                                                              // brow
    for (const ex of [2, 7]) { c.px(hx + ex, hy2 - 1.5, m.white); c.px(hx + ex + 1, hy2 - 1.5, m.white); c.px(hx + ex, hy2 - 0.5, m.white); c.px(hx + ex + 1, hy2 - 0.5, m.white); c.px(hx + ex + (ex === 2 ? 1 : 0), hy2 - 1, m.blood); }
    c.ell(hx + 8.5, hy2 + 1.8, 2, 2.4, m.skin, { bias: 0.5 });                                                                                                                // nose
    c.poly([[hx + 0.5, hy2 + 5], [hx + 10, hy2 + 5], [hx + 9, hy2 + 8.5], [hx + 2, hy2 + 8.5]], m.dark, { tone: 0, edge: false });                                              // mouth
    for (let k = 0; k < 5; k++) c.px(hx + 1.5 + k * 1.7, hy2 + 5, m.teeth, 3);
    c.px(hx + 3, hy2 + 8, m.teeth, 3); c.px(hx + 7, hy2 + 8, m.teeth, 3);
    for (const fx of [2.5, 8]) { c.px(hx + fx, hy2 + 7, m.teeth, 3); c.px(hx + fx, hy2 + 6, m.teeth, 3); }   // underbite fangs
    c.px(hx - 1, hy2 + 3, m.blood); c.px(hx + 5, hy2 - 4.5, m.blood); c.px(hx + 4, hy2 + 9.5, m.blood);
  },
};
const PUDGE_POSES = poses({ gripX: 36, stand: { footF: [26, 42.5], footB: [12, 42.5] } });

// ================================================ SVEN ================================================
const SVEN = {
  sh: 10, armR: 4.1, legR: 4.8, greave: 'armor', handR: 3, bracer: 'armor',
  mats: c => ({
    skin: c.mat('skin', [210, 168, 136]), sleeve: c.mat('sleeve', [48, 88, 172]), leg: c.mat('leg', [44, 78, 160]), boot: c.mat('boot', [80, 70, 62]), armor: c.mat('armor', [200, 194, 176]),
    cloth: c.mat('cloth', [44, 86, 176]), gold: c.mat('gold', [228, 182, 72]), glow: c.mat('glow', [130, 226, 255], { flat: true }), steel: c.mat('steel', [206, 214, 228]),
    leath: c.mat('leath', [92, 64, 46]), dark: c.mat('dark', [14, 18, 28], { flat: true }), white: c.mat('white', [246, 250, 255], { flat: true }),
  }),
  weapon(X) {   // great sword
    const { c, m, gx, gy, A } = X, h = xf([[0, 9], [0, -4]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.7, 1.7, m.leath, { edge: false });
    c.poly(xf([[-2.8, -5], [2.8, -5], [3, -24], [0, -29], [-3, -24]], gx, gy, A), m.steel, { tone: 2.4, g: [1, -0.3] });
    const f = xf([[0, -7], [0, -24]], gx, gy, A); c.cap(f[0][0], f[0][1], f[1][0], f[1][1], 0.6, 0.6, m.white, { edge: false, dither: false });
    const g = xf([[-6, -5], [6, -5]], gx, gy, A); c.cap(g[0][0], g[0][1], g[1][0], g[1][1], 1.5, 1.5, m.gold);
    const p = xf([[0, 9]], gx, gy, A); c.ell(p[0][0], p[0][1], 2.2, 2.2, m.gold);
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.poly([[cx - 5, hy], [cx + 8, hy], [cx + 9, 44], [cx + 1, 45], [cx - 6, 43]], m.cloth, { tone: 2, g: [-0.5, -0.6] });          // tabard hangs behind the belt
    c.ell(cx + ln * 0.6, 28 + b * 0.6, 9.4, 6.6, m.armor);
    c.ell(cx + ln, 20 + b, 12, 9.8, m.armor);
    c.poly([[cx - 4 + ln, 14 + b], [cx + 6 + ln, 14 + b], [cx + 5 + ln, 27 + b], [cx - 3 + ln, 27 + b]], m.cloth, { tone: 2.2, edge: false });   // blue chest panel
    c.cap(cx + 1 + ln, 15 + b, cx + 1 + ln, 27 + b, 0.6, 0.6, m.gold, { edge: false, dither: false });
    c.poly([[cx - 10, hy], [cx + 11, hy], [cx + 11, hy + 3.4], [cx - 10, hy + 3.4]], m.leath, { tone: 2 });
    c.ell(cx + 1, hy + 1.7, 3.2, 2.5, m.gold);
    c.poly([[cx - 8, hy + 3.4], [cx + 10, hy + 3.4], [cx + 11, hy + 12], [cx + 1, hy + 13.5], [cx - 9, hy + 12]], m.armor, { tone: 2, edge: false });   // tassets
    const bp = [cx - 9.5 + ln, 14 + b];
    c.ell(bp[0], bp[1], 8, 6, m.armor, { rot: -0.2 }); c.px(bp[0] - 3, bp[1], m.gold, 3); c.px(bp[0] + 2, bp[1] + 1, m.gold, 3);
  },
  frontArm(X) { const { c, m, sF } = X; c.ell(sF[0] + 1, sF[1] - 0.5, 6.2, 5.6, m.armor, { rot: 0.2 }); c.px(sF[0] + 1, sF[1], m.gold, 3); },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.ell(hx + 4, hy2 + 8, 4, 3.6, m.armor);                                                                           // neck guard
    c.ell(hx, hy2, 7.4, 8, m.armor);                                                                                   // helm
    c.poly([[hx - 3, hy2 - 7], [hx + 3, hy2 - 8], [hx + 4, hy2 - 3], [hx - 2, hy2 - 3]], m.armor, { tone: 3, edge: false });   // crest
    c.poly([[hx + 4, hy2 - 3.5], [hx + 15, hy2 - 6.5], [hx + 6, hy2 + 1]], m.armor, { tone: 2.6, g: [0, -1] });          // long horn
    c.cap(hx + 6, hy2 - 3.2, hx + 13, hy2 - 6, 0.5, 0.5, m.glow, { edge: false, dither: false });
    c.poly([[hx - 1, hy2 - 1], [hx + 8, hy2 - 1.5], [hx + 8, hy2 + 4], [hx + 2, hy2 + 5]], m.dark, { tone: 0, edge: false });   // visor slot
    c.px(hx + 3, hy2 + 0.5, m.glow); c.px(hx + 4, hy2 + 0.5, m.glow); c.px(hx + 6, hy2 + 0.5, m.glow); c.px(hx + 7, hy2 + 0.5, m.glow);
    c.cap(hx - 4, hy2 + 3, hx - 4, hy2 + 7, 0.5, 0.5, m.dark, { edge: false, dither: false });
  },
};
const SVEN_POSES = poses({ gripX: 37, wIdle: 0.14 });

// ================================================ CRYSTAL MAIDEN ================================================
const CM = {
  sh: 7, armR: 3.2, legR: 3.4, footR: 4.2, handR: 2.4, bracer: null,
  mats: c => ({
    skin: c.mat('skin', [244, 214, 196]), sleeve: c.mat('sleeve', [66, 118, 200]), leg: c.mat('leg', [110, 150, 210]), boot: c.mat('boot', [226, 238, 250]), cloak: c.mat('cloak', [70, 120, 200]),
    cloakD: c.mat('cloakD', [44, 78, 150]), fur: c.mat('fur', [238, 246, 252]), hair: c.mat('hair', [226, 184, 92]), gem: c.mat('gem', [120, 230, 255], { flat: true }),
    eye: c.mat('eye', [70, 140, 220], { flat: true }), lip: c.mat('lip', [196, 90, 100], { flat: true }), wood: c.mat('wood', [210, 220, 232]), ice: c.mat('ice', [150, 226, 255]),
    white: c.mat('white', [250, 252, 255], { flat: true }), dark: c.mat('dark', [20, 28, 50], { flat: true }),
  }),
  weapon(X) {   // staff with an ice crystal
    const { c, m, gx, gy, A } = X, h = xf([[0, 17], [0, -20]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.3, 1.3, m.wood, { edge: false });
    c.poly(xf([[0, -29], [3.6, -24.5], [0, -19.5], [-3.6, -24.5]], gx, gy, A), m.ice, { tone: 2.8, g: [1, -0.6] });
    const g = xf([[0, -25]], gx, gy, A); c.px(g[0][0], g[0][1], m.white);
    for (const [sx, sy] of [[-6, -27], [6, -22], [-5, -20]]) { const q = xf([[sx, sy]], gx, gy, A); c.px(q[0][0], q[0][1], m.gem); }
  },
  backSkirt(X) {   // flowing cloak behind the legs
    const { c, m, cx, hy } = X;
    c.poly([[cx - 6, hy], [cx + 3, hy], [cx + 2, 44], [cx - 4, 46], [cx - 10, 44], [cx - 14, 45], [cx - 11, hy + 8]], m.cloakD, { tone: 1.6, edge: false });
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.6, 6, m.cloak);
    c.ell(cx + ln, 20 + b, 8, 8.6, m.cloak);
    c.poly([[cx - 6, hy + 1], [cx + 8, hy + 1], [cx + 14, 44], [cx + 6, 46.5], [cx, 44.5], [cx - 6, 46.5], [cx - 11, 44]], m.cloak, { tone: 2, g: [-0.6, -0.4] });   // flared hem
    c.poly([[cx - 6, hy + 1], [cx + 8, hy + 1], [cx + 8, hy + 3], [cx - 6, hy + 3]], m.fur, { tone: 2.4, edge: false });
    c.poly([[cx + 6, 22 + b], [cx + 9, 22 + b], [cx + 15, 44], [cx + 11, 45]], m.fur, { tone: 2.6, edge: false });                     // fur front trim
    c.poly([[cx - 6, hy + 1.5], [cx + 10, hy + 1.5], [cx + 14.5, 44], [cx + 12, 45.5], [cx - 11, 44]], m.fur, { tone: 2.6, edge: false });
    c.ell(cx + 2 + ln, 14 + b, 9.4, 4.4, m.fur, { bias: 0.4 });                                                                         // fur collar
    c.ell(cx - 6 + ln, 15 + b, 4, 3.4, m.fur);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.ell(hx - 3.5, hy2 + 5, 7.4, 10.5, m.hair);                                                    // long hair
    c.ell(hx - 1, hy2 - 0.5, 9.8, 10, m.fur);                                                        // white fur trim around the hood
    c.ell(hx - 1, hy2 - 0.5, 8.6, 8.8, m.cloak);                                                     // hood
    c.ell(hx + 1.5, hy2 + 0.5, 6.1, 6.9, m.skin);                                                    // face
    c.ell(hx + 0.5, hy2 - 3.4, 6.4, 3.4, m.hair);                                                    // fringe
    c.poly([[hx - 3, hy2 - 7], [hx + 2, hy2 - 9.5], [hx + 6, hy2 - 6], [hx + 7.5, hy2 - 2], [hx + 5, hy2 - 3], [hx - 1, hy2 - 4]], m.hair, { tone: 2.6, edge: false });
    c.poly([[hx - 6, hy2 - 6], [hx - 1, hy2 - 9.6], [hx + 5, hy2 - 9], [hx + 8.5, hy2 - 4]], m.cloak, { tone: 2.4, edge: false });   // hood rim over the hair
    c.px(hx + 3, hy2 - 7, m.gem); c.px(hx + 2, hy2 - 6, m.gem); c.px(hx + 3, hy2 - 6, m.white); c.px(hx + 4, hy2 - 6, m.gem); c.px(hx + 3, hy2 - 5, m.gem);   // forehead gem
    c.poly([[hx + 6, hy2 - 1], [hx + 8.5, hy2 + 1], [hx + 9.5, hy2 + 10], [hx + 7, hy2 + 11], [hx + 6.2, hy2 + 5]], m.hair, { tone: 2.4 });   // front lock of hair
    c.px(hx + 3, hy2 - 0.5, m.eye); c.px(hx + 6, hy2 - 0.5, m.eye); c.px(hx + 4.5, hy2 + 3.8, m.lip); c.px(hx + 5.5, hy2 + 3.8, m.lip);
    c.px(hx + 7, hy2 + 1.5, m.skin, 1);
  },
};
const CM_POSES = poses({ gripX: 31, stand: { footF: [24, 43], footB: [15, 43], handB: [11, 30] }, windX: 28 });

// ================================================ JUGGERNAUT ================================================
const JUG = {
  sh: 10, armR: 4.2, legR: 4.4, handR: 2.9, bracer: 'wrap',
  mats: c => ({
    skin: c.mat('skin', [190, 120, 86]), sleeve: c.mat('sleeve', [190, 120, 86]), leg: c.mat('leg', [118, 76, 44]), boot: c.mat('boot', [90, 60, 40]), wrap: c.mat('wrap', [222, 168, 70]),
    hair: c.mat('hair', [222, 100, 32]), bone: c.mat('bone', [176, 150, 112]), red: c.mat('red', [196, 40, 36]), steel: c.mat('steel', [214, 220, 232]), gold: c.mat('gold', [230, 186, 72]),
    dark: c.mat('dark', [22, 14, 12], { flat: true }), glow: c.mat('glow', [255, 70, 50], { flat: true }), white: c.mat('white', [252, 250, 244], { flat: true }), leath: c.mat('leath', [96, 62, 44]),
  }),
  weapon(X) {   // katana
    const { c, m, gx, gy, A } = X, h = xf([[0, 8], [0, -3]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.5, 1.5, m.red, { edge: false });
    c.poly(xf([[-1.1, -4], [1.6, -4], [1.6, -26], [0, -30], [-1.1, -26]], gx, gy, A), m.steel, { tone: 2.6, g: [1, -0.3] });
    const g = xf([[-3.2, -4], [3.6, -4]], gx, gy, A); c.cap(g[0][0], g[0][1], g[1][0], g[1][1], 1.1, 1.1, m.gold);
  },
  back(X) {   // mane of fringe behind the shoulders
    const { c, m, cx, b } = X;
    c.poly([[cx - 8, 10 + b], [cx - 16, 14 + b], [cx - 13, 22 + b], [cx - 7, 24 + b]], m.hair, { tone: 1.6 });
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, 28 + b * 0.6, 8.8, 6.8, m.skin);
    c.ell(cx + ln, 20 + b, 11.6, 9.6, m.skin);
    c.cap(cx + 1 + ln, 18 + b, cx + 1 + ln, 26 + b, 0.5, 0.5, m.dark, { edge: false, dither: false });
    c.poly([[cx - 9 + ln, 11 + b], [cx - 5 + ln, 10 + b], [cx + 10 + ln, 27 + b], [cx + 6 + ln, 29.5 + b]], m.red, { tone: 2, g: [-0.6, -0.6] });
    c.poly([[cx - 10, hy], [cx + 11, hy], [cx + 11, hy + 4], [cx - 10, hy + 4]], m.wrap, { tone: 2 });
    for (let k = 0; k < 5; k++) c.poly([[cx - 10 + k * 4.2, hy + 4], [cx - 6.8 + k * 4.2, hy + 4], [cx - 7.6 + k * 4.2, hy + 13 - (k % 2) * 2], [cx - 9.6 + k * 4.2, hy + 13 - (k % 2) * 2]], m.wrap, { tone: 1.9 + (k % 2) * 0.5, edge: false });   // fringe strips
    const bp = [cx - 9.5 + ln, 14 + b]; c.ell(bp[0], bp[1], 6, 4.6, m.wrap, { rot: -0.2 });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 4, hy2 - 5], [hx - 8, hy2 - 12], [hx - 2, hy2 - 8], [hx + 0, hy2 - 13], [hx + 3, hy2 - 8], [hx + 6, hy2 - 11], [hx + 6, hy2 - 4]], m.hair, { tone: 2.2 });   // topknot spikes
    c.ell(hx - 4, hy2 + 3, 6.6, 8.6, m.hair);                                                       // hair behind the mask
    c.ell(hx + 0.5, hy2, 6.6, 7.6, m.bone);                                                         // mask
    c.poly([[hx + 1, hy2 - 4], [hx + 6.5, hy2 + 1.5], [hx + 4.5, hy2 + 8], [hx + 1, hy2 + 9.5]], m.bone, { tone: 3, g: [-1, -0.4] });   // long nose guard
    c.px(hx - 3, hy2 - 6, m.gold, 3); c.px(hx + 4, hy2 - 6, m.gold, 3); c.px(hx - 4, hy2 + 2, m.gold, 3);   // rivets
    c.cap(hx - 3, hy2 - 3.5, hx + 5, hy2 - 2.5, 1, 1, m.dark, { edge: false, dither: false });
    c.px(hx + 1, hy2 - 1.2, m.glow); c.px(hx + 2, hy2 - 1.2, m.glow); c.px(hx + 4, hy2 - 1.2, m.glow); c.px(hx + 5, hy2 - 1.2, m.glow);
    c.cap(hx - 1, hy2 + 5.5, hx + 4, hy2 + 5.5, 0.6, 0.6, m.dark, { edge: false, dither: false });
    for (const dx of [0, 1.8, 3.6]) c.cap(hx - 0.5 + dx, hy2 + 4, hx - 0.5 + dx, hy2 + 7, 0.3, 0.3, m.dark, { edge: false, dither: false });   // grille teeth
    c.ell(hx + 1.5, hy2 - 5.5, 6.4, 2.4, m.hair, { bias: 0.2 });                                   // fringe over the brow
  },
};
const JUG_POSES = poses({ gripX: 33, wIdle: 0.06, hitA: 1.45 });


// ================================================ LINA ================================================
const LINA = {
  sh: 7, armR: 3.1, legR: 3.6, footR: 4.4, handR: 2.4, bracer: 'gold',
  mats: c => ({
    skin: c.mat('skin', [246, 214, 190]), sleeve: c.mat('sleeve', [246, 214, 190]), leg: c.mat('leg', [128, 28, 34]), boot: c.mat('boot', [70, 26, 30]), red: c.mat('red', [200, 40, 40]),
    redD: c.mat('redD', [120, 22, 28]), gold: c.mat('gold', [236, 188, 76]), hair: c.mat('hair', [240, 112, 36]), hairL: c.mat('hairL', [255, 186, 80]), flame: c.mat('flame', [255, 150, 40], { flat: true }),
    core: c.mat('core', [255, 236, 150], { flat: true }), white: c.mat('white', [255, 250, 240], { flat: true }), eye: c.mat('eye', [70, 120, 200], { flat: true }), lip: c.mat('lip', [196, 70, 80], { flat: true }),
    dark: c.mat('dark', [30, 14, 16], { flat: true }),
  }),
  weapon(X) {   // a ball of fire in the front hand
    const { c, m, gx, gy, A } = X, o = xf([[0, -7]], gx, gy, A)[0];
    c.ell(o[0], o[1], 5.2, 5.6, m.flame, { edge: false, dither: false });
    c.poly(xf([[-4, -7], [-2, -15], [0, -10], [2, -17], [4, -9], [5, -7]], gx, gy, A), m.flame, { tone: 0, edge: false });
    c.ell(o[0], o[1] + 0.5, 3, 3.3, m.core, { edge: false, dither: false });
  },
  back(X) {   // long flowing hair behind the shoulders
    const { c, m, cx, b, ln } = X;
    c.poly([[cx - 2 + ln, 8 + b], [cx - 12 + ln, 12 + b], [cx - 18 + ln, 24 + b], [cx - 15 + ln, 36 + b], [cx - 9 + ln, 31 + b], [cx - 8 + ln, 38 + b], [cx - 3 + ln, 28 + b]], m.hair, { tone: 2, g: [-1, -0.2], gk: 1.8 });
    c.poly([[cx - 6 + ln, 14 + b], [cx - 13 + ln, 22 + b], [cx - 12 + ln, 30 + b], [cx - 7 + ln, 22 + b]], m.hairL, { tone: 2.8, edge: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, hy], [cx + 3, hy], [cx + 2, hy + 9], [cx - 5, hy + 10], [cx - 9, hy + 6]], m.redD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.4, 5.8, m.red);
    c.ell(cx + ln, 20 + b, 7.8, 8.2, m.red);
    c.ell(cx + 1.5 + ln, 13.5 + b, 5, 3.6, m.redD);                                                  // high collar
    c.poly([[cx - 5 + ln, 17 + b], [cx + 6 + ln, 17 + b], [cx + 4 + ln, 19.5 + b], [cx - 3 + ln, 19.5 + b]], m.gold, { tone: 2.4, edge: false });
    c.poly([[cx - 7, hy], [cx + 8, hy], [cx + 8, hy + 2.6], [cx - 7, hy + 2.6]], m.gold, { tone: 2.2 });
    c.poly([[cx - 7, hy + 2.6], [cx + 9, hy + 2.6], [cx + 12, hy + 10], [cx + 3, hy + 12], [cx - 4, hy + 10.5], [cx - 9, hy + 9]], m.red, { tone: 2, g: [-0.6, -0.8] });   // short skirt
    c.poly([[cx - 9, hy + 8], [cx + 12, hy + 8.4], [cx + 12, hy + 10], [cx + 3, hy + 12], [cx - 4, hy + 10.5], [cx - 9, hy + 9.6]], m.gold, { tone: 2.2, edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.ell(hx - 3, hy2 + 1, 8.2, 9.2, m.hair);                                                         // hair behind the face
    c.ell(hx + 1, hy2, 5.8, 6.6, m.skin);                                                              // face
    c.poly([[hx - 5, hy2 - 3], [hx + 0, hy2 - 8.5], [hx + 6, hy2 - 6], [hx + 8, hy2 - 1], [hx + 4.5, hy2 - 3], [hx + 0, hy2 - 3.5]], m.hair, { tone: 2.6, edge: false });   // swept fringe
    c.poly([[hx - 4, hy2 - 7], [hx - 1, hy2 - 12], [hx + 3, hy2 - 8]], m.hairL, { tone: 3, edge: false });
    c.px(hx + 3, hy2 - 0.8, m.eye); c.px(hx + 5, hy2 - 0.8, m.eye); c.px(hx + 4, hy2 + 3.6, m.lip); c.px(hx + 5, hy2 + 3.6, m.lip);
    c.px(hx + 6.5, hy2 + 1.5, m.skin, 1);
  },
};
const LINA_POSES = poses({ gripX: 32, wIdle: 0.05, windA: -0.6, hitA: 1.2 });

// ================================================ SNIPER ================================================
const SNIPER = {
  sh: 9, armR: 3.6, legR: 4.1, footR: 5, handR: 2.7, drop: 7, legL: 4.8, armL: 6.4,
  mats: c => ({
    skin: c.mat('skin', [210, 144, 150]), sleeve: c.mat('sleeve', [54, 78, 96]), leg: c.mat('leg', [54, 62, 76]), boot: c.mat('boot', [84, 62, 46]), vest: c.mat('vest', [128, 88, 54]),
    shirt: c.mat('shirt', [58, 84, 104]), beard: c.mat('beard', [240, 238, 230]), brass: c.mat('brass', [206, 152, 62]), lens: c.mat('lens', [120, 226, 96], { flat: true }),
    steel: c.mat('steel', [92, 98, 112]), gold: c.mat('gold', [232, 182, 70]), leath: c.mat('leath', [92, 64, 44]), dark: c.mat('dark', [16, 14, 20], { flat: true }),
    cap: c.mat('cap', [62, 84, 110]), white: c.mat('white', [250, 250, 246], { flat: true }),
  }),
  weapon(X) {   // long rifle, barrel along the local up axis
    const { c, m, gx, gy, A } = X;
    c.poly(xf([[-2.2, 10], [2.2, 10], [2.6, 0], [-2.6, 0]], gx, gy, A), m.leath, { tone: 2 });                       // stock
    c.poly(xf([[-2.8, 0], [2.8, 0], [2.4, -12], [-2.4, -12]], gx, gy, A), m.steel, { tone: 2.2 });                     // receiver
    const bar = xf([[0, -12], [0, -34]], gx, gy, A); c.cap(bar[0][0], bar[0][1], bar[1][0], bar[1][1], 1.5, 1.2, m.steel);
    const sc = xf([[-4, -6], [-4, -20]], gx, gy, A); c.cap(sc[0][0], sc[0][1], sc[1][0], sc[1][1], 1.9, 1.9, m.cap);
    const lens = xf([[-4, -21]], gx, gy, A)[0]; c.px(lens[0], lens[1], m.lens); const g = xf([[0, -3], [0, -3]], gx, gy, A); c.px(g[0][0] + 1, g[0][1], m.gold, 3);
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X, d = 7;
    c.ell(cx + ln * 0.6, 33 + b * 0.6, 10, 5.4, m.shirt);
    c.ell(cx + ln, 27 + b, 11.8, 7.8, m.vest);
    c.poly([[cx - 9 + ln, 20 + b + 0], [cx - 5 + ln, 19 + b], [cx + 10 + ln, 34 + b], [cx + 6 + ln, 37 + b]], m.leath, { tone: 2, g: [-0.5, -0.6] });   // bandolier
    for (let k = 0; k < 4; k++) c.px(cx - 4 + ln + k * 3, 23 + b + k * 3.3, m.brass, 3);
    c.poly([[cx - 10, hy], [cx + 11, hy], [cx + 11, hy + 3.2], [cx - 10, hy + 3.2]], m.leath, { tone: 2 }); c.ell(cx + 1, hy + 1.6, 2.6, 2.1, m.brass);
    c.ell(cx - 9.5 + ln, 22 + b, 5.6, 4.6, m.steel, { rot: -0.2 }); c.px(cx - 11 + ln, 22 + b, m.brass, 3);        // shoulder plate
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 5, hy2 - 1], [hx - 10, hy2 - 3.5], [hx - 5.5, hy2 + 2]], m.skin, { tone: 2.4 });                  // pointed ear
    c.ell(hx + 1, hy2, 6.4, 5.8, m.skin);
    c.poly([[hx - 5.5, hy2 + 1.5], [hx + 7.5, hy2 + 1.5], [hx + 9.5, hy2 + 6], [hx + 7, hy2 + 14], [hx + 1.5, hy2 + 17], [hx - 3, hy2 + 14], [hx - 5.5, hy2 + 7]], m.beard, { tone: 2.8, g: [-1, -0.4], gk: 1.6 });   // big white beard
    c.poly([[hx + 0, hy2 + 2.4], [hx + 10.5, hy2 + 2], [hx + 10, hy2 + 5.2], [hx + 1, hy2 + 5]], m.beard, { tone: 3.2, edge: false });  // moustache
    c.ell(hx + 8.2, hy2 + 1.6, 2.9, 2.5, m.skin, { bias: 0.7 });                                                    // big nose
    c.ell(hx - 0.5, hy2 - 5.3, 7.4, 3.2, m.cap);                                                                    // cap
    c.cap(hx - 6, hy2 - 3.6, hx + 9, hy2 - 3.6, 0.9, 0.9, m.leath, { edge: false, dither: false });               // strap
    for (const gx2 of [hx + 1.2, hx + 6.8]) { c.ell(gx2, hy2 - 3, 3.2, 3.2, m.brass); c.ell(gx2 + 0.3, hy2 - 3, 2, 2, m.lens, { edge: false, dither: false }); c.px(gx2 + 0.5, hy2 - 3.6, m.white); }
  },
};
const SNIPER_POSES = poses({ gripX: 29, wIdle: 0.9, windX: 27, windA: 0.3, hitA: 1.5, stand: { hipY: 37, footF: [25, 43], footB: [14, 43], handF: [29, 33], handB: [12, 35] } });

// ================================================ DROW RANGER ================================================
const DROW = {
  sh: 6.6, armR: 3, legR: 3.5, footR: 4.4, handR: 2.3, bracer: 'cloakD',
  mats: c => ({
    skin: c.mat('skin', [156, 176, 210]), sleeve: c.mat('sleeve', [58, 70, 104]), leg: c.mat('leg', [46, 56, 84]), boot: c.mat('boot', [38, 40, 56]), cloak: c.mat('cloak', [50, 56, 96]),
    cloakD: c.mat('cloakD', [32, 36, 66]), hair: c.mat('hair', [226, 234, 248]), fur: c.mat('fur', [148, 160, 186]), wood: c.mat('wood', [126, 92, 64]), string: c.mat('string', [214, 226, 240], { flat: true }),
    eye: c.mat('eye', [110, 230, 255], { flat: true }), lip: c.mat('lip', [120, 90, 150], { flat: true }), gold: c.mat('gold', [196, 170, 110]), dark: c.mat('dark', [16, 18, 32], { flat: true }),
  }),
  weapon(X) {   // recurve bow held upright
    const { c, m, gx, gy, A } = X, top = xf([[0, -22]], gx, gy, A)[0], bot = xf([[0, 18]], gx, gy, A)[0], mid = xf([[-7, -2]], gx, gy, A)[0];
    c.cap(top[0], top[1], mid[0], mid[1], 1.2, 1.5, m.wood, { edge: false }); c.cap(mid[0], mid[1], bot[0], bot[1], 1.5, 1.2, m.wood, { edge: false });
    c.cap(top[0], top[1], bot[0], bot[1], 0.35, 0.35, m.string, { edge: false, dither: false });
    const tip = xf([[1, -24], [1, 20]], gx, gy, A); c.px(tip[0][0], tip[0][1], m.gold, 3); c.px(tip[1][0], tip[1][1], m.gold, 3);
  },
  back(X) {   // quiver on the back
    const { c, m, cx, b, ln } = X;
    c.poly([[cx - 7 + ln, 12 + b], [cx - 11 + ln, 10 + b], [cx - 4 + ln, 28 + b], [cx - 1 + ln, 25 + b]], m.wood, { tone: 1.6 });
    for (const k of [0, 2, 4]) c.px(cx - 8 + ln + k * 0.4, 9 + b - k * 0.3, m.string);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, hy], [cx + 3, hy], [cx + 1, hy + 12], [cx - 6, hy + 13], [cx - 11, hy + 8]], m.cloakD, { tone: 1.5, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.8, 5.6, m.sleeve);
    c.ell(cx + ln, 20 + b, 7, 8, m.sleeve);
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.gold, { tone: 2, edge: false });
    c.poly([[cx - 7, 14 + b], [cx + 4, 13 + b], [cx + 9, hy + 10], [cx + 2, hy + 12], [cx - 4, hy + 10], [cx - 9, hy + 6]], m.cloak, { tone: 1.9, g: [-0.6, -0.6] });   // short cloak
    c.ell(cx + 1 + ln, 14 + b, 8, 3.8, m.fur, { bias: 0.3 });                                                                                                          // fur mantle
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 5, hy2], [hx - 14, hy2 + 8], [hx - 11, hy2 + 17], [hx - 6, hy2 + 12], [hx - 3, hy2 + 5]], m.hair, { tone: 2.4, edge: false });   // long silver hair
    c.ell(hx - 1, hy2 - 0.5, 8, 8.4, m.cloakD);                                                       // hood
    c.ell(hx + 1.6, hy2 + 0.8, 5.4, 6.2, m.skin);                                                       // face
    c.poly([[hx - 6, hy2 - 6], [hx + 1, hy2 - 10], [hx + 9, hy2 - 5], [hx + 8, hy2 - 1.4], [hx + 2, hy2 - 2.6], [hx - 3, hy2 - 1]], m.cloak, { tone: 1.7, edge: false });   // hood rim shading the brow
    c.poly([[hx - 2, hy2 + 1], [hx - 4, hy2 + 8], [hx + 1, hy2 + 6.5]], m.hair, { tone: 2.6, edge: false });   // silver lock by the cheek
    c.px(hx + 3, hy2 - 0.5, m.eye); c.px(hx + 6, hy2 - 0.5, m.eye); c.px(hx + 4.5, hy2 + 3.5, m.lip);
    c.px(hx + 7, hy2 + 1.5, m.skin, 1);
  },
};
const DROW_POSES = poses({ gripX: 33, wIdle: 0.04, windA: -0.4, hitA: 0.5, stand: { handB: [11, 28] } });

// ================================================ EARTHSHAKER ================================================
const ES = {
  sh: 11.5, armR: 5, legR: 5.2, footR: 5.8, handR: 3.2, bracer: 'gold', drop: 1,
  mats: c => ({
    skin: c.mat('skin', [176, 122, 64]), leg: c.mat('leg', [96, 54, 38]), boot: c.mat('boot', [70, 40, 30]), fur: c.mat('fur', [212, 156, 78]),
    furD: c.mat('furD', [150, 96, 46]), armor: c.mat('armor', [138, 52, 38]), armorD: c.mat('armorD', [98, 34, 28]), gold: c.mat('gold', [224, 176, 76], { flat: true }), wood: c.mat('wood', [124, 84, 52]),
    nose: c.mat('nose', [48, 34, 30], { flat: true }), eye: c.mat('eye', [236, 214, 96], { flat: true }), dark: c.mat('dark', [24, 14, 12], { flat: true }), white: c.mat('white', [244, 238, 224], { flat: true }),
    stone: c.mat('stone', [150, 140, 128], { flat: true }),
  }),
  weapon(X) {   // carved totem
    const { c, m, gx, gy, A } = X, a = xf([[0, 14], [0, -22]], gx, gy, A);
    c.cap(a[0][0], a[0][1], a[1][0], a[1][1], 2.1, 2.1, m.wood, { edge: false });
    c.poly(xf([[-4, -18], [-5, -30], [5, -30], [4, -18]], gx, gy, A), m.wood, { tone: 2.8 });
    for (const [px, py] of [[-2, -26], [2, -26], [0, -23]]) { const q = xf([[px, py]], gx, gy, A)[0]; c.px(q[0], q[1], m.gold, 3); }
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 8, hy], [cx + 5, hy], [cx + 3, hy + 11], [cx - 5, hy + 12], [cx - 12, hy + 7]], m.armorD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 12.4, 10.4, m.skin);
    c.ell(cx + ln, 19 + b, 13, 9.6, m.skin);
    c.poly([[cx - 11 + ln, 16 + b], [cx + 11 + ln, 16 + b], [cx + 9 + ln, 31 + b], [cx - 9 + ln, 31 + b]], m.armor, { tone: 2, g: [-0.5, -0.7] });   // chest armour
    for (const k of [0, 1, 2]) c.px(cx - 6 + ln + k * 5, 23 + b, m.gold, 3);
    c.poly([[cx - 10, hy], [cx + 11, hy], [cx + 11, hy + 3.4], [cx - 10, hy + 3.4]], m.armorD, { tone: 2 });
    c.poly([[cx - 10, hy + 3.4], [cx + 12, hy + 3.4], [cx + 13, hy + 11], [cx + 2, hy + 13], [cx - 9, hy + 11]], m.armor, { tone: 2.1, g: [-0.5, -0.8] });   // tassets
    c.ell(cx - 11 + ln, 15 + b, 5, 4, m.armor); c.ell(cx + 12 + ln, 15 + b, 5.4, 4.2, m.armor);                                           // pauldrons
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 2;
    c.ell(hx - 1, hy2 + 1, 10.4, 9.6, m.furD);                                                        // dark mane around the face
    c.ell(hx, hy2 + 1, 8.6, 8, m.fur);                                                                // head
    c.poly([[hx - 8, hy2 - 6], [hx - 11, hy2 - 12], [hx - 4, hy2 - 8]], m.fur, { tone: 2.2 });        // ear tufts
    c.poly([[hx - 2, hy2 + 4], [hx + 9, hy2 + 4.5], [hx + 8, hy2 + 14], [hx + 2, hy2 + 17], [hx - 4, hy2 + 12]], m.fur, { tone: 2.3, g: [-0.4, -1] });   // big beard
    c.ell(hx + 8, hy2 + 3, 3.4, 3.2, m.nose, { bias: 0.4 });                                          // nose
    c.cap(hx + 1, hy2 - 2.6, hx + 8, hy2 - 3.6, 1.2, 1.4, m.furD, { edge: false, dither: false });      // brow
    c.px(hx + 3, hy2 - 1.2, m.eye); c.px(hx + 4, hy2 - 1.2, m.eye); c.px(hx + 7, hy2 - 1.2, m.eye);
    c.cap(hx + 2, hy2 + 5.8, hx + 8, hy2 + 5.8, 0.5, 0.5, m.dark, { edge: false, dither: false });
  },
};
const ES_POSES = poses({ gripX: 36, wIdle: 0.08 });

// ================================================ PHANTOM ASSASSIN ================================================
const PA = {
  sh: 6.8, armR: 3, legR: 3.5, footR: 4.4, handR: 2.3, bracer: 'plate',
  mats: c => ({
    skin: c.mat('skin', [138, 176, 184]), sleeve: c.mat('sleeve', [44, 54, 72]), leg: c.mat('leg', [38, 46, 62]), boot: c.mat('boot', [28, 32, 46]), plate: c.mat('plate', [82, 98, 126]),
    plateL: c.mat('plateL', [130, 150, 176]), cloak: c.mat('cloak', [34, 92, 104]), cloakD: c.mat('cloakD', [22, 56, 70]), helm: c.mat('helm', [64, 76, 100]), steel: c.mat('steel', [206, 218, 232]),
    eye: c.mat('eye', [226, 236, 90], { flat: true }), dark: c.mat('dark', [14, 18, 28], { flat: true }), scarf: c.mat('scarf', [60, 150, 150]),
  }),
  weapon(X) {   // curved dagger, point forward
    const { c, m, gx, gy, A } = X, h = xf([[0, 7], [0, -2]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.3, 1.3, m.plate, { edge: false });
    c.poly(xf([[-1.2, -3], [1.6, -3], [3.6, -14], [2, -20], [-0.4, -9]], gx, gy, A), m.steel, { tone: 2.8, g: [1, -0.3] });
  },
  backSkirt(X) { const { c, m, cx, hy, ln } = X; c.poly([[cx - 6, 13 + X.b], [cx + 3, 13 + X.b], [cx + 2, hy + 14], [cx - 8, hy + 16], [cx - 16, hy + 10], [cx - 13, hy - 4]], m.cloakD, { tone: 1.7, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.6, 5.4, m.sleeve);
    c.ell(cx + ln, 20 + b, 6.8, 7.8, m.sleeve);
    c.poly([[cx - 5 + ln, 15 + b], [cx + 6 + ln, 15 + b], [cx + 5 + ln, 26 + b], [cx - 4 + ln, 26 + b]], m.plate, { tone: 2.2, g: [-0.6, -0.5] });   // breastplate
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.plateL, { tone: 2.2, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 10], [cx + 1, hy + 12], [cx - 7, hy + 9]], m.cloak, { tone: 2, g: [-0.6, -0.8] });   // tabard
    c.ell(cx - 6 + ln, 14.5 + b, 4.6, 3.6, m.plate); c.ell(cx + 8 + ln, 15 + b, 4.8, 3.6, m.plate);                                                  // pauldrons
    c.ell(cx + 1 + ln, 13.5 + b, 5, 2.8, m.scarf, { bias: 0.3 });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 4, hy2 - 2], [hx - 14, hy2 - 8], [hx - 10, hy2 - 1], [hx - 12, hy2 + 7], [hx - 5, hy2 + 4]], m.cloakD, { tone: 1.7, edge: false });   // hood tail
    c.ell(hx + 0.5, hy2 + 0.5, 7.4, 8, m.helm);                                                        // helm
    c.poly([[hx - 1, hy2 - 9], [hx + 3, hy2 - 16], [hx + 5, hy2 - 8]], m.plateL, { tone: 2.6 });        // crest fin
    c.poly([[hx + 1, hy2 - 3], [hx + 8, hy2 - 1.5], [hx + 7, hy2 + 5], [hx + 4, hy2 + 8], [hx + 1, hy2 + 4]], m.skin, { tone: 2.3 });      // face opening
    c.poly([[hx + 3, hy2 - 3], [hx + 8, hy2 - 1.5], [hx + 7, hy2 + 8], [hx + 5, hy2 + 8]], m.plate, { tone: 2.4, edge: false });           // cheek guard
    c.px(hx + 4, hy2 - 0.5, m.eye); c.px(hx + 5, hy2 - 0.5, m.eye); c.px(hx + 4, hy2 + 3.5, m.dark);
  },
};
const PA_POSES = poses({ gripX: 33, wIdle: 0.05, windA: -0.7, hitA: 1.6 });

// ================================================ ZEUS ================================================
const ZEUS = {
  sh: 9.5, armR: 4, legR: 4.2, footR: 5, handR: 2.9, bracer: 'gold',
  mats: c => ({
    skin: c.mat('skin', [196, 150, 116]), sleeve: c.mat('sleeve', [196, 150, 116]), leg: c.mat('leg', [196, 150, 116]), boot: c.mat('boot', [210, 190, 150]), robe: c.mat('robe', [40, 88, 176]),
    robeD: c.mat('robeD', [26, 54, 124]), gold: c.mat('gold', [236, 200, 100]), hair: c.mat('hair', [238, 242, 252]), hairD: c.mat('hairD', [168, 180, 210]), eye: c.mat('eye', [255, 255, 255], { flat: true }),
    bolt: c.mat('bolt', [255, 244, 140], { flat: true }), boltW: c.mat('boltW', [255, 255, 255], { flat: true }), dark: c.mat('dark', [30, 20, 20], { flat: true }), white: c.mat('white', [250, 250, 255], { flat: true }),
  }),
  weapon(X) {   // lightning bolt in hand
    const { c, m, gx, gy, A } = X, p = xf([[0, 4], [3, -4], [-2, -6], [4, -15], [0, -17], [5, -26]], gx, gy, A);
    for (let k = 0; k < p.length - 1; k++) { c.cap(p[k][0], p[k][1], p[k + 1][0], p[k + 1][1], 1.2, 1.1, m.bolt, { edge: false, dither: false }); }
    for (let k = 0; k < p.length - 1; k++) c.cap(p[k][0], p[k][1], p[k + 1][0], p[k + 1][1], 0.45, 0.4, m.boltW, { edge: false, dither: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 7, 14 + X.b], [cx + 4, 14 + X.b], [cx + 2, hy + 14], [cx - 8, hy + 15], [cx - 14, hy + 8]], m.robeD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.8, 6, m.robe);
    c.ell(cx + ln, 20 + b, 9.4, 8.8, m.skin);                                                           // bare chest
    c.poly([[cx - 8 + ln, 13 + b], [cx + 10 + ln, 13 + b], [cx + 11, 22 + b], [cx + 6 + ln, 20 + b], [cx - 4 + ln, 22 + b], [cx - 9, 23 + b]], m.robe, { tone: 2, edge: false });   // toga sash
    c.poly([[cx - 8, hy], [cx + 9, hy], [cx + 9, hy + 2.6], [cx - 8, hy + 2.6]], m.gold, { tone: 2.2 });
    c.poly([[cx - 8, hy + 2.6], [cx + 10, hy + 2.6], [cx + 12, hy + 12], [cx + 2, hy + 14], [cx - 9, hy + 11]], m.robe, { tone: 2, g: [-0.5, -0.8] });   // kilt
    for (let k = 0; k < 4; k++) c.px(cx - 6 + k * 4, hy + 11.5, m.gold, 3);                                                                       // Greek-key hem
    c.ell(cx - 8 + ln, 14.5 + b, 4.4, 3.4, m.gold); c.ell(cx + 10 + ln, 15 + b, 4.6, 3.4, m.gold);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 7, hy2 - 3], [hx - 14, hy2 - 10], [hx - 7, hy2 - 8], [hx - 8, hy2 - 15], [hx - 1, hy2 - 10], [hx + 2, hy2 - 16], [hx + 5, hy2 - 9], [hx + 10, hy2 - 12], [hx + 8, hy2 - 4]], m.hair, { tone: 2.4 });   // wild hair
    c.ell(hx - 3, hy2 + 3, 6.4, 8, m.hair);
    c.ell(hx + 1.2, hy2 + 1, 6, 6.8, m.skin);                                                           // face
    c.poly([[hx + 8, hy2 - 3], [hx - 1, hy2 - 5], [hx - 2, hy2 - 8], [hx + 6, hy2 - 8], [hx + 9, hy2 - 6]], m.hair, { tone: 2.6, edge: false });   // brow + fringe
    c.poly([[hx - 2, hy2 + 4], [hx + 9, hy2 + 4], [hx + 8, hy2 + 12], [hx + 3, hy2 + 16], [hx - 2, hy2 + 11]], m.hair, { tone: 2.4, g: [-0.4, -1] });   // beard
    c.poly([[hx + 1, hy2 + 3.6], [hx + 11, hy2 + 3], [hx + 11, hy2 + 5.4], [hx + 2, hy2 + 5.6]], m.hairD, { tone: 2.8, edge: false });   // moustache
    c.px(hx + 3, hy2 - 1.2, m.eye); c.px(hx + 4, hy2 - 1.2, m.eye); c.px(hx + 6, hy2 - 1.2, m.eye); c.px(hx + 7, hy2 - 1.2, m.eye);
    c.ell(hx + 8.2, hy2 + 1.6, 1.8, 2, m.skin, { bias: 0.5 });
  },
};
const ZEUS_POSES = poses({ gripX: 34, wIdle: 0.1 });

// ================================================ TIDEHUNTER ================================================
const TIDE = {
  sh: 11.5, armR: 5, legR: 5.2, footR: 5.8, handR: 3.2, drop: 2, headDy: 1,
  mats: c => ({
    skin: c.mat('skin', [52, 140, 104]), leg: c.mat('leg', [40, 110, 90]), boot: c.mat('boot', [34, 72, 66]), skinD: c.mat('skinD', [28, 84, 76]), belly: c.mat('belly', [130, 194, 152]),
    fin: c.mat('fin', [44, 112, 124]), steel: c.mat('steel', [150, 160, 172]), wood: c.mat('wood', [104, 74, 50]), rope: c.mat('rope', [196, 174, 122]),
    teeth: c.mat('teeth', [244, 238, 210], { flat: true }), eye: c.mat('eye', [252, 214, 60], { flat: true }), dark: c.mat('dark', [14, 22, 26], { flat: true }), maw: c.mat('maw', [150, 40, 52], { flat: true }),
  }),
  weapon(X) {   // giant anchor held head-up
    const { c, m, gx, gy, A } = X, a = xf([[0, 13], [0, -22]], gx, gy, A);
    c.cap(a[0][0], a[0][1], a[1][0], a[1][1], 1.9, 1.9, m.steel, { edge: false });
    const bar = xf([[-7, -15], [7, -15]], gx, gy, A); c.cap(bar[0][0], bar[0][1], bar[1][0], bar[1][1], 1.6, 1.6, m.steel, { edge: false });
    c.poly(xf([[-9, -22], [-5, -26], [-2, -22], [0, -26], [2, -22], [5, -26], [9, -22], [4, -18], [-4, -18]], gx, gy, A), m.steel, { tone: 2.4 });   // flukes
    const r = xf([[0, -30]], gx, gy, A)[0]; c.ell(r[0], r[1], 2.6, 2.6, m.steel, { edge: false });
    for (let k = 0; k < 4; k++) { const q = xf([[1.5, 8 - k * 2.4]], gx, gy, A)[0]; c.px(q[0], q[1], m.rope, 3); }
  },
  back(X) { const { c, m, cx, b, ln } = X; for (let k = 0; k < 4; k++) c.poly([[cx - 5 + ln - k * 3.4, 11 + b + k * 3], [cx - 11 + ln - k * 3.4, 6 + b + k * 3], [cx - 7 + ln - k * 3.4, 15 + b + k * 3]], m.fin, { tone: 2 }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 13.2, 11, m.skin);
    c.ell(cx + ln, 19 + b, 13.6, 10.4, m.skin);
    c.ell(cx + 3 + ln, 24 + b, 8, 9, m.belly);                                               // pale belly
    for (let k = 0; k < 5; k++) c.cap(cx - 10 + k * 4 + ln, 13 + b, cx - 8 + k * 4 + ln, 28 + b, 0.9, 0.7, m.skinD, { edge: false, dither: false });   // stripes
    c.poly([[cx - 10, hy], [cx + 11, hy], [cx + 12, hy + 5], [cx + 3, hy + 8], [cx - 8, hy + 6]], m.skinD, { tone: 2 });   // trunks
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 2, hy2 = hc[1] + 4;
    c.poly([[hx - 7, hy2 - 8], [hx - 5, hy2 - 15], [hx - 2, hy2 - 8], [hx + 1, hy2 - 13], [hx + 3, hy2 - 7]], m.fin, { tone: 2.2 });   // head fin
    c.ell(hx - 1, hy2, 8.6, 7.2, m.skin);                                                                                           // skull
    c.poly([[hx + 3, hy2 - 3], [hx + 14, hy2 - 1], [hx + 15, hy2 + 3], [hx + 4, hy2 + 3]], m.skin, { tone: 2.3 });                    // upper snout
    c.poly([[hx + 4, hy2 + 3], [hx + 15, hy2 + 3], [hx + 15, hy2 + 5], [hx + 12, hy2 + 14], [hx + 3, hy2 + 10]], m.maw, { tone: 0, edge: false });   // open maw
    c.poly([[hx + 1, hy2 + 7], [hx + 13, hy2 + 9], [hx + 12, hy2 + 13], [hx + 0, hy2 + 11]], m.skinD, { tone: 2 });                    // lower jaw
    for (let k = 0; k < 5; k++) { c.px(hx + 5 + k * 2, hy2 + 4, m.teeth); c.px(hx + 5 + k * 2, hy2 + 5, m.teeth); }                   // upper fangs
    for (let k = 0; k < 4; k++) { c.px(hx + 4 + k * 2.4, hy2 + 9, m.teeth); c.px(hx + 4 + k * 2.4, hy2 + 8, m.teeth); }               // lower fangs
    c.px(hx + 5, hy2 - 1, m.eye); c.px(hx + 6, hy2 - 1, m.eye); c.px(hx + 6, hy2 - 2, m.dark);
  },
};
const TIDE_POSES = poses({ gripX: 36, wIdle: 0.12 });

// ================================================ BRISTLEBACK ================================================
const BRIS = {
  sh: 10, armR: 4.8, legR: 4.8, footR: 5.6, handR: 3.2, drop: 1,
  mats: c => ({
    skin: c.mat('skin', [212, 160, 70]), leg: c.mat('leg', [172, 112, 52]), boot: c.mat('boot', [96, 62, 38]), skinD: c.mat('skinD', [148, 96, 46]), quill: c.mat('quill', [238, 200, 66]),
    quillD: c.mat('quillD', [128, 80, 34]), band: c.mat('band', [90, 118, 66]), belly: c.mat('belly', [236, 204, 130]), claw: c.mat('claw', [244, 238, 214]),
    gold: c.mat('gold', [244, 208, 94], { flat: true }), eye: c.mat('eye', [150, 236, 70], { flat: true }), dark: c.mat('dark', [34, 20, 14], { flat: true }),
  }),
  back(X) {   // the bristles
    const { c, m, cx, b, ln } = X;
    for (let k = 0; k < 7; k++) { const x0 = cx - 6 + ln - k * 1.6, y0 = 10 + b + k * 3.6; c.poly([[x0, y0 - 2.5], [x0 - 19 - (k % 2) * 5, y0 - 8 - k * 0.7], [x0 - 1, y0 + 3.5]], k & 1 ? m.quill : m.quillD, { tone: 2.2 }); }
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 12.2, 10, m.skin);
    c.ell(cx + ln, 19 + b, 12.6, 9.6, m.skin);
    c.ell(cx + 3 + ln, 23 + b, 7, 8, m.belly);
    for (const [px, py] of [[-6, 16], [2, 28], [-8, 24], [6, 17]]) c.ell(cx + px + ln, py + b, 1.8, 1.4, m.skinD, { edge: false, dither: false });   // spots
    c.poly([[cx - 9, hy], [cx + 10, hy], [cx + 11, hy + 4], [cx + 2, hy + 8], [cx - 8, hy + 5]], m.band, { tone: 2 });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 1.5;
    for (let k = 0; k < 5; k++) c.poly([[hx - 5 + k * 2.4, hy2 - 6], [hx - 8 + k * 2.6, hy2 - 15 - (k % 2) * 3], [hx - 2 + k * 2.4, hy2 - 6]], k & 1 ? m.quill : m.quillD, { tone: 2.2 });   // mohawk quills
    c.poly([[hx - 5, hy2 - 3], [hx - 13, hy2 - 8], [hx - 6, hy2 + 1]], m.skin, { tone: 2.2 });                                                                                   // back ear
    c.ell(hx, hy2 + 1, 7.6, 7, m.skin);
    c.ell(hx + 2.5, hy2 + 5, 6.6, 4.6, m.skin);                                                                                                                                    // jaw
    c.poly([[hx + 5, hy2 - 3], [hx + 12, hy2 - 8], [hx + 8, hy2 + 1]], m.skin, { tone: 2.2 });                                                                                    // front ear
    c.px(hx + 10, hy2 - 3, m.gold); c.px(hx + 11, hy2 - 3, m.gold);                                                                                                                // ear ring
    c.poly([[hx - 7, hy2 - 3.4], [hx + 9, hy2 - 4.6], [hx + 9, hy2 - 1.8], [hx - 7, hy2 - 0.6]], m.band, { tone: 2.1 });                                                         // headband
    c.px(hx + 5, hy2 - 0.5, m.eye); c.px(hx + 6, hy2 - 0.5, m.eye); c.ell(hx + 9, hy2 + 1.6, 1.9, 2, m.skinD, { bias: 0.5 });
    c.cap(hx + 2, hy2 + 5.2, hx + 9, hy2 + 5.2, 0.5, 0.5, m.dark, { edge: false, dither: false }); c.px(hx + 4, hy2 + 6, m.claw); c.px(hx + 7, hy2 + 6, m.claw);
  },
};
const BRIS_POSES = poses({ gripX: 35 });

// ================================================ LUNA ================================================
const LUNA = {
  sh: 6.8, armR: 3.1, legR: 3.6, footR: 4.4, handR: 2.4, bracer: 'armorL',
  mats: c => ({
    skin: c.mat('skin', [216, 176, 142]), sleeve: c.mat('sleeve', [44, 56, 120]), leg: c.mat('leg', [34, 44, 98]), boot: c.mat('boot', [28, 32, 70]), armor: c.mat('armor', [46, 62, 140]),
    armorL: c.mat('armorL', [110, 138, 226]), silver: c.mat('silver', [206, 214, 232]), cape: c.mat('cape', [30, 34, 84]), steel: c.mat('steel', [200, 214, 240]), wood: c.mat('wood', [92, 66, 90]),
    eye: c.mat('eye', [200, 120, 255], { flat: true }), lip: c.mat('lip', [176, 90, 100], { flat: true }), dark: c.mat('dark', [14, 16, 36], { flat: true }), glow: c.mat('glow', [190, 220, 255], { flat: true }),
  }),
  weapon(X) {   // glaive: a short haft and a crescent blade
    const { c, m, gx, gy, A } = X, h = xf([[0, 9], [0, -8]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.2, 1.2, m.wood, { edge: false });
    c.poly(xf([[-9, -12], [-5, -22], [3, -25], [10, -20], [5, -21], [-1, -20], [-5, -15]], gx, gy, A), m.steel, { tone: 2.6, g: [1, -0.6] });
    const g = xf([[4, -23]], gx, gy, A)[0]; c.px(g[0], g[1], m.glow);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, 13 + X.b], [cx + 3, 13 + X.b], [cx + 2, hy + 14], [cx - 8, hy + 16], [cx - 15, hy + 9], [cx - 12, hy - 4]], m.cape, { tone: 1.7, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.8, 5.6, m.armor);
    c.ell(cx + ln, 20 + b, 7.2, 8, m.armor);
    c.poly([[cx - 4 + ln, 15 + b], [cx + 6 + ln, 15 + b], [cx + 3 + ln, 25 + b], [cx - 2 + ln, 25 + b]], m.armorL, { tone: 2.6, edge: false });
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.silver, { tone: 2.2, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 10, hy + 11], [cx + 1, hy + 13], [cx - 7, hy + 10]], m.armor, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 6 + ln, 14.5 + b, 4.4, 3.6, m.armorL); c.ell(cx + 8 + ln, 15 + b, 4.6, 3.6, m.armorL);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 4, hy2 - 3], [hx - 13, hy2 + 2], [hx - 11, hy2 + 10], [hx - 5, hy2 + 8]], m.cape, { tone: 1.8, edge: false });         // hair under the helm
    c.ell(hx + 0.5, hy2, 7.2, 7.8, m.armor);                                                                                           // helm
    c.poly([[hx - 1, hy2 - 8], [hx + 4, hy2 - 15], [hx + 7, hy2 - 7]], m.armorL, { tone: 2.6 });                                        // helm flare
    c.poly([[hx + 1, hy2 - 3], [hx + 8, hy2 - 2], [hx + 7, hy2 + 5], [hx + 4, hy2 + 8], [hx + 1, hy2 + 4]], m.skin, { tone: 2.3 });     // face opening
    c.poly([[hx + 2, hy2 - 5], [hx + 8, hy2 - 3], [hx + 8, hy2 - 2], [hx + 2, hy2 - 3.4]], m.silver, { tone: 2.6, edge: false });       // brow rim
    c.px(hx + 4, hy2 - 0.5, m.eye); c.px(hx + 6, hy2 - 0.5, m.eye); c.px(hx + 5, hy2 + 4, m.lip);
  },
};
const LUNA_POSES = poses({ gripX: 32, wIdle: 0.05, windA: -0.6, hitA: 1.4 });

// ================================================ RUBICK ================================================
const RUB = {
  sh: 7, armR: 3.2, legR: 3.4, footR: 4.2, handR: 2.4,
  mats: c => ({
    skin: c.mat('skin', [54, 50, 84]), sleeve: c.mat('sleeve', [42, 36, 80]), leg: c.mat('leg', [30, 26, 58]), boot: c.mat('boot', [24, 20, 44]), robe: c.mat('robe', [58, 48, 112]),
    robeD: c.mat('robeD', [30, 24, 66]), trim: c.mat('trim', [110, 84, 176]), silver: c.mat('silver', [190, 194, 214]), wood: c.mat('wood', [96, 72, 60]), crystal: c.mat('crystal', [170, 255, 80], { flat: true }),
    eye: c.mat('eye', [170, 255, 70], { flat: true }), dark: c.mat('dark', [10, 8, 22], { flat: true }),
  }),
  weapon(X) {   // staff with a green crystal
    const { c, m, gx, gy, A } = X, h = xf([[0, 16], [0, -20]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.3, 1.3, m.wood, { edge: false });
    c.poly(xf([[0, -31], [3.4, -26], [0, -21], [-3.4, -26]], gx, gy, A), m.crystal, { tone: 0, edge: false });
    const g = xf([[0, -26]], gx, gy, A)[0]; c.px(g[0], g[1], m.silver);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 7, 13 + X.b], [cx + 3, 13 + X.b], [cx + 2, hy + 15], [cx - 9, hy + 17], [cx - 15, hy + 9]], m.robeD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.4, 5.8, m.robe);
    c.ell(cx + ln, 20 + b, 8, 8.4, m.robe);
    c.poly([[cx - 7, hy], [cx + 8, hy], [cx + 12, hy + 15], [cx + 2, hy + 17], [cx - 9, hy + 14]], m.robe, { tone: 1.9, g: [-0.6, -0.8] });   // long robe
    c.poly([[cx - 7, hy], [cx + 8, hy], [cx + 8, hy + 2], [cx - 7, hy + 2]], m.trim, { tone: 2.2, edge: false });
    c.poly([[cx + 5 + ln, 14 + b], [cx + 8 + ln, 14 + b], [cx + 11, hy + 15], [cx + 8, hy + 16]], m.trim, { tone: 2.4, edge: false });
    c.poly([[cx - 10 + ln, 10 + b], [cx - 5 + ln, 6 + b], [cx + 11 + ln, 6 + b], [cx + 14 + ln, 11 + b], [cx + 8 + ln, 17 + b], [cx - 6 + ln, 17 + b]], m.robeD, { tone: 1.8 });   // flared collar
    c.poly([[cx - 10 + ln, 10 + b], [cx - 8 + ln, 3 + b], [cx - 5 + ln, 6 + b]], m.trim, { tone: 2.2, edge: false });
    c.poly([[cx + 11 + ln, 6 + b], [cx + 14 + ln, 0 + b], [cx + 15 + ln, 8 + b]], m.trim, { tone: 2.2, edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 1;
    c.ell(hx, hy2, 7.6, 8.8, m.robeD);                                                                    // hood
    c.poly([[hx - 5, hy2 - 8], [hx + 1, hy2 - 13], [hx + 8, hy2 - 8], [hx + 9, hy2 + 1], [hx + 3, hy2 + 9], [hx - 4, hy2 + 4]], m.dark, { tone: 0, edge: false });   // mask
    c.poly([[hx - 5, hy2 - 8], [hx + 1, hy2 - 13], [hx + 8, hy2 - 8], [hx + 6, hy2 - 8], [hx + 1, hy2 - 11], [hx - 3, hy2 - 8]], m.silver, { tone: 2.8, edge: false });   // silver rim
    c.poly([[hx + 1, hy2 - 10], [hx + 2, hy2 - 10], [hx + 4, hy2 + 8], [hx + 3, hy2 + 8]], m.silver, { tone: 2.8, edge: false });                                        // centre strip
    c.px(hx - 1, hy2 - 2, m.eye); c.px(hx - 1, hy2 - 1, m.eye); c.px(hx + 6, hy2 - 2, m.eye); c.px(hx + 6, hy2 - 1, m.eye); c.px(hx + 7, hy2 - 2, m.eye);
  },
};
const RUB_POSES = poses({ gripX: 33, wIdle: 0.06 });

// ================================================ KUNKKA ================================================
const KUNK = {
  sh: 8.6, armR: 4, legR: 4.2, footR: 5, handR: 2.8, bracer: 'gold',
  mats: c => ({
    skin: c.mat('skin', [212, 162, 128]), sleeve: c.mat('sleeve', [34, 92, 168]), coatD: c.mat('coatD', [22, 58, 120]), gold: c.mat('gold', [236, 198, 86]), hair: c.mat('hair', [110, 98, 94]),
    hairL: c.mat('hairL', [170, 158, 152]), leg: c.mat('leg', [64, 52, 46]), boot: c.mat('boot', [44, 32, 28]), steel: c.mat('steel', [206, 216, 230]), shirt: c.mat('shirt', [228, 224, 208]),
    eye: c.mat('eye', [250, 250, 240], { flat: true }), dark: c.mat('dark', [26, 18, 18], { flat: true }),
  }),
  weapon(X) {   // Tidebringer, a heavy sabre
    const { c, m, gx, gy, A } = X, h = xf([[0, 7], [0, -2]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.5, 1.5, m.boot, { edge: false });
    const gd = xf([[-4, -3], [4, -3]], gx, gy, A); c.cap(gd[0][0], gd[0][1], gd[1][0], gd[1][1], 1.2, 1.2, m.gold, { edge: false });
    c.poly(xf([[-2, -4], [2.2, -4], [3.4, -22], [1, -32], [-2, -22]], gx, gy, A), m.steel, { tone: 2.7, g: [1, -0.3] });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 8, 13 + X.b], [cx + 4, 13 + X.b], [cx + 3, hy + 13], [cx - 9, hy + 15], [cx - 14, hy + 8]], m.coatD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.6, 6, m.sleeve);
    c.ell(cx + ln, 20 + b, 8.8, 8.8, m.sleeve);
    c.poly([[cx - 2 + ln, 13 + b], [cx + 5 + ln, 13 + b], [cx + 3 + ln, 28 + b], [cx - 1 + ln, 28 + b]], m.shirt, { tone: 2.6, edge: false });       // open shirt
    c.poly([[cx + 5 + ln, 14 + b], [cx + 7 + ln, 14 + b], [cx + 6 + ln, hy + 11], [cx + 4 + ln, hy + 11]], m.gold, { tone: 2.4, edge: false });       // gold trim
    c.poly([[cx - 8, hy], [cx + 9, hy], [cx + 9, hy + 2.4], [cx - 8, hy + 2.4]], m.coatD, { tone: 2 });
    c.poly([[cx - 8, hy + 2.4], [cx + 10, hy + 2.4], [cx + 12, hy + 13], [cx + 2, hy + 15], [cx - 9, hy + 12]], m.sleeve, { tone: 2, g: [-0.6, -0.8] });   // coat skirt
    c.poly([[cx - 8, hy + 12], [cx + 12, hy + 12.8], [cx + 12, hy + 14], [cx + 2, hy + 15.6], [cx - 9, hy + 13.4]], m.gold, { tone: 2.4, edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 6, hy2 - 3], [hx - 12, hy2 - 9], [hx - 8, hy2 + 1], [hx - 11, hy2 + 8], [hx - 5, hy2 + 5]], m.hair, { tone: 2.2 });   // swept side hair
    c.ell(hx + 1, hy2 + 0.5, 6.2, 7.2, m.skin);                                                                                         // face
    c.poly([[hx - 4, hy2 - 6], [hx + 4, hy2 - 8], [hx + 8, hy2 - 3], [hx + 3, hy2 - 5]], m.hairL, { tone: 2.6, edge: false });           // grey temple
    c.poly([[hx - 3, hy2 + 3], [hx + 9, hy2 + 3.5], [hx + 8, hy2 + 12], [hx + 3, hy2 + 17], [hx - 2, hy2 + 11]], m.hair, { tone: 2.2, g: [-0.4, -1], gk: 1.6 });   // beard
    c.poly([[hx + 1, hy2 + 3], [hx + 10, hy2 + 2.6], [hx + 10, hy2 + 4.6], [hx + 2, hy2 + 5]], m.hairL, { tone: 2.5, edge: false });     // moustache
    c.cap(hx + 1, hy2 - 3, hx + 7, hy2 - 3.6, 0.9, 1, m.hair, { edge: false, dither: false });
    c.px(hx + 3, hy2 - 1.4, m.eye); c.px(hx + 4, hy2 - 1.4, m.dark); c.px(hx + 6, hy2 - 1.4, m.eye); c.px(hx + 7, hy2 - 1.4, m.dark);
    c.ell(hx + 8, hy2 + 1, 1.8, 2.1, m.skin, { bias: 0.5 });
  },
};
const KUNK_POSES = poses({ gripX: 34, wIdle: 0.08, hitA: 1.5 });

// ================================================ WINDRANGER ================================================
const WR = {
  sh: 6.6, armR: 3, legR: 3.4, footR: 4.3, handR: 2.3, bracer: 'cloakD',
  mats: c => ({
    skin: c.mat('skin', [238, 198, 160]), sleeve: c.mat('sleeve', [86, 150, 82]), leg: c.mat('leg', [110, 80, 54]), boot: c.mat('boot', [66, 48, 34]), cloak: c.mat('cloak', [54, 116, 68]),
    cloakD: c.mat('cloakD', [30, 72, 48]), hair: c.mat('hair', [224, 96, 44]), hairL: c.mat('hairL', [250, 150, 72]), feather: c.mat('feather', [238, 208, 72]), wood: c.mat('wood', [132, 94, 60]),
    string: c.mat('string', [230, 226, 200], { flat: true }), eye: c.mat('eye', [160, 206, 60], { flat: true }), lip: c.mat('lip', [196, 90, 90], { flat: true }), dark: c.mat('dark', [20, 28, 18], { flat: true }),
  }),
  weapon(X) {   // longbow
    const { c, m, gx, gy, A } = X, top = xf([[0, -22]], gx, gy, A)[0], bot = xf([[0, 18]], gx, gy, A)[0], mid = xf([[-7, -2]], gx, gy, A)[0];
    c.cap(top[0], top[1], mid[0], mid[1], 1.2, 1.5, m.wood, { edge: false }); c.cap(mid[0], mid[1], bot[0], bot[1], 1.5, 1.2, m.wood, { edge: false });
    c.cap(top[0], top[1], bot[0], bot[1], 0.35, 0.35, m.string, { edge: false, dither: false });
  },
  back(X) {   // quiver with yellow-feathered arrows
    const { c, m, cx, b, ln } = X;
    c.poly([[cx - 7 + ln, 12 + b], [cx - 11 + ln, 10 + b], [cx - 4 + ln, 28 + b], [cx - 1 + ln, 25 + b]], m.wood, { tone: 1.6 });
    for (const k of [0, 1, 2, 3]) { c.px(cx - 9 + ln + k * 0.8, 8 + b - k * 0.4, m.feather); c.px(cx - 9 + ln + k * 0.8, 7 + b - k * 0.4, m.feather); }
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, hy], [cx + 3, hy], [cx + 1, hy + 11], [cx - 6, hy + 12], [cx - 11, hy + 7]], m.cloakD, { tone: 1.5, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.6, 5.4, m.sleeve);
    c.ell(cx + ln, 20 + b, 6.8, 7.8, m.sleeve);
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.wood, { tone: 2, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 9], [cx + 1, hy + 11], [cx - 7, hy + 8]], m.cloak, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14 + b, 5.2, 4, m.cloak);                                                         // hood on the shoulders
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 5, hy2 - 2], [hx - 14, hy2 + 5], [hx - 12, hy2 + 16], [hx - 5, hy2 + 12], [hx - 3, hy2 + 5]], m.hair, { tone: 2.3, edge: false });   // long hair
    c.ell(hx - 2, hy2 - 0.5, 7.4, 8, m.hair);
    c.ell(hx + 1.6, hy2 + 0.8, 5.6, 6.4, m.skin);
    c.poly([[hx - 4, hy2 - 6], [hx + 2, hy2 - 9.5], [hx + 8, hy2 - 5], [hx + 7, hy2 - 3], [hx + 1, hy2 - 5]], m.hairL, { tone: 2.6, edge: false });   // fringe
    c.px(hx + 3, hy2 - 0.5, m.eye); c.px(hx + 6, hy2 - 0.5, m.eye); c.px(hx + 4.5, hy2 + 3.6, m.lip);
    c.px(hx + 7, hy2 + 1.5, m.skin, 1);
  },
};
const WR_POSES = poses({ gripX: 33, wIdle: 0.04, windA: -0.4, hitA: 0.5, stand: { handB: [11, 28] } });

// ================================================ OGRE MAGI ================================================
const OGRE = {
  sh: 11.5, armR: 5.2, legR: 5.2, footR: 5.8, handR: 3.3, drop: 2, headDy: 1,
  mats: c => ({
    skin: c.mat('skin', [92, 132, 206]), skinD: c.mat('skinD', [60, 90, 160]), robe: c.mat('robe', [196, 50, 46]), robeD: c.mat('robeD', [130, 30, 36]), gold: c.mat('gold', [238, 198, 82]),
    head2: c.mat('head2', [232, 156, 58]), head2D: c.mat('head2D', [172, 100, 40]), knot: c.mat('knot', [104, 72, 46]), boot: c.mat('boot', [66, 44, 38]), wood: c.mat('wood', [120, 84, 54]),
    tusk: c.mat('tusk', [246, 240, 212], { flat: true }), eye: c.mat('eye', [250, 220, 70], { flat: true }), dark: c.mat('dark', [20, 14, 20], { flat: true }),
  }),
  weapon(X) {   // heavy staff with a golden ring
    const { c, m, gx, gy, A } = X, a = xf([[0, 14], [0, -24]], gx, gy, A);
    c.cap(a[0][0], a[0][1], a[1][0], a[1][1], 2, 2, m.wood, { edge: false });
    const r = xf([[0, -27]], gx, gy, A)[0]; c.ell(r[0], r[1], 4.6, 4.6, m.gold, { edge: false }); c.ell(r[0], r[1], 2.2, 2.2, m.robe, { edge: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 8, hy], [cx + 5, hy], [cx + 3, hy + 11], [cx - 5, hy + 12], [cx - 12, hy + 7]], m.robeD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 13, 11, m.skin);
    c.ell(cx + ln, 19 + b, 13.6, 10, m.skin);
    c.poly([[cx - 11 + ln, 17 + b], [cx + 12 + ln, 17 + b], [cx + 11, hy + 2], [cx - 10, hy + 2]], m.robe, { tone: 2, g: [-0.5, -0.7] });   // robe
    c.poly([[cx - 2 + ln, 17 + b], [cx + 2 + ln, 17 + b], [cx + 1, hy + 2], [cx - 1, hy + 2]], m.gold, { tone: 2.4, edge: false });
    c.poly([[cx - 10, hy], [cx + 12, hy], [cx + 13, hy + 4], [cx + 2, hy + 8], [cx - 9, hy + 5]], m.robeD, { tone: 2 });
    c.ell(cx - 12 + ln, 15 + b, 5, 4, m.robe); c.ell(cx + 13 + ln, 15 + b, 5.4, 4.2, m.robe);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 3;
    c.ell(hx - 9, hy2 + 5, 6.4, 6.6, m.head2D);                                                       // the second head, on the far shoulder
    c.ell(hx - 9.4, hy2 + 4.6, 5.4, 5.6, m.head2);
    c.px(hx - 6, hy2 + 3, m.eye); c.px(hx - 5, hy2 + 3, m.eye); c.px(hx - 5, hy2 + 8, m.tusk); c.px(hx - 8, hy2 + 8, m.tusk);
    c.ell(hx - 1, hy2 - 8, 2.8, 3, m.knot);                                                           // top-knot
    c.ell(hx, hy2, 8.8, 7.6, m.skin);                                                                 // main head
    c.ell(hx + 3, hy2 + 5.4, 7.4, 5, m.skin);                                                         // jowls
    c.poly([[hx - 7, hy2 - 3], [hx - 13, hy2 - 8], [hx - 4, hy2 + 1]], m.skinD, { tone: 2.2 });       // ear
    c.cap(hx + 1, hy2 - 2.6, hx + 8, hy2 - 3.4, 1, 1.2, m.skinD, { edge: false, dither: false });     // brow
    c.px(hx + 3, hy2 - 1, m.eye); c.px(hx + 4, hy2 - 1, m.eye); c.px(hx + 7, hy2 - 1, m.eye); c.px(hx + 8, hy2 - 1, m.dark);
    c.ell(hx + 9, hy2 + 1.8, 2.2, 2.4, m.skinD, { bias: 0.5 });
    c.cap(hx + 3, hy2 + 5.8, hx + 11, hy2 + 5.8, 0.6, 0.6, m.dark, { edge: false, dither: false });
    c.poly([[hx + 4, hy2 + 5.8], [hx + 5.4, hy2 + 5.8], [hx + 5, hy2 + 1.4]], m.tusk, { edge: false }); c.poly([[hx + 9, hy2 + 5.8], [hx + 10.4, hy2 + 5.8], [hx + 10.6, hy2 + 1.6]], m.tusk, { edge: false });   // tusks
  },
};
const OGRE_POSES = poses({ gripX: 36, wIdle: 0.1 });

// ================================================ SHADOW FIEND ================================================
const SF = {
  sh: 8.2, armR: 3.7, legR: 3.8, footR: 4.8, handR: 3, bracer: null, drop: 0,
  mats: c => ({
    skin: c.mat('skin', [36, 30, 46]), skinL: c.mat('skinL', [70, 58, 84]), leg: c.mat('leg', [28, 24, 38]), boot: c.mat('boot', [22, 18, 30]), armor: c.mat('armor', [44, 38, 58]),
    redD: c.mat('redD', [150, 30, 40]), claw: c.mat('claw', [150, 140, 160]), glow: c.mat('glow', [255, 70, 50], { flat: true }), glowL: c.mat('glowL', [255, 160, 90], { flat: true }),
    dark: c.mat('dark', [10, 8, 16], { flat: true }),
  }),
  back(X) {   // flame wings
    const { c, m, cx, b, ln } = X;
    for (let k = 0; k < 5; k++) c.poly([[cx - 4 + ln - k * 1.5, 12 + b + k * 4], [cx - 18 + ln - k * 2, 2 + b + k * 3.6], [cx - 6 + ln - k * 1.5, 18 + b + k * 4]], k & 1 ? m.redD : m.glow, { tone: k & 1 ? 2.2 : 0, edge: false });
    c.poly([[cx - 3 + ln, 10 + b], [cx - 14 + ln, 8 + b], [cx - 4 + ln, 24 + b]], m.armor, { tone: 1.8 });
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.4, 5.8, m.skin);
    c.ell(cx + ln, 20 + b, 8.4, 8.6, m.armor);
    c.poly([[cx - 2 + ln, 14 + b], [cx + 5 + ln, 14 + b], [cx + 4 + ln, 25 + b], [cx - 1 + ln, 25 + b]], m.glow, { tone: 0, edge: false });   // glowing chest
    c.px(cx + 1 + ln, 19 + b, m.glowL); c.px(cx + 2 + ln, 20 + b, m.glowL); c.px(cx + 1 + ln, 21 + b, m.glowL);
    for (const sx of [-1, 1]) c.poly([[cx + sx * 9 + ln, 12 + b], [cx + sx * 14 + ln, 3 + b], [cx + sx * 6 + ln, 10 + b]], m.skinL, { tone: 2.2 });   // shoulder spikes
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 8, hy + 5], [cx + 1, hy + 9], [cx - 7, hy + 5]], m.armor, { tone: 2 });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 4, hy2 - 5], [hx - 9, hy2 - 15], [hx - 2, hy2 - 8], [hx + 2, hy2 - 17], [hx + 5, hy2 - 8], [hx + 10, hy2 - 13], [hx + 8, hy2 - 3]], m.skinL, { tone: 2 });   // horns
    c.ell(hx + 0.5, hy2 + 1, 7.4, 8, m.skin);
    c.poly([[hx + 1, hy2 - 3], [hx + 9, hy2 - 1.5], [hx + 8, hy2 + 6], [hx + 4, hy2 + 9], [hx + 1, hy2 + 5]], m.dark, { tone: 0, edge: false });       // face void
    c.px(hx + 3, hy2 - 0.5, m.glow); c.px(hx + 4, hy2 - 0.5, m.glow); c.px(hx + 7, hy2 - 0.5, m.glow); c.px(hx + 4, hy2 + 4, m.glowL);
    c.px(hx + 3, hy2 + 3.5, m.redD); c.px(hx + 6, hy2 + 3.5, m.redD);
  },
};
const SF_POSES = poses({ gripX: 33, wIdle: 0.04, stand: { handF: [30, 29] } });

// ================================================ LICH ================================================
const LICH = {
  sh: 7.4, armR: 3.3, legR: 3.6, footR: 4.5, handR: 2.5, bracer: 'armorD',
  mats: c => ({
    skin: c.mat('skin', [212, 220, 238]), sleeve: c.mat('sleeve', [62, 74, 104]), leg: c.mat('leg', [44, 54, 82]), boot: c.mat('boot', [34, 36, 56]), armor: c.mat('armor', [78, 92, 124]),
    armorD: c.mat('armorD', [40, 48, 74]), cape: c.mat('cape', [52, 78, 116]), horn: c.mat('horn', [44, 38, 54]), gold: c.mat('gold', [224, 184, 82]), beard: c.mat('beard', [236, 242, 252]),
    wood: c.mat('wood', [60, 50, 66]), ice: c.mat('ice', [150, 220, 255], { flat: true }), glow: c.mat('glow', [255, 64, 72], { flat: true }), dark: c.mat('dark', [14, 14, 28], { flat: true }),
  }),
  weapon(X) {   // staff with a frost orb
    const { c, m, gx, gy, A } = X, h = xf([[0, 16], [0, -20]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.3, 1.3, m.wood, { edge: false });
    const b = xf([[0, -10]], gx, gy, A)[0]; c.ell(b[0], b[1], 2.2, 1.4, m.gold, { edge: false });
    const o = xf([[0, -26]], gx, gy, A)[0]; c.ell(o[0], o[1], 4.4, 4.4, m.ice, { edge: false, dither: false }); c.px(o[0] - 1, o[1] - 1, m.beard);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, 13 + X.b], [cx + 3, 13 + X.b], [cx + 2, hy + 14], [cx - 8, hy + 16], [cx - 15, hy + 9], [cx - 12, hy - 4]], m.cape, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.8, 5.6, m.sleeve);
    c.ell(cx + ln, 20 + b, 7.2, 8, m.armor);
    for (let k = 0; k < 4; k++) c.cap(cx - 3 + ln, 16 + b + k * 2.6, cx + 5 + ln, 16 + b + k * 2.6, 0.45, 0.45, m.armorD, { edge: false, dither: false });   // ribs
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.gold, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 11], [cx + 1, hy + 13], [cx - 7, hy + 10]], m.armorD, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 6 + ln, 14.5 + b, 4.8, 3.8, m.armor); c.ell(cx + 8 + ln, 15 + b, 5, 3.8, m.armor);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 2, hy2 - 5], [hx - 6, hy2 - 9], [hx - 4, hy2 - 13], [hx + 3, hy2 - 12], [hx + 0, hy2 - 9], [hx + 1, hy2 - 6]], m.horn, { tone: 2 });   // back horn
    c.poly([[hx - 5, hy2 - 9], [hx - 4, hy2 - 12], [hx - 2, hy2 - 12], [hx - 2, hy2 - 8]], m.gold, { tone: 2.2, edge: false });                          // horn band
    c.ell(hx + 1, hy2 + 0.5, 6.6, 7.4, m.skin);                                                                                                          // skull
    c.ell(hx + 3, hy2 + 4.5, 5, 3.6, m.skin);
    c.poly([[hx - 1, hy2 + 5], [hx + 9, hy2 + 5.5], [hx + 7, hy2 + 14], [hx + 3, hy2 + 18], [hx - 1, hy2 + 12]], m.beard, { tone: 2.5, g: [-0.4, -1] });   // pointed beard
    c.px(hx + 3, hy2 - 1, m.glow); c.px(hx + 4, hy2 - 1, m.glow); c.px(hx + 7, hy2 - 1, m.glow); c.px(hx + 8, hy2 - 1, m.glow);                            // eyes
    c.px(hx + 4, hy2 - 5, m.glow); c.px(hx + 4, hy2 - 4, m.glow);                                                                                          // forehead gem
    c.cap(hx + 3, hy2 + 4.6, hx + 9, hy2 + 4.6, 0.5, 0.5, m.dark, { edge: false, dither: false });
    for (const k of [0, 1, 2, 3]) c.px(hx + 3.5 + k * 1.6, hy2 + 5.6, m.beard);
    c.px(hx + 7.5, hy2 + 1.5, m.armorD, 1); c.px(hx + 8, hy2 + 2.5, m.armorD, 1);
  },
};
const LICH_POSES = poses({ gripX: 33, wIdle: 0.06 });

// ================================================ SLARK ================================================
const SLARK = {
  sh: 6.6, armR: 3, legR: 3.4, footR: 4.4, handR: 2.5, bracer: null, drop: 3, headDy: 1,
  mats: c => ({
    skin: c.mat('skin', [100, 130, 154]), sleeve: c.mat('sleeve', [100, 130, 154]), leg: c.mat('leg', [68, 92, 114]), boot: c.mat('boot', [52, 70, 88]), skinD: c.mat('skinD', [64, 86, 108]),
    belly: c.mat('belly', [192, 208, 216]), hood: c.mat('hood', [118, 80, 54]), hoodD: c.mat('hoodD', [76, 50, 34]), spike: c.mat('spike', [166, 128, 94]), fin: c.mat('fin', [70, 108, 132]),
    steel: c.mat('steel', [200, 210, 224]), teeth: c.mat('teeth', [246, 244, 232], { flat: true }), eye: c.mat('eye', [255, 200, 40], { flat: true }), dark: c.mat('dark', [16, 20, 28], { flat: true }),
  }),
  weapon(X) {   // curved dagger, reversed grip
    const { c, m, gx, gy, A } = X, h = xf([[0, 6], [0, -1]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.2, 1.2, m.hoodD, { edge: false });
    c.poly(xf([[-1, -2], [1.8, -2], [3.4, -12], [1.4, -17], [-1, -9]], gx, gy, A), m.steel, { tone: 2.8, g: [1, -0.3] });
  },
  back(X) { const { c, m, cx, b, ln } = X; for (let k = 0; k < 3; k++) c.poly([[cx - 3 + ln - k * 2, 13 + b + k * 4], [cx - 11 + ln - k * 2.4, 9 + b + k * 3.6], [cx - 4 + ln - k * 2, 18 + b + k * 4]], m.fin, { tone: 2 }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.2, 5.8, m.skin);
    c.ell(cx + ln, 20 + b, 7.8, 8.2, m.skin);
    c.ell(cx + 2 + ln, 22 + b, 4, 6, m.belly);
    c.poly([[cx - 7, hy], [cx + 7, hy], [cx + 8, hy + 5], [cx + 1, hy + 8], [cx - 7, hy + 5]], m.hoodD, { tone: 2 });
    c.poly([[cx - 8 + ln, 13 + b], [cx + 6 + ln, 12 + b], [cx + 8 + ln, 16 + b], [cx - 6 + ln, 18 + b]], m.hood, { tone: 2.2 });   // hooded mantle
    for (let k = 0; k < 4; k++) c.poly([[cx - 7 + ln + k * 3.5, 13 + b], [cx - 6 + ln + k * 3.5, 7 + b], [cx - 4.5 + ln + k * 3.5, 13 + b]], m.spike, { tone: 2.3, edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 3;
    c.ell(hx - 1, hy2 - 0.5, 8.4, 8.6, m.hood);                                                           // hood
    for (let k = 0; k < 4; k++) c.poly([[hx - 6 + k * 3, hy2 - 6], [hx - 7 + k * 3.4, hy2 - 13 - (k % 2) * 2], [hx - 3 + k * 3, hy2 - 6]], m.spike, { tone: 2.4, edge: false });
    c.ell(hx + 1.5, hy2 + 1, 6, 6.4, m.skin);                                                              // face
    c.poly([[hx + 4, hy2 + 1], [hx + 14, hy2 + 3], [hx + 13, hy2 + 5], [hx + 4, hy2 + 5]], m.skin, { tone: 2.2 });                  // snout
    c.poly([[hx + 4, hy2 + 5], [hx + 13, hy2 + 5], [hx + 11, hy2 + 10], [hx + 4, hy2 + 8]], m.dark, { tone: 0, edge: false });      // open mouth
    for (let k = 0; k < 4; k++) { c.px(hx + 5 + k * 2, hy2 + 5.6, m.teeth); c.px(hx + 5 + k * 2, hy2 + 6.6, m.teeth); c.px(hx + 5 + k * 2, hy2 + 8, m.teeth); }
    c.ell(hx + 4.5, hy2 - 1, 2.2, 2.4, m.eye, { edge: false, dither: false }); c.px(hx + 5, hy2 - 1, m.dark);
  },
};
const SLARK_POSES = poses({ gripX: 30, wIdle: 0.3, windA: -0.6, hitA: 1.5, stand: { hipY: 36, footF: [25, 43], footB: [14, 43], handF: [30, 33], handB: [11, 34] } });

// ================================================ DOOM ================================================
const DOOM = {
  sh: 12.5, armR: 5.4, legR: 5.4, footR: 6, handR: 3.6, drop: 2, headDy: 1, bracer: 'gold',
  mats: c => ({
    skin: c.mat('skin', [176, 170, 66]), sleeve: c.mat('sleeve', [150, 48, 30]), leg: c.mat('leg', [88, 36, 30]), boot: c.mat('boot', [52, 30, 28]), armor: c.mat('armor', [198, 66, 34]),
    armorD: c.mat('armorD', [124, 38, 28]), horn: c.mat('horn', [146, 140, 152]), hornD: c.mat('hornD', [84, 78, 94]), gold: c.mat('gold', [226, 170, 66]), steel: c.mat('steel', [66, 62, 78]),
    fire: c.mat('fire', [255, 140, 40], { flat: true }), fireL: c.mat('fireL', [255, 222, 120], { flat: true }), eye: c.mat('eye', [255, 210, 60], { flat: true }), dark: c.mat('dark', [26, 14, 12], { flat: true }),
  }),
  weapon(X) {   // flaming greatsword
    const { c, m, gx, gy, A } = X, h = xf([[0, 12], [0, -4]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 2, 2, m.boot, { edge: false });
    const g = xf([[-6, -5], [6, -5]], gx, gy, A); c.cap(g[0][0], g[0][1], g[1][0], g[1][1], 1.6, 1.6, m.gold, { edge: false });
    c.poly(xf([[-3.4, -6], [3.4, -6], [5, -26], [0, -36], [-5, -26]], gx, gy, A), m.steel, { tone: 2.2 });
    c.poly(xf([[-1.4, -8], [1.4, -8], [2.2, -26], [0, -32], [-2.2, -26]], gx, gy, A), m.fire, { tone: 0, edge: false });
    for (const [px, py] of [[-5, -18], [5, -22], [-4, -28], [4, -30]]) { const q = xf([[px, py]], gx, gy, A)[0]; c.px(q[0], q[1], m.fireL); }
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 9, hy], [cx + 6, hy], [cx + 4, hy + 12], [cx - 6, hy + 13], [cx - 13, hy + 7]], m.armorD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 13.6, 11, m.armor);
    c.ell(cx + ln, 19 + b, 14.2, 10.4, m.armor);
    c.poly([[cx - 11 + ln, 15 + b], [cx + 12 + ln, 15 + b], [cx + 8, hy + 1], [cx - 9, hy + 1]], m.armorD, { tone: 2.3, g: [-0.5, -0.7] });
    c.ell(cx + 1 + ln, 22 + b, 4.2, 4.2, m.fire, { edge: false, dither: false }); c.ell(cx + 1 + ln, 22 + b, 2, 2, m.fireL, { edge: false, dither: false });   // furnace in the chest
    c.poly([[cx - 11, hy], [cx + 13, hy], [cx + 14, hy + 4], [cx + 2, hy + 9], [cx - 10, hy + 5]], m.gold, { tone: 2.2 });
    c.poly([[cx - 18 + ln, 8 + b], [cx - 8 + ln, 7 + b], [cx - 5 + ln, 19 + b], [cx - 17 + ln, 17 + b]], m.armor, { tone: 2.2 });      // pauldron plates
    c.poly([[cx + 9 + ln, 7 + b], [cx + 19 + ln, 8 + b], [cx + 18 + ln, 18 + b], [cx + 7 + ln, 18 + b]], m.armor, { tone: 2.2 });
    c.poly([[cx - 17 + ln, 8 + b], [cx - 14 + ln, 2 + b], [cx - 10 + ln, 8 + b]], m.horn, { tone: 2.2, edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 2;
    c.poly([[hx - 5, hy2 - 6], [hx - 12, hy2 - 14], [hx - 10, hy2 - 20], [hx - 5, hy2 - 17], [hx - 4, hy2 - 10]], m.horn, { tone: 2.2 });      // left horn
    c.poly([[hx + 3, hy2 - 7], [hx + 4, hy2 - 17], [hx + 10, hy2 - 22], [hx + 11, hy2 - 14], [hx + 8, hy2 - 8]], m.horn, { tone: 2.4 });     // right horn
    c.poly([[hx - 1, hy2 - 8], [hx + 2, hy2 - 8], [hx + 2, hy2 - 3], [hx - 1, hy2 - 3]], m.hornD, { tone: 2 });
    c.ell(hx, hy2, 8.8, 8, m.hornD);                                                                                                         // helm
    c.ell(hx + 3, hy2 + 3, 6.6, 6.4, m.skin);                                                                                                // face
    c.poly([[hx + 1, hy2 - 2.4], [hx + 10, hy2 - 1], [hx + 9, hy2 + 0.6], [hx + 1, hy2 - 0.4]], m.dark, { tone: 0, edge: false });          // brow shadow
    c.px(hx + 3, hy2 - 0.4, m.eye); c.px(hx + 4, hy2 - 0.4, m.eye); c.px(hx + 8, hy2 - 0.4, m.eye);
    c.poly([[hx + 2, hy2 + 5], [hx + 11, hy2 + 5], [hx + 9, hy2 + 11], [hx + 3, hy2 + 10]], m.dark, { tone: 0, edge: false });             // mouth
    for (let k = 0; k < 4; k++) { c.px(hx + 3.4 + k * 2, hy2 + 5.6, m.fireL); c.px(hx + 3.4 + k * 2, hy2 + 9, m.fireL); }
  },
};
const DOOM_POSES = poses({ gripX: 37, wIdle: 0.12, hitA: 1.45 });

// ================================================ DRAGON KNIGHT ================================================
const DK = {
  sh: 9, armR: 4.2, legR: 4.4, footR: 5.2, handR: 3, bracer: 'gold',
  mats: c => ({
    skin: c.mat('skin', [226, 178, 144]), sleeve: c.mat('sleeve', [172, 40, 40]), leg: c.mat('leg', [128, 30, 34]), boot: c.mat('boot', [96, 28, 30]), armor: c.mat('armor', [196, 44, 42]),
    armorD: c.mat('armorD', [122, 28, 34]), gold: c.mat('gold', [236, 192, 84]), goldD: c.mat('goldD', [170, 128, 50]), steel: c.mat('steel', [206, 216, 230]), plume: c.mat('plume', [236, 82, 40]),
    shield: c.mat('shield', [60, 116, 116]), eye: c.mat('eye', [90, 170, 220], { flat: true }), dark: c.mat('dark', [24, 14, 18], { flat: true }),
  }),
  weapon(X) {   // broadsword
    const { c, m, gx, gy, A } = X, h = xf([[0, 8], [0, -2]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.6, 1.6, m.goldD, { edge: false });
    const g = xf([[-5, -3], [5, -3]], gx, gy, A); c.cap(g[0][0], g[0][1], g[1][0], g[1][1], 1.3, 1.3, m.gold, { edge: false });
    c.poly(xf([[-2.2, -4], [2.4, -4], [2.4, -26], [0, -32], [-2.2, -26]], gx, gy, A), m.steel, { tone: 2.7, g: [1, -0.3] });
  },
  backHand(X) {   // kite shield on the back arm
    const { c, m, P } = X, [hx, hy] = P.handB;
    c.poly([[hx - 7, hy - 8], [hx + 3, hy - 8], [hx + 3, hy + 2], [hx - 2, hy + 10], [hx - 7, hy + 2]], m.shield, { tone: 2.2 });
    c.poly([[hx - 7, hy - 8], [hx + 3, hy - 8], [hx + 3, hy - 6], [hx - 7, hy - 6]], m.gold, { tone: 2.3, edge: false });
    c.px(hx - 2, hy - 1, m.gold); c.px(hx - 2, hy, m.gold); c.px(hx - 3, hy - 0.5, m.gold); c.px(hx - 1, hy - 0.5, m.gold);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 7, 14 + X.b], [cx + 3, 14 + X.b], [cx + 2, hy + 14], [cx - 9, hy + 15], [cx - 14, hy + 8]], m.armorD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.6, 6, m.leg);
    c.ell(cx + ln, 20 + b, 8.6, 8.8, m.armor);
    c.poly([[cx - 4 + ln, 14 + b], [cx + 6 + ln, 14 + b], [cx + 4 + ln, 26 + b], [cx - 2 + ln, 26 + b]], m.gold, { tone: 2.5, edge: false });
    c.poly([[cx - 8, hy], [cx + 9, hy], [cx + 9, hy + 2.4], [cx - 8, hy + 2.4]], m.gold, { tone: 2.1 });
    c.poly([[cx - 8, hy + 2.4], [cx + 10, hy + 2.4], [cx + 12, hy + 12], [cx + 2, hy + 14], [cx - 9, hy + 11]], m.armor, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 8 + ln, 14.5 + b, 5.4, 4.2, m.armor); c.ell(cx + 10 + ln, 15 + b, 5.6, 4.2, m.armor);
    c.px(cx - 8 + ln, 14 + b, m.gold, 3); c.px(cx + 10 + ln, 14 + b, m.gold, 3);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 3, hy2 - 8], [hx - 12, hy2 - 12], [hx - 15, hy2 - 3], [hx - 8, hy2 - 3]], m.plume, { tone: 2.2, edge: false });     // plume
    c.ell(hx + 0.5, hy2 + 0.5, 7.4, 8, m.armor);                                                                                      // helm
    c.poly([[hx - 1, hy2 - 8], [hx + 3, hy2 - 17], [hx + 6, hy2 - 8]], m.gold, { tone: 2.5 });                                         // crest
    c.poly([[hx + 1, hy2 - 3], [hx + 8, hy2 - 1.5], [hx + 7, hy2 + 5], [hx + 4, hy2 + 8], [hx + 1, hy2 + 4]], m.skin, { tone: 2.3 });  // face
    c.poly([[hx + 2, hy2 - 3.4], [hx + 9, hy2 - 2], [hx + 8, hy2 - 0.8], [hx + 2, hy2 - 1.6]], m.dark, { tone: 0, edge: false });      // visor slit
    c.px(hx + 4, hy2 - 1, m.eye); c.px(hx + 6, hy2 - 1, m.eye);
    c.poly([[hx + 4, hy2 + 3], [hx + 8, hy2 + 3], [hx + 7, hy2 + 8], [hx + 5, hy2 + 8]], m.gold, { tone: 2.4, edge: false });          // chin guard
  },
};
const DK_POSES = poses({ gripX: 35, wIdle: 0.1, stand: { handB: [10, 30] } });

// ================================================ ANTI-MAGE ================================================
const AM = {
  sh: 7.4, armR: 3.2, legR: 3.5, footR: 4.4, handR: 2.5, bracer: 'robeD',
  mats: c => ({
    skin: c.mat('skin', [216, 140, 72]), sleeve: c.mat('sleeve', [84, 62, 128]), leg: c.mat('leg', [58, 44, 96]), boot: c.mat('boot', [40, 32, 70]), robe: c.mat('robe', [176, 164, 214]),
    robeD: c.mat('robeD', [104, 90, 156]), trim: c.mat('trim', [238, 236, 248]), blade: c.mat('blade', [198, 208, 232]), crest: c.mat('crest', [148, 52, 40]),
    glow: c.mat('glow', [120, 190, 255], { flat: true }), eye: c.mat('eye', [250, 250, 255], { flat: true }), dark: c.mat('dark', [22, 16, 34], { flat: true }),
  }),
  weapon(X) {   // curved blade with a blue glowing edge
    const { c, m, gx, gy, A } = X, h = xf([[0, 8], [0, -1]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.2, 1.2, m.sleeve, { edge: false });
    const g = xf([[-3.6, -2], [3.6, -2]], gx, gy, A); c.cap(g[0][0], g[0][1], g[1][0], g[1][1], 1, 1, m.trim, { edge: false });
    c.poly(xf([[-1.8, -3], [1.8, -3], [3.6, -14], [1.8, -24], [-1.6, -30], [-0.4, -18]], gx, gy, A), m.blade, { tone: 2.8, g: [1, -0.3] });
    const e = xf([[2.4, -6], [3.6, -14], [2.6, -22]], gx, gy, A); c.cap(e[0][0], e[0][1], e[1][0], e[1][1], 0.5, 0.5, m.glow, { edge: false, dither: false }); c.cap(e[1][0], e[1][1], e[2][0], e[2][1], 0.5, 0.5, m.glow, { edge: false, dither: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, 13 + X.b], [cx + 3, 13 + X.b], [cx + 2, hy + 14], [cx - 8, hy + 16], [cx - 14, hy + 8]], m.robeD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.8, 5.6, m.skin);
    c.ell(cx + ln, 20 + b, 7.2, 8, m.sleeve);                                                                                            // dark vest
    c.poly([[cx - 4 + ln, 13 + b], [cx + 5 + ln, 13 + b], [cx + 2 + ln, 24 + b], [cx - 1 + ln, 24 + b]], m.skin, { tone: 2.3, edge: false });   // bare chest V
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.trim, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 10, hy + 12], [cx + 1, hy + 14], [cx - 7, hy + 11]], m.robe, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 5.2, 4, m.robe); c.ell(cx + 9 + ln, 15 + b, 5.2, 4, m.robe);                                            // lavender mantle
    c.cap(cx - 9 + ln, 17 + b, cx + 13 + ln, 17.5 + b, 0.6, 0.6, m.trim, { edge: false, dither: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.ell(hx - 3, hy2 + 2, 8.6, 9, m.robe);                                                                                               // hood
    c.cap(hx - 9, hy2 + 3, hx - 7, hy2 + 11, 1.4, 1.4, m.robeD, { edge: false });
    c.ell(hx + 1, hy2, 6.8, 7.6, m.skin);                                                                                                  // bald skull
    c.poly([[hx - 2, hy2 - 7], [hx + 1, hy2 - 8.4], [hx + 3, hy2 - 3], [hx + 1, hy2 - 1], [hx - 1, hy2 - 3]], m.crest, { tone: 2.2, edge: false });   // red crest tattoo
    c.poly([[hx + 3, hy2 - 2.6], [hx + 9, hy2 - 1.4], [hx + 8, hy2 + 0.2], [hx + 3, hy2 - 0.8]], m.dark, { tone: 0, edge: false });      // brow
    c.px(hx + 4, hy2 - 0.2, m.eye); c.px(hx + 5, hy2 - 0.2, m.eye); c.px(hx + 7, hy2 - 0.2, m.eye);
    c.poly([[hx + 6, hy2 + 0.5], [hx + 9.5, hy2 + 3.4], [hx + 7, hy2 + 3.6]], m.skin, { tone: 2.6, edge: false });                       // nose
    c.cap(hx + 4, hy2 + 5.4, hx + 7.4, hy2 + 5.4, 0.4, 0.4, m.dark, { edge: false, dither: false });
    c.cap(hx - 1, hy2 + 7, hx + 8, hy2 + 7.6, 1, 1.2, m.robeD, { edge: false });                                                          // scarf at the throat
    c.px(hx + 5, hy2 + 2.4, m.crest, 2); c.px(hx + 4, hy2 + 3.2, m.crest, 2);                                                            // cheek tattoo
  },
};
const AM_POSES = poses({ gripX: 33, wIdle: 0.06, windA: -0.5, hitA: 1.45 });

// ================================================ MIRANA ================================================
const MIR = {
  sh: 6.8, armR: 3, legR: 3.4, footR: 4.2, handR: 2.3, bracer: 'armorD',
  mats: c => ({
    skin: c.mat('skin', [238, 208, 190]), sleeve: c.mat('sleeve', [214, 222, 238]), leg: c.mat('leg', [52, 42, 92]), boot: c.mat('boot', [64, 54, 108]), armor: c.mat('armor', [220, 228, 242]),
    armorD: c.mat('armorD', [124, 132, 170]), cape: c.mat('cape', [100, 56, 150]), hair: c.mat('hair', [30, 26, 44]), gold: c.mat('gold', [236, 176, 64]), wood: c.mat('wood', [210, 218, 234]),
    string: c.mat('string', [226, 232, 244], { flat: true }), gem: c.mat('gem', [255, 150, 40], { flat: true }), eye: c.mat('eye', [90, 150, 210], { flat: true }), lip: c.mat('lip', [190, 90, 110], { flat: true }),
  }),
  weapon(X) {   // silver bow
    const { c, m, gx, gy, A } = X, top = xf([[0, -24]], gx, gy, A)[0], bot = xf([[0, 18]], gx, gy, A)[0], mid = xf([[-7, -3]], gx, gy, A)[0];
    c.cap(top[0], top[1], mid[0], mid[1], 1.1, 1.5, m.wood, { edge: false }); c.cap(mid[0], mid[1], bot[0], bot[1], 1.5, 1.1, m.wood, { edge: false });
    c.cap(top[0], top[1], bot[0], bot[1], 0.35, 0.35, m.string, { edge: false, dither: false });
    const tip = xf([[1, -26], [1, 20], [-5, -3]], gx, gy, A); c.px(tip[0][0], tip[0][1], m.gold, 3); c.px(tip[1][0], tip[1][1], m.gold, 3); c.px(tip[2][0], tip[2][1], m.gem);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, 13 + X.b], [cx + 2, 13 + X.b], [cx + 1, hy + 16], [cx - 9, hy + 17], [cx - 15, hy + 10], [cx - 11, hy - 2]], m.cape, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.6, 5.4, m.leg);
    c.ell(cx + ln, 20 + b, 6.8, 7.8, m.armor);
    c.poly([[cx - 3 + ln, 14 + b], [cx + 5 + ln, 14 + b], [cx + 3 + ln, 22 + b], [cx - 1 + ln, 22 + b]], m.gold, { tone: 2.4, edge: false });
    c.ell(cx + 1 + ln, 15.5 + b, 1.4, 1.4, m.gem, { edge: false, dither: false });                                                         // chest gem
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.gold, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 11], [cx + 1, hy + 13], [cx - 7, hy + 10]], m.armor, { tone: 2.2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 4.6, 3.6, m.armor); c.ell(cx + 8 + ln, 15 + b, 4.8, 3.6, m.armor);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 6, hy2 - 3], [hx - 16, hy2 + 8], [hx - 14, hy2 + 22], [hx - 8, hy2 + 18], [hx - 3, hy2 + 7]], m.hair, { tone: 1.8, edge: false });   // long black hair
    c.ell(hx - 1, hy2 - 1, 7.6, 8, m.hair);
    c.ell(hx + 2, hy2 + 1, 5.4, 6.2, m.skin);                                                                                                   // face
    c.poly([[hx - 3, hy2 - 4], [hx + 2, hy2 - 7], [hx + 8, hy2 - 4.4], [hx + 7, hy2 - 3.2], [hx + 2, hy2 - 5], [hx - 2, hy2 - 2.6]], m.armor, { tone: 2.6, edge: false });  // silver tiara
    c.ell(hx + 3, hy2 - 5.8, 1.2, 1.2, m.gem, { edge: false, dither: false });                                                                  // tiara gem
    c.poly([[hx - 2, hy2 - 3], [hx + 1, hy2 - 3], [hx + 1, hy2 + 5], [hx - 4, hy2 + 8]], m.hair, { tone: 2.2, edge: false });                  // side lock
    c.px(hx + 4, hy2 - 0.6, m.eye); c.px(hx + 7, hy2 - 0.6, m.eye); c.px(hx + 5.5, hy2 + 3.6, m.lip);
    c.px(hx + 8, hy2 + 1.2, m.skin, 1);
  },
};
const MIR_POSES = poses({ gripX: 31, wIdle: 0.04, windA: -0.4, hitA: 0.5, stand: { handB: [11, 28] } });

// ================================================ SAND KING ================================================
const SAND = {
  sh: 11.5, armR: 5, legR: 5, footR: 5.8, handR: 3.4, drop: 2, headDy: 2, bracer: 'armorD',
  mats: c => ({
    skin: c.mat('skin', [128, 90, 52]), sleeve: c.mat('sleeve', [170, 128, 72]), leg: c.mat('leg', [144, 104, 58]), boot: c.mat('boot', [104, 72, 42]), armor: c.mat('armor', [194, 150, 86]),
    armorD: c.mat('armorD', [122, 88, 50]), bone: c.mat('bone', [230, 212, 164]), spine: c.mat('spine', [216, 188, 128]),
    eye: c.mat('eye', [120, 255, 90], { flat: true }), teeth: c.mat('teeth', [242, 232, 190], { flat: true }), dark: c.mat('dark', [24, 16, 10], { flat: true }),
  }),
  weapon(X) {   // serrated bone claw-blade
    const { c, m, gx, gy, A } = X, h = xf([[0, 9], [0, -1]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.6, 1.6, m.armorD, { edge: false });
    c.poly(xf([[-2.6, -2], [3, -2], [4.4, -14], [2, -26], [-2, -32], [-1.4, -18]], gx, gy, A), m.bone, { tone: 2.5, g: [1, -0.3] });
    for (const [px, py] of [[4, -8], [4.6, -14], [3.6, -20]]) { const q = xf([[px, py], [px + 3, py + 1.6]], gx, gy, A); c.cap(q[0][0], q[0][1], q[1][0], q[1][1], 0.6, 0.3, m.bone, { edge: false, dither: false }); }
  },
  back(X) {   // scorpion tail arching up behind the shoulders
    const { c, m, cx, b, ln } = X;
    const pts = [[cx - 7 + ln, 28 + b], [cx - 13 + ln, 24 + b], [cx - 17 + ln, 16 + b], [cx - 17 + ln, 8 + b], [cx - 13 + ln, 1 + b], [cx - 7 + ln, -3 + b]];
    for (let k = 0; k < pts.length - 1; k++) c.cap(pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1], 3.2 - k * 0.45, 2.8 - k * 0.45, k & 1 ? m.armorD : m.armor, { edge: true });
    c.poly([[cx - 8 + ln, -3 + b], [cx - 3 + ln, -9 + b], [cx - 1 + ln, -4 + b], [cx - 5 + ln, 0 + b]], m.spine, { tone: 2.6 });     // stinger
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 12.6, 10, m.leg);
    c.ell(cx + ln, 19 + b, 13.4, 10, m.sleeve);
    for (let k = 0; k < 4; k++) c.cap(cx - 8 + ln, 14.5 + b + k * 3.4, cx + 10 + ln, 14.5 + b + k * 3.4, 0.5, 0.5, m.armorD, { edge: false, dither: false });   // chitin segments
    c.poly([[cx - 10, hy], [cx + 12, hy], [cx + 13, hy + 4], [cx + 2, hy + 9], [cx - 9, hy + 5]], m.armorD, { tone: 2 });
    c.poly([[cx - 18 + ln, 7 + b], [cx - 6 + ln, 6 + b], [cx - 5 + ln, 17 + b], [cx - 17 + ln, 16 + b]], m.armor, { tone: 2.3 });          // pauldrons
    c.poly([[cx + 8 + ln, 6 + b], [cx + 19 + ln, 7 + b], [cx + 18 + ln, 17 + b], [cx + 7 + ln, 17 + b]], m.armor, { tone: 2.3 });
    c.poly([[cx - 17 + ln, 7 + b], [cx - 15 + ln, 0 + b], [cx - 11 + ln, 7 + b]], m.spine, { tone: 2.4, edge: false });
    c.poly([[cx + 10 + ln, 6 + b], [cx + 13 + ln, -1 + b], [cx + 16 + ln, 6 + b]], m.spine, { tone: 2.4, edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 2;
    c.poly([[hx - 6, hy2 - 4], [hx - 3, hy2 - 17], [hx + 2, hy2 - 24], [hx + 7, hy2 - 17], [hx + 8, hy2 - 4]], m.armor, { tone: 2.3 });    // tall pointed carapace crest
    c.ell(hx + 0.5, hy2, 8.6, 8.2, m.armor);                                                                                                // skull plate
    c.ell(hx + 3, hy2 + 2.5, 6.4, 6, m.skin);                                                                                               // face
    c.poly([[hx + 1, hy2 - 3], [hx + 10, hy2 - 1.8], [hx + 9, hy2 - 0.4], [hx + 1, hy2 - 1.6]], m.dark, { tone: 0, edge: false });          // brow
    c.px(hx + 3, hy2 - 0.2, m.eye); c.px(hx + 4, hy2 - 0.2, m.eye); c.px(hx + 8, hy2 - 0.2, m.eye); c.px(hx + 3.6, hy2 + 0.8, m.eye);
    c.poly([[hx + 1, hy2 + 4.6], [hx + 12, hy2 + 4.6], [hx + 10, hy2 + 11], [hx + 3, hy2 + 10]], m.dark, { tone: 0, edge: false });          // wide mouth
    for (let k = 0; k < 5; k++) { c.px(hx + 2 + k * 2, hy2 + 5.2, m.teeth); c.px(hx + 2 + k * 2, hy2 + 6.2, m.teeth); c.px(hx + 2.4 + k * 1.8, hy2 + 9.4, m.teeth); }
  },
};
const SAND_POSES = poses({ gripX: 36, wIdle: 0.1, hitA: 1.5 });

// ================================================ CLOCKWERK ================================================
const CLK = {
  sh: 9.6, armR: 4.4, legR: 4.6, footR: 5.4, handR: 3.2, bracer: 'redD',
  mats: c => ({
    skin: c.mat('skin', [168, 176, 190]), sleeve: c.mat('sleeve', [170, 178, 192]), leg: c.mat('leg', [96, 104, 122]), boot: c.mat('boot', [64, 68, 82]), steel: c.mat('steel', [200, 208, 220]),
    steelD: c.mat('steelD', [104, 112, 130]), red: c.mat('red', [188, 46, 42]), redD: c.mat('redD', [112, 28, 32]), gold: c.mat('gold', [236, 180, 62]),
    eyeB: c.mat('eyeB', [130, 214, 255], { flat: true }), eyeG: c.mat('eyeG', [255, 206, 70], { flat: true }), dark: c.mat('dark', [20, 20, 30], { flat: true }),
  }),
  weapon(X) {   // oversized wrench
    const { c, m, gx, gy, A } = X, h = xf([[0, 12], [0, -14]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.8, 1.8, m.steelD, { edge: true });
    const jaw = xf([[0, -20]], gx, gy, A)[0]; c.ell(jaw[0], jaw[1], 6, 6, m.steel, { edge: true });
    const slot = xf([[-2.4, -28], [2.4, -28], [2.4, -19], [-2.4, -19]], gx, gy, A); c.poly(slot, m.dark, { tone: 0, edge: false });
    const r = xf([[0, 6], [0, 2]], gx, gy, A); c.cap(r[0][0], r[0][1], r[1][0], r[1][1], 2.1, 2.1, m.red, { edge: false });
  },
  back(X) {   // big brass cog on the back
    const { c, m, cx, b, ln } = X, gx = cx - 8 + ln, gy = 16 + b;
    for (let k = 0; k < 8; k++) { const an = k * Math.PI / 4; c.cap(gx + Math.cos(an) * 6.4, gy + Math.sin(an) * 6.4, gx + Math.cos(an) * 9.4, gy + Math.sin(an) * 9.4, 1.5, 1.5, m.gold, { edge: false }); }
    c.ell(gx, gy, 7, 7, m.gold); c.ell(gx, gy, 3, 3, m.steelD, { edge: false, dither: false });
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.4, 6, m.leg);
    c.ell(cx + ln, 20 + b, 8.8, 8.6, m.red);
    c.poly([[cx - 6 + ln, 13 + b], [cx + 8 + ln, 13 + b], [cx + 6 + ln, 24 + b], [cx - 4 + ln, 24 + b]], m.steel, { tone: 2.2, g: [-0.5, -0.8] });
    c.ell(cx + 2 + ln, 19 + b, 3.4, 3.4, m.gold, { edge: false }); c.ell(cx + 2 + ln, 19 + b, 1.4, 1.4, m.dark, { edge: false, dither: false });
    for (const [rx, ry] of [[-4, 15], [7, 15], [-3, 25], [6, 25]]) c.px(cx + rx + ln, ry + b, m.dark);                                   // rivets
    c.poly([[cx - 8, hy], [cx + 9, hy], [cx + 9, hy + 2.6], [cx - 8, hy + 2.6]], m.steelD, { tone: 2, edge: false });
    c.poly([[cx - 8, hy + 2.6], [cx + 10, hy + 2.6], [cx + 12, hy + 11], [cx + 2, hy + 13], [cx - 9, hy + 10]], m.red, { tone: 2.1, g: [-0.6, -0.8] });
    c.ell(cx - 8 + ln, 14.5 + b, 5.6, 4.4, m.steel); c.ell(cx + 10 + ln, 15 + b, 5.8, 4.4, m.steel);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 5, hy2 - 4], [hx + 1, hy2 - 19], [hx + 7, hy2 - 4]], m.steel, { tone: 2.5 });                                                // conical helm
    c.ell(hx + 0.5, hy2 + 1, 7.4, 7.6, m.steel);                                                                                                // faceplate
    c.poly([[hx + 1, hy2 - 4], [hx + 9, hy2 - 3], [hx + 8, hy2 + 3], [hx + 1, hy2 + 3]], m.dark, { tone: 0, edge: false });                    // eye band
    c.ell(hx + 3.6, hy2 - 0.4, 1.7, 1.7, m.eyeB, { edge: false, dither: false }); c.ell(hx + 7.2, hy2 - 0.4, 1.5, 1.5, m.eyeG, { edge: false, dither: false });
    c.poly([[hx + 2, hy2 + 4], [hx + 9, hy2 + 4], [hx + 7, hy2 + 9], [hx + 3, hy2 + 9]], m.steelD, { tone: 2.2, edge: false });                // jaw plate
    for (let k = 0; k < 3; k++) c.cap(hx + 3.4 + k * 1.6, hy2 + 5, hx + 3.4 + k * 1.6, hy2 + 8, 0.3, 0.3, m.dark, { edge: false, dither: false });
    c.cap(hx - 7, hy2 - 1, hx - 7, hy2 + 3, 1, 1, m.gold, { edge: false });                                                                    // side bolt
  },
};
const CLK_POSES = poses({ gripX: 36, wIdle: 0.1, hitA: 1.5 });

// ================================================ INVOKER ================================================
const INV = {
  sh: 7.6, armR: 3.2, legR: 3.5, footR: 4.4, handR: 2.5, bracer: 'gold',
  mats: c => ({
    skin: c.mat('skin', [228, 196, 168]), sleeve: c.mat('sleeve', [126, 44, 124]), leg: c.mat('leg', [74, 26, 84]), boot: c.mat('boot', [44, 22, 52]), robe: c.mat('robe', [142, 52, 134]),
    robeD: c.mat('robeD', [84, 28, 92]), hair: c.mat('hair', [238, 234, 226]), gold: c.mat('gold', [228, 180, 72]), cream: c.mat('cream', [234, 224, 202]),
    quas: c.mat('quas', [90, 172, 255], { flat: true }), wex: c.mat('wex', [204, 92, 244], { flat: true }), exort: c.mat('exort', [255, 142, 52], { flat: true }),
    eye: c.mat('eye', [255, 255, 255], { flat: true }), dark: c.mat('dark', [26, 14, 30], { flat: true }),
  }),
  weapon(X) {   // three orbs hovering over the hand: Quas, Wex, Exort
    const { c, m, gx, gy, A } = X, o = xf([[0, -9], [-5, -15], [5, -15]], gx, gy, A);
    c.ell(o[0][0], o[0][1], 2.6, 2.6, m.quas, { edge: false, dither: false });
    c.ell(o[1][0], o[1][1], 2.6, 2.6, m.wex, { edge: false, dither: false });
    c.ell(o[2][0], o[2][1], 2.6, 2.6, m.exort, { edge: false, dither: false });
    for (const q of o) c.px(q[0] - 1, q[1] - 1, m.eye);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, 13 + X.b], [cx + 3, 13 + X.b], [cx + 2, hy + 15], [cx - 9, hy + 17], [cx - 15, hy + 9], [cx - 12, hy - 4]], m.robeD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.8, 5.6, m.sleeve);
    c.ell(cx + ln, 20 + b, 7.2, 8, m.robe);
    c.poly([[cx - 3 + ln, 13 + b], [cx + 5 + ln, 13 + b], [cx + 3 + ln, 26 + b], [cx - 1 + ln, 26 + b]], m.cream, { tone: 2.4, edge: false });   // cream front panel
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.gold, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 10, hy + 13], [cx + 1, hy + 15], [cx - 7, hy + 12]], m.robe, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 4.6, 3.8, m.robe); c.ell(cx + 9 + ln, 15 + b, 4.8, 3.8, m.robe);
    c.cap(cx - 8 + ln, 17 + b, cx + 12 + ln, 17.4 + b, 0.5, 0.5, m.gold, { edge: false, dither: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 7, hy2 - 3], [hx - 9, hy2 + 10], [hx - 4, hy2 + 13], [hx - 1, hy2 + 6]], m.robeD, { tone: 2, edge: false });                   // collar, far side
    c.poly([[hx - 6, hy2 - 4], [hx - 15, hy2 + 8], [hx - 12, hy2 + 22], [hx - 6, hy2 + 18], [hx - 2, hy2 + 8]], m.hair, { tone: 2.6, edge: false });  // long white hair
    c.ell(hx + 1, hy2 - 0.5, 6.8, 7.6, m.hair);
    c.ell(hx + 2.4, hy2 + 1.4, 5.2, 6.2, m.skin);                                                                                                  // face
    c.poly([[hx + 2, hy2 - 4], [hx + 9, hy2 - 2], [hx + 8, hy2 - 0.8], [hx + 2, hy2 - 2.4]], m.hair, { tone: 2.8, edge: false });                  // brow hair line
    c.px(hx + 4, hy2 - 0.4, m.eye); c.px(hx + 5, hy2 - 0.4, m.eye); c.px(hx + 7, hy2 - 0.4, m.eye); c.px(hx + 8, hy2 - 0.4, m.eye);
    c.cap(hx + 5, hy2 + 5, hx + 8, hy2 + 5, 0.4, 0.4, m.dark, { edge: false, dither: false });
    c.poly([[hx + 1, hy2 + 5.5], [hx + 10, hy2 + 5], [hx + 12, hy2 + 14], [hx + 3, hy2 + 14]], m.robe, { tone: 2.2, edge: false });                // high collar, near side
    c.cap(hx + 1, hy2 + 5.6, hx + 11.4, hy2 + 5.2, 0.6, 0.6, m.gold, { edge: false, dither: false });
    c.px(hx + 8.6, hy2 + 1.5, m.skin, 1);
  },
};
const INV_POSES = poses({ gripX: 32, wIdle: 0.05, windA: -0.3, hitA: 0.6 });

// ================================================ VENGEFUL SPIRIT ================================================
const VS = {
  sh: 6.8, armR: 3, legR: 3.4, footR: 4.3, handR: 2.4, bracer: 'red',
  mats: c => ({
    skin: c.mat('skin', [200, 216, 238]), sleeve: c.mat('sleeve', [38, 50, 92]), leg: c.mat('leg', [28, 36, 70]), boot: c.mat('boot', [22, 26, 52]), armor: c.mat('armor', [44, 58, 106]),
    armorD: c.mat('armorD', [22, 28, 58]), hair: c.mat('hair', [224, 234, 248]), red: c.mat('red', [204, 44, 66]), wing: c.mat('wing', [82, 124, 204]), steel: c.mat('steel', [196, 210, 232]),
    eye: c.mat('eye', [255, 84, 110], { flat: true }), dark: c.mat('dark', [12, 14, 30], { flat: true }),
  }),
  weapon(X) {   // dark spear with a red-glowing head
    const { c, m, gx, gy, A } = X, h = xf([[0, 18], [0, -22]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.2, 1.2, m.armorD, { edge: true });
    c.poly(xf([[-2.4, -20], [2.4, -20], [0, -34]], gx, gy, A), m.steel, { tone: 2.7 });
    const g = xf([[0, -22]], gx, gy, A)[0]; c.ell(g[0], g[1], 1.8, 1.8, m.eye, { edge: false, dither: false });
  },
  back(X) {   // ghostly wings
    const { c, m, cx, b, ln } = X;
    c.poly([[cx - 4 + ln, 14 + b], [cx - 16 + ln, 2 + b], [cx - 22 + ln, 6 + b], [cx - 14 + ln, 18 + b], [cx - 6 + ln, 24 + b]], m.wing, { tone: 1.9, edge: false });
    c.poly([[cx - 3 + ln, 16 + b], [cx - 12 + ln, 10 + b], [cx - 18 + ln, 16 + b], [cx - 8 + ln, 24 + b]], m.armor, { tone: 1.6, edge: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, hy], [cx + 3, hy], [cx + 1, hy + 11], [cx - 6, hy + 12], [cx - 11, hy + 7]], m.armorD, { tone: 1.5, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.6, 5.4, m.leg);
    c.ell(cx + ln, 20 + b, 6.8, 7.8, m.armor);
    c.poly([[cx - 3 + ln, 13 + b], [cx + 5 + ln, 13 + b], [cx + 3 + ln, 24 + b], [cx - 1 + ln, 24 + b]], m.red, { tone: 2.3, edge: false });
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.red, { tone: 2, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 11], [cx + 1, hy + 13], [cx - 7, hy + 10]], m.armorD, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 4.6, 3.8, m.armor); c.ell(cx + 8 + ln, 15 + b, 4.8, 3.8, m.armor);
    c.px(cx - 5 + ln, 14 + b, m.red, 3); c.px(cx + 8 + ln, 14 + b, m.red, 3);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 5, hy2 - 3], [hx - 14, hy2 + 8], [hx - 11, hy2 + 18], [hx - 5, hy2 + 13], [hx - 3, hy2 + 5]], m.hair, { tone: 2.4, edge: false });      // silver hair
    c.poly([[hx - 4, hy2 - 6], [hx - 8, hy2 - 17], [hx - 3, hy2 - 13], [hx, hy2 - 8]], m.armorD, { tone: 1.9 });                                         // back horn
    c.ell(hx, hy2 - 0.5, 7.4, 8, m.hair);
    c.ell(hx + 2, hy2 + 1.2, 5.2, 6.2, m.skin);                                                                                                         // face
    c.poly([[hx - 1, hy2 - 6], [hx + 3, hy2 - 16], [hx + 6, hy2 - 8]], m.armorD, { tone: 1.9 });                                                        // front horn
    c.poly([[hx + 2, hy2 - 5], [hx + 8, hy2 - 3], [hx + 7, hy2 - 1.8], [hx + 2, hy2 - 3.6]], m.red, { tone: 2.2, edge: false });                        // red circlet
    c.px(hx + 4, hy2 - 0.2, m.eye); c.px(hx + 5, hy2 - 0.2, m.eye); c.px(hx + 7, hy2 - 0.2, m.eye); c.px(hx + 8, hy2 - 0.2, m.eye);
    c.px(hx + 6, hy2 + 4, m.red, 2);
    c.poly([[hx - 6, hy2 + 2], [hx - 11, hy2 - 1], [hx - 7, hy2 + 5]], m.skin, { tone: 2.4, edge: false });                                            // pointed ear
  },
};
const VS_POSES = poses({ gripX: 31, wIdle: 0.05, windA: -0.5, hitA: 1.3 });

// ================================================ TEMPLAR ASSASSIN ================================================
const TA = {
  sh: 6.8, armR: 3, legR: 3.4, footR: 4.3, handR: 2.4, bracer: 'armorD',
  mats: c => ({
    skin: c.mat('skin', [244, 212, 220]), sleeve: c.mat('sleeve', [238, 200, 218]), leg: c.mat('leg', [74, 54, 108]), boot: c.mat('boot', [46, 34, 76]), armor: c.mat('armor', [246, 218, 230]),
    armorD: c.mat('armorD', [170, 120, 154]), hair: c.mat('hair', [44, 30, 76]), mask: c.mat('mask', [62, 100, 110]), cloak: c.mat('cloak', [108, 70, 150]),
    blade: c.mat('blade', [255, 124, 208], { flat: true }), bladeC: c.mat('bladeC', [255, 224, 246], { flat: true }), eye: c.mat('eye', [110, 232, 255], { flat: true }), gem: c.mat('gem', [255, 90, 160], { flat: true }), dark: c.mat('dark', [24, 16, 40], { flat: true }),
  }),
  weapon(X) {   // psionic blade
    const { c, m, gx, gy, A } = X, h = xf([[0, 6], [0, -1]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1, 1, m.armorD, { edge: false });
    c.poly(xf([[-1.8, -2], [1.8, -2], [2.2, -20], [0, -30], [-2.2, -20]], gx, gy, A), m.blade, { tone: 0, edge: false });
    c.poly(xf([[-0.6, -3], [0.6, -3], [0.8, -20], [0, -26], [-0.8, -20]], gx, gy, A), m.bladeC, { tone: 0, edge: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, 13 + X.b], [cx + 2, 13 + X.b], [cx + 1, hy + 14], [cx - 8, hy + 15], [cx - 14, hy + 8]], m.cloak, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.6, 5.4, m.leg);
    c.ell(cx + ln, 20 + b, 6.8, 7.8, m.armor);
    c.poly([[cx - 3 + ln, 13 + b], [cx + 5 + ln, 13 + b], [cx + 3 + ln, 22 + b], [cx - 1 + ln, 22 + b]], m.armorD, { tone: 2.2, edge: false });
    c.ell(cx + 1 + ln, 16.5 + b, 1.3, 1.3, m.gem, { edge: false, dither: false });
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.armorD, { tone: 2, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 11], [cx + 1, hy + 13], [cx - 7, hy + 10]], m.armor, { tone: 2.2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 4.4, 3.6, m.armor); c.ell(cx + 8 + ln, 15 + b, 4.6, 3.6, m.armor);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 6, hy2 - 3], [hx - 15, hy2 + 6], [hx - 12, hy2 + 16], [hx - 6, hy2 + 12], [hx - 3, hy2 + 4]], m.hair, { tone: 1.8, edge: false });      // dark hair
    c.ell(hx - 1, hy2 - 1, 7.6, 8, m.hair);
    c.ell(hx + 2, hy2 + 1, 5.4, 6.2, m.skin);                                                                                                         // face
    c.poly([[hx - 4, hy2 - 4], [hx + 3, hy2 - 8], [hx + 9, hy2 - 3.4], [hx + 8, hy2 - 2.4], [hx + 3, hy2 - 4.6], [hx - 2, hy2 - 2]], m.hair, { tone: 1.6, edge: false });
    c.px(hx + 4, hy2 - 0.4, m.eye); c.px(hx + 5, hy2 - 0.4, m.eye); c.px(hx + 7, hy2 - 0.4, m.eye); c.px(hx + 8, hy2 - 0.4, m.eye);
    c.poly([[hx + 0.5, hy2 + 1.6], [hx + 9.6, hy2 + 1.6], [hx + 8, hy2 + 8], [hx + 2, hy2 + 8]], m.mask, { tone: 2.2, edge: false });                  // face mask
    c.px(hx + 3, hy2 - 5, m.gem); c.px(hx + 4, hy2 - 5, m.gem);                                                                                        // forehead gem
    c.poly([[hx - 5, hy2 + 1], [hx - 11, hy2 - 3], [hx - 7, hy2 + 4]], m.skin, { tone: 2.4, edge: false });                                          // pointed ear
  },
};
const TA_POSES = poses({ gripX: 32, wIdle: 0.05, windA: -0.6, hitA: 1.5 });

// ================================================ WARLOCK ================================================
const WARL = {
  sh: 8.4, armR: 3.8, legR: 4, footR: 4.8, handR: 2.8, bracer: 'robeD',
  mats: c => ({
    skin: c.mat('skin', [198, 150, 118]), sleeve: c.mat('sleeve', [170, 38, 42]), leg: c.mat('leg', [106, 22, 30]), boot: c.mat('boot', [54, 28, 24]), robe: c.mat('robe', [176, 40, 44]),
    robeD: c.mat('robeD', [100, 20, 30]), beard: c.mat('beard', [238, 234, 224]), gold: c.mat('gold', [228, 178, 70]), wood: c.mat('wood', [94, 66, 46]),
    gem: c.mat('gem', [255, 150, 50], { flat: true }), eye: c.mat('eye', [255, 232, 80], { flat: true }), dark: c.mat('dark', [22, 10, 12], { flat: true }),
  }),
  weapon(X) {   // gnarled staff with a glowing gem
    const { c, m, gx, gy, A } = X, h = xf([[0, 16], [0, -22]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.4, 1.4, m.wood, { edge: true });
    const t = xf([[-3, -22], [3, -22], [4, -30], [0, -33], [-4, -30]], gx, gy, A); c.poly(t, m.gold, { tone: 2.3 });
    const g = xf([[0, -27]], gx, gy, A)[0]; c.ell(g[0], g[1], 2.6, 2.6, m.gem, { edge: false, dither: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 7, 13 + X.b], [cx + 4, 13 + X.b], [cx + 3, hy + 16], [cx - 10, hy + 18], [cx - 16, hy + 10], [cx - 13, hy - 4]], m.robeD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.6, 6, m.sleeve);
    c.ell(cx + ln, 20 + b, 8.4, 8.6, m.robe);
    c.poly([[cx - 6, hy], [cx + 8, hy], [cx + 8, hy + 2.6], [cx - 6, hy + 2.6]], m.gold, { tone: 2.1, edge: false });
    c.poly([[cx - 7, hy + 2.6], [cx + 9, hy + 2.6], [cx + 11, hy + 13], [cx + 1, hy + 15], [cx - 8, hy + 12]], m.robe, { tone: 2, g: [-0.6, -0.8] });
    c.poly([[cx - 4 + ln, 13 + b], [cx + 6 + ln, 13 + b], [cx + 4 + ln, 25 + b], [cx - 2 + ln, 25 + b]], m.robeD, { tone: 2.1, edge: false });
    c.ell(cx - 6 + ln, 14.5 + b, 5.4, 4.2, m.robe); c.ell(cx + 10 + ln, 15 + b, 5.6, 4.2, m.robe);
    c.cap(cx - 10 + ln, 17 + b, cx + 14 + ln, 17.4 + b, 0.5, 0.5, m.gold, { edge: false, dither: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.ell(hx - 1, hy2 - 0.5, 9.6, 10, m.robeD);                                                                                                      // deep hood
    c.poly([[hx - 7, hy2 - 8], [hx - 2, hy2 - 13], [hx + 6, hy2 - 9], [hx + 8, hy2 - 3], [hx - 5, hy2 - 1]], m.robe, { tone: 2.1, edge: false });   // hood top light
    c.ell(hx + 2.4, hy2 + 2, 5.8, 6.6, m.skin);                                                                                                       // face in shadow
    c.poly([[hx + 1, hy2 - 3], [hx + 9, hy2 - 1.6], [hx + 8, hy2 + 0.2], [hx + 1, hy2 - 1.2]], m.dark, { tone: 0, edge: false });                   // heavy brow
    c.px(hx + 3, hy2 - 0.2, m.eye); c.px(hx + 4, hy2 - 0.2, m.eye); c.px(hx + 7, hy2 - 0.2, m.eye); c.px(hx + 8, hy2 - 0.2, m.eye);
    c.poly([[hx - 1, hy2 + 4.5], [hx + 10, hy2 + 4], [hx + 11, hy2 + 13], [hx + 4, hy2 + 19], [hx - 1, hy2 + 12]], m.beard, { tone: 2.6, g: [-0.4, -1] });   // long white beard
    c.cap(hx + 4, hy2 + 4.6, hx + 9, hy2 + 4.4, 0.5, 0.5, m.dark, { edge: false, dither: false });
    c.px(hx + 6, hy2 + 2.6, m.skin, 1);
  },
};
const WARL_POSES = poses({ gripX: 33, wIdle: 0.08, hitA: 1.2 });

// ================================================ SPIRIT BREAKER ================================================
const SB = {
  sh: 12, armR: 5.4, legR: 5.6, footR: 6.2, handR: 3.8, drop: 2, headDy: 2, bracer: 'armorD',
  mats: c => ({
    skin: c.mat('skin', [100, 138, 182]), sleeve: c.mat('sleeve', [90, 126, 172]), leg: c.mat('leg', [74, 104, 148]), boot: c.mat('boot', [52, 64, 94]), armor: c.mat('armor', [78, 66, 70]),
    armorD: c.mat('armorD', [42, 36, 44]), horn: c.mat('horn', [228, 222, 202]), gold: c.mat('gold', [228, 178, 72]), fur: c.mat('fur', [172, 202, 230]),
    eye: c.mat('eye', [255, 72, 60], { flat: true }), teeth: c.mat('teeth', [244, 236, 214], { flat: true }), dark: c.mat('dark', [18, 20, 32], { flat: true }),
  }),
  weapon(X) {   // spiked bone club
    const { c, m, gx, gy, A } = X, h = xf([[0, 12], [0, -4]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 2, 2, m.armorD, { edge: false });
    const k = xf([[0, -14]], gx, gy, A)[0]; c.ell(k[0], k[1], 6, 9, m.armor);
    for (const [px, py] of [[-6, -18], [6, -18], [-7, -12], [7, -12], [0, -24]]) { const q = xf([[px, py], [px * 1.5, py * 1.3 - 2]], gx, gy, A); c.cap(q[0][0], q[0][1], q[1][0], q[1][1], 1.2, 0.4, m.horn, { edge: false, dither: false }); }
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 9, hy], [cx + 6, hy], [cx + 4, hy + 12], [cx - 6, hy + 13], [cx - 13, hy + 7]], m.armorD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 13.6, 11, m.leg);
    c.ell(cx + ln, 19 + b, 14.2, 10.4, m.skin);
    c.ell(cx + 2 + ln, 20 + b, 8, 7.4, m.fur);                                                                                            // pale fur chest
    c.poly([[cx - 10, hy], [cx + 12, hy], [cx + 13, hy + 4], [cx + 2, hy + 9], [cx - 9, hy + 5]], m.armor, { tone: 2 });
    c.poly([[cx - 18 + ln, 8 + b], [cx - 8 + ln, 7 + b], [cx - 5 + ln, 18 + b], [cx - 17 + ln, 17 + b]], m.armor, { tone: 2.2 });            // pauldrons
    c.poly([[cx + 9 + ln, 7 + b], [cx + 19 + ln, 8 + b], [cx + 18 + ln, 18 + b], [cx + 7 + ln, 18 + b]], m.armor, { tone: 2.2 });
    for (const sx of [-15, -11, 12, 16]) c.poly([[cx + sx + ln, 8 + b], [cx + sx + 1.5 + ln, 1 + b], [cx + sx + 3 + ln, 8 + b]], m.horn, { tone: 2.4, edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 2;
    c.poly([[hx - 6, hy2 - 5], [hx - 12, hy2 - 15], [hx - 7, hy2 - 20], [hx - 3, hy2 - 13], [hx - 2, hy2 - 6]], m.horn, { tone: 2.3 });        // back horn
    c.ell(hx, hy2, 9.2, 8.6, m.skin);                                                                                                         // skull
    c.poly([[hx + 1, hy2 - 6], [hx + 5, hy2 - 16], [hx + 12, hy2 - 17], [hx + 9, hy2 - 10], [hx + 7, hy2 - 5]], m.horn, { tone: 2.5 });       // front horn
    c.ell(hx + 8.4, hy2 + 3.4, 6, 5, m.fur);                                                                                                  // big muzzle
    c.poly([[hx + 2, hy2 - 3], [hx + 11, hy2 - 1.4], [hx + 10, hy2 + 0.4], [hx + 2, hy2 - 1.4]], m.dark, { tone: 0, edge: false });          // brow
    c.px(hx + 4, hy2 - 0.4, m.eye); c.px(hx + 5, hy2 - 0.4, m.eye); c.px(hx + 9, hy2 - 0.4, m.eye);
    c.ell(hx + 13, hy2 + 4, 1.4, 1.6, m.dark, { edge: false, dither: false }); c.px(hx + 12, hy2 + 7, m.gold); c.px(hx + 13, hy2 + 8, m.gold); c.px(hx + 14, hy2 + 7, m.gold); c.px(hx + 12, hy2 + 9, m.gold); c.px(hx + 14, hy2 + 9, m.gold);   // nose ring
    c.poly([[hx + 4, hy2 + 7.6], [hx + 14, hy2 + 7.6], [hx + 12, hy2 + 11], [hx + 5, hy2 + 10]], m.dark, { tone: 0, edge: false });          // mouth
    c.px(hx + 5, hy2 + 6.4, m.teeth); c.px(hx + 6, hy2 + 5.4, m.teeth); c.px(hx + 12, hy2 + 6.4, m.teeth); c.px(hx + 6, hy2 + 8.6, m.teeth); c.px(hx + 8, hy2 + 8.6, m.teeth); c.px(hx + 10, hy2 + 8.6, m.teeth);
  },
};
const SB_POSES = poses({ gripX: 37, wIdle: 0.1, hitA: 1.4 });

// ================================================ DEATH PROPHET ================================================
const DP = {
  sh: 6.8, armR: 3, legR: 3.4, footR: 4.3, handR: 2.4, bracer: 'armorD',
  mats: c => ({
    skin: c.mat('skin', [152, 214, 124]), sleeve: c.mat('sleeve', [176, 36, 62]), leg: c.mat('leg', [64, 30, 62]), boot: c.mat('boot', [44, 22, 44]), armor: c.mat('armor', [186, 40, 66]),
    armorD: c.mat('armorD', [100, 20, 46]), hair: c.mat('hair', [104, 230, 176]), bone: c.mat('bone', [234, 226, 202]), wood: c.mat('wood', [96, 56, 70]),
    glow: c.mat('glow', [150, 255, 176], { flat: true }), eye: c.mat('eye', [34, 36, 80], { flat: true }), lip: c.mat('lip', [90, 70, 170], { flat: true }),
  }),
  weapon(X) {   // staff with a ghostly green wisp
    const { c, m, gx, gy, A } = X, h = xf([[0, 16], [0, -22]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.2, 1.2, m.wood, { edge: true });
    const g = xf([[0, -28]], gx, gy, A)[0]; c.ell(g[0], g[1], 3.6, 3.6, m.glow, { edge: false, dither: false });
    c.poly(xf([[-2, -22], [2, -22], [0, -26]], gx, gy, A), m.bone, { tone: 2.4, edge: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, hy], [cx + 3, hy], [cx + 1, hy + 13], [cx - 7, hy + 14], [cx - 12, hy + 8]], m.armorD, { tone: 1.5, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.6, 5.4, m.leg);
    c.ell(cx + ln, 20 + b, 6.8, 7.8, m.armor);
    c.poly([[cx - 3 + ln, 13 + b], [cx + 5 + ln, 13 + b], [cx + 3 + ln, 22 + b], [cx - 1 + ln, 22 + b]], m.bone, { tone: 2.4, edge: false });
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.bone, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 12], [cx + 1, hy + 15], [cx - 7, hy + 11]], m.armor, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 4.6, 3.8, m.armor); c.ell(cx + 8 + ln, 15 + b, 4.8, 3.8, m.armor);
    for (const sx of [-8, 11]) c.poly([[cx + sx + ln, 12 + b], [cx + sx + 2 + ln, 5 + b], [cx + sx + 4 + ln, 12 + b]], m.armorD, { tone: 2, edge: false });   // shoulder spikes
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 5, hy2 - 5], [hx - 18, hy2 - 3], [hx - 17, hy2 + 8], [hx - 8, hy2 + 4], [hx - 3, hy2 + 3]], m.hair, { tone: 2.4, edge: false });   // wind-swept hair
    c.ell(hx - 1, hy2 - 1.5, 7.2, 7.6, m.hair);
    c.ell(hx + 2, hy2 + 1, 5.4, 6.2, m.skin);                                                                                                   // face
    c.poly([[hx - 2, hy2 - 5], [hx + 3, hy2 - 8], [hx + 8, hy2 - 4], [hx + 7, hy2 - 3], [hx + 3, hy2 - 5.4], [hx - 1, hy2 - 3]], m.hair, { tone: 2.6, edge: false });
    c.px(hx + 4, hy2 - 0.4, m.eye); c.px(hx + 7, hy2 - 0.4, m.eye); c.px(hx + 5.4, hy2 + 3.6, m.lip);
    c.poly([[hx - 5, hy2 + 1], [hx - 11, hy2 - 2], [hx - 7, hy2 + 4]], m.skin, { tone: 2.4, edge: false });                                     // pointed ear
  },
};
const DP_POSES = poses({ gripX: 32, wIdle: 0.05, windA: -0.4, hitA: 0.8 });

// ================================================ QUEEN OF PAIN ================================================
const QOP = {
  sh: 6.8, armR: 3, legR: 3.4, footR: 4.3, handR: 2.4, bracer: 'gold',
  mats: c => ({
    skin: c.mat('skin', [152, 172, 204]), sleeve: c.mat('sleeve', [74, 34, 56]), leg: c.mat('leg', [52, 24, 44]), boot: c.mat('boot', [38, 20, 34]), armor: c.mat('armor', [66, 30, 52]),
    armorD: c.mat('armorD', [36, 16, 32]), hair: c.mat('hair', [30, 22, 38]), horn: c.mat('horn', [232, 218, 188]), gold: c.mat('gold', [230, 180, 72]), wing: c.mat('wing', [98, 34, 60]),
    red: c.mat('red', [216, 44, 52], { flat: true }), eye: c.mat('eye', [255, 90, 80], { flat: true }), blade: c.mat('blade', [210, 196, 230], { flat: true }),
  }),
  weapon(X) {   // curved dagger
    const { c, m, gx, gy, A } = X, h = xf([[0, 6], [0, -1]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1, 1, m.gold, { edge: false });
    c.poly(xf([[-1.6, -2], [1.6, -2], [3.2, -12], [1.6, -22], [-1.4, -26], [-0.2, -14]], gx, gy, A), m.blade, { tone: 0, edge: true });
  },
  back(X) {   // bat wings
    const { c, m, cx, b, ln } = X;
    c.poly([[cx - 4 + ln, 13 + b], [cx - 14 + ln, -2 + b], [cx - 22 + ln, 4 + b], [cx - 18 + ln, 10 + b], [cx - 24 + ln, 18 + b], [cx - 14 + ln, 20 + b], [cx - 6 + ln, 26 + b]], m.wing, { tone: 1.8, edge: true });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, hy], [cx + 3, hy], [cx + 1, hy + 11], [cx - 6, hy + 12], [cx - 11, hy + 7]], m.armorD, { tone: 1.5, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.6, 5.4, m.leg);
    c.ell(cx + ln, 20 + b, 6.8, 7.8, m.armor);
    c.poly([[cx - 3 + ln, 13 + b], [cx + 5 + ln, 13 + b], [cx + 3 + ln, 23 + b], [cx - 1 + ln, 23 + b]], m.red, { tone: 0, edge: false });
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.gold, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 11], [cx + 1, hy + 13], [cx - 7, hy + 10]], m.armorD, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 4.6, 3.8, m.armor); c.ell(cx + 8 + ln, 15 + b, 4.8, 3.8, m.armor);
    c.cap(cx - 7 + ln, 13.5 + b, cx + 11 + ln, 13.8 + b, 0.6, 0.6, m.gold, { edge: false, dither: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.poly([[hx - 5, hy2 - 3], [hx - 14, hy2 + 8], [hx - 12, hy2 + 20], [hx - 6, hy2 + 14], [hx - 3, hy2 + 5]], m.hair, { tone: 1.8, edge: false });
    c.ell(hx - 1, hy2 - 1, 7.4, 7.8, m.hair);
    c.poly([[hx - 3, hy2 - 5], [hx - 10, hy2 - 10], [hx - 9, hy2 - 15], [hx - 4, hy2 - 17], [hx - 6, hy2 - 12], [hx - 1, hy2 - 7]], m.horn, { tone: 2.4 });   // curved horns
    c.poly([[hx + 2, hy2 - 6], [hx + 5, hy2 - 11], [hx + 11, hy2 - 15], [hx + 11, hy2 - 10], [hx + 8, hy2 - 6.5]], m.horn, { tone: 2.5 });
    c.ell(hx + 2, hy2 + 1, 5.4, 6.2, m.skin);                                                                                                   // face
    c.poly([[hx - 1, hy2 - 3], [hx + 3, hy2 - 5], [hx + 8, hy2 - 3.4], [hx + 7, hy2 - 2.2], [hx + 3, hy2 - 3.6], [hx, hy2 - 1.8]], m.hair, { tone: 1.6, edge: false });
    c.px(hx + 4, hy2 - 0.4, m.eye); c.px(hx + 5, hy2 - 0.4, m.eye); c.px(hx + 7, hy2 - 0.4, m.eye); c.px(hx + 5.4, hy2 + 3.6, m.red);
    c.poly([[hx - 1, hy2 + 5.5], [hx + 8, hy2 + 5], [hx + 9, hy2 + 8], [hx, hy2 + 8]], m.gold, { tone: 2.2, edge: false });                       // gold collar
  },
};
const QOP_POSES = poses({ gripX: 32, wIdle: 0.05, windA: -0.6, hitA: 1.5 });

// ================================================ SHADOW SHAMAN ================================================
const SS = {
  sh: 8.2, armR: 3.8, legR: 3.8, footR: 4.6, handR: 2.8, drop: 3, headDy: 2, bracer: 'bandage',
  mats: c => ({
    skin: c.mat('skin', [238, 172, 52]), sleeve: c.mat('sleeve', [226, 160, 48]), leg: c.mat('leg', [42, 38, 56]), boot: c.mat('boot', [32, 28, 40]), cloth: c.mat('cloth', [34, 32, 46]),
    clothD: c.mat('clothD', [20, 18, 30]), bandage: c.mat('bandage', [224, 214, 176]), wood: c.mat('wood', [96, 70, 48]), gold: c.mat('gold', [232, 180, 70]),
    eye: c.mat('eye', [255, 255, 255], { flat: true }), teeth: c.mat('teeth', [250, 246, 226], { flat: true }), dark: c.mat('dark', [18, 14, 24], { flat: true }), rune: c.mat('rune', [120, 255, 160], { flat: true }),
  }),
  weapon(X) {   // staff with a rune-lit head
    const { c, m, gx, gy, A } = X, h = xf([[0, 16], [0, -20]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.3, 1.3, m.wood, { edge: true });
    const t = xf([[-3, -20], [3, -20], [4, -27], [0, -31], [-4, -27]], gx, gy, A); c.poly(t, m.gold, { tone: 2.3 });
    const g = xf([[0, -25]], gx, gy, A)[0]; c.ell(g[0], g[1], 1.8, 1.8, m.rune, { edge: false, dither: false });
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, hy], [cx + 4, hy], [cx + 3, hy + 11], [cx - 7, hy + 12], [cx - 12, hy + 6]], m.clothD, { tone: 1.5, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 6.2, 5.8, m.leg);
    c.ell(cx + ln, 20 + b, 8.2, 8.6, m.skin);
    c.poly([[cx - 6 + ln, 13 + b], [cx + 8 + ln, 13 + b], [cx + 6 + ln, 26 + b], [cx - 4 + ln, 26 + b]], m.cloth, { tone: 2, edge: false });   // black vest
    c.poly([[cx - 7, hy], [cx + 8, hy], [cx + 8, hy + 2.6], [cx - 7, hy + 2.6]], m.bandage, { tone: 2.2, edge: false });
    c.poly([[cx - 7, hy + 2.6], [cx + 9, hy + 2.6], [cx + 10, hy + 11], [cx + 1, hy + 13], [cx - 8, hy + 10]], m.cloth, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 7 + ln, 14.5 + b, 5, 4, m.skin); c.ell(cx + 9 + ln, 15 + b, 5.2, 4, m.skin);
    for (const [bx, by] of [[-10, 17], [11, 18]]) c.cap(cx + bx + ln, by + b, cx + bx + 4 + ln, by + 1.4 + b, 0.8, 0.8, m.bandage, { edge: false, dither: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 2;
    c.ell(hx, hy2, 8.4, 8, m.skin);                                                                                                           // big head
    c.poly([[hx - 8, hy2 - 4], [hx + 10, hy2 - 5], [hx + 11, hy2 + 0.6], [hx - 8, hy2 + 1]], m.cloth, { tone: 2, edge: false });               // black mask band across the eyes
    c.cap(hx - 6, hy2 - 8, hx + 4, hy2 + 2, 1.2, 1.2, m.bandage, { edge: false });                                                             // bandage strap
    c.ell(hx + 4, hy2 - 1.6, 1.8, 1.8, m.eye, { edge: false, dither: false }); c.ell(hx + 9, hy2 - 1.2, 1.6, 1.6, m.eye, { edge: false, dither: false });
    c.px(hx + 4.4, hy2 - 1.4, m.dark); c.px(hx + 9.4, hy2 - 1, m.dark);
    c.poly([[hx + 1, hy2 + 3.4], [hx + 11, hy2 + 3], [hx + 11, hy2 + 8], [hx + 6, hy2 + 10], [hx + 1, hy2 + 8]], m.dark, { tone: 0, edge: false });   // wide grin
    for (let k = 0; k < 6; k++) { c.px(hx + 2 + k * 1.6, hy2 + 4, m.teeth); c.px(hx + 2 + k * 1.6, hy2 + 5, m.teeth); c.px(hx + 2.6 + k * 1.4, hy2 + 8.4, m.teeth); }
  },
};
const SS_POSES = poses({ gripX: 33, wIdle: 0.08, hitA: 1.2, stand: { hipY: 36 } });

// ================================================ TINY ================================================
const TINY = {
  sh: 12.4, armR: 5.6, legR: 5.8, footR: 6.4, handR: 4, drop: 2, headDy: 2, bracer: 'armorD',
  mats: c => ({
    skin: c.mat('skin', [152, 152, 162]), sleeve: c.mat('sleeve', [142, 142, 154]), leg: c.mat('leg', [112, 112, 126]), boot: c.mat('boot', [78, 78, 92]), armor: c.mat('armor', [176, 174, 182]),
    armorD: c.mat('armorD', [98, 98, 112]), moss: c.mat('moss', [108, 172, 50]),
    eye: c.mat('eye', [255, 216, 70], { flat: true }), dark: c.mat('dark', [24, 24, 34], { flat: true }),
  }),
  weapon(X) {   // lumpy stone club
    const { c, m, gx, gy, A } = X, h = xf([[0, 12], [0, -6]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 2.4, 2.4, m.armorD, { edge: false });
    const k = xf([[0, -16]], gx, gy, A)[0]; c.ell(k[0], k[1], 8, 10, m.armor);
    const mo = xf([[-3, -20]], gx, gy, A)[0]; c.ell(mo[0], mo[1], 3.4, 2.6, m.moss, { edge: false });
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.6, hy - 3 + b * 0.6, 14, 11.4, m.leg);
    c.ell(cx + ln, 19 + b, 15, 11, m.skin);
    c.ell(cx + 2 + ln, 21 + b, 8.6, 7, m.moss);                                                                                           // mossy belly
    c.poly([[cx - 11, hy], [cx + 13, hy], [cx + 14, hy + 4], [cx + 2, hy + 9], [cx - 10, hy + 5]], m.armorD, { tone: 2 });
    c.poly([[cx - 20 + ln, 8 + b], [cx - 8 + ln, 6 + b], [cx - 5 + ln, 19 + b], [cx - 19 + ln, 18 + b]], m.armor, { tone: 2.2 });          // boulder shoulders
    c.poly([[cx + 9 + ln, 6 + b], [cx + 21 + ln, 8 + b], [cx + 20 + ln, 19 + b], [cx + 7 + ln, 19 + b]], m.armor, { tone: 2.2 });
    c.ell(cx - 13 + ln, 8 + b, 3.4, 2.4, m.moss, { edge: false }); c.ell(cx + 15 + ln, 9 + b, 3, 2.2, m.moss, { edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 2;
    c.poly([[hx - 6, hy2 - 6], [hx - 9, hy2 - 14], [hx - 4, hy2 - 11], [hx - 2, hy2 - 6]], m.armor, { tone: 2.4, edge: false });           // rock spike
    c.poly([[hx + 4, hy2 - 7], [hx + 7, hy2 - 15], [hx + 10, hy2 - 8]], m.armor, { tone: 2.4, edge: false });
    c.ell(hx + 1, hy2, 9.6, 8.6, m.skin);                                                                                                   // boulder head
    c.ell(hx + 0, hy2 - 5, 6.4, 2.6, m.moss, { edge: false });                                                                              // moss on top
    c.poly([[hx + 1, hy2 - 3.4], [hx + 11, hy2 - 2], [hx + 10, hy2 - 0.4], [hx + 1, hy2 - 2]], m.dark, { tone: 0, edge: false });          // heavy brow
    c.px(hx + 3, hy2 - 0.8, m.eye); c.px(hx + 4, hy2 - 0.8, m.eye); c.px(hx + 8, hy2 - 0.8, m.eye); c.px(hx + 9, hy2 - 0.8, m.eye);
    c.poly([[hx - 2, hy2 + 3], [hx + 11, hy2 + 2.6], [hx + 12, hy2 + 12], [hx + 6, hy2 + 20], [hx, hy2 + 13]], m.moss, { tone: 2.4, g: [-0.4, -1] });   // big mossy beard
    c.cap(hx + 4, hy2 + 4.4, hx + 9, hy2 + 4.2, 0.5, 0.5, m.dark, { edge: false, dither: false });
  },
};
const TINY_POSES = poses({ gripX: 38, wIdle: 0.08, hitA: 1.4 });

// ================================================ MEDUSA ================================================
const MED = {
  sh: 6.8, armR: 3, legR: 3.4, footR: 4.3, handR: 2.4, bracer: 'gold',
  mats: c => ({
    skin: c.mat('skin', [176, 204, 118]), sleeve: c.mat('sleeve', [46, 76, 66]), leg: c.mat('leg', [38, 54, 52]), boot: c.mat('boot', [28, 40, 40]), armor: c.mat('armor', [64, 102, 90]),
    armorD: c.mat('armorD', [30, 52, 46]), gold: c.mat('gold', [230, 180, 72]), snake: c.mat('snake', [52, 108, 62]), wood: c.mat('wood', [156, 112, 60]),
    gem: c.mat('gem', [232, 44, 76], { flat: true }), eye: c.mat('eye', [255, 70, 60], { flat: true }), string: c.mat('string', [236, 230, 206], { flat: true }), dark: c.mat('dark', [16, 22, 22], { flat: true }),
  }),
  weapon(X) {   // golden-wood bow
    const { c, m, gx, gy, A } = X, top = xf([[0, -24]], gx, gy, A)[0], bot = xf([[0, 18]], gx, gy, A)[0], mid = xf([[-7, -3]], gx, gy, A)[0];
    c.cap(top[0], top[1], mid[0], mid[1], 1.1, 1.5, m.wood, { edge: false }); c.cap(mid[0], mid[1], bot[0], bot[1], 1.5, 1.1, m.wood, { edge: false });
    c.cap(top[0], top[1], bot[0], bot[1], 0.35, 0.35, m.string, { edge: false, dither: false });
    const tip = xf([[1, -26], [1, 20]], gx, gy, A); c.px(tip[0][0], tip[0][1], m.gold, 3); c.px(tip[1][0], tip[1][1], m.gold, 3);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, hy], [cx + 3, hy], [cx + 1, hy + 13], [cx - 7, hy + 14], [cx - 12, hy + 8]], m.armorD, { tone: 1.5, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.6, 5.4, m.leg);
    c.ell(cx + ln, 20 + b, 6.8, 7.8, m.armor);
    c.poly([[cx - 3 + ln, 13 + b], [cx + 5 + ln, 13 + b], [cx + 3 + ln, 22 + b], [cx - 1 + ln, 22 + b]], m.gold, { tone: 2.4, edge: false });
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.gold, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 12], [cx + 1, hy + 14], [cx - 7, hy + 11]], m.armorD, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 4.6, 3.8, m.armor); c.ell(cx + 8 + ln, 15 + b, 4.8, 3.8, m.armor);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    for (let k = 0; k < 5; k++) {   // snake hair
      const a0 = -2.6 + k * 0.55, bx = hx - 2, by = hy2 - 2, ex = bx + Math.cos(a0) * (10 + k % 2 * 3), ey = by + Math.sin(a0) * (10 + k % 2 * 3);
      c.cap(bx, by, ex, ey, 2.2, 1.2, m.snake, { edge: true }); c.px(ex, ey, m.gem);
    }
    c.ell(hx - 3, hy2 - 1, 5, 6.6, m.snake);
    c.ell(hx + 2, hy2 + 1.2, 5.6, 6.4, m.skin);
    c.px(hx + 4, hy2 - 0.4, m.eye); c.px(hx + 5, hy2 - 0.4, m.eye); c.px(hx + 7, hy2 - 0.4, m.eye); c.px(hx + 8, hy2 - 0.4, m.eye);
    c.px(hx + 4, hy2 - 5, m.gem); c.px(hx + 5, hy2 - 5, m.gem); c.px(hx + 4.4, hy2 - 4, m.gem);
    c.cap(hx + 4, hy2 + 4.6, hx + 7.4, hy2 + 4.6, 0.4, 0.4, m.dark, { edge: false, dither: false });
    c.poly([[hx - 4, hy2 + 1], [hx - 10, hy2 - 2], [hx - 6, hy2 + 4]], m.skin, { tone: 2.4, edge: false });
  },
};
const MED_POSES = poses({ gripX: 31, wIdle: 0.04, windA: -0.4, hitA: 0.5, stand: { handB: [11, 28] } });

// ================================================ BOUNTY HUNTER ================================================
const BH = {
  sh: 6.6, armR: 3, legR: 3.4, footR: 4.4, handR: 2.4, bracer: 'armorD', drop: 3, headDy: 2,
  mats: c => ({
    skin: c.mat('skin', [196, 200, 72]), sleeve: c.mat('sleeve', [96, 70, 52]), leg: c.mat('leg', [60, 46, 44]), boot: c.mat('boot', [44, 34, 34]), armor: c.mat('armor', [112, 78, 56]),
    armorD: c.mat('armorD', [64, 46, 38]), scarf: c.mat('scarf', [204, 46, 54]), steel: c.mat('steel', [206, 212, 226]), gold: c.mat('gold', [230, 180, 72]),
    eye: c.mat('eye', [255, 80, 60], { flat: true }), dark: c.mat('dark', [22, 16, 18], { flat: true }),
  }),
  weapon(X) {   // jitte: jagged blade
    const { c, m, gx, gy, A } = X, h = xf([[0, 6], [0, -1]], gx, gy, A);
    c.cap(h[0][0], h[0][1], h[1][0], h[1][1], 1.2, 1.2, m.armorD, { edge: false });
    c.poly(xf([[-1.8, -2], [1.8, -2], [2.4, -12], [0.4, -20], [-1.8, -12]], gx, gy, A), m.steel, { tone: 2.8, g: [1, -0.3] });
    for (const [px, py] of [[2.6, -7], [2.8, -12]]) { const q = xf([[px, py], [px + 3, py - 1.4]], gx, gy, A); c.cap(q[0][0], q[0][1], q[1][0], q[1][1], 0.8, 0.3, m.steel, { edge: false, dither: false }); }
  },
  back(X) {   // sawblade on the back
    const { c, m, cx, b, ln } = X, gx = cx - 8 + ln, gy = 15 + b;
    for (let k = 0; k < 10; k++) { const an = k * 0.628; c.cap(gx + Math.cos(an) * 6, gy + Math.sin(an) * 6, gx + Math.cos(an) * 9, gy + Math.sin(an) * 9, 1.2, 0.5, m.steel, { edge: false }); }
    c.ell(gx, gy, 6.6, 6.6, m.steel); c.ell(gx, gy, 2.2, 2.2, m.armorD, { edge: false, dither: false });
  },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.8, 5.6, m.leg);
    c.ell(cx + ln, 20 + b, 7.2, 8, m.armor);
    c.poly([[cx - 4 + ln, 13 + b], [cx + 6 + ln, 13 + b], [cx + 4 + ln, 24 + b], [cx - 2 + ln, 24 + b]], m.scarf, { tone: 2.2, edge: false });
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.gold, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 9, hy + 10], [cx + 1, hy + 12], [cx - 7, hy + 9]], m.armorD, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 6 + ln, 14.5 + b, 5, 3.8, m.armor); c.ell(cx + 9 + ln, 15 + b, 5.2, 3.8, m.armor);
    c.poly([[cx - 9 + ln, 13 + b], [cx - 7 + ln, 7 + b], [cx - 4 + ln, 13 + b]], m.steel, { tone: 2.6, edge: false });
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0] + 1, hy2 = hc[1] + 3;
    c.poly([[hx - 5, hy2 - 3], [hx - 14, hy2 - 10], [hx - 10, hy2 + 1]], m.skin, { tone: 2.4 });                                            // big pointed ears
    c.poly([[hx + 4, hy2 - 5], [hx + 10, hy2 - 15], [hx + 12, hy2 - 3]], m.skin, { tone: 2.4 });
    c.ell(hx + 1, hy2 - 0.5, 7.6, 7.6, m.skin);
    c.ell(hx + 3, hy2 + 1, 6, 6, m.skin);
    c.poly([[hx + 1, hy2 - 3], [hx + 10, hy2 - 1.8], [hx + 9, hy2 - 0.4], [hx + 1, hy2 - 1.6]], m.dark, { tone: 0, edge: false });
    c.px(hx + 4, hy2 - 0.4, m.eye); c.px(hx + 5, hy2 - 0.4, m.eye); c.px(hx + 8, hy2 - 0.4, m.eye);
    c.poly([[hx - 1, hy2 + 2.4], [hx + 11, hy2 + 2], [hx + 10, hy2 + 8], [hx + 4, hy2 + 10], [hx - 1, hy2 + 7]], m.scarf, { tone: 2.2, edge: false });   // red mask
    c.px(hx + 7, hy2 + 3, m.armorD, 1);
  },
};
const BH_POSES = poses({ gripX: 30, wIdle: 0.3, windA: -0.6, hitA: 1.5, stand: { hipY: 36, footF: [25, 43], footB: [14, 43], handF: [30, 33], handB: [11, 34] } });

// ================================================ ENIGMA ================================================
const ENI = {
  sh: 7.8, armR: 3.4, legR: 3.6, footR: 4.5, handR: 2.6, bracer: 'rim',
  mats: c => ({
    skin: c.mat('skin', [76, 120, 210]), sleeve: c.mat('sleeve', [46, 42, 118]), leg: c.mat('leg', [30, 28, 84]), boot: c.mat('boot', [20, 18, 56]), robe: c.mat('robe', [62, 50, 146]),
    robeD: c.mat('robeD', [30, 24, 84]), rim: c.mat('rim', [176, 96, 244]), hood: c.mat('hood', [36, 32, 102]),
    glow: c.mat('glow', [160, 130, 255], { flat: true }), eye: c.mat('eye', [255, 196, 255], { flat: true }), dark: c.mat('dark', [10, 8, 30], { flat: true }),
  }),
  weapon(X) {   // black-hole orb
    const { c, m, gx, gy, A } = X, o = xf([[0, -10]], gx, gy, A)[0];
    c.ell(o[0], o[1], 5.6, 5.6, m.rim, { edge: false, dither: false }); c.ell(o[0], o[1], 3.8, 3.8, m.dark, { edge: false, dither: false });
    c.px(o[0] - 2, o[1] - 2, m.eye);
  },
  backSkirt(X) { const { c, m, cx, hy } = X; c.poly([[cx - 6, 13 + X.b], [cx + 3, 13 + X.b], [cx + 2, hy + 15], [cx - 9, hy + 17], [cx - 15, hy + 9], [cx - 12, hy - 4]], m.robeD, { tone: 1.6, edge: false }); },
  body(X) {
    const { c, m, cx, b, ln, hy } = X;
    c.ell(cx + ln * 0.5, 27 + b * 0.5, 5.8, 5.6, m.sleeve);
    c.ell(cx + ln, 20 + b, 7.4, 8.2, m.robe);
    c.cap(cx - 5 + ln, 13 + b, cx + 5 + ln, 25 + b, 0.5, 0.5, m.rim, { edge: false, dither: false }); c.cap(cx + 5 + ln, 13 + b, cx - 5 + ln, 25 + b, 0.5, 0.5, m.rim, { edge: false, dither: false });
    c.poly([[cx - 6, hy], [cx + 7, hy], [cx + 7, hy + 2.4], [cx - 6, hy + 2.4]], m.rim, { tone: 2.1, edge: false });
    c.poly([[cx - 6, hy + 2.4], [cx + 8, hy + 2.4], [cx + 10, hy + 13], [cx + 1, hy + 15], [cx - 7, hy + 12]], m.robe, { tone: 2, g: [-0.6, -0.8] });
    c.ell(cx - 5 + ln, 14.5 + b, 4.8, 3.8, m.hood); c.ell(cx + 9 + ln, 15 + b, 5, 3.8, m.hood);
  },
  head(X) {
    const { c, m, hc } = X, hx = hc[0], hy2 = hc[1];
    c.ell(hx - 1, hy2 - 0.5, 9, 9.4, m.rim);                                                                                                  // aura rim
    c.ell(hx - 1, hy2 - 0.5, 8, 8.4, m.hood);                                                                                                 // hood
    c.poly([[hx - 5, hy2 - 9], [hx + 1, hy2 - 14], [hx + 7, hy2 - 9]], m.hood, { tone: 2, edge: false });
    c.ell(hx + 2.4, hy2 + 1.2, 5, 6.2, m.skin);                                                                                               // blue face
    c.poly([[hx + 1, hy2 - 3], [hx + 8, hy2 - 2], [hx + 7, hy2 - 0.4], [hx + 1, hy2 - 1.6]], m.dark, { tone: 0, edge: false });
    c.px(hx + 3, hy2 - 0.6, m.eye); c.px(hx + 4, hy2 - 0.6, m.eye); c.px(hx + 7, hy2 - 0.6, m.eye);
    c.cap(hx + 3, hy2 + 4, hx + 6.6, hy2 + 4, 0.4, 0.4, m.glow, { edge: false, dither: false });
    c.cap(hx + 5, hy2 + 1, hx + 5, hy2 + 3, 0.3, 0.3, m.glow, { edge: false, dither: false });
  },
};
const ENI_POSES = poses({ gripX: 32, wIdle: 0.06, windA: -0.3, hitA: 0.8 });

// ================================================ output ================================================
function rotCCW(grid) { const H = grid.length, W = grid[0].length, out = []; for (let r = 0; r < W; r++) { let s = ''; for (let c = 0; c < H; c++) s += grid[c][W - 1 - r]; out.push(s); } return out; }
function cropTrim(grid) {
  let rows = grid.slice(); while (rows.length && /^\.*$/.test(rows[0])) rows.shift(); while (rows.length && /^\.*$/.test(rows[rows.length - 1])) rows.pop();
  const w = Math.max(...rows.map(r => r.replace(/\.+$/, '').length)); return rows.map(r => r.slice(0, w));
}
function build(id, spec, ps) {
  const dir = path.join(root, id); fs.mkdirSync(dir, { recursive: true });
  const frames = {}, alloc = { pal: {}, key: {}, n: 0 };
  for (const [f, P] of Object.entries(ps)) frames[f] = humanoid(P, alloc, spec).grid;
  frames.die2 = rotCCW(humanoid({ ...ps.idle, noWeapon: true }, alloc, spec).grid);
  for (const [f, g] of Object.entries(frames)) {
    const keep = f === 'die2' ? cropTrim(g) : (() => { const w = Math.max(...g.map(r => r.replace(/\.+$/, '').length)); return g.map(r => r.slice(0, w)); })();
    fs.writeFileSync(path.join(dir, f + '.txt'), keep.join('\n') + '\n');
  }
  fs.writeFileSync(path.join(dir, 'palette.json'), JSON.stringify(alloc.pal));
}
build('pudge', PUDGE, PUDGE_POSES); build('sven', SVEN, SVEN_POSES); build('crystal_maiden', CM, CM_POSES); build('juggernaut', JUG, JUG_POSES); build('lina', LINA, LINA_POSES); build('sniper', SNIPER, SNIPER_POSES);
build('drow_ranger', DROW, DROW_POSES); build('earthshaker', ES, ES_POSES); build('phantom_assassin', PA, PA_POSES); build('zuus', ZEUS, ZEUS_POSES);
build('tidehunter', TIDE, TIDE_POSES); build('bristleback', BRIS, BRIS_POSES); build('luna', LUNA, LUNA_POSES); build('rubick', RUB, RUB_POSES);
build('kunkka', KUNK, KUNK_POSES); build('windrunner', WR, WR_POSES); build('ogre_magi', OGRE, OGRE_POSES); build('nevermore', SF, SF_POSES);
build('antimage', AM, AM_POSES); build('mirana', MIR, MIR_POSES); build('sand_king', SAND, SAND_POSES); build('rattletrap', CLK, CLK_POSES);
build('invoker', INV, INV_POSES); build('vengefulspirit', VS, VS_POSES); build('templar_assassin', TA, TA_POSES); build('warlock', WARL, WARL_POSES);
build('spirit_breaker', SB, SB_POSES); build('death_prophet', DP, DP_POSES); build('queenofpain', QOP, QOP_POSES); build('shadow_shaman', SS, SS_POSES);
build('tiny', TINY, TINY_POSES); build('medusa', MED, MED_POSES); build('bounty_hunter', BH, BH_POSES); build('enigma', ENI, ENI_POSES);
build('lich', LICH, LICH_POSES); build('slark', SLARK, SLARK_POSES); build('doom_bringer', DOOM, DOOM_POSES); build('dragon_knight', DK, DK_POSES);

// roster: order is the kill-chain order (each killer becomes the next walker)
const roster = [
  { id: 'axe', name: 'Axe', bolt: [255, 110, 50], abilities: ["Berserker's Call", 'Battle Hunger', 'Counter Helix', 'Culling Blade'] },
  { id: 'necrolyte', name: 'Necrophos', bolt: [150, 230, 70], abilities: ['Death Pulse', 'Ghost Shroud', 'Heartstopper Aura', "Reaper's Scythe"] },
  { id: 'pudge', name: 'Pudge', bolt: [200, 120, 80], abilities: ['Meat Hook', 'Rot', 'Flesh Heap', 'Dismember'] },
  { id: 'sven', name: 'Sven', bolt: [90, 170, 255], abilities: ['Storm Hammer', 'Great Cleave', 'Warcry', "God's Strength"] },
  { id: 'crystal_maiden', name: 'Crystal Maiden', bolt: [150, 226, 255], abilities: ['Crystal Nova', 'Frostbite', 'Arcane Aura', 'Freezing Field'] },
  { id: 'juggernaut', name: 'Juggernaut', bolt: [255, 200, 70], abilities: ['Blade Fury', 'Healing Ward', 'Blade Dance', 'Omnislash'] },
  { id: 'lina', name: 'Lina', bolt: [255, 140, 40], abilities: ['Dragon Slave', 'Light Strike Array', 'Fiery Soul', 'Laguna Blade'] },
  { id: 'sniper', name: 'Sniper', bolt: [255, 230, 120], abilities: ['Shrapnel', 'Headshot', 'Take Aim', 'Assassinate'] },
  { id: 'drow_ranger', name: 'Drow Ranger', bolt: [140, 210, 255], abilities: ['Frost Arrows', 'Gust', 'Multishot', 'Marksmanship'] },
  { id: 'earthshaker', name: 'Earthshaker', bolt: [214, 150, 70], abilities: ['Fissure', 'Enchant Totem', 'Aftershock', 'Echo Slam'] },
  { id: 'phantom_assassin', name: 'Phantom Assassin', bolt: [120, 230, 200], abilities: ['Stifling Dagger', 'Phantom Strike', 'Blur', 'Coup de Grace'] },
  { id: 'tidehunter', name: 'Tidehunter', bolt: [60, 200, 170], abilities: ['Gush', 'Kraken Shell', 'Anchor Smash', 'Ravage'] },
  { id: 'bristleback', name: 'Bristleback', bolt: [236, 196, 64], abilities: ['Viscous Nasal Goo', 'Quill Spray', 'Bristleback', 'Warpath'] },
  { id: 'luna', name: 'Luna', bolt: [140, 150, 255], abilities: ['Lucent Beam', 'Moon Glaive', 'Lunar Blessing', 'Eclipse'] },
  { id: 'rubick', name: 'Rubick', bolt: [150, 255, 60], abilities: ['Telekinesis', 'Fade Bolt', 'Arcane Supremacy', 'Spell Steal'] },
  { id: 'kunkka', name: 'Kunkka', bolt: [90, 170, 230], abilities: ['Torrent', 'Tidebringer', 'X Marks the Spot', 'Ghostship'] },
  { id: 'windrunner', name: 'Windranger', bolt: [160, 220, 90], abilities: ['Shackleshot', 'Powershot', 'Windrun', 'Focus Fire'] },
  { id: 'ogre_magi', name: 'Ogre Magi', bolt: [255, 130, 60], abilities: ['Fireblast', 'Ignite', 'Bloodlust', 'Multicast'] },
  { id: 'nevermore', name: 'Shadow Fiend', bolt: [255, 70, 50], abilities: ['Shadowraze', 'Necromastery', 'Presence of the Dark Lord', 'Requiem of Souls'] },
  { id: 'lich', name: 'Lich', bolt: [150, 220, 255], abilities: ['Frost Blast', 'Frost Shield', 'Sinister Gaze', 'Chain Frost'] },
  { id: 'slark', name: 'Slark', bolt: [120, 180, 220], abilities: ['Dark Pact', 'Pounce', 'Essence Shift', 'Shadow Dance'] },
  { id: 'doom_bringer', name: 'Doom', bolt: [255, 130, 40], abilities: ['Devour', 'Scorched Earth', 'Infernal Blade', 'Doom'] },
  { id: 'dragon_knight', name: 'Dragon Knight', bolt: [255, 110, 50], abilities: ['Breathe Fire', 'Dragon Tail', 'Dragon Blood', 'Elder Dragon Form'] },
  { id: 'antimage', name: 'Anti-Mage', bolt: [120, 190, 255], abilities: ['Mana Break', 'Blink', 'Counterspell', 'Mana Void'] },
  { id: 'mirana', name: 'Mirana', bolt: [255, 180, 80], abilities: ['Starstorm', 'Sacred Arrow', 'Leap', 'Moonlight Shadow'] },
  { id: 'sand_king', name: 'Sand King', bolt: [230, 190, 90], abilities: ['Burrowstrike', 'Sand Storm', 'Caustic Finale', 'Epicenter'] },
  { id: 'rattletrap', name: 'Clockwerk', bolt: [255, 200, 70], abilities: ['Battery Assault', 'Power Cogs', 'Rocket Flare', 'Hookshot'] },
  { id: 'invoker', name: 'Invoker', bolt: [200, 92, 244], abilities: ['Cold Snap', 'Tornado', 'Sun Strike', 'Chaos Meteor'] },
  { id: 'vengefulspirit', name: 'Vengeful Spirit', bolt: [255, 84, 110], abilities: ['Magic Missile', 'Wave of Terror', 'Vengeance Aura', 'Nether Swap'] },
  { id: 'templar_assassin', name: 'Templar Assassin', bolt: [255, 124, 208], abilities: ['Refraction', 'Meld', 'Psi Blades', 'Psionic Trap'] },
  { id: 'warlock', name: 'Warlock', bolt: [255, 150, 50], abilities: ['Fatal Bonds', 'Shadow Word', 'Upheaval', 'Chaotic Offering'] },
  { id: 'spirit_breaker', name: 'Spirit Breaker', bolt: [120, 170, 255], abilities: ['Charge of Darkness', 'Bulldoze', 'Greater Bash', 'Nether Strike'] },
  { id: 'death_prophet', name: 'Death Prophet', bolt: [150, 255, 176], abilities: ['Crypt Swarm', 'Silence', 'Spirit Siphon', 'Exorcism'] },
  { id: 'queenofpain', name: 'Queen of Pain', bolt: [255, 90, 120], abilities: ['Shadow Strike', 'Blink', 'Scream of Pain', 'Sonic Wave'] },
  { id: 'shadow_shaman', name: 'Shadow Shaman', bolt: [120, 255, 160], abilities: ['Ether Shock', 'Hex', 'Shackles', 'Mass Serpent Ward'] },
  { id: 'tiny', name: 'Tiny', bolt: [170, 170, 180], abilities: ['Avalanche', 'Toss', 'Tree Grab', 'Grow'] },
  { id: 'medusa', name: 'Medusa', bolt: [120, 255, 120], abilities: ['Split Shot', 'Mystic Snake', 'Mana Shield', 'Stone Gaze'] },
  { id: 'bounty_hunter', name: 'Bounty Hunter', bolt: [255, 200, 70], abilities: ['Shuriken Toss', 'Jinada', 'Shadow Walk', 'Track'] },
  { id: 'enigma', name: 'Enigma', bolt: [176, 96, 244], abilities: ['Malefice', 'Demonic Conversion', 'Midnight Pulse', 'Black Hole'] },
  { id: 'zuus', name: 'Zeus', bolt: [255, 244, 140], abilities: ['Arc Lightning', 'Lightning Bolt', 'Heavenly Jump', "Thundergod's Wrath"] },
];
fs.writeFileSync(path.join(root, 'roster.json'), JSON.stringify(roster, null, 2) + '\n');
console.log('wrote', roster.map(r => r.id).join(', '));
