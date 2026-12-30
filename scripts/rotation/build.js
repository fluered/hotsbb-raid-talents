#!/usr/bin/env node
// Builds HotsBB Rotation: one addon with a priority list for every spec in specs/.
//
//   node scripts/rotation/build.js                 build every addon in specs/
//   node scripts/rotation/build.js --fetch         refresh the priority lists from SimulationCraft first
//   node scripts/rotation/build.js --check         change nothing; fail if any built file is out of date
//
// base/     Core.lua, Engine.lua and addon.toc: the code every addon gets. Change it here, never in addon/.
// specs/    one file per addon: its names, and what is particular to the spec.
// lib/      the compiler that turns a priority list into Rules.lua.
// *.simc    the priority lists, as last fetched.
const fs = require('fs');
const path = require('path');
const { compileSpec, emit, hashOf } = require('./lib/compile');

const ROOT = path.join(__dirname, '..', '..');
const readText = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

// One addon for every spec in specs/: the shared code once, a rules file per spec. The
// spec being played picks its rules in the game.
const DIR = 'HotsBBRotation';
const PREFIX = 'HotsBBRotation';
const VERSION = '0.3.0';
// The separate per-spec addons this one replaced. Their built folders are removed.
const RETIRED = ['HotsBBRotationArmsWarrior', 'HotsBBRotationFuryWarrior', 'HotsBBRotationProtWarrior',
  'HotsBBRotationAugEvoker', 'HotsBBRotationHavocDH', 'HotsBBRotationSubRogue', 'HotsBBRotationSurvivalHunter',
  'HotsBBRotationWindwalker'];

function fill(text, words) {
  return text.replace(/@([A-Za-z]+)@/g, (all, key) => {
    if (!(key in words)) throw new Error(`base file uses @${key}@, which build.js does not know`);
    return words[key];
  });
}

async function compileOne(name, args) {
  const { addon, spec } = require('./specs/' + name);
  if (args.includes('--fetch')) {
    const res = await fetch(spec.url);
    if (!res.ok) throw new Error(`Fetching ${spec.url}: HTTP ${res.status}`);
    fs.writeFileSync(spec.apl, await res.text());
    console.log(`Fetched ${path.relative(ROOT, spec.apl)}`);
  }
  const text = readText(spec.apl);
  spec.rulesGlobal = PREFIX + 'Rules';
  spec.addonMeta = addon;
  const { lists, report } = compileSpec(spec, text);
  const blind = report.filter(r => r.unknown.length);
  console.log(`${addon.label} (${addon.build}): ${report.length} rotation lines, ${blind.length} with a term the addon cannot see`);
  if (args.includes('--verbose')) for (const r of blind) console.log(`  [${r.list}] ${r.raw}\n      unknown: ${r.unknown.join(', ')}`);
  return { name, addon, file: `Rules-${name}.lua`, content: emit(spec, lists, hashOf(text)) };
}

async function main() {
  const args = process.argv.slice(2);
  const all = fs.readdirSync(path.join(__dirname, 'specs')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3)).sort();
  for (const n of args.filter(a => !a.startsWith('--'))) if (!all.includes(n)) throw new Error(`No specs/${n}.js. Known: ${all.join(', ')}`);
  // Every spec goes into the one addon, so every spec is always built.
  const specs = [];
  for (const n of all) specs.push(await compileOne(n, args));
  const words = {
    DIR, PFX: PREFIX, PFXU: PREFIX.toUpperCase(), SL: '/hbr', SLASHLONG: '/' + PREFIX.toLowerCase(), VERSION,
    SPECS: specs.map(s => s.addon.label).join(', '),
    RULESFILES: specs.map(s => s.file).join('\n'),
  };
  const dir = path.join(ROOT, 'addon', DIR);
  const files = {
    'Core.lua': fill(readText(path.join(__dirname, 'base', 'Core.lua')), words),
    'Engine.lua': fill(readText(path.join(__dirname, 'base', 'Engine.lua')), words),
    [DIR + '.toc']: fill(readText(path.join(__dirname, 'base', 'addon.toc')), words),
  };
  for (const s of specs) files[s.file] = s.content;
  const check = args.includes('--check');
  let stale = 0;
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dir, file);
    const current = fs.existsSync(target) ? readText(target) : null;
    if (current === content) continue;
    stale++;
    if (check) { console.error(`  out of date: ${path.relative(ROOT, target)}`); continue; }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(target, content);
    console.log(`  wrote ${path.relative(ROOT, target)}`);
  }
  // Files left from an older layout (the single Rules.lua) and the retired per-spec addons.
  const extra = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => !(f in files) && f !== 'README.md') : [];
  const retired = RETIRED.filter(d => fs.existsSync(path.join(ROOT, 'addon', d)));
  for (const f of extra) { stale++; if (check) console.error(`  left over: addon/${DIR}/${f}`); else { fs.rmSync(path.join(dir, f)); console.log(`  removed addon/${DIR}/${f}`); } }
  for (const d of retired) { stale++; if (check) console.error(`  retired addon still present: addon/${d}`); else { fs.rmSync(path.join(ROOT, 'addon', d), { recursive: true }); console.log(`  removed addon/${d} (now part of ${DIR})`); } }
  console.log(`${DIR} ${VERSION}: ${specs.length} specs; ${stale ? stale + ' change(s) ' + (check ? 'pending' : 'made') : 'up to date'}`);
  if (check && stale) { console.error('Run: node scripts/rotation/build.js'); process.exit(1); }
}

main().catch(e => { console.error(e.message); process.exit(1); });
