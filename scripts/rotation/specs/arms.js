// Arms Warrior: everything that is particular to this addon. The code comes from ../base.
// Rage is hidden in combat, so it is only bracketed by which spells are affordable.
// Rend and Colossus Smash are followed from my own casts; a target swap is not seen.
//
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationArmsWarrior",
  prefix: "HotsBBArmsWar",
  slash: "hba",
  label: "Arms Warrior",
  short: "Arms Warrior",
  build: "2026-12-30 #50",
  icon: "Interface\\Icons\\Ability_Warrior_SavageBlow",
  power: {
    name: "rage",
    Name: "Rage",
    type: 1
  },
  rangeExtra: [
    7384,
    163201
  ],
  rangeExtraNames: "Overpower, Execute",
  rangeName: "Mortal Strike",
  overrideExample: "Slam into Heroic Strike"
};

const SPEC = {
  specID: 71,
  label: 'Arms Warrior',
  powerName: 'rage',
  apl: path.join(__dirname, '..', 'warrior_arms.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/warrior_arms.simc',
  spells: {
    mortal_strike: [12294],
    overpower: [7384],
    execute: [163201, 281000],
    colossus_smash: [167105, 262161],
    sweeping_strikes: [260708],
    cleave: [845],
    slam: [1464],
    // What Slam's button turns into on a Master of Warfare proc.
    heroic_strike: [1269383],
    whirlwind: [1680],
    rend: [772],
    avatar: [107574],
    ravager: [228920],
    bladestorm: [227847, 446035],
    champions_spear: [376079],
    demolish: [436358],
    wrecking_throw: [384110],
    storm_bolt: [107570],
  },
  talents: {
    avatar: 107574, demolish: 436358, slayers_dominance: 444767, dreadnaught: 262150, deep_wounds: 1261060,
    cleave: 845, tactical_edge: 1261051, rend: 772, fervor_of_battle: 202316, bloodletting: 383154,
    opportunist: 444774, massacre: 281001, collateral_damage: 334779, imminent_demise: 444769,
  },
  heroTrees: { colossus: 436358, slayer: 444767 },
  // Cooldowns the rules compare against a number: timed from my own cast, since the game
  // hides the time left. Resets and talent cuts make these an upper bound.
  cooldownModel: { colossus_smash: { model: 'cast', base: 45, min: 20 }, mortal_strike: { model: 'hasted', base: 6 } },
  rechargeCuts: [],
  // Bladestorm strikes with free Mortal Strikes the game reports as casts of mine (53 of 107
  // in one raid boss). They use up Executioner's Precision like a real one but are not
  // presses. `seconds` is Bladestorm's length without haste.
  autoCast: { mortal_strike: { after: 'bladestorm', seconds: 6, hasted: true } },
  buffs: {
    avatar: { gain: ['avatar'], duration: 20 },
    // 30s in the combat log (12s on paper), so it is up all the time when used on cooldown.
    sweeping_strikes: { gain: ['sweeping_strikes'], duration: 30 },
    bladestorm: { gain: ['bladestorm'], duration: 4 },
    // The debuff on the target; every source is a cast of mine.
    colossus_smash: { gain: ['colossus_smash'], duration: 10, onTarget: true },
    // Rend on the current target, from Rend or Cleave. A target swap is not seen.
    // Blizzard asking for Rend is taken as "it is not on this target".
    // 15s, and an early refresh keeps up to 4.5s of the old one (measured in the combat log:
    // left alone after an early refresh it lasts 19-20s).
    rend_dot: { gain: ['rend', 'cleave'], duration: 15, carry: 4.5, onTarget: true, goneWhenSuggested: 'rend' },
  },
  glows: {
    // One stack and two look the same. In six +10 to +12 dungeons it was at two 13% of the
    // time within 3s of being certainly one, 39% at 3-6s and 75% after 6s.
    sudden_death: { spells: [163201, 281000], max: 2, second: 6, spender: 'execute' },
    heroic_strike: { spells: [1269383], max: 1, override: { bases: [1464], to: 1269383 } },
  },
  counters: {
    // Mortal Strike gives 1 (2 on a crit with Precise Might), Cleave 1 when it hits enough
    // targets; Demolish spends them all.
    colossal_might: {
      max: 10, duration: 24,
      gain: [
        { cast: 'mortal_strike', min: 1, max: 2, talent: 429634 },
        { cast: 'cleave', min: 0, max: 1, talent: 429634 },
      ],
      spend: [{ cast: 'demolish', n: 99 }],
    },
    // Collateral Damage: a strike adds a stack only when Sweeping Strikes carries it to a second
    // target, so with Sweeping Strikes up on a lone target nothing is gained. Cleave spends them
    // all, then gets one back from its own Sweeping Strikes hit. A 2026-12-29 Ruby Life Pools +16
    // log: counting only at 2+ enemies by the addon's own count matched the real buff at 80% of
    // presses (95% within one); counting at any count matched 67%. Bladestorm's own Mortal
    // Strikes (Unhinged) added none in 189 casts, so only presses count.
    collateral_damage: {
      max: 3, duration: 12,
      gain: [
        { cast: 'cleave', min: 1, max: 1, talent: 334779, whileBuff: 'sweeping_strikes', minEnemies: 2 },
        ...['mortal_strike', 'execute', 'overpower', 'heroic_strike', 'slam'].map(cast => ({ cast, min: 1, max: 1, talent: 334779, whileBuff: 'sweeping_strikes', minEnemies: 2, pressOnly: true })),
      ],
      spend: [{ cast: 'cleave', n: 99 }],
    },
    // Execute builds it (2 at most), Mortal Strike uses it.
    executioners_precision: {
      max: 2, duration: 30,
      gain: [{ cast: 'execute', min: 1, max: 1, talent: 386634 }],
      spend: [{ cast: 'mortal_strike', n: 99 }],
    },
  },
  learned: {
    mortal_strike: 12294, overpower: 7384, colossus_smash: 167105, cleave: 845, rend: 772, avatar: 107574,
    ravager: 228920, bladestorm: 227847, champions_spear: 376079, demolish: 436358, wrecking_throw: 384110,
    storm_bolt: 107570,
  },
  needs: { heroic_strike: { glow: 'heroic_strike' } },
  hiddenBy: { slam: 'heroic_strike' },
  passiveWith: {},
  aliases: {},
  noWait: [],
  altSpell: {},
  durations: {},
  // Cooldowns worth saving for the next pull: passed over twice, the icon moves on and
  // shows them small beside it.
  // The two small icons below the main one: what is likely to follow it.
  forecast: true,
  forecastHasted: ['cleave', 'mortal_strike', 'overpower'], // cooldowns that haste shortens
  forecastOnly: { bladestorm: ['storm_bolt'] }, // all that can be pressed while it spins
  // Not Sweeping Strikes: a 30s cleave that belongs up whenever two or more are in reach. It was
  // saveable, and two quick presses past it (The Coiled Altar, 2026-12-29) parked it for 25s on two
  // bosses.
  holdable: ['avatar', 'colossus_smash', 'bladestorm', 'ravager', 'champions_spear'],
  // Bladestorm (Ravager, Demolish) belongs inside Colossus Smash: while that is saved they wait too.
  // On one or two targets only, as in the sim: on three or more it uses them whenever ready.
  savedWithMax: 2,
  // The game draws the two stack counts the addon cannot read.
  readouts: [
    // Both only at two stacks: at one the main icon already says when, and a marker beside
    // it pulled presses away from Cleave on packs. Overpower at two Opportunist only outranks
    // the main icon on one or two targets, so on a pack that marker is put away.
    { name: 'sudden_death', aura: 52437, icon: 163201 },
    { name: 'opportunist', aura: 456120, icon: 7384, maxEnemies: 2 },
  ],
  // On a pack the sim presses Bladestorm whenever it is ready, even with Colossus Smash a
  // few seconds away; the player would rather have the two together, so it waits up to 5s.
  // Colossus Smash comes back after about 30s here (45s less what rage spent takes off),
  // and up to 40s when little rage was spent (between pulls): it waits those out too.
  waitFor: { bladestorm: { leader: 'colossus_smash', within: 5, typical: 30, longest: 45, minEnemies: 3 } },
  savedWith: { bladestorm: ['colossus_smash'], ravager: ['colossus_smash'], demolish: ['colossus_smash'] },
  rangeSpell: 12294, // Mortal Strike: an enemy in its range is in melee
  powerAnchors: [
    { spell: 1464, cost: 20 },  // Slam
    { spell: 12294, cost: 30 }, // Mortal Strike
  ],
  // Rage is hidden. In the execute phase it was over 40 at 96% of the presses where Mortal
  // Strike was affordable (30 or more), so that is taken as over 40.
  assume: { 'rage>40': 1 },
  resolve(id, p, ctx) {
    if (id === 'variable.execute_phase') return ['latched', 'execute', 'sudden_death'];
    // Slayer procs the addon cannot see, answered from six dungeons of combat logs:
    // Executioner was up at 99% of the presses made with Sudden Death up.
    if (/^buff\.executioner\./.test(id)) return ['num', 1];
    // Opportunist was at two stacks at 14% of the presses with Overpower ready, and Blizzard
    // suggesting Overpower said little about it (28%): taken as never two.
    if (id === 'buff.opportunist.stack') return ['num', 1];
    if (/^buff\.(imminent_demise|opportunist)\./.test(id)) return ctx.unk();
  },
  skipLists: ['precombat', 'variables', 'trinkets'],
  ignoredActions: ['auto_attack', 'potion', 'snapshot_stats', 'use_items', 'use_item', 'charge', 'pummel',
    'battle_stance', 'invoke_external_buff',
    'fireblood', 'blood_fury', 'berserking', 'ancestral_call', 'arcane_torrent', 'lights_judgment', 'bag_of_tricks'],
};

module.exports = { addon: ADDON, spec: SPEC };
