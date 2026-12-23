#!/usr/bin/env node
// Compiles SimulationCraft's Fury Warrior priority list into
// addon/HotsBBRotationFuryWarrior/Rules.lua. A separate addon and a separate script, copied from
// the Blood DK one (export-rotation-furywarrior.js); neither touches the other.
//
// Rage is hidden in combat, so it is only known as above or below what Rampage costs.
// Enrage is followed from Rampage; the Bloodthirst crits that also cause it cannot be seen.
//
//   node scripts/export-rotation-furywarrior.js            compile the vendored APL snapshot
//   node scripts/export-rotation-furywarrior.js --fetch    refresh the snapshot from simc first
//   node scripts/export-rotation-furywarrior.js --check    fail if Rules.lua is stale
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'addon', 'HotsBBRotationFuryWarrior', 'Rules.lua');

const SPEC = {
  specID: 72,
  label: 'Fury Warrior',
  powerName: 'rage',
  apl: path.join(__dirname, 'rotation', 'warrior_fury.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/warrior_fury.simc',
  spells: {
    rampage: [184367],
    bloodthirst: [23881],
    raging_blow: [85288],
    // What Bloodthirst and Raging Blow turn into during Recklessness (Reckless Abandon).
    bloodbath: [335096],
    crushing_blow: [335097],
    execute: [5308, 280735],
    whirlwind: [190411],
    odyns_fury: [385059],
    recklessness: [1719],
    avatar: [107574],
    bladestorm: [227847, 446035],
    thunder_clap: [6343],
    thunder_blast: [435222],
    storm_bolt: [107570],
  },
  talents: {
    recklessness: 1719, slayers_dominance: 444767, lightning_strikes: 434969, improved_whirlwind: 12950,
    deep_wounds: 1261060, wrath_and_fury: 392936, massacre: 206315, hack_and_slash: 383877,
  },
  heroTrees: { slayer: 444767, mountain_thane: 434969 },
  cooldownModel: {},
  rechargeCuts: [],
  buffs: {
    recklessness: { gain: ['recklessness'], duration: 12 },
    avatar: { gain: ['avatar'], duration: 20 },
    bladestorm: { gain: ['bladestorm'], duration: 4 },
    // Rampage always enrages; a Bloodthirst crit also does, which the addon cannot see, so
    // once my own timer runs out Enrage may or may not still be up.
    enrage: { gain: ['rampage'], duration: 4, otherSources: 184367 },
  },
  glows: {
    sudden_death: { spells: [5308, 280735], max: 2 },
    thunder_blast: { spells: [435222], max: 2, override: { bases: [6343], to: 435222 } },
    bloodbath: { spells: [], max: 1, override: { bases: [23881], to: 335096 }, buff: 'recklessness' },
    crushing_blow: { spells: [], max: 1, override: { bases: [85288], to: 335097 }, buff: 'recklessness' },
  },
  // Whirlwind's cleave charges (Improved Whirlwind): Whirlwind and Thunder Clap fill them,
  // each single-target strike uses one.
  counters: {
    whirlwind: {
      max: 4, duration: 20,
      gain: [
        { cast: 'whirlwind', min: 4, max: 4, talent: 12950 },
        { cast: 'thunder_clap', min: 0, max: 4, talent: 12950 },
        { cast: 'thunder_blast', min: 0, max: 4, talent: 12950 },
      ],
      spend: [
        { cast: 'bloodthirst', n: 1 }, { cast: 'bloodbath', n: 1 }, { cast: 'raging_blow', n: 1 },
        { cast: 'crushing_blow', n: 1 }, { cast: 'execute', n: 1 }, { cast: 'rampage', n: 1 },
      ],
    },
  },
  learned: {
    rampage: 184367, bloodthirst: 23881, raging_blow: 85288, bloodbath: 396749, crushing_blow: 396749,
    odyns_fury: 385059, recklessness: 1719, avatar: 107574, bladestorm: 227847, thunder_clap: 6343,
    thunder_blast: 435607, storm_bolt: 107570,
  },
  needs: { thunder_blast: { glow: 'thunder_blast' }, bloodbath: { glow: 'bloodbath' }, crushing_blow: { glow: 'crushing_blow' } },
  hiddenBy: { thunder_clap: 'thunder_blast', bloodthirst: 'bloodbath', raging_blow: 'crushing_blow' },
  passiveWith: {},
  aliases: {},
  noWait: ['rampage'],
  altSpell: {},
  durations: {},
  rangeSpell: 23881, // Bloodthirst: an enemy in its range is in melee
  powerAnchors: [
    { spell: 184367, cost: 80 }, // Rampage
  ],
  assume: {},
  resolve(id, p, ctx) {
    if (id === 'variable.execute_phase') return ['latched', 'execute', 'sudden_death'];
    if (id === 'buff.fury_mid2_4pc_crit.stack') return ctx.unk(); // a set bonus the addon cannot see
  },
  skipLists: ['precombat', 'variables', 'trinkets'],
  ignoredActions: ['auto_attack', 'potion', 'snapshot_stats', 'use_items', 'use_item', 'charge', 'heroic_leap', 'pummel',
    'berserker_stance', 'invoke_external_buff',
    'fireblood', 'blood_fury', 'berserking', 'ancestral_call', 'arcane_torrent', 'lights_judgment', 'bag_of_tricks'],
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
  out.push('-- Auto-generated by scripts/export-rotation-furywarrior.js from SimulationCraft\'s action priority list.');
  out.push('-- Do not hand-edit — change the script or the vendored .simc and regenerate.');
  out.push('');
  out.push('HotsBBFuryWarRules = {');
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
      console.error('Rules.lua is stale — run: node scripts/export-rotation-furywarrior.js');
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
