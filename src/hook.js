// Hook writer: node hook.js <state>. Writes "<state> <epoch>" atomically to ~/.claude/dota/state.
const fs = require('fs'), path = require('path'), os = require('os');
const dir = path.join(os.homedir(), '.claude', 'dota');
try {
  fs.mkdirSync(dir, { recursive: true });
  const tmp = path.join(dir, 'state.' + process.pid);
  fs.writeFileSync(tmp, `${process.argv[2] || 'idle'} ${Math.floor(Date.now() / 1000)}\n`);
  fs.renameSync(tmp, path.join(dir, 'state'));
} catch (e) { /* never fail a hook */ }
process.exit(0);
