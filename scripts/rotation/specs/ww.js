// Windwalker Monk: everything that is particular to this addon. The code comes from ../base.
// Chi is a class resource like combo points, so it should be readable in combat (to be
// confirmed with /hbr power on a monk); the list's Chi rules are then followed exactly.
// Energy is hidden. Combo Strikes is followed from my own casts: a spell is a combo strike
// when it is not the one pressed last.
//
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationWindwalker",
  prefix: "HotsBBWW",
  slash: "hbww",
  label: "Windwalker Monk",
  short: "Windwalker",
  build: "2026-12-28 #18",
  icon: "Interface\\Icons\\Spell_Monk_WindWalker_Spec",
  power: {
    name: "energy",
    Name: "Energy",
    type: 3
  },
  rangeExtra: [
    100784
  ],
  rangeExtraNames: "Blackout Kick",
  rangeName: "Tiger Palm",
  overrideExample: "Rising Sun Kick into Rushing Wind Kick"
};

// A buff the addon cannot see yet: certainly absent without its talent.
const hidden = (ctx, talent) => ['mul', ctx.talentNode(talent), ctx.unk()];
const SPEC = {
  specID: 269,
  label: 'Windwalker Monk',
  powerName: 'energy',
  resource: { type: 12, name: 'chi' },
  // Energy comes back fast: Tiger Palm stays on the icon while it is a little short. The
  // other spells cost chi, and short of chi means press something else.
  waitForPower: ['tiger_palm'],
  apl: path.join(__dirname, '..', 'monk_windwalker.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/monk_windwalker.simc',
  spells: {
    tiger_palm: [100780],
    blackout_kick: [100784],
    rising_sun_kick: [107428],
    rushing_wind_kick: [467307],
    fists_of_fury: [113656],
    spinning_crane_kick: [101546],
    whirling_dragon_punch: [152175],
    strike_of_the_windlord: [392983],
    touch_of_death: [322109],
    slicing_winds: [1217413],
    zenith: [1249625],
    zenith_stomp: [1272696],
    invoke_xuen_the_white_tiger: [123904],
    celestial_conduit: [443028],
  },
  talents: {
    flurry_strikes: 450615, celestial_conduit: [1248989, 443028], invoke_xuen_the_white_tiger: 123904,
    strike_of_the_windlord: 392983, whirling_dragon_punch: 152175, zenith_stomp: 1272694,
    harmonic_combo: 1250041, obsidian_spiral: 1249832, energy_burst: 451498, ascension: 115396,
    echo_technique: 1250042, revolving_whirl: 451524, sequenced_strikes: 451515, drinking_horn_cover: 391370,
    meridian_strikes: 391330, airborne_rhythm: 1248833, spiritual_focus: 280197, restore_balance: 442719,
    shadowboxing_treads: 392982, rushing_wind_kick: [1250566, 467307], heart_of_the_jade_serpent: 443294,
    unity_within: 443589, yulons_avatar: 1262667, tigereye_brew: 1261703,
  },
  heroTrees: { shado_pan: 450615, conduit_of_the_celestials: 443294 },
  // Timed from my own cast, since the game hides the time left.
  cooldownModel: {
    invoke_xuen_the_white_tiger: { model: 'cast', base: 120 },
    celestial_conduit: { model: 'cast', base: 90 },
  },
  rechargeCuts: [],
  buffs: {
    zenith: { gain: ['zenith'], duration: 15 },
    invoke_xuen_the_white_tiger: { gain: ['invoke_xuen_the_white_tiger'], duration: 20 },
    // Conduit of the Celestials, lengths measured in the combat log: 6s after Strike of the
    // Windlord and Whirling Dragon Punch, 4s (Yu'lon's Avatar) after Zenith.
    heart_of_the_jade_serpent: { gain: ['strike_of_the_windlord', 'whirling_dragon_punch'], duration: 6, talent: 443294 },
    heart_of_the_jade_serpent_yulons_avatar: { gain: ['zenith'], duration: 4, talent: 1262667 },
    // Celestial Conduit gives Unity Within, which turns into 6s of Heart of the Jade Serpent
    // at the next press, at a second press of the button (its own cast), or after 4s (hasted).
    heart_of_the_jade_serpent_unity_within: { gain: [], gainIds: [443591], pending: { cast: 'celestial_conduit', seconds: 4 }, duration: 6, talent: 443589 },
  },
  glows: {
    // Blackout Kick! (free Blackout Kick) and Dance of Chi-Ji light their buttons; each holds two.
    combo_breaker: { spells: [100784], max: 2 },
    dance_of_chiji: { spells: [101546], max: 2 },
    // Rising Sun Kick turns into Rushing Wind Kick when it is ready.
    rushing_wind_kick: { spells: [467307], max: 1, override: { bases: [107428], to: 467307 } },
    // The Zenith button turns into Zenith Stomp while a stomp is held (up to two).
    zenith_stomp: { spells: [1272696], max: 2, override: { bases: [1249625], to: 1272696, any: true } },
  },
  counters: {},
  learned: {
    whirling_dragon_punch: 152175, strike_of_the_windlord: 392983, slicing_winds: 1217413, zenith: 1249625,
    zenith_stomp: 1272694, invoke_xuen_the_white_tiger: 123904, celestial_conduit: 1248989,
    rushing_wind_kick: 1250566, fists_of_fury: 113656, rising_sun_kick: 107428,
  },
  needs: { rushing_wind_kick: { glow: 'rushing_wind_kick' }, zenith_stomp: { glow: 'zenith_stomp' } },
  hiddenBy: { rising_sun_kick: 'rushing_wind_kick', zenith: 'zenith_stomp' },
  passiveWith: {},
  aliases: {},
  // Chi does not come back by waiting: a chi spender that cannot be paid for is passed over.
  noWait: ['fists_of_fury', 'rising_sun_kick', 'rushing_wind_kick', 'blackout_kick', 'spinning_crane_kick', 'strike_of_the_windlord',
    'whirling_dragon_punch', 'touch_of_death', 'slicing_winds', 'zenith', 'zenith_stomp', 'invoke_xuen_the_white_tiger', 'celestial_conduit'],
  altSpell: {},
  durations: {},
  rangeSpell: 100780, // Tiger Palm: an enemy in its range is in melee
  powerAnchors: [
    { spell: 100780, cost: 50 },   // Tiger Palm
  ],
  // Energy is hidden. "About to cap energy" cannot be told apart from the usual case, so the
  // addon takes the usual case: not about to cap.
  assume: { 'energy.time_to_max<=gcd.max*3': 0 },
  // A stray second comma in one Tiger Palm line of the list.
  patchApl(text) {
    return text.split('tiger_palm,,target_if').join('tiger_palm,target_if');
  },
  resolve(id, p, ctx) {
    if (id === 'chi') return ['res'];
    if (id === 'chi.max') return ['resmax'];
    if (id === 'chi.deficit') return ['sub', ['resmax'], ['res']];
    // Mastery: Combo Strikes. The spell on this line is a combo strike unless it was the last press.
    if (id === 'combo_strike') return ['not', ['prev', 1, ctx.lineSpell]];
    // A raid or dungeon boss is the sim's single-boss fight; anything else is a dungeon route.
    if (id === 'fight_style.patchwerk' || id === 'fight_style.castingpatchwerk') return ['boss'];
    if (id === 'fight_style.dungeonroute') return ['not', ['boss']];
    if (id === 'fight_style.dungeonslice') return ['num', 0];
    // Not followed: Bloodlust, potions, Power Infusion.
    if (/^buff\.bloodlust\./.test(id) || /^buff\.power_infusion\./.test(id)) return ['num', 0];
    if (/^cooldown\.potion\./.test(id) || /^cooldown\.invoke_power_infusion_0\./.test(id)) return ['num', 0];
    // Whirling Dragon Punch can be pressed only while Rising Sun Kick and Fists of Fury are
    // both on cooldown, which the game reports as the button being usable.
    if (id === 'buff.whirling_dragon_punch.up') return ['usable', 'whirling_dragon_punch'];
    // The tier set's Unbroken Rhythm is not followed: taken as absent.
    if (/^buff\.unbroken_rhythm\./.test(id)) return ['num', 0];
    if (/^buff\.tigereye_brew_1\./.test(id)) return hidden(ctx, SPEC.talents.tigereye_brew);
    if (/^pet\./.test(id)) return ['num', 0];
    if (id === 'prev.celestial_conduit') return ['prev', 1, 'celestial_conduit'];
    // A slip in the list: it means Whirling Dragon Punch.
    if (id === 'cooldown.whirling_dragon.remains') return ['cd', 'whirling_dragon_punch', 'remains'];
  },
  // Cooldowns worth saving for the next pull: passed over twice, the icon moves on and
  // shows them small beside it.
  holdable: ['zenith', 'invoke_xuen_the_white_tiger', 'celestial_conduit', 'touch_of_death'],
  skipLists: ['precombat', 'opener', 'trinket', 'racials'],
  ignoredActions: ['auto_attack', 'touch_of_karma', 'potion', 'use_item', 'use_items', 'snapshot_stats', 'invoke_external_buff',
    'arcane_torrent', 'thorn_bloom', 'haymaker', 'bag_of_tricks', 'arcane_pulse', 'rocket_barrage', 'lights_judgment'],
};

module.exports = { addon: ADDON, spec: SPEC };
