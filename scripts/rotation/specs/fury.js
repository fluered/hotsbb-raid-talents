// Fury Warrior: everything that is particular to this addon. The code comes from ../base.
// Rage is hidden in combat, so it is only known as above or below what Rampage costs.
// Enrage is followed from Rampage; the Bloodthirst crits that also cause it cannot be seen.
//
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationFuryWarrior",
  prefix: "HotsBBFuryWar",
  slash: "hbfu",
  label: "Fury Warrior",
  short: "Fury Warrior",
  build: "2026-12-30 #52",
  icon: "Interface\\Icons\\Ability_Warrior_InnerRage",
  power: {
    name: "rage",
    Name: "Rage",
    type: 1
  },
  rangeExtra: [
    85288,
    184367
  ],
  rangeExtraNames: "Raging Blow, Rampage",
  rangeName: "Bloodthirst",
  overrideExample: "Bloodthirst into Bloodbath"
};

const SPEC = {
  specID: 72,
  label: 'Fury Warrior',
  powerName: 'rage',
  apl: path.join(__dirname, '..', 'warrior_fury.simc'),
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
  // Bladestorm strikes with Bloodthirst or Bloodbath about every 0.7s by itself; those are not
  // presses, start no cooldown and (seen in the combat log) leave the Whirlwind charges alone.
  autoCast: {
    bloodthirst: { after: 'bladestorm', seconds: 4.5, hasted: true, free: true },
    bloodbath: { after: 'bladestorm', seconds: 4.5, hasted: true, free: true },
  },
  buffs: {
    // 12s on paper, about 24s in the combat log (something lengthens it). With Reckless
    // Abandon the Bloodthirst button stays Bloodbath for exactly as long as it is up, so
    // that is what is believed; the timer is only for builds without the talent.
    recklessness: { gain: ['recklessness'], duration: 12, shownBy: { glow: 'bloodbath', talent: 396749, longest: 30 } },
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
    // Hack and Slash: a Rampage may reset Raging Blow, and the button (Crushing Blow in
    // Recklessness) lights up until the next one uses it. Seen in game 2026-12-28: the glows
    // came after Rampages and went out on the Raging Blow / Crushing Blow presses.
    hack_and_slash: { spells: [85288, 335097], max: 1 },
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
  // Cooldowns worth saving for the next pull: passed over twice, the icon moves on and
  // shows them small beside it.
  // The two small icons beside the main one: what is likely to follow it.
  forecast: true,
  forecastHasted: ['bloodthirst', 'bloodbath', 'thunder_clap', 'thunder_blast'], // cooldowns that haste shortens
  forecastOnly: { bladestorm: ['storm_bolt'] }, // all that can be pressed while it spins
  holdable: ['recklessness', 'avatar', 'bladestorm', 'odyns_fury'],
  rangeSpell: 23881, // Bloodthirst: an enemy in its range is in melee
  powerAnchors: [
    { spell: 184367, cost: 80 }, // Rampage
  ],
  // Rage is hidden: all the addon knows is that Rampage is affordable (80 or more). In
  // Recklessness rage comes in twice as fast, and in a +12 log two thirds of those moments
  // were at 100 or more, so affordable is taken to mean the Recklessness Rampage line applies.
  assume: { 'rage>=100': 1 },
  resolve(id, p, ctx) {
    if (id === 'buff.hack_and_slash.up') return ['and', ['talent', SPEC.talents.hack_and_slash], ['ge', ['glow', 'hack_and_slash'], ['num', 1]]];
    if (id === 'variable.execute_phase') return ['latched', 'execute', 'sudden_death'];
    if (id === 'buff.fury_mid2_4pc_crit.stack') return ctx.unk(); // a set bonus the addon cannot see
  },
  skipLists: ['precombat', 'variables', 'trinkets'],
  ignoredActions: ['auto_attack', 'potion', 'snapshot_stats', 'use_items', 'use_item', 'charge', 'heroic_leap', 'pummel',
    'berserker_stance', 'invoke_external_buff',
    'fireblood', 'blood_fury', 'berserking', 'ancestral_call', 'arcane_torrent', 'lights_judgment', 'bag_of_tricks'],
};

module.exports = { addon: ADDON, spec: SPEC };
