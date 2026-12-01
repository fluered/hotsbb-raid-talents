/* eslint-disable @typescript-eslint/no-explicit-any */ // raw WCL table JSON, same posture as lib/analyze.ts
import { unstable_cache } from 'next/cache';
import { wclQuery } from './wow';
import { buildProfile, type FightPlayer, type ReportFight, type WclReportData } from './analyze';
import { fetchRaidbotsSummary, type SimSummary } from './simc';
import type { LogSide } from './simCompare';

// ─── Sim check: data layer ───────────────────────────────────────────────────
//
// One Warcraft Logs request per player and pull (about a point): the same casts, cast
// events, self-buffs and output tables the Log Review reads (and buildProfile's own
// de-duplication of cast counts and alive windows), plus the player's DamageDone table
// by ability for the damage breakdown. No top-player pool: the sim is the reference.

export function getSimCheckLog(token: string, code: string, fight: ReportFight, player: FightPlayer): Promise<LogSide> {
  return unstable_cache(
    async () => {
      const f = fight.id, s = player.id;
      const data = await wclQuery<WclReportData<any>>(
        token,
        `{ reportData { report(code: "${code}") {
          casts: table(dataType: Casts, fightIDs: [${f}], sourceID: ${s})
          castEvents: events(fightIDs: [${f}], sourceID: ${s}, dataType: Casts, limit: 5000) { data }
          buffs: table(dataType: Buffs, fightIDs: [${f}], sourceID: ${s}, targetID: ${s})
          output: table(dataType: DamageDone, fightIDs: [${f}])
          abilities: table(dataType: DamageDone, fightIDs: [${f}], sourceID: ${s})
          deaths: table(dataType: Deaths, fightIDs: [${f}])
          resurrects: events(fightIDs: [${f}], filterExpression: "type = 'resurrect'", limit: 500) { data }
        } } }`,
        'sim-check-player',
        null
      );
      const report = data?.reportData?.report;
      if (!report) throw new Error('Warcraft Logs returned nothing for that player.');
      const profile = buildProfile(report, fight, s);
      const damage = mapDamageEntries(report?.abilities?.data?.entries);
      return {
        playerName: player.name,
        className: player.className,
        spec: player.spec,
        durationSec: profile.durationMs / 1000,
        aliveSec: profile.aliveMs / 1000,
        activeSec: profile.activeTimeMs / 1000,
        outputTotal: profile.outputTotal,
        casts: profile.casts.map(c => ({ name: c.name, spellId: c.spellId, icon: c.icon, total: c.total })),
        damage,
        buffs: profile.buffs.map(b => ({ name: b.name, spellId: b.spellId, icon: b.icon, uptimeMs: b.uptimeMs })),
      };
    },
    [`sim-check-log-v1-${code}-${fight.id}-${player.id}`],
    { revalidate: 86400 }
  )();
}

// A player's DamageDone table lists one entry per ability. A pet's damage can come as an
// entry of its own with the pet's abilities nested in `subentries`; those are opened up
// so a pet ability lines up with the sim's action of the same name.
function mapDamageEntries(entries: any): LogSide['damage'] {
  const out: LogSide['damage'] = [];
  const walk = (list: any, depth: number) => {
    for (const e of Array.isArray(list) ? list : []) {
      if (!e || !(Number(e.total) > 0)) continue;
      if (depth < 2 && Array.isArray(e.subentries) && e.subentries.length) { walk(e.subentries, depth + 1); continue; }
      out.push({ name: String(e.name ?? ''), spellId: Number(e.guid ?? 0) || 0, icon: String(e.abilityIcon ?? ''), total: Number(e.total) });
    }
  };
  walk(entries, 0);
  return out.filter(d => d.name);
}

// A finished Raidbots report never changes; the summary is a few kilobytes. A failed
// fetch throws and is not cached, so a report still running can be retried.
export function getSimSummary(id: string): Promise<SimSummary> {
  return unstable_cache(() => fetchRaidbotsSummary(id), [`sim-summary-v1-${id}`], { revalidate: 60 * 60 * 24 * 30 })();
}
