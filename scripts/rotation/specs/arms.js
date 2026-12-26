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
  build: "2026-12-25 #14",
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
    sweeping_strikes: { gain: ['sweeping_strikes'], duration: 12 },
    bladestorm: { gain: ['bladestorm'], duration: 4 },
    // The debuff on the target; every source is a cast of mine.
    colossus_smash: { gain: ['colossus_smash'], duration: 10, onTarget: true },
    // Rend on the current target, from Rend or Cleave. A target swap is not seen.
    rend_dot: { gain: ['rend', 'cleave'], duration: 15, onTarget: true },
  },
  glows: {
    sudden_death: { spells: [163201, 281000], max: 2 },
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
  holdable: ['avatar', 'colossus_smash', 'bladestorm', 'ravager', 'champions_spear', 'sweeping_strikes'],
  rangeSpell: 12294, // Mortal Strike: an enemy in its range is in melee
  powerAnchors: [
    { spell: 1464, cost: 20 },  // Slam
    { spell: 12294, cost: 30 }, // Mortal Strike
  ],
  assume: {},
  resolve(id, p, ctx) {
    if (id === 'variable.execute_phase') return ['latched', 'execute', 'sudden_death'];
    // Slayer procs the addon has no way to follow.
    if (/^buff\.(executioner|imminent_demise|opportunist|collateral_damage)\./.test(id)) return ctx.unk();
  },
  skipLists: ['precombat', 'variables', 'trinkets'],
  ignoredActions: ['auto_attack', 'potion', 'snapshot_stats', 'use_items', 'use_item', 'charge', 'pummel',
    'battle_stance', 'invoke_external_buff',
    'fireblood', 'blood_fury', 'berserking', 'ancestral_call', 'arcane_torrent', 'lights_judgment', 'bag_of_tricks'],
};

module.exports = { addon: ADDON, spec: SPEC };
