// Beast Mastery Hunter: everything that is particular to this addon. The code comes from ../base.
// Enemies are counted around the pet, which is where Beast Cleave and Wild Thrash hit.
// Focus is hidden in combat; the addon only knows which spells the game calls affordable.
//
// Spell IDs, cooldown facts and buff durations below come from simc's own data
// (engine/dbc/generated/{trait_data,sc_spell_data}.inc and class_modules/sc_hunter.cpp).
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotation",
  prefix: "HotsBBRotation",
  slash: "hbr",
  label: "Beast Mastery Hunter",
  short: "Beast Mastery",
  build: "2026-12-28 #54",
  icon: "Interface\\Icons\\Ability_Druid_FerociousBite",
  power: { name: "focus", Name: "Focus", type: 2 },
  // Unused: the pet does the measuring (SPEC.pet), not a melee strike of mine.
  rangeExtra: [],
  rangeExtraNames: "none",
  rangeName: "a melee strike",
  overrideExample: "none for this spec"
};

const SPEC = {
  specID: 253,
  label: 'Beast Mastery Hunter',
  powerName: 'focus',
  apl: path.join(__dirname, '..', 'hunter_beast_mastery.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/hunter_beast_mastery.simc',
  // Count the enemies within reach of the pet: Beast Cleave and Wild Thrash hit within
  // `radius` yards of it. `memory`: seconds a mob stays counted after the pet last had it in
  // reach. The attack reaches 5 yards and the cleave 10, and a dungeon pack shuffles around
  // the tank: with 3s the count dipped to 1 mid-pull and the single-target list took over.
  pet: { radius: 10, memory: 8 },
  // Beast Cleave is judged by what is left when the next press lands, and in its last quarter
  // GCD the icon shows Wild Thrash, which the list is waiting for.
  atNextPress: { buff: 'beast_cleave', spell: 'wild_thrash', label: 'Beast Cleave' },
  // APL action token -> spell IDs (first is canonical; used for the icon and usability).
  spells: {
    bestial_wrath: [19574],
    barbed_shot: [217200],
    kill_command: [34026],
    cobra_shot: [193455],
    wild_thrash: [1264359],
    black_arrow: [466930],
    wailing_arrow: [392060],
  },
  // talent.<name> -> the talent's spell ID (trait_data.inc).
  talents: {
    black_arrow: 466930,
    beast_cleave: 115939,
    wild_thrash: 1264359,
    master_handler: 424558,
    bloody_frenzy: 407412,
    snakeskin_quiver: 468695,
    jagged_wounds: 1265044,
    killer_cobra: 199532,
    serpentine_strikes: 468701,
    pack_tactics: 321014,
    withering_fire: 466990,
  },
  // apex.<rank> -> the spec's apex talent at that rank (Nature's Ally).
  apex: { 1: 1273043, 2: 1273065, 3: 1273126 },
  // Cooldowns nothing shortens or resets mid-fight (no cooldowns.<x>->adjust/reset in
  // sc_hunter.cpp), so time since my own cast pins down what is left. 'fixed': exactly
  // base minus elapsed. 'hasted': the base may shrink with haste the addon cannot read
  // in combat, so what is left is a range, not a point. Wild Thrash is fixed: the client
  // reported exactly 8.0s in all at about 18% haste.
  // `base` is the spell's cooldown in seconds from sc_spell_data.inc, used when the client
  // will not report one.
  // `cut` is a talent that takes a flat amount off the base (The Beast Within).
  cooldownModel: { bestial_wrath: { model: 'fixed', base: 90, cut: { talent: 231548, seconds: 60 } }, wild_thrash: { model: 'fixed', base: 8 } },
  // `hasted`: the amount shrinks with haste like the recharge itself.
  // Seconds one cast takes off another spell's recharge (cooldowns.<x>->adjust in
  // sc_hunter.cpp), for counting charges the client hides. Random resets and per-tick
  // reductions are left out: missing one only makes the estimate late.
  rechargeCuts: [
    { cast: 'cobra_shot', spell: 'kill_command', seconds: 1, hasted: true },
    { cast: 'cobra_shot', spell: 'barbed_shot', seconds: 2, talent: 469880, hasted: true }, // Barbed Scales
    { cast: 'barbed_shot', spell: 'kill_command', seconds: 3, talent: 393933, hasted: true }, // War Orders
  ],
  // Buffs whose state follows from the player's own casts. `talent` gates the gain;
  // `otherSources` names a talent that can also apply the buff without a cast we see
  // (Black Arrow's Umbral Reach applies Beast Cleave), making "down" unknowable.
  buffs: {
    bestial_wrath: { gain: ['bestial_wrath'], duration: 15 },
    beast_cleave: { gain: ['wild_thrash'], duration: 10, talent: 115939, otherSources: 466930 },
    withering_fire: { gain: ['bestial_wrath'], duration: 10, talent: 466990 },
    natures_ally: { gain: ['black_arrow', 'cobra_shot', 'barbed_shot'], lose: ['kill_command'], duration: 8, talent: 1273126 },
    // Not a real buff: a pack leader beast readied by Bestial Wrath (Stampede!).
    howl_summon: { gain: ['bestial_wrath'], lose: ['kill_command'], duration: 30, talent: 472741 },
  },
  // Spells only some builds have. The client calls them usable even when not learned.
  learned: { wild_thrash: 1264359 },
  heroTrees: {},
  // Pack Leader: the Kill Command button lights up while a Howl of the Pack Leader beast is
  // ready (wyvern, boar or bear; the next Kill Command brings it). Seen in game 2026-12-28:
  // each glow went out on the Kill Command press.
  glows: { howl_ready: { spells: [34026], max: 1 } },
  counters: {},
  passiveWith: {},
  aliases: {},
  noWait: [],
  altSpell: {},
  durations: {},
  powerAnchors: [],
  assume: {},
  resolve(id, p, ctx) {
    // Focus is hidden and nothing brackets it, so a focus condition is left to Blizzard.
    if (id === 'focus' || p[0] === 'focus') return ctx.unk();
    if (id === 'time_to_die.remains') return ['num', 9999];
    if (p[0] === 'fight_style') return ['num', 0];
    // A beast is ready while Kill Command glows. Kill Command uses up every summon that is
    // ready (consume_howl_of_the_pack_leader in sc_hunter.cpp), so right after one there is
    // none, whatever the glow has caught up with. With Stampede!, Bestial Wrath readies one
    // at once.
    if (id === 'howl_summon.ready') return ['and', ['not', ['prev', 1, 'kill_command']], ['or', ['ge', ['glow', 'howl_ready'], ['num', 1]], ['buff', 'howl_summon', 'up']]];
    if (p[0] === 'apex' && p.length === 2) {
      if (!ctx.spec.apex[p[1]]) throw new Error('Unknown apex rank "' + p[1] + '"');
      return ['talent', ctx.spec.apex[p[1]]];
    }
  },
  // Lists that are not part of the GCD rotation the addon recommends.
  // Cooldowns worth saving for the next pull: passed over twice, the icon moves on and
  // shows them small beside it.
  // The two small icons beside the main one: what is likely to follow it. Barbed Shot and
  // Kill Command are charges, which the forecast spends and refills on its own.
  forecast: true,
  holdable: ['bestial_wrath'],
  skipLists: ['precombat', 'cds', 'trinkets'],
  // Non-rotational actions that may appear inside rotation lists.
  ignoredActions: ['auto_shot', 'retarget', 'use_item', 'use_items', 'potion', 'invoke_external_buff',
    'snapshot_stats', 'summon_pet', 'berserking', 'blood_fury', 'ancestral_call', 'fireblood'],
};

module.exports = { addon: ADDON, spec: SPEC };
