#!/usr/bin/env node
// Compiles SimulationCraft's Havoc Demon Hunter priority list into
// addon/HotsBBRotationHavocDH/Rules.lua. A separate addon and a separate script, copied from
// the Blood DK one (export-rotation-havocdh.js); neither touches the other.
//
// Fury is hidden in combat, so it is only bracketed by which spells are affordable.
// Metamorphosis is read from Chaos Strike and Blade Dance turning into Annihilation and
// Death Sweep. Vengeful Retreat, Felblade and The Hunt are part of the rotation here.
//
//   node scripts/export-rotation-havocdh.js            compile the vendored APL snapshot
//   node scripts/export-rotation-havocdh.js --fetch    refresh the snapshot from simc first
//   node scripts/export-rotation-havocdh.js --check    fail if Rules.lua is stale
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'addon', 'HotsBBRotationHavocDH', 'Rules.lua');

const dsAvail = (glow, counter) => ['and', ['glow', glow], ['gt', ['counter', counter], ['num', 0]]];
const SPEC = {
  specID: 577,
  label: 'Havoc Demon Hunter',
  powerName: 'fury',
  apl: path.join(__dirname, 'rotation', 'demonhunter_havoc.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/demonhunter_havoc.simc',
  spells: {
    chaos_strike: [162794],
    annihilation: [201427],
    blade_dance: [188499],
    death_sweep: [210152],
    eye_beam: [198013],
    abyssal_gaze: [452497],
    metamorphosis: [191427],
    essence_break: [258860],
    the_hunt: [370965],
    vengeful_retreat: [198793],
    felblade: [232893],
    immolation_aura: [258920, 452487], // 452487: Consuming Fire, what it becomes in a Fel-Scarred Metamorphosis
    throw_glaive: [185123],
    reavers_glaive: [442294, 1283344],
    fel_rush: [195072], // never shown; followed because it uses up the Inertia trigger
  },
  talents: {
    violent_transformation: 452409, a_fire_inside: 427775, chaotic_transformation: 388112, eternal_hunt: 1270898,
    burning_wound: 391189, screaming_brutality: 1220506, initiative: 388108, inertia: 427640, demonic: 213410,
  },
  heroTrees: { felscarred: 452402, aldrachi_reaver: 442290 },
  // Cooldowns the rules compare against a number: timed from my own cast, since the game
  // hides the time left. Resets and talent cuts make these an upper bound.
  cooldownModel: { eye_beam: { model: 'cast', base: 30 }, metamorphosis: { model: 'cast', base: 120 }, blade_dance: { model: 'hasted', base: 15 }, death_sweep: { model: 'hasted', base: 9 } },
  rechargeCuts: [],
  buffs: {
    essence_break: { gain: ['essence_break'], duration: 4 },
    // Just jumped back with Vengeful Retreat and not yet returned to the target.
    retreated: { gain: ['vengeful_retreat'], lose: ['felblade', 'fel_rush', 'metamorphosis', 'the_hunt'], duration: 4 },
    initiative: { gain: ['vengeful_retreat'], duration: 5, talent: 388108 },
    // Vengeful Retreat and The Hunt arm Inertia; Felblade or Fel Rush sets it off.
    inertia_trigger: { gain: ['vengeful_retreat', 'the_hunt'], lose: ['felblade', 'fel_rush'], duration: 12, talent: 427640 },
    eternal_hunt: { gain: ['eye_beam', 'abyssal_gaze'], lose: ['blade_dance', 'death_sweep'], duration: 12, talent: 1270901 },
    // Reaver's Glaive empowers the next Chaos Strike and the next Blade Dance.
    rending_strike: { gain: ['reavers_glaive'], lose: ['chaos_strike', 'annihilation'], duration: 30 },
    glaive_flurry: { gain: ['reavers_glaive'], lose: ['blade_dance', 'death_sweep'], duration: 30 },
  },
  glows: {
    // Buttons that turn into another spell: the one sure sign of Metamorphosis and of a
    // Reaver's Glaive being ready.
    annihilation: { spells: [], max: 1, override: { bases: [162794], to: 201427 } },
    death_sweep: { spells: [], max: 1, override: { bases: [188499], to: 210152 } },
    abyssal_gaze: { spells: [], max: 1, override: { bases: [198013], to: 452497 } },
    reavers_glaive: { spells: [442294, 1283344], max: 1, override: { bases: [185123], to: 442294 } },
  },
  // Demonsurge (Fel-Scarred): entering Metamorphosis, by the button or by Eye Beam, readies a
  // Demonsurge on Annihilation and Death Sweep; using the spell spends it.
  counters: {
    ds_annihilation: {
      max: 1, duration: 30,
      gain: [{ cast: 'metamorphosis', min: 1, max: 1, talent: 452402 }, { cast: 'eye_beam', min: 1, max: 1, talent: 452402 },
        { cast: 'abyssal_gaze', min: 1, max: 1, talent: 452402 }],
      spend: [{ cast: 'annihilation', n: 1 }],
    },
    ds_death_sweep: {
      max: 1, duration: 30,
      gain: [{ cast: 'metamorphosis', min: 1, max: 1, talent: 452402 }, { cast: 'eye_beam', min: 1, max: 1, talent: 452402 },
        { cast: 'abyssal_gaze', min: 1, max: 1, talent: 452402 }],
      spend: [{ cast: 'death_sweep', n: 1 }],
    },
    // Only the Metamorphosis button readies the one on Immolation Aura (Consuming Fire).
    ds_immolation: {
      max: 1, duration: 30,
      gain: [{ cast: 'metamorphosis', min: 1, max: 1, talent: 452415 }],
      spend: [{ cast: 'immolation_aura', n: 1 }],
    },
  },
  learned: {
    eye_beam: 198013, essence_break: 258860, the_hunt: 370965, vengeful_retreat: 198793, felblade: 232893,
    reavers_glaive: 442290, abyssal_gaze: 452415,
  },
  needs: {
    annihilation: { glow: 'annihilation' }, death_sweep: { glow: 'death_sweep' },
    abyssal_gaze: { glow: 'abyssal_gaze' }, reavers_glaive: { glow: 'reavers_glaive' },
  },
  hiddenBy: { chaos_strike: 'annihilation', blade_dance: 'death_sweep', eye_beam: 'abyssal_gaze', throw_glaive: 'reavers_glaive' },
  usableDuring: { felblade: 'retreated' },
  passiveWith: {},
  aliases: {},
  noWait: [],
  altSpell: {},
  durations: {},
  rangeSpell: 162794, // Chaos Strike: an enemy in its range is in melee
  powerAnchors: [
    { spell: 198013, cost: 30 },  // Eye Beam
    { spell: 188499, cost: 35 },  // Blade Dance
    { spell: 162794, cost: 40 },  // Chaos Strike
  ],
  assume: {},
  resolve(id, p, ctx) {
    if (id === 'action.annihilation.demonsurge_available') return dsAvail('annihilation', 'ds_annihilation');
    if (id === 'action.death_sweep.demonsurge_available') return dsAvail('death_sweep', 'ds_death_sweep');
    if (id === 'action.immolation_aura.demonsurge_available') return dsAvail('annihilation', 'ds_immolation');
    if (id === 'buff.reavers_glaive.up') return ['glow', 'reavers_glaive'];
    // After the first empowered strike the mark stands at 1; the addon cannot see it.
    if (id === 'debuff.reavers_mark.stack') return ['num', 1];
    // The sim's own default: Burning Wound is spread by changing target, not by Throw Glaive.
    if (id === 'variable.tab_target_burning_wound') return ['num', 1];
    if (id === 'active_dot.burning_wound') return ctx.unk();
    if (id === 'buff.demonsurge.remains') return ctx.unk();
    // The icon shows the next press, which happens as the global cooldown ends.
    if (id === 'gcd.remains') return ['num', 0];
  },
  // Always false with the sim's default (Burning Wound is spread by changing target), and it
  // uses an operator the compiler has no need for.
  skipLine(line) { return line.action === 'throw_glaive' && JSON.stringify(line).includes('active_dot.burning_wound'); },
  // The one place this addon leaves the sim's list. Vengeful Retreat itself keeps the sim's
  // timing (around Eye Beam and Metamorphosis).
  patchApl(text) {
    const from = 'actions+=/vengeful_retreat,use_off_gcd=1,if=';
    if (text.split(from).length !== 2) throw new Error('Vengeful Retreat line not found in the Havoc list');
    // Vengeful Retreat throws you out of melee. Unless Metamorphosis is the next press (it
    // sits higher in the list and lands you back on the target), Felblade is shown next to
    // get back in. Also asked for by the player; the sim does not model the distance.
    const lines = text.split('\n');
    const i = lines.findIndex(l => l.startsWith(from));
    const retreat = lines[i];
    lines[i] = 'actions+=/felblade,if=buff.retreated.up';
    // Vengeful Retreat is off the global cooldown. The sim fires such a line during the
    // global cooldown of the press before it, so it goes off ahead of whatever on-cooldown
    // spell would be next, even one higher in the list (Metamorphosis in the opener). An
    // icon that reads the list top to bottom gets the same order with the line moved to the top.
    const first = lines.findIndex(l => l.startsWith('actions+=/') && !/^actions\+=\/(auto_attack|retarget_auto_attack)/.test(l));
    if (first < 0 || first > i) throw new Error('Havoc list has changed shape');
    lines.splice(first, 0, retreat);
    return lines.join('\n');
  },
  skipLists: ['precombat', 'items'],
  ignoredActions: ['auto_attack', 'retarget_auto_attack', 'pick_up_fragment', 'potion', 'snapshot_stats', 'use_items', 'use_item',
    'arcane_torrent'],
};

// ── APL text → lists of { action, options } ─────────────────────────────────

function parseApl(text) {
  const lists = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const m = line.match(/^actions(?:\.([a-z0-9_]+))?\+?=\/?(.*)$/i);
    if (!m) throw new Error(`Unrecognized APL line: ${line}`);
    const listName = m[1] || 'default';
    const parts = m[2].split(',');
    const action = parts.shift().trim();
    const options = {};
    for (const p of parts) {
      if (!p.trim()) continue; // a trailing comma
      const eq = p.indexOf('=');
      if (eq < 0) throw new Error(`Option without '=' in: ${line}`);
      options[p.slice(0, eq).trim()] = p.slice(eq + 1).trim();
    }
    (lists[listName] = lists[listName] || []).push({ action, options, raw: m[2] });
  }
  return lists;
}

// ── Condition expression → AST ──────────────────────────────────────────────
// SimC precedence, loosest first: |  ^  &  comparisons  + -  * / %  unary.

function tokenize(src) {
  const tokens = [];
  const re = /\s*(>=|<=|!=|==|[|&^!<>=+\-*\/%()]|\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_.]*)/y;
  let pos = 0;
  while (pos < src.length) {
    re.lastIndex = pos;
    const m = re.exec(src);
    if (!m) throw new Error(`Cannot tokenize "${src}" at ${pos}`);
    tokens.push(m[1]);
    pos = re.lastIndex;
  }
  return tokens;
}

function parseExpr(src) {
  const t = tokenize(src);
  let i = 0;
  const peek = () => t[i];
  const take = () => t[i++];
  const binary = (next, ops) => () => {
    let left = next();
    while (ops[peek()]) left = { op: ops[take()], a: left, b: next() };
    return left;
  };
  const unary = () => {
    if (peek() === '!') { take(); return { op: 'not', a: unary() }; }
    if (peek() === '-') { take(); return { op: 'sub', a: { num: 0 }, b: unary() }; }
    if (peek() === '(') { take(); const e = or(); if (take() !== ')') throw new Error(`Missing ) in "${src}"`); return e; }
    const tok = take();
    if (tok === undefined) throw new Error(`Unexpected end of "${src}"`);
    if (/^\d/.test(tok)) return { num: Number(tok) };
    if (/^[A-Za-z_]/.test(tok)) return { id: tok };
    throw new Error(`Unexpected "${tok}" in "${src}"`);
  };
  const mul = binary(unary, { '*': 'mul', '/': 'div', '%': 'div' });
  const add = binary(mul, { '+': 'add', '-': 'sub' });
  const cmp = binary(add, { '<': 'lt', '>': 'gt', '<=': 'le', '>=': 'ge', '=': 'eq', '==': 'eq', '!=': 'ne' });
  const and = binary(cmp, { '&': 'and' });
  const xor = binary(and, { '^': 'xor' });
  const or = binary(xor, { '|': 'or' });
  const e = or();
  if (i < t.length) throw new Error(`Trailing "${t.slice(i).join(' ')}" in "${src}"`);
  return e;
}

// ── Compiling ───────────────────────────────────────────────────────────────

function makeCompiler(spec, variables) {
  const assumeKeys = Object.keys(spec.assume);
  const assumeUsed = new Set();
  const varStack = [];

  // Source text -> node. Each "assume" comparison is swapped for a placeholder first, so
  // it compiles as one unit whatever surrounds it.
  function compileText(src, lineSpell, unknown) {
    assumeKeys.forEach((key, i) => {
      if (src.includes(key)) { src = src.split(key).join(`assume_${i}`); assumeUsed.add(key); }
    });
    return compileNode(parseExpr(src), lineSpell, unknown);
  }

  function compileNode(node, lineSpell, unknown) {
    if ('num' in node) return ['num', node.num];
    if ('id' in node) return resolveId(node.id, lineSpell, unknown);
    if (node.op === 'not') return ['not', compileNode(node.a, lineSpell, unknown)];
    return [node.op, compileNode(node.a, lineSpell, unknown), compileNode(node.b, lineSpell, unknown)];
  }

  function talentNode(ids) {
    const list = Array.isArray(ids) ? ids : [ids];
    return list.map(id => ['talent', id]).reduce((a, b) => ['or', a, b]);
  }

  function resolveId(id, lineSpell, unknown) {
    const p = id.split('.');
    const unk = () => { unknown.push(id); return ['unk']; };
    const cdField = { remains: 1, ready: 1, up: 1, full_recharge_time: 1, charges_fractional: 1, charges: 1, max_charges: 1 };

    const assumed = id.match(/^assume_(\d+)$/);
    if (assumed) {
      const key = assumeKeys[Number(assumed[1])];
      return ['assume', spec.assume[key], compileNode(parseExpr(key), lineSpell, unknown)];
    }
    if (spec.resolve) { const r = spec.resolve(id, p, { unk, lineSpell, talentNode, spec }); if (r) return r; }
    if (id === 'active_enemies' || id === 'spell_targets' || /^spell_targets\.[a-z_]+$/.test(id)) return ['enemies'];
    if (id === spec.powerName) return ['power'];
    if (id === spec.powerName + '.deficit') return ['deficit'];
    if (id === 'gcd' || id === 'gcd.max') return ['gcd'];
    if (id === 'execute_time' || id === 'cast_time') return ['exec'];
    // Assumption: the fight is not about to end, and no scripted add waves are known.
    if (id === 'fight_remains' || id === 'time_to_die' || id === 'target.time_to_die') return ['num', 9999];
    if (id === 'raid_event.pull.has_boss') return ['boss']; // a boss frame is up
    // Soul Reaper's mark on the target: every source is a cast of mine, so a timer follows it.
    if (id === 'time') return ['num', 9999]; // not the first seconds of a fight
    if (/^trinket\./.test(id)) return ['num', 0]; // trinket procs are not followed
    if (id === 'duration') {
      if (!(lineSpell in spec.durations)) throw new Error(`"duration" on a line for "${lineSpell}" — add it to SPEC.durations`);
      return ['num', spec.durations[lineSpell]];
    }
    // Bone Shield: hits I cannot see take stacks away, so "up" and the stack count come from
    // an upper bound; its time left is my own timer (always read next to "not up").
    // Blood Debt (a set bonus) is spent by Marrowrend at 10 stacks. The only thing that lights
    // Marrowrend up is that or Exterminate, and either way the list wants Marrowrend.
    if ((p[0] === 'debuff' || p[0] === 'dot') && p.length === 3 && spec.buffs[p[1]] && (p[2] === 'up' || p[2] === 'down' || p[2] === 'remains' || p[2] === 'ticking')) return ['buff', p[1], p[2] === 'ticking' ? 'up' : p[2]];
    // Every source of the plague is a cast of mine, so my timer being down means none is
    // out. While it runs the plague may still be gone (Putrefy shortens it, targets die).
    if ((p[0] === 'buff' || p[0] === 'debuff') && p.length === 3 && p[2] === 'stack' && spec.counters[p[1]]) return ['counter', p[1]];
    if (p[0] === 'buff' && p.length === 3 && (p[2] === 'up' || p[2] === 'down') && spec.counters[p[1]] && !spec.buffs[p[1]] && !spec.glows[p[1]]) { const n = ['gt', ['counter', p[1]], ['num', 0]]; return p[2] === 'up' ? n : ['not', n]; }
    if (p[0] === 'buff' && p.length === 3 && spec.buffs[p[1]] && spec.buffs[p[1]].maxStacks) {
      if (p[2] === 'max_stack') return ['num', spec.buffs[p[1]].maxStacks];
      if (p[2] === 'stack') return ['bstack', p[1]];
    }
    if (p[0] === 'raid_event') return ['num', /\.(exists|up)$/.test(id) ? 0 : 9999];

    if (p[0] === 'variable' && p.length === 2) {
      const v = variables[p[1]];
      if (!v) throw new Error(`Unknown variable "${p[1]}"`);
      if (varStack.includes(p[1])) throw new Error(`Variable "${p[1]}" refers to itself`);
      varStack.push(p[1]);
      let node;
      if (v.op === 'setif') {
        node = ['if', compileText(v.condition, null, unknown), compileText(v.value, null, unknown), compileText(v.value_else, null, unknown)];
      } else if (!v.op || v.op === 'set') {
        node = compileText(v.value, null, unknown);
      } else {
        throw new Error(`Variable "${p[1]}" uses op=${v.op}, which this script does not handle`);
      }
      varStack.pop();
      return node;
    }
    if (p[0] === 'talent' && (p.length === 2 || (p.length === 3 && p[2] === 'enabled'))) {
      if (!(p[1] in spec.talents)) throw new Error(`Unknown talent "${p[1]}" — add its spell ID to SPEC.talents`);
      return talentNode(spec.talents[p[1]]);
    }
    if (p[0] === 'hero_tree' && p.length === 2) {
      if (!spec.heroTrees[p[1]]) throw new Error(`Unknown hero tree "${p[1]}"`);
      return ['talent', spec.heroTrees[p[1]]];
    }
    if (p[0] === 'prev_gcd' && p.length === 3) {
      if (!spec.spells[p[2]]) throw new Error(`prev_gcd refers to unknown spell "${p[2]}"`);
      return ['prev', Number(p[1]), p[2]];
    }
    if (p[0] === 'cooldown' && p.length === 3 && cdField[p[2]]) {
      if (!spec.spells[p[1]]) return unk();
      return ['cd', p[1], p[2]];
    }
    if (p.length === 1 && (id === 'full_recharge_time' || id === 'charges_fractional' || id === 'charges' || id === 'max_charges')) {
      if (!lineSpell) throw new Error(`"${id}" used on a line with no spell`);
      return ['cd', lineSpell, id];
    }
    if (p[0] === 'buff' && p.length === 3 && spec.glows[p[1]]) {
      if (p[2] === 'react' || p[2] === 'up' || p[2] === 'stack' || p[2] === 'remains') return ['glow', p[1]];
      if (p[2] === 'down') return ['not', ['glow', p[1]]];
      if (!spec.buffs[p[1]]) return unk();
    }
    // A buff the addon cannot see, from a talent of the same name: certainly absent without it.
    if (p[0] === 'buff' && p.length === 3 && p[1] in spec.talents && !spec.buffs[p[1]] && (p[2] === 'up' || p[2] === 'react' || p[2] === 'stack')) {
      return ['mul', talentNode(spec.talents[p[1]]), unk()];
    }
    if (p[0] === 'buff' && p.length === 3 && spec.buffs[p[1]]) {
      const f = p[2] === 'react' ? 'up' : p[2];
      if (f === 'up' || f === 'down' || f === 'remains') return ['buff', p[1], f];
      return unk();
    }
    return unk();
  }

  return { compileText, assumeKeys, assumeUsed };
}

function compileSpec(spec, aplText) {
  const parsed = parseApl(spec.patchApl ? spec.patchApl(aplText) : aplText);
  const variables = {};
  for (const lines of Object.values(parsed)) for (const line of lines) {
    if (line.action === 'variable' && !(line.options.name in variables)) variables[line.options.name] = line.options;
  }
  const compiler = makeCompiler(spec, variables);
  const lists = {};
  const report = [];
  for (const [name, lines] of Object.entries(parsed)) {
    if (spec.skipLists.includes(name)) continue;
    const out = [];
    for (const line of lines) {
      if (spec.actionAliases && spec.actionAliases[line.action]) line.action = spec.actionAliases[line.action];
      const isCall = line.action === 'call_action_list' || line.action === 'run_action_list';
      if (!isCall && (line.action === 'variable' || spec.ignoredActions.includes(line.action))) continue;
      if (spec.skipLine && spec.skipLine(line, name)) continue;
      if (isCall && spec.skipLists.includes(line.options.name)) continue;
      if (!isCall && !spec.spells[line.action]) {
        throw new Error(`Unknown action "${line.action}" in list "${name}" — map it in SPEC.spells or add it to ignoredActions`);
      }
      const unknown = [];
      const entry = { raw: line.raw };
      if (isCall) entry.call = line.options.name; else entry.spell = line.action;
      if (isCall && line.action === 'run_action_list') entry.run = true;
      if (line.options.if) entry.cond = compiler.compileText(line.options.if, isCall ? null : line.action, unknown);
      out.push(entry);
      report.push({ list: name, raw: line.raw, unknown: [...new Set(unknown)] });
    }
    lists[name] = out;
  }
  for (const [name, lines] of Object.entries(lists)) {
    for (const l of lines) if (l.call && !lists[l.call]) throw new Error(`List "${name}" calls missing list "${l.call}"`);
  }
  if (!lists.default) throw new Error('APL has no default action list');
  for (const key of compiler.assumeKeys) {
    if (!compiler.assumeUsed.has(key)) throw new Error(`SPEC.assume entry no longer appears in the list: ${key}`);
  }
  return { lists, report };
}

// ── Lua emission ────────────────────────────────────────────────────────────

const luaStr = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
function luaNode(n) {
  return '{' + n.map(x => Array.isArray(x) ? luaNode(x) : typeof x === 'number' ? String(x) : luaStr(x)).join(',') + '}';
}
const luaKey = k => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `[${luaStr(k)}]`;

function emit(spec, lists, hash) {
  const out = [];
  out.push('-- Auto-generated by scripts/export-rotation-havocdh.js from SimulationCraft\'s action priority list.');
  out.push('-- Do not hand-edit — change the script or the vendored .simc and regenerate.');
  out.push('');
  out.push('HotsBBHavocRules = {');
  out.push(`  [${spec.specID}] = {`);
  out.push(`    label = ${luaStr(spec.label)},`);
  out.push(`    source = ${luaStr(spec.url)},`);
  out.push(`    aplHash = ${luaStr(hash)},`);
  out.push(`    rangeSpell = ${spec.rangeSpell},`);
  out.push(`    powerAnchors = { ${spec.powerAnchors.map(a => `{ spell = ${a.spell}, cost = ${a.cost}${a.talent ? `, talent = ${a.talent}` : ''}${a.freeGlow ? `, freeGlow = ${luaStr(a.freeGlow)}` : ''}${a.onlyBelow ? ', onlyBelow = true' : ''} }`).join(', ')} },`);
  out.push('    spells = {');
  for (const [k, ids] of Object.entries(spec.spells)) out.push(`      ${luaKey(k)} = { ${ids.join(', ')} },`);
  out.push('    },');
  out.push(`    learned = { ${Object.entries(spec.learned).map(([k, v]) => `${luaKey(k)} = ${v}`).join(', ')} },`);
  out.push(`    passiveWith = { ${Object.entries(spec.passiveWith).map(([k, v]) => `${luaKey(k)} = ${v}`).join(', ')} },`);
  out.push(`    cooldownModel = { ${Object.entries(spec.cooldownModel).map(([k, v]) => `${luaKey(k)} = { model = ${luaStr(v.model)}, base = ${v.base}${v.own ? ', own = true' : ''}${v.halfDuring ? `, halfDuring = ${luaStr(v.halfDuring)}` : ''}${v.min ? `, min = ${v.min}` : ''} }`).join(', ')} },`);
  out.push('    rechargeCuts = {},');
  out.push(`    needs = { ${Object.entries(spec.needs || {}).map(([k, v]) => `${luaKey(k)} = { ${v.glow ? 'glow = ' + luaStr(v.glow) : 'buff = ' + luaStr(v.buff)} }`).join(', ')} },`);
  out.push(`    hiddenBy = { ${Object.entries(spec.hiddenBy || {}).map(([k, v]) => `${luaKey(k)} = ${luaStr(v)}`).join(', ')} },`);
  out.push(`    aliases = { ${Object.entries(spec.aliases).map(([k, v]) => `[${k}] = ${luaStr(v)}`).join(', ')} },`);
  out.push(`    noWait = { ${spec.noWait.map(k => `${luaKey(k)} = true`).join(', ')} },`);
  out.push(`    usableDuring = { ${Object.entries(spec.usableDuring || {}).map(([k, v]) => `${luaKey(k)} = ${luaStr(v)}`).join(', ')} },`);
  if (spec.powerFreeGlow) out.push(`    powerFreeGlow = ${luaStr(spec.powerFreeGlow)},`);
  out.push(`    altSpell = { ${Object.entries(spec.altSpell).map(([k, v]) => `${luaKey(k)} = { glow = ${luaStr(v.glow)}, spell = ${v.spell} }`).join(', ')} },`);
  out.push('    counters = {');
  for (const [k, c] of Object.entries(spec.counters)) {
    out.push(`      ${luaKey(k)} = { max = ${c.max}, duration = ${c.duration},`);
    out.push(`        gain = { ${c.gain.map(g => `{ cast = ${luaStr(g.cast)}, min = ${g.min}, max = ${g.max}${g.talent ? `, talent = ${g.talent}` : ''} }`).join(', ')} },`);
    out.push(`        spend = { ${c.spend.map(g => `{ cast = ${luaStr(g.cast)}, n = ${g.n} }`).join(', ')} } },`);
  }
  out.push('    },');
  out.push('    buffs = {');
  for (const [k, b] of Object.entries(spec.buffs)) {
    const f = [`gain = { ${b.gain.map(luaStr).join(', ')} }`, `duration = ${b.duration}`];
    if (b.lose) f.push(`lose = { ${b.lose.map(luaStr).join(', ')} }`);
    if (b.talent) f.push(`talent = ${b.talent}`);
    if (b.maxStacks) f.push(`maxStacks = ${b.maxStacks}`);
    if (b.otherSources) f.push(`otherSources = ${b.otherSources}`);
    if (b.onTarget) f.push('onTarget = true');
    if (b.extend) f.push(`extend = { casts = { ${b.extend.casts.map(luaStr).join(', ')} }, seconds = ${b.extend.seconds} }`);
    out.push(`      ${luaKey(k)} = { ${f.join(', ')} },`);
  }
  out.push('    },');
  out.push('    glows = {');
  for (const [k, g] of Object.entries(spec.glows)) {
    const f = [`spells = { ${g.spells.join(', ')} }`, `max = ${g.max}`];
    if (g.override) f.push(`override = { bases = { ${g.override.bases.join(', ')} }, to = ${g.override.to} }`);
    if (g.buff) f.push(`buff = ${luaStr(g.buff)}`);
    out.push(`      ${luaKey(k)} = { ${f.join(', ')} },`);
  }
  out.push('    },');
  out.push('    lists = {');
  for (const [name, lines] of Object.entries(lists)) {
    out.push(`      ${luaKey(name)} = {`);
    for (const l of lines) {
      const f = [];
      if (l.spell) f.push(`spell = ${luaStr(l.spell)}`);
      if (l.call) f.push(`call = ${luaStr(l.call)}`);
      if (l.run) f.push('run = true');
      if (l.cond) f.push(`cond = ${luaNode(l.cond)}`);
      f.push(`raw = ${luaStr(l.raw)}`);
      out.push(`        { ${f.join(', ')} },`);
    }
    out.push('      },');
  }
  out.push('    },');
  out.push('  },');
  out.push('}');
  out.push('');
  return out.join('\n');
}

// ── Main ────────────────────────────────────────────────────────────────────

// Git may check these files out with CRLF on Windows; that is not a content change.
const readText = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--fetch')) {
    const res = await fetch(SPEC.url);
    if (!res.ok) throw new Error(`Fetching ${SPEC.url}: HTTP ${res.status}`);
    fs.writeFileSync(SPEC.apl, await res.text());
    console.log(`Fetched ${path.relative(ROOT, SPEC.apl)}`);
  }
  const text = readText(SPEC.apl);
  const { lists, report } = compileSpec(SPEC, text);
  const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);

  const blind = report.filter(r => r.unknown.length);
  console.log(`${SPEC.label}: ${report.length} rotation lines, ${report.length - blind.length} use only state the addon can track or estimate, ${blind.length} contain a term it cannot see (settled by Blizzard's suggestion):`);
  for (const r of blind) console.log(`  [${r.list}] ${r.raw}\n      unknown: ${r.unknown.join(', ')}`);

  const lua = emit(SPEC, lists, hash);
  if (args.includes('--check')) {
    const current = fs.existsSync(OUT) ? readText(OUT) : '';
    if (current !== lua) {
      console.error('Rules.lua is stale — run: node scripts/export-rotation-havocdh.js');
      process.exit(1);
    }
    console.log('Rules.lua is up to date.');
    return;
  }
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, lua);
  console.log(`Wrote ${path.relative(ROOT, OUT)}`);
}

main().catch(e => { console.error(e.message); process.exit(1); });
