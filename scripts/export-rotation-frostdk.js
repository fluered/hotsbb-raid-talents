#!/usr/bin/env node
// Compiles SimulationCraft's Frost Death Knight priority list into
// addon/HotsBBRotationFrostDK/Rules.lua. A separate addon and a separate script on purpose:
// the Beast Mastery addon (export-rotation.js, addon/HotsBBRotation) is not touched by this.
//
// Same idea as export-rotation.js: in combat the client hides cooldown times, buffs, runes
// and runic power from addons, so every term of the list is resolved HERE into a node the
// addon can evaluate from what is still readable, or into `unk` (unknown, settled by
// Blizzard's own suggestion). What Frost adds over Beast Mastery:
//
//   glow     Killing Machine and Rime light up their buttons; "is this button glowing" is
//            not marked secret in Blizzard's API documentation.
//   rune     the rune count: exact if the client gives it, else "at least 2" / "fewer than 2"
//            from whether Obliterate is affordable.
//   power    runic power: exact if the client gives it, else above / below Frost Strike's cost.
//   assume   a comparison the addon cannot settle, with the answer to use in that case.
//   variable SimC variables, inlined where they are used.
//
//   node scripts/export-rotation-frostdk.js            compile the vendored APL snapshot
//   node scripts/export-rotation-frostdk.js --fetch    refresh the snapshot from simc first
//   node scripts/export-rotation-frostdk.js --check    fail if Rules.lua is stale
//
// Spell IDs, cooldowns and durations come from simc's data for 12.1.7
// (engine/dbc/generated/{trait_data,sc_spell_data}.inc, class_modules/sc_death_knight.cpp).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'addon', 'HotsBBRotationFrostDK', 'Rules.lua');

const SPEC = {
  specID: 251,
  label: 'Frost Death Knight',
  apl: path.join(__dirname, 'rotation', 'deathknight_frost.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/deathknight_frost.simc',
  spells: {
    obliterate: [49020],
    frost_strike: [49143],
    howling_blast: [49184],
    frostscythe: [207230],
    glacial_advance: [194913],
    remorseless_winter: [196770],
    pillar_of_frost: [51271],
    breath_of_sindragosa: [1249658],
    reapers_mark: [439843],
    frostwyrms_fury: [279302],
    empower_rune_weapon: [47568],
    raise_dead: [46585],
  },
  // talent.<name> -> talent spell ID, or several where the talent has ranks with their own IDs.
  talents: {
    obliteration: 281238,
    shattering_blade: 207057,
    frostbound_will: 1238680,
    frostbane: 455993,
    deathly_blows: 1265932,
    gathering_storm: 194912,
    apocalypse_now: 444040,
    chosen_of_frostbrood: [1265632, 1265633, 1265637],
    killing_streak: 1230153,
    icy_onslaught: 1230272,
    breath_of_sindragosa: 1249658,
    pillar_of_frost: 51271,
  },
  // hero_tree.<name> -> a talent every build of that tree has.
  heroTrees: { deathbringer: 439843, rider_of_the_apocalypse: 444005 },
  // Nothing in sc_death_knight.cpp shortens or resets these, so time since my own cast
  // gives what is left.
  cooldownModel: {
    pillar_of_frost: { model: 'fixed', base: 45 },
    breath_of_sindragosa: { model: 'fixed', base: 90 },
    reapers_mark: { model: 'fixed', base: 45 },
    remorseless_winter: { model: 'fixed', base: 20 },
  },
  // Frostbound Will: Howling Blast with Rime takes 6s off Empower Rune Weapon's recharge
  // (sc_death_knight.cpp, cooldown.empower_rune_weapon->adjust; a flat time, not hasted).
  rechargeCuts: [
    { cast: 'howling_blast', spell: 'empower_rune_weapon', seconds: 6, talent: 1238680, glow: 'rime' },
  ],
  // Buffs that follow from my own casts. Breath of Sindragosa can be extended, so its
  // timer is a lower bound; the list only asks "not already up" on the Breath line itself,
  // where the cooldown decides anyway.
  buffs: {
    pillar_of_frost: { gain: ['pillar_of_frost'], duration: 12 },
    breath_of_sindragosa: { gain: ['breath_of_sindragosa'], duration: 8 },
  },
  // Procs read from the button glow: which buttons to look at, and how many stacks a glow
  // can stand for (the glow says "at least one").
  glows: {
    killing_machine: { spells: [49020, 207230], max: 2 },
    rime: { spells: [49184], max: 1 },
  },
  // Spells only some builds have. The client calls them usable even when not learned.
  learned: {
    frostscythe: 207230, glacial_advance: 194913, pillar_of_frost: 51271, breath_of_sindragosa: 1249658,
    reapers_mark: 439843, frostwyrms_fury: 279302, empower_rune_weapon: 47568, raise_dead: 46585,
  },
  // Spells a talent turns into a passive effect. Frozen Dominion: Pillar of Frost casts
  // Remorseless Winter and the button goes away.
  passiveWith: { remorseless_winter: 377226 },
  // Runic power does not come back by waiting, so the icon never waits for these.
  noWait: ['frost_strike', 'glacial_advance'],
  rangeSpell: 49020,  // Obliterate: an enemy in its range is in melee
  runeSpell: 49020,   // Obliterate costs 2 runes
  runeCost: 2,
  powerSpell: 49143,  // Frost Strike
  powerCost: 35,      // used only if the client will not report the cost
  // Runic power is hidden in combat, so the addon counts a floor by hand from what is
  // certain. Measured on combat logs: every rune spent gives 10, Reaper's Mark gives 20,
  // a Rime Howling Blast gives 8 (Rage of the Frozen Champion). Random gains are left out,
  // so the count is never above the truth. Costs are taken at their highest.
  powerCount: {
    perRune: 10,
    gains: [
      { cast: 'reapers_mark', amount: 20 },
      { cast: 'howling_blast', amount: 8, talent: 377076, glow: 'rime' },
    ],
    // By spell ID, since Death Strike and Death Coil are not rotation spells.
    spends: { 49143: 35, 194913: 35, 1249658: 60, 49998: 45, 47541: 30 },
    // Being able to afford these says runic power is at least their cost.
    anchors: [{ spell: 1249658, cost: 60, talent: 1249658 }],
    // Icy Onslaught raises Frost Strike's cost by a hidden number of stacks: no count then.
    offWith: 1230272,
  },
  // Comparisons on runic power the addon usually cannot settle, and what to take then.
  // Keyed by the exact text in the list, so a changed list fails loudly here.
  assume: {
    // Pooling before Breath of Sindragosa: pool unless it is known to be unnecessary.
    'runic_power<60+(35+5*buff.icy_onslaught.up)-(10*rune)': 1,
    // Pillar of Frost wants 40 runic power for Breath; "can afford Frost Strike" (35) is
    // as close as the addon gets, and below that the comparison is false for certain.
    'runic_power>=(60-20*hero_tree.deathbringer)': 1,
  },
  skipLists: ['precombat', 'variables', 'high_prio_actions', 'trinkets', 'racials'],
  ignoredActions: ['auto_attack'],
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
    const cdField = { remains: 1, ready: 1, up: 1, full_recharge_time: 1, charges_fractional: 1, charges: 1 };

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
    if (p.length === 1 && (id === 'full_recharge_time' || id === 'charges_fractional' || id === 'charges')) {
      if (!lineSpell) throw new Error(`"${id}" used on a line with no spell`);
      return ['cd', lineSpell, id];
    }
    if (p[0] === 'buff' && p.length === 3 && spec.glows[p[1]]) {
      if (p[2] === 'react' || p[2] === 'up' || p[2] === 'stack') return ['glow', p[1]];
      return unk();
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
  out.push('-- Auto-generated by scripts/export-rotation-frostdk.js from SimulationCraft\'s action priority list.');
  out.push('-- Do not hand-edit — change the script or the vendored .simc and regenerate.');
  out.push('');
  out.push('HotsBBFrostRules = {');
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
  out.push(`    cooldownModel = { ${Object.entries(spec.cooldownModel).map(([k, v]) => `${luaKey(k)} = { model = ${luaStr(v.model)}, base = ${v.base} }`).join(', ')} },`);
  out.push(`    noWait = { ${spec.noWait.map(k => `${luaKey(k)} = true`).join(', ')} },`);
  if (spec.powerCount) {
    const pc = spec.powerCount;
    out.push('    powerCount = {');
    out.push(`      perRune = ${pc.perRune}, offWith = ${pc.offWith},`);
    out.push(`      gains = { ${pc.gains.map(g => `{ cast = ${luaStr(g.cast)}, amount = ${g.amount}${g.talent ? `, talent = ${g.talent}` : ''}${g.glow ? `, glow = ${luaStr(g.glow)}` : ''} }`).join(', ')} },`);
    out.push(`      spends = { ${Object.entries(pc.spends).map(([id, c]) => `[${id}] = ${c}`).join(', ')} },`);
    out.push(`      anchors = { ${pc.anchors.map(a => `{ spell = ${a.spell}, cost = ${a.cost}, talent = ${a.talent} }`).join(', ')} },`);
    out.push('    },');
  }
  out.push('    rechargeCuts = {');
  for (const c of spec.rechargeCuts) {
    out.push(`      { cast = ${luaStr(c.cast)}, spell = ${luaStr(c.spell)}, seconds = ${c.seconds}, talent = ${c.talent}, glow = ${luaStr(c.glow)} },`);
  }
  out.push('    },');
  out.push('    buffs = {');
  for (const [k, b] of Object.entries(spec.buffs)) {
    out.push(`      ${luaKey(k)} = { gain = { ${b.gain.map(luaStr).join(', ')} }, duration = ${b.duration} },`);
  }
  out.push('    },');
  out.push('    glows = {');
  for (const [k, g] of Object.entries(spec.glows)) {
    out.push(`      ${luaKey(k)} = { spells = { ${g.spells.join(', ')} }, max = ${g.max} },`);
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
      console.error('Rules.lua is stale — run: node scripts/export-rotation-frostdk.js');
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
