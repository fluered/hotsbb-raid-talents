#!/usr/bin/env node
// Compiles a SimulationCraft action priority list (APL) into addon/HotsBBRotation/Rules.lua.
//
// Why a compiler and not an in-game APL interpreter: since 12.0 the client hides cooldown
// times, charges, auras, focus and haste from addons in combat (secret values), so most
// APL terms cannot be read. Each term is therefore resolved HERE into one of a small set
// of node types the addon can evaluate from what is still readable — talents, enemy
// count, the player's own casts, "on cooldown yes/no", "recharging yes/no" — or into
// `unk`, which the engine treats as unknown and settles with Blizzard's own suggestion.
// The report this script prints says, per APL line, which terms ended up unknown.
//
//   node scripts/export-rotation.js            compile the vendored APL snapshot
//   node scripts/export-rotation.js --fetch    refresh the snapshot from simc first
//   node scripts/export-rotation.js --check    fail if Rules.lua is stale (CI)
//
// Spell IDs, cooldown facts and buff durations below come from simc's own data
// (engine/dbc/generated/{trait_data,sc_spell_data}.inc and class_modules/sc_hunter.cpp),
// not from memory. An APL token this file does not know is a hard error, on purpose: a
// silently dropped line would make the addon recommend something the sim never would.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'addon', 'HotsBBRotation', 'Rules.lua');

const SPECS = [
  {
    specID: 253,
    label: 'Beast Mastery Hunter',
    apl: path.join(__dirname, 'rotation', 'hunter_beast_mastery.simc'),
    url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/hunter_beast_mastery.simc',
    // APL action token -> spell IDs (first is canonical; used for the icon and usability).
    spells: {
      bestial_wrath: [19574],
      barbed_shot: [217200],
      kill_command: [34026],
      cobra_shot: [193455],
      wild_thrash: [1264359],
      black_arrow: [466930],
      wailing_arrow: [392060],
    },
    // talent.<name> -> the talent's spell ID (trait_data.inc).
    talents: {
      black_arrow: 466930,
      beast_cleave: 115939,
      wild_thrash: 1264359,
      master_handler: 424558,
      bloody_frenzy: 407412,
      snakeskin_quiver: 468695,
      jagged_wounds: 1265044,
      killer_cobra: 199532,
      serpentine_strikes: 468701,
      pack_tactics: 321014,
      withering_fire: 466990,
    },
    // apex.<rank> -> the spec's apex talent at that rank (Nature's Ally).
    apex: { 1: 1273043, 2: 1273065, 3: 1273126 },
    // Cooldowns nothing shortens or resets mid-fight (no cooldowns.<x>->adjust/reset in
    // sc_hunter.cpp), so time since my own cast pins down what is left. 'fixed': exactly
    // base minus elapsed. 'hasted': the base may shrink with haste the addon cannot read
    // in combat, so what is left is a range, not a point. Wild Thrash is fixed: the client
    // reported exactly 8.0s in all at about 18% haste.
    // `base` is the spell's cooldown in seconds from sc_spell_data.inc, used when the client
    // will not report one.
    // `cut` is a talent that takes a flat amount off the base (The Beast Within).
    cooldownModel: { bestial_wrath: { model: 'fixed', base: 90, cut: { talent: 231548, seconds: 60 } }, wild_thrash: { model: 'fixed', base: 8 } },
    // Seconds one cast takes off another spell's recharge (cooldowns.<x>->adjust in
    // sc_hunter.cpp), for counting charges the client hides. Random resets and per-tick
    // reductions are left out: missing one only makes the estimate late.
    rechargeCuts: [
      { cast: 'cobra_shot', spell: 'kill_command', seconds: 1 },
      { cast: 'cobra_shot', spell: 'barbed_shot', seconds: 2, talent: 469880 }, // Barbed Scales
      { cast: 'barbed_shot', spell: 'kill_command', seconds: 3, talent: 393933 }, // War Orders
    ],
    // Buffs whose state follows from the player's own casts. `talent` gates the gain;
    // `otherSources` names a talent that can also apply the buff without a cast we see
    // (Black Arrow's Umbral Reach applies Beast Cleave), making "down" unknowable.
    buffs: {
      bestial_wrath: { gain: ['bestial_wrath'], duration: 15 },
      beast_cleave: { gain: ['wild_thrash'], duration: 10, talent: 115939, otherSources: 466930 },
      withering_fire: { gain: ['bestial_wrath'], duration: 10, talent: 466990 },
      natures_ally: { gain: ['black_arrow', 'cobra_shot', 'barbed_shot'], lose: ['kill_command'], duration: 8, talent: 1273126 },
      // Not a real buff: a pack leader beast readied by Bestial Wrath (Stampede!).
      howl_summon: { gain: ['bestial_wrath'], lose: ['kill_command'], duration: 30, talent: 472741 },
    },
    // Spells only some builds have. The client calls them usable even when not learned.
    learned: { wild_thrash: 1264359 },
    // Lists that are not part of the GCD rotation the addon recommends.
    skipLists: ['precombat', 'cds', 'trinkets'],
    // Non-rotational actions that may appear inside rotation lists.
    ignoredActions: ['auto_shot', 'retarget', 'use_item', 'use_items', 'potion', 'invoke_external_buff',
      'snapshot_stats', 'summon_pet', 'berserking', 'blood_fury', 'ancestral_call', 'fireblood'],
  },
];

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

// ── Identifier → engine node ────────────────────────────────────────────────
// Returns a node; pushes onto `unknown` any identifier the addon cannot evaluate.

function resolveId(id, spec, lineSpell, unknown) {
  const p = id.split('.');
  const unk = () => { unknown.push(id); return ['unk']; };
  const cdField = { remains: 1, ready: 1, up: 1, full_recharge_time: 1, charges_fractional: 1, charges: 1 };

  if (id === 'active_enemies' || id === 'spell_targets') return ['enemies'];
  if (id === 'gcd' || id === 'gcd.max') return ['gcd'];
  if (id === 'execute_time' || id === 'cast_time') return ['exec'];
  // Assumption, stated in the addon README: the fight is not about to end. Without it,
  // every "…|fight_remains<N" clause would turn its whole line unknown.
  if (id === 'fight_remains' || id === 'time_to_die' || id === 'time_to_die.remains' || id === 'target.time_to_die') return ['num', 9999];
  if (p[0] === 'fight_style') return ['num', 0];

  // Kill Command uses up every summon that is ready (consume_howl_of_the_pack_leader in
  // sc_hunter.cpp), so right after one there is none. With Stampede!, Bestial Wrath readies
  // one at once. Otherwise the client does not say.
  if (id === 'howl_summon.ready') return ['and', ['not', ['prev', 1, 'kill_command']], ['or', ['buff', 'howl_summon', 'up'], unk()]];

  if (p[0] === 'talent' && p.length === 2) {
    if (!(p[1] in spec.talents)) throw new Error(`Unknown talent "${p[1]}" — add its spell ID to SPECS.talents`);
    return ['talent', spec.talents[p[1]]];
  }
  if (p[0] === 'apex' && p.length === 2) {
    if (!spec.apex[p[1]]) throw new Error(`Unknown apex rank "${p[1]}"`);
    return ['talent', spec.apex[p[1]]];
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
  if (p[0] === 'buff' && p.length === 3 && spec.buffs[p[1]]) {
    const f = p[2] === 'react' ? 'up' : p[2];
    if (f === 'up' || f === 'down' || f === 'remains') return ['buff', p[1], f];
    return unk();
  }
  return unk();
}

function compileCond(node, spec, lineSpell, unknown) {
  if ('num' in node) return ['num', node.num];
  if ('id' in node) return resolveId(node.id, spec, lineSpell, unknown);
  if (node.op === 'not') return ['not', compileCond(node.a, spec, lineSpell, unknown)];
  return [node.op, compileCond(node.a, spec, lineSpell, unknown), compileCond(node.b, spec, lineSpell, unknown)];
}

function compileSpec(spec, aplText) {
  const parsed = parseApl(aplText);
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
        throw new Error(`Unknown action "${line.action}" in list "${name}" — map it in SPECS.spells or add it to ignoredActions`);
      }
      const unknown = [];
      const entry = { raw: line.raw };
      if (isCall) entry.call = line.options.name; else entry.spell = line.action;
      if (isCall && line.action === 'run_action_list') entry.run = true;
      if (line.options.if) entry.cond = compileCond(parseExpr(line.options.if), spec, isCall ? null : line.action, unknown);
      out.push(entry);
      report.push({ list: name, raw: line.raw, unknown: [...new Set(unknown)] });
    }
    lists[name] = out;
  }
  for (const [name, lines] of Object.entries(lists)) {
    for (const l of lines) if (l.call && !lists[l.call]) throw new Error(`List "${name}" calls missing list "${l.call}"`);
  }
  if (!lists.default) throw new Error('APL has no default action list');
  return { lists, report };
}

// ── Lua emission ────────────────────────────────────────────────────────────

const luaStr = s => '"' + String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"';
function luaNode(n) {
  return '{' + n.map(x => Array.isArray(x) ? luaNode(x) : typeof x === 'number' ? String(x) : luaStr(x)).join(',') + '}';
}
const luaKey = k => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k) ? k : `[${luaStr(k)}]`;

function emit(compiled) {
  const out = [];
  out.push('-- Auto-generated by scripts/export-rotation.js from SimulationCraft action priority lists.');
  out.push('-- Do not hand-edit — change the script or the vendored .simc and regenerate.');
  out.push('');
  out.push('HotsBBRotationRules = {');
  for (const { spec, lists, hash } of compiled) {
    out.push(`  [${spec.specID}] = {`);
    out.push(`    label = ${luaStr(spec.label)},`);
    out.push(`    source = ${luaStr(spec.url)},`);
    out.push(`    aplHash = ${luaStr(hash)},`);
    out.push('    spells = {');
    for (const [k, ids] of Object.entries(spec.spells)) out.push(`      ${luaKey(k)} = { ${ids.join(', ')} },`);
    out.push('    },');
    out.push(`    learned = { ${Object.entries(spec.learned).map(([k, v]) => `${luaKey(k)} = ${v}`).join(', ')} },`);
    out.push(`    cooldownModel = { ${Object.entries(spec.cooldownModel).map(([k, v]) => `${luaKey(k)} = { model = ${luaStr(v.model)}, base = ${v.base}${v.cut ? `, cut = { talent = ${v.cut.talent}, seconds = ${v.cut.seconds} }` : ''} }`).join(', ')} },`);
    out.push('    rechargeCuts = {');
    for (const c of spec.rechargeCuts || []) {
      out.push(`      { cast = ${luaStr(c.cast)}, spell = ${luaStr(c.spell)}, seconds = ${c.seconds}${c.talent ? `, talent = ${c.talent}` : ''} },`);
    }
    out.push('    },');
    out.push('    buffs = {');
    for (const [k, b] of Object.entries(spec.buffs)) {
      const f = [`gain = { ${b.gain.map(luaStr).join(', ')} }`, `duration = ${b.duration}`];
      if (b.lose) f.push(`lose = { ${b.lose.map(luaStr).join(', ')} }`);
      if (b.talent) f.push(`talent = ${b.talent}`);
      if (b.otherSources) f.push(`otherSources = ${b.otherSources}`);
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
  }
  out.push('}');
  out.push('');
  return out.join('\n');
}

// ── Main ────────────────────────────────────────────────────────────────────

// Git may check these files out with CRLF on Windows; that is not a content change.
const readText = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');

async function main() {
  const args = process.argv.slice(2);
  const compiled = [];
  for (const spec of SPECS) {
    if (args.includes('--fetch')) {
      const res = await fetch(spec.url);
      if (!res.ok) throw new Error(`Fetching ${spec.url}: HTTP ${res.status}`);
      fs.writeFileSync(spec.apl, await res.text());
      console.log(`Fetched ${path.relative(ROOT, spec.apl)}`);
    }
    const text = readText(spec.apl);
    const { lists, report } = compileSpec(spec, text);
    const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);
    compiled.push({ spec, lists, hash });

    const blind = report.filter(r => r.unknown.length);
    console.log(`${spec.label}: ${report.length} rotation lines, ${report.length - blind.length} use only state the addon can track, ${blind.length} contain a term it cannot see (settled by Blizzard's suggestion):`);
    for (const r of blind) console.log(`  [${r.list}] ${r.raw}\n      unknown: ${r.unknown.join(', ')}`);
  }
  const lua = emit(compiled);
  if (args.includes('--check')) {
    const current = fs.existsSync(OUT) ? readText(OUT) : '';
    if (current !== lua) {
      console.error('Rules.lua is stale — run: node scripts/export-rotation.js');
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
