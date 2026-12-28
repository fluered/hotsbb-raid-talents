// Augmentation Evoker: everything that is particular to this addon. The code comes from ../base.
// The first spec here with cast times and empowered spells: while a spell is being cast the
// icon shows what follows it, and an empowered spell carries the rank to charge it to.
// Ebon Might on myself is followed from my own casts (10 seconds, made longer by Eruption,
// the empowered spells and the breaths). Prescience is shown whenever the list wants one
// out; who gets it is the player's call.
//
// Spell IDs, cooldowns and durations come from simc's own data
// (engine/dbc/generated/sc_spell_data.inc and class_modules/sc_evoker.cpp).
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationAugEvoker",
  prefix: "HotsBBAug",
  slash: "hbaug",
  label: "Augmentation Evoker",
  short: "Augmentation",
  build: "2026-12-28 #10",
  icon: "Interface\\Icons\\ClassIcon_Evoker_Augmentation",
  power: { name: "mana", Name: "Mana", type: 0 },
  rangeExtra: [],
  rangeExtraNames: "none",
  rangeName: "Azure Strike",
  overrideExample: "Deep Breath into Breath of Eons"
};

const SPEC = {
  specID: 1473,
  label: 'Augmentation Evoker',
  powerName: 'mana',
  resource: { type: 19, name: 'essence' },
  // Spells here have cast times: one being cast counts as pressed.
  casts: true,
  // Blizzard's suggestion keeps asking for these upkeep buffs; they are the player's call.
  blizzardIgnore: [360827, 364342, 369459], // Blistering Scales, Blessing of the Bronze, Source of Magic
  apl: path.join(__dirname, '..', 'evoker_augmentation.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/evoker_augmentation.simc',
  spells: {
    ebon_might: [395152],
    prescience: [409311],
    eruption: [395160],
    fire_breath: [357208, 382266],
    upheaval: [396286, 408092],
    breath_of_eons: [403631, 442204],
    deep_breath: [357210, 433874, 1236943],
    tip_the_scales: [370553],
    time_skip: [404977],
    living_flame: [361469, 431443], // 431443: Chrono Flames, what the button is for a Chronowarden
    azure_strike: [362969],
  },
  talents: {
    ebon_might: 395152, breath_of_eons: 403631, interwoven_threads: 412713, temporal_burst: 431695,
    time_skip: 404977, doubletime: 431874, afterimage: 431875, anachronism: 407869, chronoboon: 1260484,
    dream_of_spring: 414969, ancient_flame: 369990, pupil_of_alexstrasza: 407814, echoing_strike: 410784,
    chrono_flame: 431442, time_convergence: 431984, leaping_flames: 369939,
  },
  heroTrees: { chronowarden: 431442, scalecommander: 434300 },
  // Long cooldowns the game hides: timed from my own cast. Interwoven Threads shortens
  // them by a tenth, so these run a little long, never short.
  cooldownModel: {
    breath_of_eons: { model: 'fixed', base: 120 },
    tip_the_scales: { model: 'fixed', base: 120 },
  },
  rechargeCuts: [],
  buffs: {
    // Sands of Time: Eruption adds 1 second, an empowered spell 2, a breath 5. A critical
    // hit adds half as much again, which I cannot see: the buff may outlast my timer a little.
    ebon_might_self: {
      // Cast again while it is up, it keeps up to 3 seconds of what was left. A critical
      // strike makes an extension half as long again.
      gain: ['ebon_might'], duration: 10, carry: 3, extendCrit: 0.5,
      extend: [
        { casts: ['eruption'], seconds: 1 },
        { casts: ['fire_breath', 'upheaval'], seconds: 2 },
        // Breath of Eons with no Ebon Might up puts a 5 second one up.
        { casts: ['breath_of_eons'], seconds: 5, starts: true },
        { casts: ['deep_breath'], seconds: 5 },
      ],
    },
    // Until the next empowered spell.
    tip_the_scales: { gain: ['tip_the_scales'], lose: ['fire_breath', 'upheaval'], duration: 600 },
    // Fire Breath makes the next Living Flame jump to more targets.
    leaping_flames: { gain: ['fire_breath'], lose: ['living_flame'], duration: 30, talent: 369939 },
  },
  // Essence Burst makes Eruption free: the button lights up. One stack or two looks the same.
  glows: {
    // One mark around the character at one stack (392268), a second one at two (361519).
    essence_burst: { spells: [395160], max: 2, marks: [392268, 361519] },
  },
  counters: {},
  // Spells only some builds have. The client calls them usable even when not learned.
  learned: { breath_of_eons: 403631, time_skip: 404977, tip_the_scales: 370553, upheaval: 396286, prescience: 409311, ebon_might: 395152 },
  needs: {},
  // Breath of Eons takes Deep Breath's place.
  // With Interwoven Threads, Time Skip is a passive and not a button.
  passiveWith: { deep_breath: 403631, time_skip: 412713 },
  aliases: {},
  // Essence does not come back fast enough to wait for.
  noWait: ['eruption'],
  altSpell: {},
  durations: { upheaval: 0, fire_breath: 0 },
  rangeSpell: 362969, // Azure Strike: an enemy in its range is in the fight
  powerAnchors: [],
  assume: {},
  resolve(id, p, ctx) {
    // The list's own switches, at their defaults.
    const vars = { spam_heal: 0, enforce_timings: 0, ebon_might_pandemic_threshold: 0.4, crit_fish: 1, azure_st_filler: 1,
      bombardments_pooling: 1, minimum_opener_delay: 0, opener_delay: 0, opener_cds_detected: 0 };
    if (p[0] === 'variable' && p[1] in vars) return ['num', vars[p[1]]];
    // Breath of Eons' cooldown, or nothing to wait for without the talent.
    if (id === 'variable.eons_remains') return ['mul', ctx.talentNode(SPEC.talents.breath_of_eons), ['cd', 'breath_of_eons', 'remains']];
    // Lining up with other players' cooldowns is off (enforce_timings=0).
    if (/^cooldown\.allied_virtual_cd_time\./.test(id)) return ['num', 1];
    if (id === 'buff.ebon_might_self.duration') return ['num', 10];
    // One stack of Essence Burst or two: the game does not say.
    if (id === 'buff.essence_burst.at_max_stacks') return ['ge', ['glow', 'essence_burst'], ['num', 2]];
    if (id === 'buff.essence_burst.max_stack') return ['num', 2];
    // Prescience is on someone else, where I cannot see it. The list wants one out whenever
    // the best target's is about to lapse, which with two charges is nearly always.
    if (/^debuff\.prescience\./.test(id)) return ['num', 0];
    // The tier set's Magnified Fate and Ancient Flame are not followed: taken as absent.
    if (/^buff\.magnified_fate\./.test(id) || /^buff\.ancient_flame\./.test(id)) return ['num', 0];
    if (id === 'mana') return ['num', 250000];
  },
  // Cooldowns worth saving: passed over twice, the icon moves on and shows them small beside it.
  holdable: ['breath_of_eons', 'deep_breath', 'time_skip', 'tip_the_scales'],
  skipLists: ['precombat', 'items'],
  ignoredActions: ['snapshot_stats', 'cancel_buff', 'hover', 'invoke_external_buff', 'potion', 'fury_of_the_aspects',
    'emerald_blossom', 'blistering_scales', 'use_item', 'use_items', 'call_action_list_items'],
};

module.exports = { addon: ADDON, spec: SPEC };
