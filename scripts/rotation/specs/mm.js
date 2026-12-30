// Marksmanship Hunter: everything that is particular to this addon. The code comes from ../base.
// Aimed Shot and Steady Shot have cast times and Rapid Fire is channelled: one being cast
// counts as pressed, and the icon shows what follows it (as for Augmentation and Fire).
// What the list asks about most is counted from my own presses:
//   Precise Shots  Aimed Shot gives it (Rapid Fire too, with No Scope); Arcane Shot,
//                  Multi-Shot, Kill Shot and Black Arrow spend it.
//   Trick Shots    a Multi-Shot on 3 or more enemies gives it; Aimed Shot and Rapid Fire
//                  spend it. Volley gives it for as long as Volley lasts.
//   Bulletstorm    Rapid Fire gives it, Aimed Shot spends it.
//   Trueshot, Volley, and what Trueshot makes ready (Wailing Arrow for Dark Ranger, Moonlight
//                  Chakram for Sentinel): timed from my casts.
// Lock and Load (a random proc that makes Aimed Shot instant) is read from Aimed Shot's glow.
// Seen in game 2026-12-30: Precise Shots also lights up Multi-Shot, Arcane Shot and Chimaera
// Shot, and the count from my presses agreed with it on every press; the count stays, as it
// also says what an Aimed Shot still being cast will bring.
// Sentinel's Mark on the target is hidden. Focus is hidden.
//
// Spell IDs come from Blizzard's talent tree for spec 254 and simc's sc_hunter.cpp (midnight).
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationMarksmanship",
  prefix: "HotsBBMM",
  slash: "hbmm",
  label: "Marksmanship Hunter",
  short: "Marksmanship",
  build: "2026-12-30 #4",
  icon: "Interface\\Icons\\Ability_Hunter_FocusedAim",
  power: { name: "focus", Name: "Focus", type: 2 },
  rangeExtra: [],
  rangeExtraNames: "none",
  rangeName: "Aimed Shot",
  overrideExample: "Kill Shot into Black Arrow"
};

const SPEC = {
  specID: 254,
  label: 'Marksmanship Hunter',
  powerName: 'focus',
  casts: true,
  apl: path.join(__dirname, '..', 'hunter_marksmanship.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/hunter_marksmanship.simc',
  spells: {
    aimed_shot: [19434],
    rapid_fire: [257044],
    steady_shot: [56641],
    // Chimaera Shot takes Arcane Shot's place when talented, and spends Precise Shots the same way.
    arcane_shot: [185358, 342049],
    multishot: [257620],
    kill_shot: [53351],
    // Dark Ranger: Black Arrow takes Kill Shot's place.
    black_arrow: [466930],
    explosive_shot: [212431],
    volley: [260243],
    trueshot: [288613],
    wailing_arrow: [392060],
    moonlight_chakram: [1264949],
  },
  talents: {
    trick_shots: 257621, bullseye: 204089, tactical_reload: 1301406, aspect_of_the_hydra: 470945,
    calling_the_shots: 260404, no_scope: 473385, precise_shots: 260240, bulletstorm: 389019,
    volley: 260243, explosive_shot: 212431, black_arrow: 466932, wailing_dead: 1264290,
    moonlight_chakram: 1264902, lock_and_load: 194595, kill_shot: 53351, unbreakable_bond: 1223323,
    accuracy_by_volume: 471428, deathblow: 343248,
  },
  heroTrees: { dark_ranger: 466932, sentinel: 1253599 },
  // Long cooldowns the game hides: timed from my own cast.
  cooldownModel: {
    // 2 minutes, 1:30 with Calling the Shots.
    trueshot: { model: 'fixed', base: 120, cut: { talent: 260404, seconds: 30 } },
    volley: { model: 'fixed', base: 45 },
    explosive_shot: { model: 'fixed', base: 30 },
  },
  rechargeCuts: [],
  buffs: {
    trueshot: { gain: ['trueshot'], duration: 15 },
    volley: { gain: ['volley'], duration: 6 },
    // What Trueshot makes ready until it is used.
    moonlight_chakram: { gain: ['trueshot'], lose: ['moonlight_chakram'], duration: 15, talent: 1264902 },
    wailing_arrow: { gain: ['trueshot'], lose: ['wailing_arrow'], duration: 15, talent: 1264290 },
  },
  glows: {
    // Aimed Shot is instant and free: its button lights up.
    lock_and_load: { spells: [19434], max: 1 },
  },
  counters: {
    precise_shots: {
      max: 2, duration: 15,
      gain: [
        { cast: 'aimed_shot', min: 1, max: 1, talent: 260240 },
        { cast: 'rapid_fire', min: 1, max: 1, talent: 473385 },
      ],
      spend: ['arcane_shot', 'multishot', 'kill_shot', 'black_arrow'].map(cast => ({ cast, n: 99 })),
    },
    // A Multi-Shot that hits 3 or more. The count of enemies in range stands in for that.
    trick_shots: {
      max: 1, duration: 20,
      gain: [{ cast: 'multishot', min: 1, max: 1, talent: 257621, minEnemies: 3 }],
      spend: [{ cast: 'aimed_shot', n: 1 }, { cast: 'rapid_fire', n: 1 }],
    },
    // Rapid Fire: one, two with Accuracy by Volume. Aimed Shot uses one.
    bulletstorm: {
      max: 2, duration: 20,
      gain: [{ cast: 'rapid_fire', min: 1, max: 1, talent: 389019 }, { cast: 'rapid_fire', min: 1, max: 1, talent: 471428 }],
      spend: [{ cast: 'aimed_shot', n: 1 }],
    },
  },
  learned: {
    rapid_fire: 257044, explosive_shot: 212431, volley: 260243, trueshot: 288613, kill_shot: 53351,
    black_arrow: 466932, wailing_arrow: 1264290, moonlight_chakram: 1264902, multishot: 257620,
  },
  // Spells that only exist after Trueshot.
  needs: { moonlight_chakram: { buff: 'moonlight_chakram' }, wailing_arrow: { buff: 'wailing_arrow' } },
  passiveWith: {},
  aliases: {},
  noWait: [],
  altSpell: {},
  durations: {},
  rangeSpell: 19434, // Aimed Shot: an enemy in its range and in combat is in the fight
  powerAnchors: [],
  assume: {},
  forecast: true,
  channels: { rapid_fire: 2 },
  patchApl(text) {
    // The dungeon version of Trueshot's readiness waits for the next pull, which in the sim is
    // always far off: there it is simply ready. The raid version stands everywhere else.
    return text.split('\n').filter(l => !l.startsWith('actions+=/variable,name=trueshot_ready,op=setif')).join('\n')
      .replace('|fight_remains<25|time<10', '|fight_remains<25|time<10|fight_style.dungeonroute');
  },
  resolve(id, p, ctx) {
    // A dungeon: no boss frame up.
    if (id === 'fight_style.dungeonroute') return ['not', ['boss']];
    if (p[0] === 'fight_style') return ['num', 0];
    if (id === 'target.time_to_pct_20') return ['num', 9999];
    if (id === 'cooldown.trueshot.duration') return ['sub', ['num', 120], ['mul', ctx.talentNode(260404), ['num', 30]]];
    // Trick Shots: counted from Multi-Shot, and always up while Volley lasts.
    if (id === 'buff.trick_shots.remains') return ['add', ['buff', 'volley', 'remains'], ['mul', ['counter', 'trick_shots'], ['num', 20]]];
    if (id === 'buff.trick_shots.up') return ['or', ['buff', 'volley', 'up'], ['gt', ['counter', 'trick_shots'], ['num', 0]]];
    if (id === 'buff.trick_shots.down') return ['not', ['or', ['buff', 'volley', 'up'], ['gt', ['counter', 'trick_shots'], ['num', 0]]]];
    // Sentinel's Mark lands on targets by chance; the game does not show it to addons.
    if (p[0] === 'debuff' && (p[1] === 'sentinels_mark' || p[1] === 'spotters_mark')) return ctx.unk();
    if (/^set_bonus\./.test(id)) return ctx.unk();
    // Focus costs, for "enough focus for this and an Aimed Shot after it".
    if (id === 'cost') return ['num', 20];
    if (id === 'action.aimed_shot.cost') return ['num', 35];
  },
  holdable: ['trueshot', 'volley'],
  skipLists: ['precombat', 'cds', 'trinkets'],
  ignoredActions: ['auto_shot', 'retarget', 'use_item', 'use_items', 'potion', 'invoke_external_buff',
    'snapshot_stats', 'summon_pet', 'berserking', 'blood_fury', 'ancestral_call', 'fireblood', 'lights_judgment',
    'bag_of_tricks', 'arcane_torrent'],
};

module.exports = { addon: ADDON, spec: SPEC };
