// Preview a pixel grid. Usage:
//   node gen/preview_grid.js <hero> <frame> [html <out.html>]
// Grid format (sprites/<hero>/<frame>.txt): one row per line, one palette letter per pixel, '.' = transparent.
// A row may be written as "left|right": left padded to 17 columns, right padded to 7 (lets a prop sit beside the body).
// The canvas is 24 px wide; the sprite is bottom-aligned in a 32-row canvas.
const fs = require('fs');
const path = require('path');
const [hero, frame, mode, out] = process.argv.slice(2);
if (!hero || !frame) { console.error('usage: preview_grid.js <hero> <frame> [html out.html]'); process.exit(1); }
const dir = path.join(__dirname, '..', 'sprites', hero);
const pal = JSON.parse(fs.readFileSync(path.join(dir, 'palette.json'), 'utf8'));
const W = 24, H = 32;
const lines = fs.readFileSync(path.join(dir, frame + '.txt'), 'utf8').split(/\r?\n/).filter(l => l.length || true);
while (lines.length && !lines[lines.length - 1]) lines.pop();
let rows = lines.map(l => {
  if (l.includes('|')) { const [a, b] = l.split('|'); return a.padEnd(17, '.').slice(0, 17) + b.padEnd(7, '.').slice(0, 7); }
  return l.padEnd(W, '.').slice(0, W);
});
if (rows.length > H) { console.error(`too many rows: ${rows.length} > ${H}`); process.exit(1); }
while (rows.length < H) rows.unshift('.'.repeat(W));
const bad = new Set();
const px = rows.map(r => [...r].map(ch => { if (ch === '.') return null; if (!pal[ch]) { bad.add(ch); return null; } return pal[ch]; }));
if (bad.size) console.error('unknown palette letters: ' + [...bad].join(' '));
const BG = [22, 24, 30];
if (mode === 'html') {
  const P = 12;
  const data = JSON.stringify(px);
  fs.writeFileSync(out, `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${hero} ${frame}</title>
<style>body{background:#111318;color:#ddd;font:15px system-ui;margin:24px}canvas{image-rendering:pixelated;background:#16181e;border:1px solid #2a2d36}</style></head>
<body><h3>${hero} / ${frame}: ${W}x${H}</h3><canvas id="c" width="${W}" height="${H}" style="width:${W * P}px;height:${H * P}px"></canvas>
<script>const d=${data};const c=document.getElementById('c').getContext('2d');
d.forEach((r,y)=>r.forEach((p,x)=>{if(p){c.fillStyle='rgb('+p+')';c.fillRect(x,y,1,1)}}));</script></body></html>`);
} else {
  for (let y = 0; y < H; y += 2) {
    let line = '';
    for (let x = 0; x < W; x++) {
      const t = px[y][x] || BG, b = px[y + 1][x] || BG;
      line += `\x1b[38;2;${t.join(';')}m\x1b[48;2;${b.join(';')}m▀`;
    }
    console.log(line + '\x1b[0m');
  }
}
