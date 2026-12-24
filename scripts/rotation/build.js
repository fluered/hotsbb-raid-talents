#!/usr/bin/env node
// Builds the rotation addons that share one code base.
//
//   node scripts/rotation/build.js                 build every addon in specs/
//   node scripts/rotation/build.js arms fury       build only these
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

function fill(text, a) {
  const words = {
    DIR: a.dir, PFXU: a.prefix.toUpperCase(), PFX: a.prefix, SLASHLONG: '/' + a.prefix.toLowerCase(), SL: '/' + a.slash,
    LABEL: a.label, SHORT: a.short, BUILD: a.build, ICON: a.icon,
    RANGEEXTRA: a.rangeExtra.join(', '), RANGEEXTRANAMES: a.rangeExtraNames, OVERRIDE: a.overrideExample, RANGENAME: a.rangeName,
    POWERTYPE: String(a.power.type), Power: a.power.Name, power: a.power.name,
  };
  return text.replace(/@([A-Za-z]+)@/g, (all, key) => {
    if (!(key in words)) throw new Error(`base file uses @${key}@, which build.js does not know`);
    return words[key];
  });
}

async function build(name, args) {
  const { addon, spec } = require('./specs/' + name);
  const dir = path.join(ROOT, 'addon', addon.dir);
  if (args.includes('--fetch')) {
    const res = await fetch(spec.url);
    if (!res.ok) throw new Error(`Fetching ${spec.url}: HTTP ${res.status}`);
    fs.writeFileSync(spec.apl, await res.text());
    console.log(`Fetched ${path.relative(ROOT, spec.apl)}`);
  }
  const text = readText(spec.apl);
  spec.rulesGlobal = addon.prefix + 'Rules';
  const { lists, report } = compileSpec(spec, text);
  const blind = report.filter(r => r.unknown.length);
  const files = {
    'Core.lua': fill(readText(path.join(__dirname, 'base', 'Core.lua')), addon),
    'Engine.lua': fill(readText(path.join(__dirname, 'base', 'Engine.lua')), addon),
    [addon.dir + '.toc']: fill(readText(path.join(__dirname, 'base', 'addon.toc')), addon),
    'Rules.lua': emit(spec, lists, hashOf(text)),
  };
  let stale = 0;
  for (const [file, content] of Object.entries(files)) {
    const target = path.join(dir, file);
    const current = fs.existsSync(target) ? readText(target) : null;
    if (current === content) continue;
    stale++;
    if (args.includes('--check')) { console.error(`  out of date: ${path.relative(ROOT, target)}`); continue; }
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(target, content);
    console.log(`  wrote ${path.relative(ROOT, target)}`);
  }
  console.log(`${addon.label} (${addon.build}): ${report.length} rotation lines, ${blind.length} with a term the addon cannot see; ${stale ? stale + ' file(s) ' + (args.includes('--check') ? 'out of date' : 'written') : 'up to date'}`);
  if (args.includes('--verbose')) for (const r of blind) console.log(`  [${r.list}] ${r.raw}\n      unknown: ${r.unknown.join(', ')}`);
  return stale;
}

async function main() {
  const args = process.argv.slice(2);
  const all = fs.readdirSync(path.join(__dirname, 'specs')).filter(f => f.endsWith('.js')).map(f => f.slice(0, -3));
  const names = args.filter(a => !a.startsWith('--'));
  for (const n of names) if (!all.includes(n)) throw new Error(`No specs/${n}.js. Known: ${all.join(', ')}`);
  let stale = 0;
  for (const n of names.length ? names : all) stale += await build(n, args);
  if (args.includes('--check') && stale) { console.error('Run: node scripts/rotation/build.js'); process.exit(1); }
}

main().catch(e => { console.error(e.message); process.exit(1); });
