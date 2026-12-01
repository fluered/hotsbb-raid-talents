import React, { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { userAgent } from 'next/server';
import Loading from './loading';
import LinkPending from '../../components/LinkPending';
import SiteShell from '../../components/SiteShell';
import SiteNavLinks from '../../components/SiteNavLinks';
import SiteFooter from '../../components/SiteFooter';
import { getWclToken, POPULAR_SPECS } from '../../lib/wow';
import { parseReportInput, getReportOverview, getFightPlayers, DIFFICULTY_LABELS, type ReportFight, type ReportOverview, type FightPlayer } from '../../lib/analyze';
import { fmtClock } from '../../lib/analyzeRules';
import { parseRaidbotsInput, raidbotsReportUrl, SimFetchError, type SimSummary } from '../../lib/simc';
import { compareWithSim, normName, type CastRow, type SimComparison, type DamageRow, type BuffRow } from '../../lib/simCompare';
import { getSimCheckLog, getSimSummary } from '../../lib/simCheck';

// Sim check (preview): a pull from Warcraft Logs against the player's own Raidbots sim.
// Same three steps as the Log Review on one URL (report, pull, player), with the sim's
// id riding along in ?sim=, so every step is a plain shareable link. Unlisted for now:
// no nav link, noindex.

export const maxDuration = 60;

interface SearchParams { report?: string; fight?: string; player?: string; sim?: string }
interface PageProps { searchParams: Promise<SearchParams> }

export const metadata: Metadata = {
  title: 'Sim Check · your pull against your sim',
  description: 'Paste a Warcraft Logs report and your Raidbots sim: see how closely your casts and damage breakdown matched what the sim did.',
  robots: { index: false, follow: false },
};

const ABILITY_ICON = (icon: string) => `https://assets.rpglogs.com/img/warcraft/abilities/${icon}`;
const BOSS_ICON = (encounterId: number) => `https://assets.rpglogs.com/img/warcraft/bosses/${encounterId}-icon.jpg`;
const classColor = (className: string) => POPULAR_SPECS.find(c => c.class === className)?.color ?? 'text-zinc-200';

function href(p: SearchParams): string {
  const qs = new URLSearchParams();
  for (const k of ['report', 'fight', 'player', 'sim'] as const) if (p[k]) qs.set(k, String(p[k]));
  return `/sim-check?${qs.toString()}`;
}

export default async function SimCheckPage({ searchParams }: PageProps) {
  const sp = await searchParams;
  // Chat-app preview crawlers read <head> only; don't download a sim and a log for them.
  if (userAgent({ headers: await headers() }).isBot) return <Shell><Landing error={null} /></Shell>;
  const key = [sp.report, sp.fight, sp.player, sp.sim].map(v => v ?? '').join('|');
  return (
    <Shell>
      <Suspense key={key} fallback={<Loading />}>
        <SimCheckContent sp={sp} />
      </Suspense>
    </Shell>
  );
}

type PageState =
  | { kind: 'landing'; error: string | null }
  | { kind: 'fights'; overview: ReportOverview; sim: SimSummary }
  | { kind: 'players'; overview: ReportOverview; fight: ReportFight; players: FightPlayer[]; sim: SimSummary }
  | { kind: 'result'; overview: ReportOverview; fight: ReportFight; player: FightPlayer; sim: SimSummary; cmp: SimComparison };

async function SimCheckContent({ sp }: { sp: SearchParams }) {
  const rawReport = sp.report ?? '';
  const rawSim = sp.sim ?? '';
  const ref = rawReport ? parseReportInput(rawReport) : null;
  const simId = rawSim ? parseRaidbotsInput(rawSim) : null;

  if (!rawReport && !rawSim) return <Landing error={null} />;
  if (!ref) return <Landing error="That does not look like a Warcraft Logs report link or code." initial={sp} />;
  if (!simId) return <Landing error="That does not look like a Raidbots report link (raidbots.com/simbot/report/…)." initial={sp} />;

  // Clean params, so the address bar is shareable: a pasted URL's #fight=…&source=… wins.
  if (rawReport !== ref.code || rawSim !== simId) {
    redirect(href({ report: ref.code, sim: simId, fight: ref.fightId != null ? String(ref.fightId) : sp.fight, player: ref.sourceId != null ? String(ref.sourceId) : sp.player }));
  }

  let state: PageState;
  let autoPick: string | null = null;
  try {
    const token = await getWclToken();
    const [overview, sim] = await Promise.all([getReportOverview(token, ref.code), getSimSummary(simId)]);
    if (!overview) {
      state = { kind: 'landing', error: 'Could not open that report. It may be private, deleted, or still uploading.' };
    } else {
      const fight = sp.fight === 'last'
        ? overview.fights[overview.fights.length - 1]
        : sp.fight ? overview.fights.find(f => f.id === parseInt(sp.fight!)) : undefined;
      if (!fight) {
        state = { kind: 'fights', overview, sim };
      } else {
        const players = await getFightPlayers(token, overview.code, fight.id);
        const player = sp.player ? players.find(p => p.id === parseInt(sp.player!)) : undefined;
        if (!player) {
          // The sim names the character: when exactly one player in the pull has that
          // name, go straight to them.
          const named = players.filter(p => normName(p.name) === normName(sim.playerName));
          if (named.length === 1 && !sp.player) autoPick = String(named[0].id);
          state = { kind: 'players', overview, fight, players, sim };
        } else {
          const log = await getSimCheckLog(token, overview.code, fight, player);
          state = { kind: 'result', overview, fight, player, sim, cmp: compareWithSim(sim, log) };
        }
      }
    }
  } catch (err: unknown) {
    const e = err as { isRateLimit?: boolean; message?: string };
    state = {
      kind: 'landing',
      error: err instanceof SimFetchError ? err.message
        : e?.isRateLimit ? 'Warcraft Logs is rate-limiting us right now. Give it a few minutes and try again.'
        : `Something went wrong: ${e?.message ?? 'unknown error'}`,
    };
  }
  // redirect() throws, so it stays out of the try above.
  if (autoPick) redirect(href({ report: ref.code, sim: simId, fight: sp.fight, player: autoPick }));

  if (state.kind === 'landing') return <Landing error={state.error} initial={sp} />;
  const simParam = simId;
  return (
    <>
      <Crumbs state={state} sim={simParam} />
      {state.kind === 'fights' && <FightList overview={state.overview} sim={state.sim} />}
      {state.kind === 'players' && <PlayerList overview={state.overview} fight={state.fight} players={state.players} sim={state.sim} />}
      {state.kind === 'result' && <Result {...state} />}
    </>
  );
}

// ─── Frame ────────────────────────────────────────────────────────────────────

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#0a0a0a] text-zinc-100 font-sans antialiased">
      <header className="border-b border-zinc-800/70 bg-black/70 backdrop-blur-md sticky top-0 z-50">
        <div className="px-4 md:px-5 h-12 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Link href="/" className="font-black text-amber-400 tracking-widest uppercase text-xs hover:text-amber-300 transition-colors whitespace-nowrap">HotsBB Talents</Link>
            <span className="hidden sm:inline text-zinc-700">/</span>
            <Link href="/sim-check" className="hidden sm:inline text-xs font-black text-zinc-300 uppercase tracking-widest hover:text-zinc-100 transition-colors">Sim Check</Link>
            <span className="hidden sm:inline px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/30 text-[10px] font-bold uppercase tracking-wider text-sky-300">preview</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0"><SiteNavLinks active="analyze" /></div>
        </div>
      </header>
      <SiteShell>
        <div className="max-w-3xl mx-auto px-4 md:px-6 py-6 md:py-8">{children}</div>
        <SiteFooter />
      </SiteShell>
    </div>
  );
}

function Crumbs({ state, sim }: { state: Exclude<PageState, { kind: 'landing' }>; sim: string }) {
  const items: Array<{ label: string; href?: string }> = [{ label: state.overview.title, href: href({ report: state.overview.code, sim }) }];
  if (state.kind !== 'fights') items.push({ label: `${state.fight.name} (${state.fight.kill ? 'kill' : `${Math.round(state.fight.fightPercentage)}%`})`, href: href({ report: state.overview.code, sim, fight: String(state.fight.id) }) });
  if (state.kind === 'result') items.push({ label: state.player.name });
  return (
    <nav className="flex flex-wrap items-center gap-1.5 text-xs text-zinc-500 mb-5">
      <Link href="/sim-check" className="hover:text-zinc-300 transition-colors">Sim Check</Link>
      {items.map((c, i) => (
        <React.Fragment key={i}>
          <span className="text-zinc-700">/</span>
          {c.href && i < items.length - 1
            ? <Link href={c.href} className="hover:text-zinc-300 transition-colors truncate max-w-[14rem]">{c.label}</Link>
            : <span className="text-zinc-300 truncate max-w-[14rem]">{c.label}</span>}
        </React.Fragment>
      ))}
    </nav>
  );
}

// ─── Step 1: the two links ────────────────────────────────────────────────────

function Landing({ error, initial }: { error: string | null; initial?: SearchParams }) {
  const input = 'w-full min-w-0 rounded-lg bg-zinc-900 border border-zinc-800 focus:border-sky-500/60 focus:outline-none px-4 py-3 text-sm font-mono text-zinc-100 placeholder:text-zinc-600';
  return (
    <div className="space-y-10">
      <section className="space-y-4 pt-4">
        <p className="text-xs font-bold uppercase tracking-widest text-sky-400">Sim Check</p>
        <h1 className="text-3xl md:text-4xl font-black tracking-tight leading-tight">How close did you play to your sim?</h1>
        <p className="text-zinc-400 leading-relaxed max-w-xl">
          Paste a Warcraft Logs report and a Raidbots sim of the same character. We line up every button you pressed against
          how many times the sim pressed it in the same time, and where your damage came from against where the sim&apos;s did.
        </p>
      </section>

      <form action="/sim-check" method="get" className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="report" className="block text-xs font-bold uppercase tracking-widest text-zinc-500">Warcraft Logs report link</label>
          <input id="report" name="report" type="text" required defaultValue={initial?.report ?? ''} placeholder="https://www.warcraftlogs.com/reports/AbC123…#fight=12&source=5" autoComplete="off" spellCheck={false} className={input} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="sim" className="block text-xs font-bold uppercase tracking-widest text-zinc-500">Raidbots sim link</label>
          <input id="sim" name="sim" type="text" required defaultValue={initial?.sim ?? ''} placeholder="https://www.raidbots.com/simbot/report/…" autoComplete="off" spellCheck={false} className={input} />
        </div>
        <button type="submit" className="rounded-lg bg-sky-500 hover:bg-sky-400 text-black font-black text-sm px-5 py-3 transition-colors">Compare with my sim</button>
        {error && <p className="text-sm text-red-400">{error}</p>}
        <p className="text-xs text-zinc-600">
          A Quick Sim is enough. For the closest count of long cooldowns, set the sim&apos;s fight length to your pull&apos;s.
          A log link with <span className="font-mono text-zinc-500">#fight=…&amp;source=…</span> on the end skips straight to that player.
        </p>
      </form>

      <section className="grid sm:grid-cols-3 gap-4">
        {[
          ['Cast for cast', 'Each button you pressed against what the sim pressed in the same time alive. Under, over or on target, with a press of slack for cooldowns.'],
          ['Where the damage came from', "Each ability's share of your damage against its share in the sim. A gap shows the button that is costing you."],
          ['Read it fairly', 'A sim never moves, never loses its target and never waits for a mechanic. Close to the sim on a real boss is a strong pull.'],
        ].map(([title, text]) => (
          <div key={title} className="rounded-xl border border-zinc-800/70 bg-zinc-900/40 p-4 space-y-1.5">
            <p className="font-bold text-zinc-100 text-sm">{title}</p>
            <p className="text-xs text-zinc-400 leading-relaxed">{text}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

// ─── Step 2 and 3: pull, then player ──────────────────────────────────────────

function SimBadge({ sim }: { sim: SimSummary }) {
  return (
    <a href={raidbotsReportUrl(sim.id)} target="_blank" rel="noopener noreferrer" className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5 rounded-lg border border-sky-500/30 bg-sky-500/5 px-3 py-2 text-xs text-sky-200 hover:bg-sky-500/10 transition-colors">
      <span className="font-bold">Sim: {sim.playerName || 'character'}</span>
      <span className="text-sky-300/70">{sim.specialization}</span>
      <span className="font-mono">{fmtNum(sim.dps)} DPS</span>
      <span className="text-sky-300/70">{sim.fightStyle} · {fmtClock(sim.fightLengthSec)}</span>
    </a>
  );
}

function FightList({ overview, sim }: { overview: ReportOverview; sim: SimSummary }) {
  if (overview.fights.length === 0) return <p className="text-zinc-400">No raid boss pulls in this report.</p>;
  const groups = new Map<string, ReportFight[]>();
  for (const f of overview.fights) {
    const key = `${f.encounterID}-${f.difficulty}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(f);
  }
  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <h1 className="text-2xl font-black tracking-tight">{overview.title}</h1>
        <SimBadge sim={sim} />
        <p className="text-sm text-zinc-500">Pick the pull to compare. Kills on single-target bosses compare most cleanly.</p>
      </div>
      {[...groups.values()].map(fights => (
        <section key={`${fights[0].encounterID}-${fights[0].difficulty}`} className="space-y-2">
          <div className="flex items-center gap-3">
            <Image src={BOSS_ICON(fights[0].encounterID)} alt="" width={32} height={32} unoptimized className="w-8 h-8 rounded-lg object-cover" />
            <div>
              <h2 className="font-bold text-zinc-100 leading-tight">{fights[0].name}</h2>
              <p className="text-xs text-zinc-500">{DIFFICULTY_LABELS[fights[0].difficulty] ?? ''} · {fights.length} {fights.length === 1 ? 'pull' : 'pulls'}</p>
            </div>
          </div>
          <ul className="grid sm:grid-cols-2 gap-1.5">
            {fights.map((f, i) => (
              <li key={f.id}>
                <Link href={href({ report: overview.code, sim: sim.id, fight: String(f.id) })} className="flex items-center justify-between gap-3 rounded-lg border border-zinc-800/70 bg-zinc-900/40 hover:bg-zinc-900 hover:border-zinc-700 px-3 py-2 transition-colors">
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="text-xs font-mono text-zinc-500 w-6 shrink-0">#{i + 1}</span>
                    <span className={`text-[10px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded ${f.kill ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-zinc-800 text-zinc-400 border border-zinc-700'}`}>{f.kill ? 'Kill' : 'Wipe'}</span>
                    {!f.kill && <span className="text-sm text-zinc-300">{Math.round(f.fightPercentage)}% left</span>}
                  </span>
                  <span className="flex items-center gap-3 shrink-0"><LinkPending label="opening" /><span className="text-xs font-mono text-zinc-500">{fmtClock(f.durationMs / 1000)}</span></span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

function PlayerList({ overview, fight, players, sim }: { overview: ReportOverview; fight: ReportFight; players: FightPlayer[]; sim: SimSummary }) {
  // Same class and spec as the sim first: that is almost always who is asking.
  const sameSpec = (p: FightPlayer) => normName(p.className) === normName(sim.className) && normName(p.spec) === normName(sim.spec);
  const sorted = players.slice().sort((a, b) => Number(sameSpec(b)) - Number(sameSpec(a)) || a.name.localeCompare(b.name));
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <Image src={BOSS_ICON(fight.encounterID)} alt="" width={40} height={40} unoptimized className="w-10 h-10 rounded-lg object-cover" />
          <div>
            <h1 className="text-2xl font-black tracking-tight leading-tight">{fight.name}</h1>
            <p className="text-sm text-zinc-500">{DIFFICULTY_LABELS[fight.difficulty] ?? ''} · {fight.kill ? 'Kill' : `Wipe at ${Math.round(fight.fightPercentage)}%`} · {fmtClock(fight.durationMs / 1000)} · who is the sim of?</p>
          </div>
        </div>
        <SimBadge sim={sim} />
      </div>
      <ul className="grid sm:grid-cols-2 gap-1.5">
        {sorted.map(p => (
          <li key={p.id}>
            <Link href={href({ report: overview.code, sim: sim.id, fight: String(fight.id), player: String(p.id) })} className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 transition-colors ${sameSpec(p) ? 'border-sky-500/30 bg-sky-500/5 hover:bg-sky-500/10' : 'border-zinc-800/70 bg-zinc-900/40 hover:bg-zinc-900 hover:border-zinc-700'}`}>
              <span className="min-w-0">
                <span className={`block font-bold text-sm truncate ${classColor(p.className)}`}>{p.name}</span>
                <span className="block text-xs text-zinc-500 truncate">{p.spec} {p.className}</span>
              </span>
              <LinkPending label="comparing" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ─── Step 4: the comparison ───────────────────────────────────────────────────

function fmtNum(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(n >= 1e7 ? 1 : 2)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(n >= 1e5 ? 0 : 1)}K`;
  return String(Math.round(n));
}

const pctTone = (pct: number, good: number, ok: number) => (pct >= good ? 'text-emerald-300' : pct >= ok ? 'text-amber-300' : 'text-red-300');

function Tile({ label, value, tone, sub }: { label: string; value: string; tone: string; sub: string }) {
  return (
    <div className="rounded-xl border border-zinc-800/70 bg-zinc-900/40 p-3 space-y-1">
      <p className="text-[10px] font-bold uppercase tracking-widest text-zinc-500">{label}</p>
      <p className={`text-2xl font-black tabular-nums ${tone}`}>{value}</p>
      <p className="text-[11px] text-zinc-500 leading-snug">{sub}</p>
    </div>
  );
}

function Icon({ icon }: { icon: string }) {
  return icon
    ? <Image src={ABILITY_ICON(icon)} alt="" width={20} height={20} unoptimized className="w-5 h-5 rounded shrink-0" />
    : <span className="w-5 h-5 rounded bg-zinc-800 shrink-0" />;
}

const STATUS: Record<CastRow['status'], { label: string; cls: string }> = {
  match: { label: 'on target', cls: 'text-emerald-300' },
  under: { label: 'under', cls: 'text-amber-300' },
  over: { label: 'over', cls: 'text-sky-300' },
  missing: { label: 'never pressed', cls: 'text-red-300' },
  extra: { label: 'not in sim', cls: 'text-zinc-500' },
};

function Result({ fight, player, sim, cmp }: { overview: ReportOverview; fight: ReportFight; player: FightPlayer; sim: SimSummary; cmp: SimComparison }) {
  const off = cmp.casts.filter(r => r.status !== 'match');
  const headline = cmp.casts.length === 0
    ? 'None of your casts lined up with the sim’s actions: check it is a sim of this character and spec.'
    : off.length === 0
      ? `Every button the sim uses, you pressed about as often as it did.`
      : `${cmp.casts.length - off.length} of ${cmp.casts.length} buttons on target; the biggest gap is ${describeGap(biggestGap(off))}.`;
  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <div className="flex items-center gap-3">
          <Image src={BOSS_ICON(fight.encounterID)} alt="" width={40} height={40} unoptimized className="w-10 h-10 rounded-lg object-cover" />
          <div className="min-w-0">
            <h1 className={`text-2xl font-black tracking-tight leading-tight ${classColor(player.className)}`}>{player.name}</h1>
            <p className="text-sm text-zinc-500">{player.spec} {player.className} · {fight.name} {DIFFICULTY_LABELS[fight.difficulty] ?? ''} · {fight.kill ? 'kill' : `wipe at ${Math.round(fight.fightPercentage)}%`} · {fmtClock(fight.durationMs / 1000)}</p>
          </div>
        </div>
        <SimBadge sim={sim} />
        <p className="text-zinc-300 leading-relaxed">{headline}</p>
      </section>

      <section className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Tile label="DPS vs sim" value={`${Math.round(cmp.dpsPct)}%`} tone={pctTone(cmp.dpsPct, 90, 75)} sub={`${fmtNum(cmp.logDps)} of ${fmtNum(cmp.simDps)}`} />
        <Tile label="Cast match" value={`${cmp.castMatchPct}%`} tone={pctTone(cmp.castMatchPct, 85, 70)} sub="presses that line up with the sim's" />
        <Tile label="Damage match" value={`${cmp.damageMatchPct}%`} tone={pctTone(cmp.damageMatchPct, 85, 70)} sub="overlap of the two breakdowns" />
        <Tile label="Active time" value={`${Math.round(cmp.activePct)}%`} tone={pctTone(cmp.activePct, 95, 88)} sub="the sim is always casting" />
      </section>

      {cmp.notes.length > 0 && (
        <ul className="space-y-1.5 text-xs text-zinc-400 leading-relaxed">
          {cmp.notes.map((n, i) => <li key={i} className="flex gap-2"><span className="text-zinc-600">•</span><span>{n}</span></li>)}
        </ul>
      )}

      <CastTable rows={cmp.casts} extras={cmp.extras} />
      <DamageTable rows={cmp.damage} />
      {cmp.buffs.length > 0 && <BuffTable rows={cmp.buffs} />}

      <p className="text-xs text-zinc-600 leading-relaxed">
        The sim&apos;s numbers are its average over {sim.iterations ? `${sim.iterations.toLocaleString()} ` : ''}simulated fights, scaled to your time alive in this pull (×{cmp.scale.toFixed(2)}).
        Abilities are matched by spell id, then by name. Sim from <a href={raidbotsReportUrl(sim.id)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-zinc-400">Raidbots</a>{sim.simcVersion ? ` (SimulationCraft ${sim.simcVersion})` : ''}; log from Warcraft Logs.
      </p>
    </div>
  );
}

function biggestGap(rows: CastRow[]): CastRow {
  return rows.slice().sort((a, b) => Math.abs(b.actual - b.expected) - Math.abs(a.actual - a.expected))[0];
}

function describeGap(r: CastRow): string {
  if (r.status === 'missing') return `${r.name}, which the sim pressed about ${Math.round(r.expected)} times and you never did`;
  const d = Math.round(Math.abs(r.actual - r.expected));
  return `${r.name}: ${r.actual} presses against the sim's ${Math.round(r.expected)} (${d} ${r.actual < r.expected ? 'fewer' : 'more'})`;
}

function SectionTitle({ title, sub }: { title: string; sub: string }) {
  return (
    <div className="space-y-0.5 mb-3">
      <h2 className="text-lg font-black tracking-tight">{title}</h2>
      <p className="text-xs text-zinc-500">{sub}</p>
    </div>
  );
}

function CastTable({ rows, extras }: { rows: CastRow[]; extras: CastRow[] }) {
  return (
    <section>
      <SectionTitle title="Casts" sub="Your presses against the sim's in the same time alive. Within one press (or a tenth of a busy button) counts as on target." />
      <div className="rounded-xl border border-zinc-800/70 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-zinc-900/70 text-[10px] uppercase tracking-widest text-zinc-500">
            <tr><th className="text-left font-bold px-3 py-2">Ability</th><th className="text-right font-bold px-2 py-2">You</th><th className="text-right font-bold px-2 py-2">Sim</th><th className="text-right font-bold px-3 py-2 hidden sm:table-cell">Result</th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {rows.map(r => {
              const diff = r.actual - r.expected;
              return (
                <tr key={r.name} className="bg-zinc-950/40">
                  <td className="px-3 py-2"><span className="flex items-center gap-2 min-w-0"><Icon icon={r.icon} /><span className="truncate text-zinc-200">{r.name}</span></span></td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-zinc-100">{r.actual}</td>
                  <td className="px-2 py-2 text-right font-mono tabular-nums text-zinc-400">
                    {r.expected.toFixed(r.expected < 10 ? 1 : 0)}
                    <span className={`sm:hidden block text-[10px] ${STATUS[r.status].cls}`}>{r.status === 'match' ? '✓' : `${diff > 0 ? '+' : ''}${diff.toFixed(Math.abs(diff) < 10 ? 1 : 0)}`}</span>
                  </td>
                  <td className={`px-3 py-2 text-right text-xs hidden sm:table-cell ${STATUS[r.status].cls}`}>
                    {STATUS[r.status].label}{r.status === 'under' || r.status === 'over' ? ` (${diff > 0 ? '+' : ''}${diff.toFixed(Math.abs(diff) < 10 ? 1 : 0)})` : ''}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {extras.length > 0 && (
        <details className="mt-3 text-xs text-zinc-500">
          <summary className="cursor-pointer hover:text-zinc-300">Pressed, but the sim never does ({extras.length}): defensives, utility, potions</summary>
          <ul className="mt-2 grid sm:grid-cols-2 gap-1">
            {extras.map(r => <li key={r.name} className="flex items-center gap-2"><Icon icon={r.icon} /><span className="truncate text-zinc-400">{r.name}</span><span className="ml-auto font-mono tabular-nums">{r.actual}</span></li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

function ShareBar({ you, sim, max }: { you: number; sim: number; max: number }) {
  const w = (x: number) => `${Math.max(0, Math.min(100, (100 * x) / Math.max(1, max)))}%`;
  return (
    <div className="space-y-0.5 w-full">
      <div className="h-1.5 rounded-full bg-zinc-800/60"><div className="h-1.5 rounded-full bg-amber-400" style={{ width: w(you) }} /></div>
      <div className="h-1.5 rounded-full bg-zinc-800/60"><div className="h-1.5 rounded-full bg-sky-400" style={{ width: w(sim) }} /></div>
    </div>
  );
}

function DamageTable({ rows }: { rows: DamageRow[] }) {
  const shown = rows.filter(r => Math.max(r.simShare, r.logShare) >= 1);
  const rest = rows.filter(r => Math.max(r.simShare, r.logShare) < 1);
  const max = Math.max(1, ...shown.map(r => Math.max(r.simShare, r.logShare)));
  return (
    <section>
      <SectionTitle title="Damage breakdown" sub="Each ability's share of your damage (amber) against its share of the sim's (blue)." />
      <div className="rounded-xl border border-zinc-800/70 overflow-hidden divide-y divide-zinc-800/60">
        {shown.map(r => {
          const gap = r.logShare - r.simShare;
          return (
            <div key={`${r.pet ?? ''}|${r.name}`} className="bg-zinc-950/40 px-3 py-2 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 items-center">
              <span className="flex items-center gap-2 min-w-0"><Icon icon={r.icon} /><span className="truncate text-sm text-zinc-200">{r.pet ? `${r.pet}: ` : ''}{r.name}</span></span>
              <span className="text-right font-mono text-xs tabular-nums whitespace-nowrap">
                <span className="text-amber-300">{r.logShare.toFixed(1)}%</span>
                <span className="text-zinc-600"> / </span>
                <span className="text-sky-300">{r.simShare.toFixed(1)}%</span>
                {Math.abs(gap) >= 2 && <span className={`ml-1.5 ${gap < 0 ? 'text-red-300' : 'text-zinc-400'}`}>{gap > 0 ? '+' : ''}{gap.toFixed(1)}</span>}
              </span>
              <div className="col-span-2"><ShareBar you={r.logShare} sim={r.simShare} max={max} /></div>
            </div>
          );
        })}
        {rest.length > 0 && (
          <div className="bg-zinc-950/40 px-3 py-2 text-xs text-zinc-500 flex justify-between">
            <span>{rest.length} smaller sources</span>
            <span className="font-mono"><span className="text-amber-300/80">{rest.reduce((s, r) => s + r.logShare, 0).toFixed(1)}%</span> / <span className="text-sky-300/80">{rest.reduce((s, r) => s + r.simShare, 0).toFixed(1)}%</span></span>
          </div>
        )}
      </div>
    </section>
  );
}

function BuffTable({ rows }: { rows: BuffRow[] }) {
  return (
    <section>
      <SectionTitle title="Buff uptime" sub="Buffs you and the sim both had, biggest difference first. Your uptime is over the whole pull." />
      <div className="rounded-xl border border-zinc-800/70 overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-zinc-900/70 text-[10px] uppercase tracking-widest text-zinc-500">
            <tr><th className="text-left font-bold px-3 py-2">Buff</th><th className="text-right font-bold px-2 py-2">You</th><th className="text-right font-bold px-3 py-2">Sim</th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/60">
            {rows.map(r => (
              <tr key={r.name} className="bg-zinc-950/40">
                <td className="px-3 py-2"><span className="flex items-center gap-2 min-w-0"><Icon icon={r.icon} /><span className="truncate text-zinc-200">{r.name}</span></span></td>
                <td className={`px-2 py-2 text-right font-mono tabular-nums ${r.logUptime < r.simUptime - 10 ? 'text-amber-300' : 'text-zinc-100'}`}>{Math.round(r.logUptime)}%</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-400">{Math.round(r.simUptime)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
