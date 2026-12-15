// Contact sheet of every frame of every hero. Usage: node gen/sheet.js <out.html>
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'sprites');
const FR = (process.env.SHEET_FRAMES || 'idle,walkA,walkB,atk1,atk2,die1,die2').split(',');
const heroes = fs.readdirSync(root).filter(h => fs.existsSync(path.join(root, h, 'palette.json')));
function load(h, f) {
  const pal = JSON.parse(fs.readFileSync(path.join(root, h, 'palette.json'), 'utf8'));
  const p = path.join(root, h, f + '.txt'); if (!fs.existsSync(p)) return null;
  const lines = fs.readFileSync(p, 'utf8').split(/\r?\n/); while (lines.length && !lines[lines.length - 1]) lines.pop();
  const rows = lines.map(l => { if (l.includes('|')) { const [a, b] = l.split('|'); return a.padEnd(17, '.').slice(0, 17) + b.padEnd(7, '.').slice(0, 7); } return l; });
  const gw = Math.max(46, ...rows.map(r => r.length));
  const full = rows.map(r => r.padEnd(gw, '.')); while (full.length < 48) full.unshift('.'.repeat(gw));
  return full.map(r => [...r].map(ch => (ch !== '.' && pal[ch]) ? pal[ch] : null));
}
let html = '<!DOCTYPE html><html><head><meta charset="utf-8"><style>body{background:#111318;color:#ddd;font:13px system-ui;margin:16px}.row{display:flex;gap:10px;margin-bottom:14px}.c{background:#1c2028;padding:6px;border-radius:6px}canvas{image-rendering:pixelated;display:block}</style></head><body>';
let id = 0;
for (const h of heroes) {
  html += `<h3>${h}</h3><div class="row">`;
  for (const f of FR) {
    const g = load(h, f); if (!g) continue; const P = +process.env.SHEET_P || 4, n = 'c' + id++;
    html += `<div class="c"><div>${f}</div><canvas id="${n}" width="${g[0].length}" height="${g.length}" style="width:${g[0].length * P}px;height:${g.length * P}px"></canvas><script>(()=>{const d=${JSON.stringify(g)};const c=document.getElementById('${n}').getContext('2d');d.forEach((r,y)=>r.forEach((p,x)=>{if(p){c.fillStyle='rgb('+p+')';c.fillRect(x,y,1,1)}}))})()</script></div>`;
  }
  html += '</div>';
}
fs.writeFileSync(process.argv[2], html + '</body></html>');
