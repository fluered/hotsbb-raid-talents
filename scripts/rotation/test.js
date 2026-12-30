#!/usr/bin/env node
// Runs the addons outside the game, against a stand-in for the WoW client (test/wow-stub.lua).
//
//   node scripts/rotation/test.js            every suite
//   node scripts/rotation/test.js arms       only the suites of one addon
//   node scripts/rotation/test.js --verbose  print every step, not just the totals
//
// A suite is a Lua file in test/ run once per variant (VARIANT is a global the file reads,
// usually the hero tree). Each starts from a fresh Lua state.
const fs = require('fs');
const path = require('path');
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');

const ROOT = path.join(__dirname, '..', '..');
const SUITES = [
  { spec: 'arms', file: 'arms.lua', variants: ['colossus', 'slayer'] },
  { spec: 'prot', file: 'prot.lua', variants: ['colossus', 'thane'] },
  { spec: 'fury', file: 'fury.lua', variants: ['slayer', 'thane'] },
  { spec: 'havoc', file: 'havoc.lua', variants: ['felscarred', 'aldrachi'] },
  { spec: 'havoc', file: 'havoc-opener.lua', variants: ['x'] },
  { spec: 'sv', file: 'sv.lua', variants: ['packleader', 'sentinel'] },
  { spec: 'sub', file: 'sub.lua', variants: ['deathstalker', 'trickster'] },
  { spec: 'ww', file: 'ww.lua', variants: ['shadopan', 'conduit'] },
  { spec: 'aug', file: 'aug.lua', variants: ['chronowarden', 'scalecommander'] },
  { spec: 'mm', file: 'mm.lua', variants: ['darkranger', 'sentinel'] },
];
const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const DIR = 'HotsBBRotation';
// Every spec's rules, loaded together as the game does (the order the .toc lists them).
const RULES = read(path.join(ROOT, 'addon', DIR, DIR + '.toc')).split('\n').filter(l => /^Rules-.*\.lua$/.test(l));

function runSuite(suite, variant, verbose) {
  const { addon, spec } = require('./specs/' + suite.spec);
  // One addon carries every spec; the stand-in client says which spec is being played.
  const fillNames = s => s.split('@DIR@').join(DIR).split('@PFXU@').join(DIR.toUpperCase())
    .split('@PFX@').join(DIR).split('@SPECID@').join(String(spec.specID));
  const L = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(L);
  const out = [];
  // print() is collected inside Lua and read back afterwards, so a passing suite can stay quiet.
  const collect = () => {
    lua.lua_getglobal(L, to_luastring('TEST_OUTPUT'));
    const text = lua.lua_isnil(L, -1) ? '' : to_jsstring(lua.lua_tostring(L, -1));
    lua.lua_pop(L, 1);
    out.length = 0;
    if (text) out.push(...text.replace(/\n$/, '').split('\n'));
  };
  const run = (src, name) => {
    if (lauxlib.luaL_loadbuffer(L, to_luastring(src), null, to_luastring(name))) throw new Error(to_jsstring(lua.lua_tostring(L, -1)));
    lua.lua_pushstring(L, to_luastring(DIR)); // an addon file's first argument is its folder name
    if (lua.lua_pcall(L, 1, 0, 0)) throw new Error(to_jsstring(lua.lua_tostring(L, -1)));
  };
  const label = `${suite.file} (${variant})`;
  try {
    run(`VARIANT='${variant}'\nTEST_OUTPUT=''\nfunction print(...) local t={} for i=1,select('#',...) do t[#t+1]=tostring((select(i,...))) end TEST_OUTPUT=TEST_OUTPUT..table.concat(t,'\\t')..'\\n' end\n` + fillNames(read(path.join(__dirname, 'test', 'wow-stub.lua'))), 'stub');
    for (const f of [...RULES, 'Engine.lua', 'Core.lua']) run(read(path.join(ROOT, 'addon', DIR, f)), '@' + f);
    run(fillNames(read(path.join(__dirname, 'test', 'helpers.lua'))) + read(path.join(__dirname, 'test', suite.file)) + "\nprint('ALL PASS '..n)\n", 'test');
  } catch (e) {
    collect();
    console.log(out.join('\n'));
    console.log(`FAIL  ${label}: ${e.message}`);
    return false;
  }
  collect();
  if (verbose) console.log(out.join('\n'));
  console.log(`ok    ${label}: ${out[out.length - 1]}`);
  return true;
}

// Beast Mastery's tests are older than this runner and bring their own stand-in for the client;
// other standalone test scripts run the same way.
function runScript(file, verbose) {
  const r = require('child_process').spawnSync(process.execPath, [path.join(__dirname, 'test', file), path.join(ROOT, 'addon', 'HotsBBRotation')], { encoding: 'utf8' });
  const lines = (r.stdout || '').trim().split('\n');
  const passed = r.status === 0 && /^ALL PASS/.test(lines[lines.length - 1]);
  if (verbose || !passed) console.log((r.stdout || '') + (r.stderr || ''));
  console.log(`${passed ? 'ok   ' : 'FAIL '} ${file}: ${passed ? lines[lines.length - 1] : 'see above'}`);
  return passed;
}

const args = process.argv.slice(2);
const only = args.filter(a => !a.startsWith('--'));
let failed = 0;
for (const suite of SUITES) {
  if (only.length && !only.includes(suite.spec)) continue;
  for (const variant of suite.variants) if (!runSuite(suite, variant, args.includes('--verbose'))) failed++;
}
if ((!only.length || only.includes('bm')) && !runScript('bm.js', args.includes('--verbose'))) failed++;
// Several addons loaded together, as in the game.
if (!only.length && !runScript('shared-command.js', args.includes('--verbose'))) failed++;
if (failed) { console.error(`${failed} suite(s) failed`); process.exit(1); }
