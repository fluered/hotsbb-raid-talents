// Protection Warrior: everything that is particular to this addon. The code comes from ../base.
// Damage rotation only: Shield Block, Ignore Pain and Shield Wall are left to the player.
// Rage is hidden in combat, so it is only bracketed by which spells are affordable.
//
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationProtWarrior",
  prefix: "HotsBBProtWar",
  slash: "hbp",
  label: "Protection Warrior",
  short: "Prot Warrior",
  build: "2026-12-28 #43",
  icon: "Interface\\Icons\\Ability_Warrior_DefensiveStance",
  power: {
    name: "rage",
    Name: "Rage",
    type: 1
  },
  rangeExtra: [
    6572,
    20243
  ],
  rangeExtraNames: "Revenge, Devastate (never turn into anything)",
  rangeName: "Shield Slam",
  overrideExample: "Thunder Clap into Thunder Blast"
};

const SPEC = {
  specID: 73,
  label: 'Protection Warrior',
  powerName: 'rage',
  apl: path.join(__dirname, '..', 'warrior_protection.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/warrior_protection.simc',
  spells: {
    shield_slam: [23922],
    thunder_clap: [6343],
    // What Thunder Clap's button turns into with a Thunder Blast charge (Mountain Thane).
    thunder_blast: [435222],
    revenge: [6572],
    execute: [163201, 281000],
    devastate: [20243],
    demoralizing_shout: [1160],
    avatar: [107574],
    ravager: [228920],
    shield_charge: [385952],
    champions_spear: [376079],
    // Usable only while Champion's Spear is out.
    champions_leap: [1271985],
    demolish: [436358],
    wrecking_throw: [384110],
    shattering_throw: [64382],
  },
  talents: {
    booming_voice: 202743, heavy_repercussions: 203177, practiced_strikes: 429647, snap_induction: 456270,
    demolish: 436358, lightning_strikes: 434969, heavy_handed: 1235088, javelineer: 1271948, massacre: 281001,
    violent_outburst: 386477,
  },
  heroTrees: { colossus: 436358, mountain_thane: 434969 },
  // Cooldowns the rules compare against a number: timed from my own cast, since the game
  // hides the time left. Resets and talent cuts make these an upper bound.
  cooldownModel: { shield_slam: { model: 'hasted', base: 9 },
    // Seen in game: Thunder Clap comes back in half the time while Avatar is up.
    thunder_clap: { model: 'hasted', base: 6, halfDuring: 'avatar' }, thunder_blast: { model: 'hasted', base: 6, halfDuring: 'avatar' } },
  rechargeCuts: [],
  // Buffs that follow from my own casts.
  buffs: {
    avatar: { gain: ['avatar'], duration: 20 },
    ravager: { gain: ['ravager'], duration: 10 },
    champions_spear: { gain: ['champions_spear'], duration: 4 },
    // Thunder Clap readies it, the next Shield Slam uses it.
    phalanx: { gain: ['thunder_clap', 'thunder_blast'], lose: ['shield_slam'], duration: 20, talent: 1269311 },
    // Thunder Clap puts Rend on what it hits.
    rend_dot: { gain: ['thunder_clap', 'thunder_blast'], duration: 15, onTarget: true },
  },
  // Procs read from the client: the button glowing, or having turned into another spell.
  glows: {
    revenge: { spells: [6572], max: 1 },
    sudden_death: { spells: [163201, 281000], max: 2 },
    thunder_blast: { spells: [435222], max: 2, override: { bases: [6343], to: 435222 } },
  },
  // Colossal Might: Shield Slam gives 1 (2 on a crit with Precise Might), Revenge and
  // Thunder Clap give 1 when they hit enough targets, Demolish spends them all.
  counters: {
    colossal_might: {
      max: 10, duration: 24,
      gain: [
        { cast: 'shield_slam', min: 1, max: 2, talent: 429634 },
        { cast: 'revenge', min: 0, max: 1, talent: 429634 },
        { cast: 'execute', min: 0, max: 2, talent: 429634 },
      ],
      spend: [{ cast: 'demolish', n: 99 }],
    },
  },
  learned: {
    thunder_clap: 6343, thunder_blast: 435607, revenge: 6572, demoralizing_shout: 1160, avatar: 107574, ravager: 228920,
    shield_charge: 385952, champions_spear: 376079, champions_leap: 376079, demolish: 436358,
    wrecking_throw: 384110, shattering_throw: 64382,
  },
  needs: { thunder_blast: { glow: 'thunder_blast' }, champions_leap: { buff: 'champions_spear' } },
  hiddenBy: { thunder_clap: 'thunder_blast' },
  passiveWith: {},
  aliases: {},
  noWait: [],
  altSpell: {},
  durations: {},
  // Cooldowns worth saving for the next pull: passed over twice, the icon moves on and
  // shows them small beside it.
  // The two small icons beside the main one: what is likely to follow it.
  forecast: true,
  forecastHasted: ['shield_slam', 'thunder_clap', 'thunder_blast'], // cooldowns that haste shortens
  holdable: ['avatar', 'ravager', 'champions_spear', 'shield_charge', 'demoralizing_shout'],
  rangeSpell: 23922, // Shield Slam: an enemy in its range is in melee
  // Rage is hidden in combat; these bracket it. Costs are read out of combat.
  powerAnchors: [
    { spell: 6572, cost: 20, freeGlow: 'revenge' }, // Revenge
    { spell: 2565, cost: 30 },                      // Shield Block
    { spell: 190456, cost: 35 },                    // Ignore Pain
  ],
  assume: {},
  // Execute phase: target health is hidden, but Execute being usable is not. With Sudden
  // Death up it is usable at any health, so then it says nothing.
  resolve(id, p, ctx) {
    if (id === 'variable.execute_phase') { return ['latched', 'execute', 'sudden_death']; }
    if (id === 'buff.seeing_red.stack') return ctx.unk();
  },
  skipLists: ['precombat', 'variables'],
  // Shield Block, Ignore Pain and Shield Wall are the player's call, never on the icon.
  ignoredActions: ['auto_attack', 'potion', 'snapshot_stats', 'use_items', 'use_item', 'charge', 'battle_stance',
    'fireblood', 'blood_fury', 'berserking', 'ancestral_call', 'arcane_torrent', 'lights_judgment', 'bag_of_tricks',
    'shield_wall', 'ignore_pain', 'shield_block'],
};

module.exports = { addon: ADDON, spec: SPEC };
