#!/usr/bin/env node
// Compiles SimulationCraft's Unholy Death Knight priority list into
// addon/HotsBBRotationUnholyDK/Rules.lua. A separate addon and a separate script, like the
// Frost one it was copied from (export-rotation-unholydk.js); neither touches the other.
//
// What Unholy adds over Frost:
//   override  a button that has turned into another spell (Vampiric Strike, Festering
//             Scythe, Blightfall) says the proc is up.
//   counter   lesser ghouls ready, counted as a range from my own casts.
//   bstack    stacks of a buff my own casts build (Essence of the Blood Queen).
//
//   node scripts/export-rotation-unholydk.js            compile the vendored APL snapshot
//   node scripts/export-rotation-unholydk.js --fetch    refresh the snapshot from simc first
//   node scripts/export-rotation-unholydk.js --check    fail if Rules.lua is stale
//
// Spell IDs, cooldowns and durations come from simc's data for 12.1.7
// (engine/dbc/generated/{trait_data,sc_spell_data}.inc, class_modules/sc_death_knight.cpp).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'addon', 'HotsBBRotationUnholyDK', 'Rules.lua');

const SPEC = {
  specID: 252,
  label: 'Unholy Death Knight',
  apl: path.join(__dirname, 'rotation', 'deathknight_unholy.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/deathknight_unholy.simc',
  // The last three are not actions in the list: they are what a button turns into, kept as
  // their own tokens so a cast of one is told apart from a cast of the button it replaced.
  spells: {
    festering_strike: [85948],
    scourge_strike: [55090],
    death_coil: [47541],
    epidemic: [207317],
    outbreak: [77575],
    dark_transformation: [1233448],
    army_of_the_dead: [42650],
    putrefy: [1247378],
    soul_reaper: [343294],
    death_and_decay: [43265],
    festering_scythe: [458128],
    vampiric_strike: [433895],
    blightfall: [1271967],
  },
  talents: {
    festering_scythe: 455397,
    blightburst: 1254552,
    cycle_of_death: 1290864,
    army_of_the_dead: 42650,
    reaping: 377514,
    soul_reaper: 343294,
    dark_transformation: 1233448,
    blightfall: 1271974,
  },
  heroTrees: { sanlayn: 433901, rider_of_the_apocalypse: 444005 },
  // Nothing in sc_death_knight.cpp shortens these. own: the button turns into Blightfall
  // while Dark Transformation runs, so only my own cast says when it comes back.
  cooldownModel: {
    dark_transformation: { model: 'fixed', base: 45, own: true },
    army_of_the_dead: { model: 'fixed', base: 90 },
  },
  rechargeCuts: [],
  // Buffs that follow from my own casts.
  buffs: {
    // Death Coil and Epidemic each add a second while it runs (Eternal Agony).
    soul_reaper_debuff: { gain: ['soul_reaper'], duration: 8, onTarget: true },
    dark_transformation: { gain: ['dark_transformation'], duration: 15, extend: { casts: ['death_coil', 'epidemic'], seconds: 1 } },
    army_of_the_dead: { gain: ['army_of_the_dead'], duration: 30 },
    forbidden_knowledge: { gain: ['army_of_the_dead'], duration: 30, talent: 1256566 },
    // Festering Strike readies Festering Scythe (15s); using it starts the 25s buff.
    festering_scythe: { gain: ['festering_strike'], lose: ['festering_scythe'], duration: 15, talent: 455397 },
    festering_scythe_tt: { gain: ['festering_scythe'], duration: 25, talent: 455397 },
    essence_of_the_blood_queen: { gain: ['vampiric_strike'], duration: 20, maxStacks: 5 },
    // Outbreak applies it, and so does Putrefy with Blightburst; Blightfall uses it up.
    dread_plague: { gain: ['outbreak', 'putrefy'], lose: ['blightfall'], duration: 24, onTarget: true },
    // Just applied by my own Outbreak: certainly up, whatever Blizzard's suggestion says.
    dread_plague_fresh: { gain: ['outbreak'], lose: ['blightfall'], duration: 8, onTarget: true },
    // Dark Transformation's button becomes Blightfall until that is pressed.
    blightfall: { gain: ['dark_transformation'], lose: ['blightfall'], duration: 45, talent: 1271974 },
  },
  // Procs read from the client: the button glowing, or the button having turned into
  // another spell (override). buff: the cast-driven timer to fall back on if neither reads.
  glows: {
    sudden_doom: { spells: [47541, 207317], max: 2 },
    vampiric_strike: { spells: [55090, 433895], max: 1, override: { bases: [55090], to: 433895 } },
    festering_scythe: { spells: [], max: 1, override: { bases: [85948], to: 458128 }, buff: 'festering_scythe' },
    blightfall: { spells: [], max: 1, override: { bases: [1233448], to: 1271967 }, buff: 'blightfall' },
  },
  // Stacks the client hides, counted as a range from my own casts. Festering Strike readies
  // 2-3 lesser ghouls (effects 3 and 4), Scourge Strike uses one, Soul Reaper up to three;
  // with Forbidden Knowledge a ghoul blown up by Putrefy readies another.
  counters: {
    lesser_ghoul_ready: {
      max: 8, duration: 30,
      gain: [
        { cast: 'festering_strike', min: 2, max: 3 },
        { cast: 'festering_scythe', min: 2, max: 3 },
        { cast: 'putrefy', min: 0, max: 1, talent: 1256565 },
      ],
      spend: [
        { cast: 'scourge_strike', n: 1 },
        { cast: 'vampiric_strike', n: 1 },
        { cast: 'soul_reaper', n: 3 },
      ],
    },
  },
  learned: {
    epidemic: 207317, outbreak: 77575, dark_transformation: 1233448, army_of_the_dead: 42650,
    putrefy: 1247378, soul_reaper: 343294, scourge_strike: 55090,
  },
  passiveWith: {},
  // Other IDs a rotation spell is cast as. During Forbidden Knowledge the Epidemic button
  // casts Graveyard (383269); it is still the list's Epidemic.
  aliases: { 383269: 'epidemic' },
  // Runic power does not come back by waiting, so the icon never waits for these.
  noWait: ['death_coil', 'epidemic'],
  // While this proc is up, the list's action means the spell the button has become.
  altSpell: { dark_transformation: { glow: 'blightfall', spell: 1271967 } },
  durations: { death_and_decay: 10 },
  rangeSpell: 85948,  // Festering Strike: an enemy in its range is in melee
  runeSpell: 85948,   // Festering Strike costs 2 runes
  runeCost: 2,
  powerSpell: 47541,  // Death Coil
  powerCost: 30,      // used only if the client will not report the cost
  powerFreeGlow: 'sudden_doom', // Death Coil is free then, so being usable says nothing
  // Comparisons on runic power the addon usually cannot settle, and what to take then.
  assume: {
    'runic_power.deficit<90': 1,   // more than about 10 runic power: nearly always
    'runic_power.deficit>10': 1,   // not about to cap
    'runic_power.deficit<=10': 0,  // never claim "about to cap" without seeing it
    'runic_power.deficit<15': 0,
  },
  skipLists: ['precombat', 'variables', 'trinkets', 'racials'],
  ignoredActions: ['auto_attack', 'potion', 'invoke_external_buff'],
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
    if (id === 'active_enemies' || id === 'spell_targets') return ['enemies'];
    if (id === 'gcd' || id === 'gcd.max') return ['gcd'];
    if (id === 'execute_time' || id === 'cast_time') return ['exec'];
    // Assumption: the fight is not about to end, and no scripted add waves are known.
    if (id === 'fight_remains' || id === 'time_to_die' || id === 'target.time_to_die') return ['num', 9999];
    if (id === 'raid_event.pull.has_boss') return ['boss']; // a boss frame is up
    // Soul Reaper's mark on the target: every source is a cast of mine, so a timer follows it.
    if (p[0] === 'debuff' && p.length === 3 && p[1] === 'soul_reaper_debuff' && (p[2] === 'up' || p[2] === 'remains')) return ['buff', 'soul_reaper_debuff', p[2]];
    if (id === 'time') return ['num', 9999]; // not the first seconds of a fight
    if (/^trinket\./.test(id)) return ['num', 0]; // trinket procs are not followed
    if (id === 'duration') {
      if (!(lineSpell in spec.durations)) throw new Error(`"duration" on a line for "${lineSpell}" — add it to SPEC.durations`);
      return ['num', spec.durations[lineSpell]];
    }
    if (id === 'pet.army_ghoul.active') return ['buff', 'army_of_the_dead', 'up'];
    // Every source of the plague is a cast of mine, so my timer being down means none is
    // out. While it runs the plague may still be gone (Putrefy shortens it, targets die).
    if (id === 'dot.dread_plague.active_dots') { unknown.push(id); return ['if', ['buff', 'dread_plague_fresh', 'up'], ['num', 1], ['if', ['buff', 'dread_plague', 'up'], ['unk'], ['num', 0]]]; }
    if (p[0] === 'buff' && p.length === 3 && p[2] === 'stack' && spec.counters[p[1]]) return ['counter', p[1]];
    if (p[0] === 'buff' && p.length === 3 && spec.buffs[p[1]] && spec.buffs[p[1]].maxStacks) {
      if (p[2] === 'max_stack') return ['num', spec.buffs[p[1]].maxStacks];
      if (p[2] === 'stack') return ['bstack', p[1]];
    }
    if (p[0] === 'raid_event') return ['num', /\.(exists|up)$/.test(id) ? 0 : 9999];
    if (id === 'rune') return ['rune'];
    if (id === 'runic_power') return ['power'];
    if (id === 'runic_power.deficit') return ['deficit'];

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
    if (p[0] === 'talent' && p.length === 2) {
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
      if (p[2] === 'react' || p[2] === 'up' || p[2] === 'stack') return ['glow', p[1]];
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
  const parsed = parseApl(aplText);
  const variables = {};
  for (const line of parsed.variables || []) {
    if (line.action !== 'variable') throw new Error(`Unexpected "${line.action}" in the variables list`);
    variables[line.options.name] = line.options;
  }
  const compiler = makeCompiler(spec, variables);
  const lists = {};
  const report = [];
  for (const [name, lines] of Object.entries(parsed)) {
    if (spec.skipLists.includes(name)) continue;
    const out = [];
    for (const line of lines) {
      const isCall = line.action === 'call_action_list' || line.action === 'run_action_list';
      if (!isCall && spec.ignoredActions.includes(line.action)) continue;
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
  out.push('-- Auto-generated by scripts/export-rotation-unholydk.js from SimulationCraft\'s action priority list.');
  out.push('-- Do not hand-edit — change the script or the vendored .simc and regenerate.');
  out.push('');
  out.push('HotsBBUnholyRules = {');
  out.push(`  [${spec.specID}] = {`);
  out.push(`    label = ${luaStr(spec.label)},`);
  out.push(`    source = ${luaStr(spec.url)},`);
  out.push(`    aplHash = ${luaStr(hash)},`);
  out.push(`    rangeSpell = ${spec.rangeSpell}, runeSpell = ${spec.runeSpell}, runeCost = ${spec.runeCost}, powerSpell = ${spec.powerSpell}, powerCost = ${spec.powerCost},`);
  out.push('    spells = {');
  for (const [k, ids] of Object.entries(spec.spells)) out.push(`      ${luaKey(k)} = { ${ids.join(', ')} },`);
  out.push('    },');
  out.push(`    learned = { ${Object.entries(spec.learned).map(([k, v]) => `${luaKey(k)} = ${v}`).join(', ')} },`);
  out.push(`    passiveWith = { ${Object.entries(spec.passiveWith).map(([k, v]) => `${luaKey(k)} = ${v}`).join(', ')} },`);
  out.push(`    cooldownModel = { ${Object.entries(spec.cooldownModel).map(([k, v]) => `${luaKey(k)} = { model = ${luaStr(v.model)}, base = ${v.base}${v.own ? ', own = true' : ''} }`).join(', ')} },`);
  out.push('    rechargeCuts = {},');
  out.push(`    aliases = { ${Object.entries(spec.aliases).map(([k, v]) => `[${k}] = ${luaStr(v)}`).join(', ')} },`);
  out.push(`    noWait = { ${spec.noWait.map(k => `${luaKey(k)} = true`).join(', ')} },`);
  out.push(`    powerFreeGlow = ${luaStr(spec.powerFreeGlow)},`);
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
      console.error('Rules.lua is stale — run: node scripts/export-rotation-unholydk.js');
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
