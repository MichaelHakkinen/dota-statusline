// PHASE 0 THROWAWAY PROBE (node version, works in cmd, PowerShell and Git Bash).
const cols = process.stdout.columns, rows = process.stdout.rows;
let out = `probe start: terminal reports ${cols} columns x ${rows} rows, isTTY=${process.stdout.isTTY}, COLUMNS=${process.env.COLUMNS}\n`;
for (let r = 1; r <= 26; r++) {
  const g = 40 + r * 8;
  let bar = '';
  for (let c = 0; c < 30; c++) bar += `\x1b[38;2;${g};${90 + c * 5};${200 - r * 5}m\x1b[48;2;30;30;${60 + c * 3}m▀`;
  out += `${bar}\x1b[0m ROW ${String(r).padStart(2, '0')}\n`;
}
out += 'probe end\n';
process.stdout.write(out);
