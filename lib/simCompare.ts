// ─── Sim check: one pull against the sim ─────────────────────────────────────
//
// Pure functions, no fetching: scripts/sim-check-selfcheck.mjs runs this file under plain
// node. The page (app/sim-check/page.tsx) hands in what Warcraft Logs says the player
// did and what SimulationCraft says the same character does on a dummy, and gets back
// three comparisons:
//
//   casts  — how many times each button was pressed, against how many times the sim
//            pressed it in the same amount of time (the sim's per-fight count scaled to
//            the player's time alive in the pull);
//   damage — each ability's share of the player's damage, against its share in the sim;
//   buffs  — uptime of the buffs both sides have, against the sim's.
//
// The scaling is linear, which is exact for a filler and a rotational spender and
// approximate for a long cooldown (a 2-minute cooldown fits 3 times in 4:10 and in 5:00
// alike). Counts within one press either way are therefore never called out, and the
// page tells the player to sim their pull's length when the two are far apart.

import type { SimSummary, SimAction, SimBuff } from './simc';

export interface LogCast { name: string; spellId: number; icon: string; total: number }
export interface LogDamage { name: string; spellId: number; icon: string; total: number }
export interface LogBuff { name: string; spellId: number; icon: string; uptimeMs: number }

export interface LogSide {
  playerName: string;
  className: string;
  spec: string;
  durationSec: number;
  // Seconds alive (the whole pull for a player who never died).
  aliveSec: number;
  // Warcraft Logs' active time: seconds spent casting or auto-attacking.
  activeSec: number;
  // The player's damage on the raid's DamageDone table (pets included), for the DPS figure.
  outputTotal: number;
  casts: LogCast[];
  damage: LogDamage[];
  buffs: LogBuff[];
}

export type CastStatus = 'match' | 'under' | 'over' | 'missing' | 'extra';

export interface CastRow {
  name: string;
  icon: string;
  spellId: number;
  actual: number;
  // The sim's count for the same time alive (one decimal), and its count per sim fight.
  expected: number;
  simPerFight: number;
  status: CastStatus;
}

export interface DamageRow {
  name: string;
  icon: string;
  pet: string | null;
  // Shares as percentages of each side's total damage; DPS per ability on each side.
  simShare: number;
  logShare: number;
  simDps: number;
  logDps: number;
}

export interface BuffRow { name: string; icon: string; simUptime: number; logUptime: number }

export interface SimComparison {
  simDps: number;
  logDps: number;
  // Log DPS as a percentage of sim DPS.
  dpsPct: number;
  // 0–100. Casts: total presses that match, over total presses on either side (abilities
  // the sim never presses are left out: defensives, potions, utility). Damage: how much
  // of the two damage breakdowns overlap.
  castMatchPct: number;
  damageMatchPct: number;
  activePct: number;
  // The sim's counts are multiplied by this to get "expected" (time alive / sim length).
  scale: number;
  casts: CastRow[];
  extras: CastRow[];
  damage: DamageRow[];
  buffs: BuffRow[];
  notes: string[];
}

// "Rising Sun Kick" and "rising_sun_kick" and "Rising Sun Kick (Off-Hand)" all → "risingsunkick".
export function normName(s: string): string {
  return (s ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
}

const r1 = (n: number) => Math.round(n * 10) / 10;

// The sim action for a log ability: same spell id first, then the same name.
function makeMatcher<T extends { spellId: number; name: string }>(items: T[]) {
  const byId = new Map<number, T>();
  const byName = new Map<string, T>();
  for (const it of items) {
    if (it.spellId && !byId.has(it.spellId)) byId.set(it.spellId, it);
    const n = normName(it.name);
    if (n && !byName.has(n)) byName.set(n, it);
  }
  return (spellId: number, name: string): T | undefined => (spellId ? byId.get(spellId) : undefined) ?? byName.get(normName(name));
}

// Counts this close to the sim's are on target: one press either way (rounding, and a
// cooldown that does or does not fit once more), or a tenth of a busy button's count.
export function castTolerance(expected: number): number {
  return Math.max(1, expected * 0.1);
}

export function castStatus(actual: number, expected: number): CastStatus {
  const tol = castTolerance(expected);
  if (actual === 0 && expected >= 1) return 'missing';
  if (actual < expected - tol) return 'under';
  if (actual > expected + tol) return 'over';
  return 'match';
}

export function compareCasts(sim: SimSummary, log: LogSide): { rows: CastRow[]; extras: CastRow[]; scale: number; matchPct: number } {
  const scale = log.aliveSec / Math.max(1, sim.fightLengthSec);
  // Pressable sim actions only: the player's own, not auto attacks, not pets' (a pet's
  // Kill Command is the hunter's press, and it is the hunter's action that holds it).
  const simActions = sim.actions.filter(a => !a.pet && !a.auto && a.executes > 0);
  const match = makeMatcher(simActions);

  const actualBySim = new Map<SimAction, { actual: number; icon: string }>();
  const extras: CastRow[] = [];
  for (const c of log.casts) {
    const a = match(c.spellId, c.name);
    if (!a) {
      extras.push({ name: c.name, icon: c.icon, spellId: c.spellId, actual: c.total, expected: 0, simPerFight: 0, status: 'extra' });
      continue;
    }
    const cur = actualBySim.get(a) ?? { actual: 0, icon: c.icon };
    cur.actual += c.total;
    actualBySim.set(a, cur);
  }

  // A sim action with no cast in the log is a missed button only if it is one: procs
  // (a trinket's damage, a talent's heal) are actions in the sim too. One that did damage
  // in the log without ever being cast is a proc; so is a healing or absorb action.
  const logDamage = makeMatcher(log.damage.filter(d => d.total > 0));
  const isProc = (a: SimAction) => a.type !== 'damage' || !!logDamage(a.spellId, a.name);

  const rows: CastRow[] = [];
  for (const a of simActions) {
    const expected = r1(a.executes * scale);
    const got = actualBySim.get(a);
    // The sim's once-a-fight extras (a pre-pull potion it "casts" 0.3 times) are noise.
    if (!got && (expected < 1 || isProc(a))) continue;
    const actual = got?.actual ?? 0;
    rows.push({ name: a.name, icon: got?.icon ?? '', spellId: a.spellId, actual, expected, simPerFight: r1(a.executes), status: castStatus(actual, expected) });
  }
  rows.sort((x, y) => Math.max(y.expected, y.actual) - Math.max(x.expected, x.actual));
  extras.sort((x, y) => y.actual - x.actual);

  let both = 0, either = 0;
  for (const r of rows) { both += Math.min(r.actual, r.expected); either += Math.max(r.actual, r.expected); }
  const matchPct = either > 0 ? Math.round((100 * both) / either) : 0;
  return { rows, extras, scale, matchPct };
}

export function compareDamage(sim: SimSummary, log: LogSide): { rows: DamageRow[]; matchPct: number } {
  // Log side by name first: the same ability often logs under several ids.
  const logByName = new Map<string, LogDamage>();
  for (const d of log.damage) {
    if (!(d.total > 0)) continue;
    const k = normName(d.name);
    const cur = logByName.get(k);
    if (cur) cur.total += d.total;
    else logByName.set(k, { ...d });
  }
  const simDamage = sim.actions.filter(a => a.damage > 0);
  const simTotal = simDamage.reduce((s, a) => s + a.damage, 0);
  const logTotal = [...logByName.values()].reduce((s, d) => s + d.total, 0);
  const match = makeMatcher(simDamage);

  const logBySim = new Map<SimAction, { total: number; icon: string; name: string }>();
  const unmatchedLog: LogDamage[] = [];
  for (const d of logByName.values()) {
    const a = match(d.spellId, d.name);
    if (!a) { unmatchedLog.push(d); continue; }
    const cur = logBySim.get(a) ?? { total: 0, icon: d.icon, name: d.name };
    cur.total += d.total;
    logBySim.set(a, cur);
  }

  const simLen = Math.max(1, sim.fightLengthSec);
  const dur = Math.max(1, log.durationSec);
  const share = (x: number, tot: number) => (tot > 0 ? (100 * x) / tot : 0);
  const rows: DamageRow[] = [];
  for (const a of simDamage) {
    const got = logBySim.get(a);
    rows.push({
      name: got?.name ?? a.name, icon: got?.icon ?? '', pet: a.pet,
      simShare: share(a.damage, simTotal), logShare: share(got?.total ?? 0, logTotal),
      simDps: a.damage / simLen, logDps: (got?.total ?? 0) / dur,
    });
  }
  for (const d of unmatchedLog) {
    rows.push({ name: d.name, icon: d.icon, pet: null, simShare: 0, logShare: share(d.total, logTotal), simDps: 0, logDps: d.total / dur });
  }
  const diff = rows.reduce((s, r) => s + Math.abs(r.simShare - r.logShare), 0);
  const matchPct = simTotal > 0 && logTotal > 0 ? Math.max(0, Math.round(100 - diff / 2)) : 0;
  rows.sort((x, y) => Math.max(y.simShare, y.logShare) - Math.max(x.simShare, x.logShare));
  return { rows, matchPct };
}

export function compareBuffs(sim: SimSummary, log: LogSide): BuffRow[] {
  const match = makeMatcher<SimBuff>(sim.buffs);
  const durMs = Math.max(1, log.durationSec * 1000);
  const seen = new Set<SimBuff>();
  const rows: BuffRow[] = [];
  for (const b of log.buffs) {
    const s = match(b.spellId, b.name);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    const logUptime = Math.min(100, (100 * b.uptimeMs) / durMs);
    // Both near-permanent (a flask, a passive) or both negligible: nothing to read.
    if (s.uptimePct >= 97 && logUptime >= 97) continue;
    if (s.uptimePct < 3 && logUptime < 3) continue;
    rows.push({ name: s.name, icon: b.icon, simUptime: s.uptimePct, logUptime });
  }
  rows.sort((x, y) => Math.abs(y.simUptime - y.logUptime) - Math.abs(x.simUptime - x.logUptime));
  return rows.slice(0, 15);
}

const fmtSec = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export function compareWithSim(sim: SimSummary, log: LogSide): SimComparison {
  const casts = compareCasts(sim, log);
  const damage = compareDamage(sim, log);
  const buffs = compareBuffs(sim, log);
  const logDps = log.outputTotal / Math.max(1, log.durationSec);
  const notes: string[] = [];

  const ratio = log.durationSec / Math.max(1, sim.fightLengthSec);
  if (ratio < 0.8 || ratio > 1.25) {
    notes.push(`The sim ran ${fmtSec(sim.fightLengthSec)} fights and this pull lasted ${fmtSec(log.durationSec)}. Its counts are scaled to your time, which is close for rotational buttons but can be one off for long cooldowns. For an exact count, sim again on Raidbots with the fight length set to ${fmtSec(log.durationSec)}.`);
  }
  if (log.aliveSec < log.durationSec - 2) {
    notes.push(`You were dead for ${fmtSec(log.durationSec - log.aliveSec)}, so the expected casts cover the ${fmtSec(log.aliveSec)} you were alive. DPS is still over the whole pull, as Warcraft Logs counts it.`);
  }
  if (sim.targets > 1 || !/patchwerk/i.test(sim.fightStyle)) {
    notes.push(`The sim is ${sim.fightStyle} with ${sim.targets} target${sim.targets === 1 ? '' : 's'}. Compare it with a pull of the same shape: a single-target sim against a pull with adds reads as missing damage that was really cleave.`);
  } else {
    notes.push('The sim is a single-target dummy that never moves, never loses its target and never has to stop for a mechanic, so close to 100% of it is a strong pull, not a weak one.');
  }
  const sameSpec = normName(sim.spec) === normName(log.spec) && normName(sim.className) === normName(log.className);
  if (sim.spec && log.spec && !sameSpec) {
    notes.push(`The sim is a ${sim.specialization} and ${log.playerName} played ${log.spec} ${log.className} in this pull: the comparison will not mean much.`);
  }
  if (sim.playerName && normName(sim.playerName) !== normName(log.playerName)) {
    notes.push(`The sim is of ${sim.playerName}, not ${log.playerName}.`);
  }

  return {
    simDps: sim.dps,
    logDps,
    dpsPct: sim.dps > 0 ? (100 * logDps) / sim.dps : 0,
    castMatchPct: casts.matchPct,
    damageMatchPct: damage.matchPct,
    activePct: log.durationSec > 0 ? Math.min(100, (100 * log.activeSec) / log.durationSec) : 0,
    scale: casts.scale,
    casts: casts.rows,
    extras: casts.extras,
    damage: damage.rows,
    buffs,
    notes,
  };
}
