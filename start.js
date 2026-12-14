// Starts the app. node:sqlite needs --experimental-sqlite on Node 22.5-22.12,
// and rejects unknown flags on newer Node, so only add the flag when needed.
const { spawn } = require('child_process');
const path = require('path');

let needsFlag = false;
try {
  require('node:sqlite');
} catch (e) {
  needsFlag = true;
}

const args = [...(needsFlag ? ['--experimental-sqlite'] : []), path.join(__dirname, 'server.js')];
const child = spawn(process.execPath, args, { stdio: 'inherit' });
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => child.kill(sig));
}
child.on('exit', (code, signal) => process.exit(signal ? 1 : code ?? 0));
