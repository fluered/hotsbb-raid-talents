#!/usr/bin/env node
// Publishes HotsBB Rotation as a release of https://github.com/fluered/hotsbb-rotation, where
// WowUp installs it from (Get Addons > Install from URL). WowUp reads the newest release:
// HotsBBRotation.zip (the addon folder) and release.json (its version and interface number).
//
//   node scripts/rotation/release.js            build check, tests, then publish
//   node scripts/rotation/release.js --dry-run  everything but the upload
//
// The version is VERSION in build.js. A version already released is refused: raise it, rebuild,
// and run this again. Needs the GitHub CLI signed in (gh auth login) and Windows' own tar.exe,
// which writes zip files.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const REPO = 'fluered/hotsbb-rotation';
const DIR = 'HotsBBRotation';
const ROOT = path.join(__dirname, '..', '..');
const GH = process.platform === 'win32' && fs.existsSync('C:/Program Files/GitHub CLI/gh.exe') ? 'C:/Program Files/GitHub CLI/gh.exe' : 'gh';
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:/Windows', 'System32', 'tar.exe') : 'zip';

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', stdio: opts.quiet ? 'pipe' : 'inherit', ...opts });
  if (r.error) throw r.error;
  return r;
}
function fail(msg) { console.error('release: ' + msg); process.exit(1); }

const dry = process.argv.includes('--dry-run');
const addonDir = path.join(ROOT, 'addon', DIR);
const toc = fs.readFileSync(path.join(addonDir, DIR + '.toc'), 'utf8');
const version = (toc.match(/^## Version:\s*(\S+)/m) || [])[1];
const iface = Number((toc.match(/^## Interface:\s*(\d+)/m) || [])[1]);
if (!version || !iface) fail('could not read ## Version / ## Interface from the .toc');
const tag = 'v' + version;

// The built addon must match its sources, and every test must pass.
if (run(process.execPath, [path.join(__dirname, 'build.js'), '--check']).status !== 0) fail('addon/' + DIR + ' is out of date: run build.js');
if (run(process.execPath, [path.join(__dirname, 'test.js')]).status !== 0) fail('tests failed');

if (!dry) {
  const exists = run(GH, ['release', 'view', tag, '--repo', REPO], { quiet: true });
  if (exists.status === 0) fail(`${tag} is already released. Raise VERSION in build.js, rebuild, and run this again.`);
}

// The zip holds the addon folder itself, as WowUp and a by-hand install both expect.
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'hbr-release-'));
const zip = path.join(out, DIR + '.zip');
const files = fs.readdirSync(addonDir).filter(f => f !== 'README.md').map(f => DIR + '/' + f);
const zipped = process.platform === 'win32'
  ? run(TAR, ['-a', '-c', '-f', zip, ...files], { cwd: path.join(ROOT, 'addon') })
  : run(TAR, ['-r', zip, ...files], { cwd: path.join(ROOT, 'addon') });
if (zipped.status !== 0 || !fs.existsSync(zip)) fail('could not write the zip');
fs.writeFileSync(path.join(out, 'release.json'), JSON.stringify({
  releases: [{
    name: 'HotsBB Rotation',
    version,
    filename: DIR + '.zip',
    nolib: false,
    metadata: [{ flavor: 'mainline', interface: iface }],
  }],
}, null, 2) + '\n');
console.log(`${DIR} ${version} (interface ${iface}): ${files.length} files in ${zip}`);

if (dry) { console.log('dry run: not uploaded. Files are in ' + out); process.exit(0); }
const specs = (toc.match(/^## Notes: Next-cast icon for (.*?)\. /m) || [])[1] || '';
const published = run(GH, ['release', 'create', tag, zip, path.join(out, 'release.json'), '--repo', REPO,
  '--title', `HotsBB Rotation ${version}`, '--notes', `Next-cast icon for ${specs}.\n\nInstall with WowUp: Get Addons > Install from URL > https://github.com/${REPO}`]);
if (published.status !== 0) fail('gh release create failed');
console.log(`released ${tag}: https://github.com/${REPO}/releases/tag/${tag}`);
