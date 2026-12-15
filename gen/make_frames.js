// Builds walkA, walkB, atk1, atk2, die1, die2 for the two original heroes from their idle grids.
// The new rows (legs, hammer, staff pose) are drawn by hand below; poses that need a rotation (lying) are rotated from idle.
// Usage: node gen/make_frames.js
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'sprites');
const rd = h => fs.readFileSync(path.join(root, h, 'idle.txt'), 'utf8').split(/\r?\n/).filter((l, i, a) => l.length || i < a.length - 1);
const wr = (h, f, lines) => fs.writeFileSync(path.join(root, h, f + '.txt'), lines.join('\n') + '\n');
const split = l => { if (!l.includes('|')) return [l, '']; const [a, b] = l.split('|'); return [a, b]; };

// ---------- helpers ----------
function toGrid(lines, W = 24) {   // lines (with optional '|') -> array of W-wide strings
  return lines.map(l => { if (l.includes('|')) { const [a, b] = l.split('|'); return a.padEnd(17, '.').slice(0, 17) + b.padEnd(7, '.').slice(0, 7); } return l.padEnd(W, '.').slice(0, W); });
}
function rotCCW(grid) {            // head ends up on the left, front faces up
  const H = grid.length, W = grid[0].length, out = [];
  for (let r = 0; r < W; r++) { let s = ''; for (let c = 0; c < H; c++) s += grid[c][W - 1 - r]; out.push(s); }
  return out;
}
function crop(grid) {              // drop empty rows at the top and empty columns at the right
  let rows = grid.slice(); while (rows.length && /^\.*$/.test(rows[0])) rows.shift(); while (rows.length && /^\.*$/.test(rows[rows.length - 1])) rows.pop();
  const w = Math.max(...rows.map(r => r.replace(/\.+$/, '').length));
  return rows.map(r => r.slice(0, w));
}

function despeckle(grid) {         // drop pixels that touch no other pixel
  return grid.map((r, y) => [...r].map((ch, x) => {
    if (ch === '.') return ch;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue; const n = (grid[y + dy] || '')[x + dx]; if (n && n !== '.') return ch;
    }
    return '.';
  }).join(''));
}
const finish = g => crop(despeckle(g));

// ================= BRAWLER =================
{
  const L = rd('brawler');                                  // 27 lines
  const zone = L.map(l => split(l)[1]), left = L.map(l => split(l)[0]);
  const withLegs = legs => L.map((l, i) => i < 15 ? l : legs[i - 15] + '|' + zone[i]);
  // walk: back leg pushes off, front leg lands (A); legs pass each other, one knee up (B). 12 rows each, feet end on the last row
  wr('brawler', 'walkA', withLegs([
    '......ooapppppo', '.......opppPPpo', '......oppo.oPPpo', '......oppo..oppo', '.....oppo...oPpo', '.....oppo...opPo',
    '.....oPpo...oPpo', '.....oPpo...opo', '....offo....opo', '....offfo..offo', '....ooooo.offfo', '..........ooooo']));
  wr('brawler', 'walkB', withLegs([
    '......ooapppppo', '.......opppPPpo', '.......oppoopPo', '.......oppoopPo', '.......oppoopPo', '.......oppoopPo',
    '.......oPpo.opo', '.......oPpo..opo', '.......oPpo..offo', '.......offo...ooo', '......offffo', '......ooooo']));
  // attack 1: hammer raised overhead (5 extra rows above the head)
  const head5 = ['|.oooooo', '|.ogMMgo', '|.oHmmMo', '|.ogMMgo', '|.oooooo'];
  wr('brawler', 'atk1', head5.concat(L.map((l, i) => left[i] + '|' + (i <= 10 ? '...ww..' : zone[i]))));
  // attack 2: hammer slams down in front
  const slam = ['.oooooo', '.ogMMgo', '.oHmmMo', '.ogMMgo', '.oooooo'];
  wr('brawler', 'atk2', L.map((l, i) => left[i] + '|' + (i <= 10 ? '' : i >= 22 ? slam[i - 22] : zone[i])));
  // die 1: knees buckle, hammer drops
  const upper = left.slice(0, 16).map(l => l + '|');
  wr('brawler', 'die1', upper.concat(['.......oppppppo|', '......offfpppoffo|', '......ooooooooooo|.oMMMMo'].map((l, i) => i === 1 ? l + '.oHmmMo' : l)));
  // die 2: lying on its back, head to the left (rotated from idle without the hammer)
  const body = toGrid(left.map(l => l + '|'));
  wr('brawler', 'die2', finish(rotCCW(body)));
}

// ================= BLIGHTCASTER =================
{
  const L = rd('blightcaster');                              // 28 lines, full width
  const strip = (l, i) => {                                  // cut the staff off the robe rows
    if (i < 8 || i > 23) return l;
    let last = -1; for (let k = 0; k < l.length; k++) if ('cCB'.includes(l[k])) last = k;
    return last < 0 ? l : l.slice(0, last + 2);
  };
  const base = L.map(strip);
  const feet = f => L.slice(0, 25).concat(f);
  // robe sway: the hem rows swing 1px, staff pole stays put
  const sway = dx => L.slice(0, 25).map((l, i) => {
    if (i < 19 || i > 24 || !dx) return l;
    const body = strip(l, i), W = 24, a = Array(W).fill('.');
    for (let k = 0; k < body.length; k++) { const j = k + dx; if (j >= 0 && j < W) a[j] = body[k]; }
    for (let k = body.length; k < l.length; k++) a[k] = l[k];   // staff stays at its columns
    return a.join('').replace(/\.+$/, '');
  });
  wr('blightcaster', 'walkA', sway(1).concat(['.....offo....offfo.', '....offffo..offffo.', '....oooooo..oooooo.']));
  wr('blightcaster', 'walkB', sway(-1).concat(['......offoofffo....', '.....offffffffo....', '.....oooooooooo....']));
  // charge: arm out, small orb gathering at the staff tip
  const charge = base.slice();
  charge[9] = '.....occLcccccCo....g';
  charge[10] = '.....occcccccccCo..gGg';
  charge[11] = '....osoccccgcccCsswGGg';
  charge[12] = '....ssoccccccccCsswgGg';
  charge[13] = '.....soccccccccCo..gg';
  wr('blightcaster', 'atk1', charge);
  // cast: staff thrust forward, orb flares at the tip (rows 11-14)
  const cast = base.slice();
  cast[10] = '.....occcccccccCo...gGg.';
  cast[11] = '....osoccccgcccCsswwgGGg';
  cast[12] = '....ssoccccccccCsswwgGGg';
  cast[13] = '.....soccccccccCo...gGg.';
  wr('blightcaster', 'atk2', cast);
  // die 1: robe slumps (middle rows removed), staff dropped
  wr('blightcaster', 'die1', base.slice(0, 14).concat(base.slice(22)));
  // die 2: lying on its back
  wr('blightcaster', 'die2', finish(rotCCW(toGrid(base))).slice(0, -1));   // last row is the dangling hand, reads as a stray pixel
}
console.log('frames written');
