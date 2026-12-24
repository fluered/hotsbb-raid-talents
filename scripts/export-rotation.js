#!/usr/bin/env node
// Kept only because the CI workflow still calls this file by name. The rotation addons are
// built by scripts/rotation/build.js now; this passes its arguments straight on.
const { spawnSync } = require('child_process');
const path = require('path');
const r = spawnSync(process.execPath, [path.join(__dirname, 'rotation', 'build.js'), ...process.argv.slice(2)], { stdio: 'inherit' });
process.exit(r.status === null ? 1 : r.status);
