// Survival Hunter: everything that is particular to this addon. The code comes from ../base.
// Tip of the Spear is counted from my own casts: Kill Command gives it, the strikes use it.
// Focus is hidden in combat; the addon only knows which spells the game calls affordable.
//
// Spell IDs, cooldowns and durations come from simc's own data
// (engine/dbc/generated/{trait_data,sc_spell_data}.inc and class_modules/sc_hunter.cpp).
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationSurvivalHunter",
  prefix: "HotsBBSurvHunt",
  slash: "hbsv",
  label: "Survival Hunter",
  short: "Survival Hunter",
  build: "2026-12-28 #33",
  icon: "Interface\\Icons\\Ability_Hunter_Camouflage",
  power: { name: "focus", Name: "Focus", type: 2 },
  rangeExtra: [],
  rangeExtraNames: "none",
  rangeName: "Raptor Strike",
  overrideExample: "Raptor Strike into Raptor Swipe"
};

const SPEC = {
  specID: 255,
  label: 'Survival Hunter',
  powerName: 'focus',
  apl: path.join(__dirname, '..', 'hunter_survival.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/hunter_survival.simc',
  spells: {
    kill_command: [259489],
    // Raptor Swipe is what the button turns into on a proc; the other two are the ranged
    // forms under Aspect of the Eagle.
    raptor_strike: [186270, 1262293, 265189, 1262343],
    wildfire_bomb: [259495],
    takedown: [1250646],
    boomstick: [1261193],
    moonlight_chakram: [1264949],
  },
  talents: {
    howl_of_the_pack_leader: 471876,
    twin_fangs: 1272139,
    lethal_calibration: 1262409,
  },
  heroTrees: {},
  // Nothing shortens Takedown's cooldown (no cooldowns.takedown->adjust in sc_hunter.cpp),
  // so time since my own cast pins down what is left.
  cooldownModel: { takedown: { model: 'fixed', base: 90 } },
  rechargeCuts: [],
  buffs: {
    takedown: { gain: ['takedown'], duration: 8 },
    // Takedown hands out one Moonlight Chakram throw, good for 15 seconds
    // (buffs.moonlight_chakram in sc_hunter.cpp). The game calls the spell usable all the time.
    moonlight_chakram: { gain: ['takedown'], lose: ['moonlight_chakram'], duration: 15, talent: 1264902 },
    // Not a real buff: a pack leader beast readied by Takedown (Stampede!) and summoned by
    // the next Kill Command.
    howl_summon: { gain: ['takedown'], lose: ['kill_command'], duration: 30, talent: 472741 },
  },
  // A Raptor Strike can turn the next one into Raptor Swipe: the button changes.
  glows: {
    raptor_swipe: { spells: [1262293], max: 1, override: { bases: [186270], to: 1262293 } },
  },
  counters: {
    // 3 at most, 10 seconds. Kill Command gives 1 (2 with Primal Surge). Raptor Strike,
    // Wildfire Bomb, Boomstick, Moonlight Chakram and Takedown's hit each use one.
    // With Twin Fangs, Takedown first gives 3 and then uses one: counted as use one, gain 2.
    tip_of_the_spear: {
      max: 3, duration: 10,
      gain: [
        { cast: 'kill_command', min: 1, max: 1 },
        { cast: 'kill_command', min: 1, max: 1, talent: 1272154 },
        { cast: 'takedown', min: 2, max: 2, talent: 1272139 },
      ],
      spend: [
        { cast: 'raptor_strike', n: 1 }, { cast: 'wildfire_bomb', n: 1 }, { cast: 'boomstick', n: 1 },
        { cast: 'moonlight_chakram', n: 1 }, { cast: 'takedown', n: 1 },
      ],
    },
  },
  // Spells only some builds have. The client calls them usable even when not learned.
  learned: { takedown: 1250646, boomstick: 1261193, wildfire_bomb: 259495, moonlight_chakram: 1264902 },
  needs: { moonlight_chakram: { buff: 'moonlight_chakram' } },
  passiveWith: {},
  aliases: {},
  noWait: [],
  altSpell: {},
  durations: {},
  rangeSpell: 186270, // Raptor Strike: an enemy in its range is in melee
  powerAnchors: [],
  assume: {},
  resolve(id, p, ctx) {
    // Focus is hidden and nothing brackets it, so a focus condition is left to Blizzard.
    if (id === 'focus' || p[0] === 'focus') return ctx.unk();
    if (p[0] === 'fight_style') return ['num', 0];
    // Kill Command uses up every summon that is ready, so right after one there is none.
    // With Stampede!, Takedown readies one at once. Otherwise the client does not say.
    if (id === 'howl_summon.ready' || /^buff\.howl_of_the_pack_leader_(wyvern|boar|bear)\.remains$/.test(id))
      return ['and', ['not', ['prev', 1, 'kill_command']], ['or', ['buff', 'howl_summon', 'up'], ctx.unk()]];
    // Sentinel's Mark lands on targets by chance; the game does not show it to addons.
    if (p[0] === 'debuff' && p[1] === 'sentinels_mark') return ctx.unk();
  },
  // Cooldowns worth saving for the next pull: passed over twice, the icon moves on and
  // shows them small beside it.
  // The two presses likely to follow the icon's spell. Nothing else is pressed while
  // Boomstick fires.
  forecast: true,
  channels: { boomstick: 3 },
  holdable: ['takedown', 'boomstick'],
  skipLists: ['precombat', 'cds', 'trinkets'],
  ignoredActions: ['auto_attack', 'retarget', 'use_item', 'use_items', 'potion', 'invoke_external_buff',
    'snapshot_stats', 'summon_pet', 'berserking', 'blood_fury', 'ancestral_call', 'fireblood'],
};

module.exports = { addon: ADDON, spec: SPEC };
