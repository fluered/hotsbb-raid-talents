// ─── Sim check: reading a SimulationCraft result ─────────────────────────────
//
// A Raidbots report is SimulationCraft's own JSON report (json2) served at
// https://www.raidbots.com/reports/<id>/data.json, the same file the report page draws
// itself from. Only the few things the comparison needs are kept: the actor's DPS, the
// length of the simulated fight, every action with how often it executed and the damage
// it did, and buff uptimes. The full file runs to megabytes (timelines, charts, every
// iteration's numbers); the summary kept here is a few kilobytes and is what gets cached.
//
// No Next.js imports in this file: scripts/sim-check-selfcheck.mjs runs it under plain node.

export interface SimAction {
  // SimC's action name ("bloodthirst", "auto_attack_mh") and the display name used to
  // match it with a Warcraft Logs ability ("Bloodthirst").
  key: string;
  name: string;
  spellId: number;
  // Mean executions per iteration. A child action (Rampage's four hits) is not a press,
  // so only top-level actions carry casts; children add their damage to the parent.
  executes: number;
  // Mean damage per iteration, the action and its children together.
  damage: number;
  // Pet actions carry the pet's name; their damage counts towards the player's DPS.
  pet: string | null;
  // Auto attacks and auto shots: not a button, never compared as casts.
  auto: boolean;
  // SimC's stat type: 'damage' for most actions (a buff press like Recklessness is a
  // damage-type action that does none), 'heal' or 'absorb' for healing procs.
  type: string;
}

export interface SimBuff { name: string; spellId: number; uptimePct: number; triggers: number }

export interface SimSummary {
  id: string;
  playerName: string;
  // "Fury Warrior" as SimC writes it, split into the site's spelling where it can be.
  specialization: string;
  className: string;
  spec: string;
  dps: number;
  // Mean simulated fight length in seconds, and what the sim was asked for.
  fightLengthSec: number;
  fightStyle: string;
  targets: number;
  iterations: number;
  simcVersion: string;
  actions: SimAction[];
  buffs: SimBuff[];
}

// ─── Input ────────────────────────────────────────────────────────────────────

// Accepts the report page (raidbots.com/simbot/report/<id>), its data.json, or a bare id.
// Ids are alphanumeric, which also keeps them safe to put in the fetch URL.
export function parseRaidbotsInput(raw: string): string | null {
  const text = (raw ?? '').trim();
  if (!text) return null;
  const m = text.match(/raidbots\.com\/(?:simbot\/report|reports)\/([A-Za-z0-9]{6,40})/i);
  if (m) return m[1];
  if (/^[A-Za-z0-9]{6,40}$/.test(text)) return text;
  return null;
}

export const raidbotsReportUrl = (id: string) => `https://www.raidbots.com/simbot/report/${id}`;
export const raidbotsDataUrl = (id: string) => `https://www.raidbots.com/reports/${id}/data.json`;

// ─── Parsing ──────────────────────────────────────────────────────────────────

/* eslint-disable @typescript-eslint/no-explicit-any */ // raw SimC JSON, same posture as lib/analyze.ts

// SimC writes a sampled statistic as { mean, min, max, … } in json2 and as a bare number
// in a few older fields; take either.
function mean(v: any): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (v && typeof v === 'object' && typeof v.mean === 'number') return Number.isFinite(v.mean) ? v.mean : 0;
  return 0;
}

// "auto_attack_mh" → "Auto Attack Mh"; used only when SimC gave no spell name.
function titleCase(key: string): string {
  return key.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
}

const AUTO_KEY = /^(auto_attack|melee|auto_shot|shoot|main_hand|off_hand|mh_|oh_)/i;

// Warcraft Logs logs every auto attack, main hand and off hand alike, as one "Melee";
// hunters' as "Auto Shot". The sim splits them; folding them here lets them match.
function displayName(stat: any): string {
  const key = String(stat?.name ?? '');
  if (/^(auto_attack|melee)/i.test(key) || /^(main_hand|off_hand)$/i.test(key)) return 'Melee';
  if (/^auto_shot$/i.test(key)) return 'Auto Shot';
  const spell = typeof stat?.spell_name === 'string' && stat.spell_name.trim() ? stat.spell_name.trim() : '';
  return spell || titleCase(key);
}

function readStats(stats: any, pet: string | null): SimAction[] {
  const out: SimAction[] = [];
  for (const s of Array.isArray(stats) ? stats : []) {
    if (!s || typeof s !== 'object') continue;
    const type = String(s.type ?? 'damage');
    // Healing and absorbs from a DPS sim (a leech-like proc, a self-shield) are not damage.
    const isDamage = type === 'damage' || type === '';
    const key = String(s.name ?? '');
    if (!key) continue;
    // compound_amount is the action with its children; summing children again would count twice.
    const damage = isDamage ? Number(s.compound_amount ?? 0) || 0 : 0;
    out.push({
      key,
      name: displayName(s),
      spellId: Number(s.id ?? 0) || 0,
      executes: mean(s.num_executes),
      damage,
      pet,
      auto: AUTO_KEY.test(key),
      type: type || 'damage',
    });
  }
  return out;
}

// The actor the sim was run for: Raidbots puts the character first. Profilesets (Top
// Gear, Droptimizer) keep the base actor there too, so its numbers are the current gear.
export function parseSimcJson(json: any, id: string): SimSummary | null {
  const sim = json?.sim;
  const player = Array.isArray(sim?.players) ? sim.players[0] : null;
  if (!player) return null;
  const specialization = String(player.specialization ?? '').trim();
  const { className, spec } = splitSpecialization(specialization);

  // Same-named actions from the player (rare: two ids under one name) merge.
  const byKey = new Map<string, SimAction>();
  const add = (a: SimAction) => {
    const k = `${a.pet ?? ''}|${a.name}`;
    const cur = byKey.get(k);
    if (!cur) { byKey.set(k, { ...a }); return; }
    cur.executes += a.executes;
    cur.damage += a.damage;
    cur.auto = cur.auto && a.auto;
    if (!cur.spellId) cur.spellId = a.spellId;
  };
  for (const a of readStats(player.stats, null)) add(a);
  for (const p of Array.isArray(player.pets) ? player.pets : []) {
    const petName = String(p?.name ?? '').trim() || 'Pet';
    for (const a of readStats(p?.stats, petName)) add(a);
  }

  // Buff uptime is a percentage in json2; guard against a 0–1 fraction all the same.
  const rawBuffs: any[] = [...(Array.isArray(player.buffs) ? player.buffs : []), ...(Array.isArray(player.buffs_constant) ? player.buffs_constant : [])];
  const fraction = rawBuffs.length > 0 && rawBuffs.every(b => mean(b?.uptime) <= 1);
  const buffs: SimBuff[] = [];
  const seenBuff = new Set<string>();
  for (const b of rawBuffs) {
    const name = String(b?.spell_name ?? '').trim() || titleCase(String(b?.name ?? ''));
    if (!name || seenBuff.has(name)) continue;
    seenBuff.add(name);
    const up = mean(b?.uptime) * (fraction ? 100 : 1);
    buffs.push({ name, spellId: Number(b?.spell ?? b?.id ?? 0) || 0, uptimePct: Math.max(0, Math.min(100, up)), triggers: mean(b?.start_count) });
  }

  const fightLengthSec = mean(sim?.statistics?.simulation_length) || mean(player?.collected_data?.fight_length) || Number(sim?.options?.max_time ?? 0) || 300;
  return {
    id,
    playerName: String(player.name ?? ''),
    specialization,
    className,
    spec,
    dps: mean(player?.collected_data?.dps),
    fightLengthSec,
    fightStyle: String(sim?.options?.fight_style ?? 'Patchwerk'),
    targets: Number(sim?.options?.desired_targets ?? 1) || 1,
    iterations: Number(sim?.options?.iterations ?? sim?.statistics?.iterations ?? 0) || 0,
    simcVersion: String(json?.version ?? ''),
    actions: [...byKey.values()].filter(a => a.executes > 0 || a.damage > 0),
    buffs: buffs.filter(b => b.uptimePct > 0),
  };
}

// "Beast Mastery Hunter" → { className: "Hunter", spec: "Beast Mastery" }. The class is
// the trailing word(s) SimC uses; two-word classes are listed so they are not split.
const TWO_WORD_CLASSES = ['Death Knight', 'Demon Hunter'];
export function splitSpecialization(s: string): { className: string; spec: string } {
  const text = s.replace(/_/g, ' ').trim();
  for (const c of TWO_WORD_CLASSES) {
    if (text.toLowerCase().endsWith(c.toLowerCase())) return { className: c, spec: text.slice(0, -c.length).trim() };
  }
  const i = text.lastIndexOf(' ');
  return i > 0 ? { className: text.slice(i + 1), spec: text.slice(0, i) } : { className: text, spec: '' };
}

// ─── Fetching ─────────────────────────────────────────────────────────────────

export class SimFetchError extends Error {
  readonly status: number | null;
  constructor(message: string, status: number | null) { super(message); this.status = status; }
}

// Not through Next's fetch cache: the file is far over its 2 MB item limit. The caller
// caches the summary instead (a finished report never changes).
export async function fetchRaidbotsSummary(id: string): Promise<SimSummary> {
  let res: Response;
  try {
    res = await fetch(raidbotsDataUrl(id), { cache: 'no-store', headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(25000) });
  } catch (err) {
    throw new SimFetchError(`Raidbots did not answer (${(err as Error)?.message ?? 'network error'}).`, null);
  }
  if (res.status === 404) throw new SimFetchError('Raidbots has no report with that id. It may have expired, or the sim is still running.', 404);
  if (!res.ok) throw new SimFetchError(`Raidbots answered ${res.status}.`, res.status);
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new SimFetchError('That Raidbots report did not come back as a SimulationCraft result.', res.status);
  }
  const summary = parseSimcJson(json, id);
  if (!summary) throw new SimFetchError('That Raidbots report has no character in it.', res.status);
  return summary;
}
