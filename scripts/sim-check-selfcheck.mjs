// Self-check for the Sim Check parser and comparison (lib/simc.ts, lib/simCompare.ts).
//
//   node scripts/sim-check-selfcheck.mjs                 assertions on a built-in SimC fixture
//   node scripts/sim-check-selfcheck.mjs data.json       print what a real Raidbots report parses to
//
// For the second form, download https://www.raidbots.com/reports/<id>/data.json from any
// finished sim. Needs node 22.18+ (it loads the .ts files with node's own type stripping).

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseSimcJson, parseRaidbotsInput, splitSpecialization } from '../lib/simc.ts';
import { compareWithSim, castStatus } from '../lib/simCompare.ts';

const file = process.argv[2];
if (file) {
  const sum = parseSimcJson(JSON.parse(readFileSync(file, 'utf8')), 'local');
  if (!sum) { console.error('No player in that file.'); process.exit(1); }
  const { actions, buffs, ...head } = sum;
  console.log(head);
  console.log('\nActions (executes per fight, damage share):');
  const total = actions.reduce((s, a) => s + a.damage, 0) || 1;
  for (const a of actions.slice().sort((x, y) => y.damage - x.damage)) {
    console.log(`  ${(a.pet ? a.pet + ': ' : '') + a.name}`.padEnd(42), String(a.spellId).padStart(7), a.executes.toFixed(1).padStart(7), `${((100 * a.damage) / total).toFixed(1)}%`.padStart(7), a.auto ? 'auto' : '');
  }
  console.log(`\n${buffs.length} buffs; top uptimes:`);
  for (const b of buffs.slice().sort((x, y) => y.uptimePct - x.uptimePct).slice(0, 15)) console.log(`  ${b.name}`.padEnd(42), `${b.uptimePct.toFixed(1)}%`);
  process.exit(0);
}

// ─── Fixture: the json2 shape SimulationCraft writes, trimmed to what is read ───
const fixture = {
  version: '1100-01',
  sim: {
    options: { fight_style: 'Patchwerk', desired_targets: 1, max_time: 300, iterations: 10000 },
    statistics: { simulation_length: { mean: 300 } },
    players: [{
      name: 'Testwar',
      specialization: 'Fury Warrior',
      collected_data: { dps: { mean: 1_000_000 }, fight_length: { mean: 300 } },
      stats: [
        { name: 'auto_attack_mh', id: 0, type: 'damage', num_executes: { mean: 120 }, compound_amount: 30_000_000 },
        { name: 'auto_attack_oh', id: 0, type: 'damage', num_executes: { mean: 120 }, compound_amount: 15_000_000 },
        { name: 'bloodthirst', spell_name: 'Bloodthirst', id: 23881, type: 'damage', num_executes: { mean: 60 }, compound_amount: 90_000_000 },
        { name: 'rampage', spell_name: 'Rampage', id: 184367, type: 'damage', num_executes: { mean: 30 }, compound_amount: 120_000_000,
          children: [{ name: 'rampage1', id: 184707, type: 'damage', num_executes: { mean: 30 }, compound_amount: 30_000_000 }] },
        { name: 'raging_blow', spell_name: 'Raging Blow', id: 85288, type: 'damage', num_executes: { mean: 45 }, compound_amount: 45_000_000 },
        { name: 'recklessness', spell_name: 'Recklessness', id: 1719, type: 'damage', num_executes: { mean: 3 }, compound_amount: 0 },
        { name: 'potion', id: 0, type: 'damage', num_executes: { mean: 0.5 }, compound_amount: 0 },
        { name: 'bloodbath_heal', id: 1, type: 'heal', num_executes: { mean: 5 }, compound_amount: 9_000_000 },
        { name: 'gruesome_trinket', spell_name: 'Gruesome Syringe', id: 444, type: 'damage', num_executes: { mean: 10 }, compound_amount: 6_000_000 },
      ],
      buffs: [
        { name: 'enrage', spell_name: 'Enrage', spell: 184362, uptime: 80, start_count: { mean: 40 } },
        { name: 'recklessness', spell_name: 'Recklessness', spell: 1719, uptime: 12, start_count: 3 },
      ],
    }],
  },
};

// Input parsing
assert.equal(parseRaidbotsInput('https://www.raidbots.com/simbot/report/kZ3bS1gUuNP7Q2xbYzJ4n9'), 'kZ3bS1gUuNP7Q2xbYzJ4n9');
assert.equal(parseRaidbotsInput('https://www.raidbots.com/reports/kZ3bS1gUuNP7Q2xbYzJ4n9/data.json'), 'kZ3bS1gUuNP7Q2xbYzJ4n9');
assert.equal(parseRaidbotsInput('kZ3bS1gUuNP7Q2xbYzJ4n9'), 'kZ3bS1gUuNP7Q2xbYzJ4n9');
assert.equal(parseRaidbotsInput('https://example.com/x'), null);
assert.deepEqual(splitSpecialization('Beast Mastery Hunter'), { className: 'Hunter', spec: 'Beast Mastery' });
assert.deepEqual(splitSpecialization('Unholy Death Knight'), { className: 'Death Knight', spec: 'Unholy' });

const sim = parseSimcJson(fixture, 't');
assert.ok(sim);
assert.equal(sim.className, 'Warrior');
assert.equal(sim.spec, 'Fury');
assert.equal(sim.dps, 1_000_000);
const melee = sim.actions.find(a => a.name === 'Melee');
assert.ok(melee && melee.auto, 'main and off hand fold into one auto "Melee"');
assert.equal(melee.damage, 45_000_000);
assert.equal(sim.actions.find(a => a.name === 'Rampage').damage, 120_000_000, 'compound amount, children not added twice');
assert.equal(sim.actions.find(a => a.key === 'bloodbath_heal')?.damage ?? 0, 0, 'healing is not damage');
assert.equal(sim.buffs.find(b => b.name === 'Enrage').uptimePct, 80);

// Cast statuses: one press of slack, or a tenth of a busy button.
assert.equal(castStatus(3, 3.4), 'match');
assert.equal(castStatus(2, 3.4), 'under');
assert.equal(castStatus(0, 2), 'missing');
assert.equal(castStatus(55, 60), 'match');
assert.equal(castStatus(50, 60), 'under');
assert.equal(castStatus(70, 60), 'over');

// A 4:00 pull, no deaths: the sim's counts scale by 240/300 = 0.8.
const log = {
  playerName: 'Testwar', className: 'Warrior', spec: 'Fury',
  durationSec: 240, aliveSec: 240, activeSec: 228, outputTotal: 216_000_000,
  casts: [
    { name: 'Bloodthirst', spellId: 23881, icon: 'bt.jpg', total: 47 },   // sim 48 → match
    { name: 'Rampage', spellId: 184367, icon: 'r.jpg', total: 18 },       // sim 24 → under
    { name: 'Raging Blow', spellId: 85288, icon: 'rb.jpg', total: 36 },   // sim 36 → match
    { name: 'Rallying Cry', spellId: 97462, icon: 'rc.jpg', total: 1 },   // not in sim → extra
    // Recklessness never pressed: sim 2.4 → missing
  ],
  damage: [
    { name: 'Melee', spellId: 1, icon: 'm.jpg', total: 40_000_000 },
    { name: 'Bloodthirst', spellId: 23881, icon: 'bt.jpg', total: 70_000_000 },
    { name: 'Rampage', spellId: 184707, icon: 'r.jpg', total: 70_000_000 },   // child id: matched by name
    { name: 'Raging Blow', spellId: 85288, icon: 'rb.jpg', total: 36_000_000 },
    { name: 'Gruesome Syringe', spellId: 444, icon: 'g.jpg', total: 4_000_000 },  // a proc: damage, never cast
  ],
  buffs: [{ name: 'Enrage', spellId: 184362, icon: 'e.jpg', uptimeMs: 150_000 }],
};
const cmp = compareWithSim(sim, log);
const row = n => cmp.casts.find(r => r.name === n);
assert.equal(row('Bloodthirst').expected, 48);
assert.equal(row('Bloodthirst').status, 'match');
assert.equal(row('Rampage').status, 'under');
assert.equal(row('Recklessness').status, 'missing');
assert.equal(row('Melee'), undefined, 'auto attacks are not casts');
assert.equal(cmp.casts.some(r => r.name === 'Potion'), false, 'a sim action under one expected press is dropped');
assert.equal(cmp.casts.some(r => r.name === 'Gruesome Syringe'), false, 'a proc that did damage in the log is not a missed press');
assert.equal(cmp.casts.some(r => /bloodbath/i.test(r.name)), false, 'a healing proc is not a missed press');
assert.deepEqual(cmp.extras.map(r => r.name), ['Rallying Cry']);
assert.equal(Math.round(cmp.dpsPct), 90);
// Presses: min/max over BT 47/48, Ramp 18/24, RB 36/36, Reck 0/2.4 → 101/110.4
assert.equal(cmp.castMatchPct, 91);
const rampDmg = cmp.damage.find(r => r.name === 'Rampage');
// Sim total 306M (heal excluded), log total 220M.
assert.ok(Math.abs(rampDmg.simShare - 12000 / 306) < 0.01 && Math.abs(rampDmg.logShare - 7000 / 220) < 0.01);
assert.ok(cmp.damageMatchPct > 80 && cmp.damageMatchPct < 100, `damage match ${cmp.damageMatchPct}`);
assert.equal(cmp.buffs[0].name, 'Enrage');
assert.equal(Math.round(cmp.buffs[0].logUptime), 63);

console.log('sim check self-check: all assertions passed');
console.log({ dpsPct: cmp.dpsPct.toFixed(1), castMatchPct: cmp.castMatchPct, damageMatchPct: cmp.damageMatchPct, casts: cmp.casts.map(r => `${r.name} ${r.actual}/${r.expected} ${r.status}`) });
