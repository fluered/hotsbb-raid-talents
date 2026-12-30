// Compiles a SimulationCraft action priority list into an addon's Rules.lua.
// Shared by every addon built from scripts/rotation/base; a spec file supplies the SPEC.
const crypto = require('crypto');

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
      if (line.options.empower_to) entry.empower = Number(line.options.empower_to);
      // Pressed while another spell is being cast (Fire Blast, Combustion).
      if (line.options.use_while_casting === '1') entry.whileCasting = true;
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
  out.push('-- Auto-generated by scripts/rotation/build.js from SimulationCraft\'s action priority list.');
  out.push('-- Do not hand-edit — change the script or the vendored .simc and regenerate.');
  out.push('');
  // Every spec's file adds itself to one table, so one addon can carry them all.
  out.push(`${spec.rulesGlobal} = ${spec.rulesGlobal} or {}`);
  out.push(`${spec.rulesGlobal}[${spec.specID}] = {`);
  out.push(`    label = ${luaStr(spec.label)},`);
  // What the shared code says about this spec: names, its power, how melee range is checked.
  const a = spec.addonMeta;
  if (a) {
    out.push(`    meta = { short = ${luaStr(a.short)}, build = ${luaStr(a.build)}, slash = ${luaStr('/' + a.slash)},`);
    out.push(`      powerType = ${a.power.type}, power = ${luaStr(a.power.name)}, Power = ${luaStr(a.power.Name)},`);
    out.push(`      rangeName = ${luaStr(a.rangeName)}, rangeExtra = { ${a.rangeExtra.join(', ')} }, rangeExtraNames = ${luaStr(a.rangeExtraNames)},`);
    out.push(`      overrideExample = ${luaStr(a.overrideExample)} },`);
  }
  out.push(`    source = ${luaStr(spec.url)},`);
  out.push(`    aplHash = ${luaStr(hash)},`);
  if (spec.rangeSpell) out.push(`    rangeSpell = ${spec.rangeSpell},`);
  if (spec.waitForPower) out.push(Array.isArray(spec.waitForPower) ? `    waitForPower = { ${spec.waitForPower.map(t => `${luaKey(t)} = true`).join(', ')} },` : '    waitForPower = true,');
  if (spec.resource) out.push(`    resourceType = ${spec.resource.type}, resourceName = ${luaStr(spec.resource.name)},`);
  if (spec.pet) out.push(`    pet = { radius = ${spec.pet.radius}, memory = ${spec.pet.memory} },`);
  if (spec.atNextPress) out.push(`    atNextPress = { buff = ${luaStr(spec.atNextPress.buff)}, spell = ${luaStr(spec.atNextPress.spell)}, label = ${luaStr(spec.atNextPress.label)} },`);
  out.push(`    powerAnchors = { ${spec.powerAnchors.map(a => `{ spell = ${a.spell}, cost = ${a.cost}${a.talent ? `, talent = ${a.talent}` : ''}${a.freeGlow ? `, freeGlow = ${luaStr(a.freeGlow)}` : ''}${a.onlyBelow ? ', onlyBelow = true' : ''} }`).join(', ')} },`);
  out.push('    spells = {');
  for (const [k, ids] of Object.entries(spec.spells)) out.push(`      ${luaKey(k)} = { ${ids.join(', ')} },`);
  out.push('    },');
  out.push(`    learned = { ${Object.entries(spec.learned).map(([k, v]) => `${luaKey(k)} = ${v}`).join(', ')} },`);
  out.push(`    blizzardIgnore = { ${(spec.blizzardIgnore || []).map(id => `[${id}] = true`).join(', ')} },`);
  out.push(`    passiveWith = { ${Object.entries(spec.passiveWith).map(([k, v]) => `${luaKey(k)} = ${v}`).join(', ')} },`);
  out.push(`    cooldownModel = { ${Object.entries(spec.cooldownModel).map(([k, v]) => `${luaKey(k)} = { model = ${luaStr(v.model)}, base = ${v.base}${v.own ? ', own = true' : ''}${v.halfDuring ? `, halfDuring = ${luaStr(v.halfDuring)}` : ''}${v.min ? `, min = ${v.min}` : ''}${v.cut ? `, cut = { talent = ${v.cut.talent}, seconds = ${v.cut.seconds} }` : ''} }`).join(', ')} },`);
  if (!spec.rechargeCuts.length) out.push('    rechargeCuts = {},');
  else {
    out.push('    rechargeCuts = {');
    for (const c of spec.rechargeCuts) out.push(`      { cast = ${luaStr(c.cast)}, spell = ${luaStr(c.spell)}, seconds = ${c.seconds}${c.talent ? `, talent = ${c.talent}` : ''}${c.glow ? `, glow = ${luaStr(c.glow)}` : ''}${c.hasted ? ', hasted = true' : ''} },`);
    out.push('    },');
  }
  out.push(`    readouts = { ${(spec.readouts || []).map(r => `{ name = ${luaStr(r.name)}, aura = ${r.aura}, icon = ${r.icon}, at = ${r.at || 2}${r.over ? ', over = true' : ''}${r.maxEnemies ? `, maxEnemies = ${r.maxEnemies}` : ''} }`).join(', ')} },`);
  out.push(`    holdable = { ${(spec.holdable || []).map(k => `${luaKey(k)} = true`).join(', ')} },`);
  if (spec.savedWithMax) out.push(`    savedWithMax = ${spec.savedWithMax},`);
  if (spec.waitFor) out.push(`    waitFor = { ${Object.entries(spec.waitFor).map(([k, v]) => `${luaKey(k)} = { leader = ${luaStr(v.leader)}, within = ${v.within}, typical = ${v.typical}, longest = ${v.longest}${v.minEnemies ? `, minEnemies = ${v.minEnemies}` : ''} }`).join(', ')} },`);
  out.push(`    savedWith = { ${Object.entries(spec.savedWith || {}).map(([k, v]) => `${luaKey(k)} = { ${v.map(luaStr).join(', ')} }`).join(', ')} },`);
  out.push(`    needs = { ${Object.entries(spec.needs || {}).map(([k, v]) => `${luaKey(k)} = { ${v.glow ? 'glow = ' + luaStr(v.glow) : 'buff = ' + luaStr(v.buff)} }`).join(', ')} },`);
  out.push(`    hiddenBy = { ${Object.entries(spec.hiddenBy || {}).map(([k, v]) => `${luaKey(k)} = ${luaStr(v)}`).join(', ')} },`);
  out.push(`    aliases = { ${Object.entries(spec.aliases).map(([k, v]) => `[${k}] = ${luaStr(v)}`).join(', ')} },`);
  out.push(`    noWait = { ${spec.noWait.map(k => `${luaKey(k)} = true`).join(', ')} },`);
  out.push(`    usableDuring = { ${Object.entries(spec.usableDuring || {}).map(([k, v]) => `${luaKey(k)} = ${luaStr(v)}`).join(', ')} },`);
  if (spec.forecast) out.push('    forecast = true,');
  if (spec.casts) out.push('    casts = true,');
  if (Object.values(lists).some(ls => ls.some(l => l.whileCasting))) out.push('    whileCasting = true,');
  if (spec.forecastHasted) out.push(`    forecastHasted = { ${spec.forecastHasted.map((k) => `${luaKey(k)} = true`).join(', ')} },`);
  if (spec.forecastOnly) out.push(`    forecastOnly = { ${Object.entries(spec.forecastOnly).map(([k, v]) => `${luaKey(k)} = { ${v.map((t) => JSON.stringify(t)).join(', ')} }`).join(', ')} },`);
  if (spec.channels) out.push(`    channels = { ${Object.entries(spec.channels).map(([k, v]) => `${luaKey(k)} = ${v}`).join(', ')} },`);
  if (spec.autoCast) out.push(`    autoCast = { ${Object.entries(spec.autoCast).map(([k, v]) => `${luaKey(k)} = { after = ${luaStr(v.after)}, seconds = ${v.seconds}${v.hasted ? ', hasted = true' : ''}${v.free ? ', free = true' : ''} }`).join(', ')} },`);
  if (spec.powerFreeGlow) out.push(`    powerFreeGlow = ${luaStr(spec.powerFreeGlow)},`);
  out.push(`    altSpell = { ${Object.entries(spec.altSpell).map(([k, v]) => `${luaKey(k)} = { glow = ${luaStr(v.glow)}, spell = ${v.spell} }`).join(', ')} },`);
  out.push('    counters = {');
  for (const [k, c] of Object.entries(spec.counters)) {
    out.push(`      ${luaKey(k)} = { max = ${c.max}, duration = ${c.duration},`);
    out.push(`        gain = { ${c.gain.map(g => `{ cast = ${luaStr(g.cast)}, min = ${g.min}, max = ${g.max}${g.talent ? `, talent = ${g.talent}` : ''}${g.whileBuff ? `, whileBuff = ${luaStr(g.whileBuff)}` : ''}${g.minEnemies ? `, minEnemies = ${g.minEnemies}` : ''}${g.pressOnly ? ', pressOnly = true' : ''} }`).join(', ')} },`);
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
    if (b.goneWhenSuggested) f.push(`goneWhenSuggested = ${luaStr(b.goneWhenSuggested)}`);
    if (b.shownBy) f.push(`shownBy = ${luaStr(b.shownBy.glow)}, shownByTalent = ${b.shownBy.talent}, longest = ${b.shownBy.longest}`);
    if (b.onTarget) f.push('onTarget = true');
    if (b.carry) f.push(`carry = ${b.carry}`);
    if (b.extendCrit) f.push(`extendCrit = ${b.extendCrit}`);
    if (b.gainIds) f.push(`gainIds = { ${b.gainIds.join(', ')} }`);
    if (b.pending) f.push(`pending = { cast = ${luaStr(b.pending.cast)}, seconds = ${b.pending.seconds} }`);
    if (b.extend) f.push(`extend = { ${b.extend.map(e => `{ casts = { ${e.casts.map(luaStr).join(', ')} }, seconds = ${e.seconds}${e.starts ? ', starts = true' : ''} }`).join(', ')} }`);
    out.push(`      ${luaKey(k)} = { ${f.join(', ')} },`);
  }
  out.push('    },');
  out.push('    glows = {');
  for (const [k, g] of Object.entries(spec.glows)) {
    const f = [`spells = { ${g.spells.join(', ')} }`, `max = ${g.max}`];
    if (g.override) f.push(`override = { bases = { ${g.override.bases.join(', ')} }, to = ${g.override.to}${g.override.any ? ', any = true' : ''} }`);
    if (g.buff) f.push(`buff = ${luaStr(g.buff)}`);
    if (g.second) f.push(`second = ${g.second}, spender = ${luaStr(g.spender)}`);
    if (g.marks) f.push(`marks = { ${g.marks.join(', ')} }`);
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
      if (l.empower) f.push(`empower = ${l.empower}`);
      if (l.whileCasting) f.push('whileCasting = true');
      if (l.cond) f.push(`cond = ${luaNode(l.cond)}`);
      f.push(`raw = ${luaStr(l.raw)}`);
      out.push(`        { ${f.join(', ')} },`);
    }
    out.push('      },');
  }
  out.push('    },');
  out.push('}');
  out.push('');
  return out.join('\n');
}

// Git may check these files out with CRLF on Windows; that is not a content change.
const hashOf = text => crypto.createHash('sha256').update(text).digest('hex').slice(0, 12);

module.exports = { compileSpec, emit, hashOf };
