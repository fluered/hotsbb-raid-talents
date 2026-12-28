// Subtlety Rogue: everything that is particular to this addon. The code comes from ../base.
// Combo points are readable in combat (checked with /hbr power), so the list's combo point
// rules are followed exactly. Energy is hidden: it is only bracketed by which builders are
// affordable. Stealth is read from the game; Shadow Dance, Shadow Blades and Slice and Dice
// are timed from my own casts.
//
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationSubRogue",
  prefix: "HotsBBSub",
  slash: "hbsub",
  label: "Subtlety Rogue",
  short: "Sub Rogue",
  build: "2026-12-28 #18",
  icon: "Interface\\Icons\\Ability_Stealth",
  power: {
    name: "energy",
    Name: "Energy",
    type: 3
  },
  rangeExtra: [
    200758
  ],
  rangeExtraNames: "Gloomblade",
  rangeName: "Backstab",
  overrideExample: "Eviscerate into Coup de Grace"
};

const FINISHERS = ['eviscerate', 'black_powder', 'secret_technique', 'coup_de_grace'];
// A buff or mark the addon cannot see yet: certainly absent without its talent.
const hidden = (ctx, talent) => ['mul', ctx.talentNode(talent), ctx.unk()];
const SPEC = {
  specID: 261,
  label: 'Subtlety Rogue',
  powerName: 'energy',
  resource: { type: 4, name: 'combo points' },
  waitForPower: true, // energy comes back fast: show the spell and wait, do not fall to something else
  apl: path.join(__dirname, '..', 'rogue_subtlety.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/rogue_subtlety.simc',
  spells: {
    backstab: [53],
    gloomblade: [200758],
    shadowstrike: [185438],
    shuriken_storm: [197835],
    eviscerate: [196819],
    black_powder: [319175],
    secret_technique: [280719],
    coup_de_grace: [441776],
    shadow_dance: [185313, 185422],
    shadow_blades: [121471],
    vanish: [1856],
    goremaws_bite: [426591],
  },
  talents: {
    deathstalkers_mark: 457052, unseen_blade: 441146, potent_powder: 1265952, darkest_night: 457058,
    ancient_arts_3: 1268939, premeditation: 343160, supercharger: 470347, lingering_shadow: 382524, subterfuge: 108208,
  },
  heroTrees: { deathstalker: 457052, trickster: 441146 },
  // Timed from my own cast, since the game hides the time left.
  cooldownModel: { shadow_blades: { model: 'cast', base: 90 }, goremaws_bite: { model: 'cast', base: 45 }, secret_technique: { model: 'cast', base: 25 } },
  rechargeCuts: [],
  buffs: {
    shadow_dance: { gain: ['shadow_dance'], duration: 6 },
    shadow_blades: { gain: ['shadow_blades'], duration: 16 },
    vanish: { gain: ['vanish'], duration: 3 },
    // Finishers put it up and lengthen it by their combo points; 6s per point at the least.
    slice_and_dice: { gain: FINISHERS, duration: 30 },
  },
  glows: {
    // Trickster: Eviscerate turns into Coup de Grace when it is ready.
    coup_de_grace: { spells: [441776], max: 1, override: { bases: [196819], to: 441776 } },
  },
  counters: {},
  learned: {
    gloomblade: 200758, secret_technique: 280719, shadow_blades: 121471, goremaws_bite: 426591, black_powder: 319175,
    shadow_dance: 185313, coup_de_grace: 441146,
  },
  needs: { coup_de_grace: { glow: 'coup_de_grace' } },
  hiddenBy: { eviscerate: 'coup_de_grace' },
  passiveWith: {},
  aliases: {},
  noWait: [],
  altSpell: {},
  durations: {},
  rangeSpell: 53, // Backstab: an enemy in its range is in melee
  // Builders only: a finisher is also unusable at no combo points, and Shadowstrike outside
  // stealth, which would read as "not enough energy".
  powerAnchors: [
    { spell: 53, cost: 40 },       // Backstab
    { spell: 197835, cost: 50 },   // Shuriken Storm
  ],
  // Energy is hidden. When the addon cannot tell, it takes the common case: enough to act.
  // Deathstalker's Mark is not counted yet: a Deathstalker nearly always has more than one
  // stack on the target, so until it is counted the finisher is not held back for it.
  assume: { 'energy>=30': 1, 'debuff.deathstalkers_mark.stack>1': 1 },
  // The one place this addon leaves the sim's list: out of stealth the sim builds only above
  // 60 energy. Energy is hidden and no spell costs that much, so the addon cannot tell 45
  // from 60; the builder is shown whenever it is next, and you wait for the energy.
  patchApl(text) {
    const from = 'actions+=/call_action_list,name=build,if=variable.stealth|energy>60';
    if (text.split(from).length !== 2) throw new Error('the build line has changed in the Subtlety list');
    return text.replace(from, 'actions+=/call_action_list,name=build');
  },
  resolve(id, p, ctx) {
    if (id === 'combo_points') return ['res'];
    if (id === 'cp_max_spend') return ['resmax'];
    if (id === 'combo_points.deficit') return ['sub', ['resmax'], ['res']];
    if (id === 'buff.stealth.up') return ['stealth'];
    // The sim's own default, and a set bonus the addon does not look for.
    if (id === 'priority_rotation') return ['num', 0];
    if (id === 'set_bonus.midnight_season_2_2pc') return ['num', 0];
    // "target.time_to_die-remains" in the list: the fight is not about to end.
    if (id === 'remains' || id === 'target.time_to_die.remains') return ['num', id === 'remains' ? 0 : 9999];
    if (id === 'cooldown.secret_technique.duration') return ['num', 25];
    if (id === 'buff.darkest_night.up') return hidden(ctx, SPEC.talents.darkest_night);
    if (/^debuff\.deathstalkers_mark\.(up|stack)$/.test(id)) return hidden(ctx, SPEC.talents.deathstalkers_mark);
    if (id === 'buff.premeditation.up') return hidden(ctx, SPEC.talents.premeditation);
    // Ancient Arts (12s) draws marks around the character, which the addon is told about.
    if (id === 'buff.ancient_arts.up') return ['overlay', 1269163, 13];
    if (id === 'buff.supercharge_1.up') return hidden(ctx, SPEC.talents.supercharger);
    if (id === 'buff.lingering_shadow.stack') return hidden(ctx, SPEC.talents.lingering_shadow);
    if (id === 'buff.subterfuge.up') return hidden(ctx, SPEC.talents.subterfuge);
    if (id === 'buff.shadow_techniques.stack') return ctx.unk();
  },
  // Cooldowns worth saving for the next pull: passed over twice, the icon moves on and
  // shows them small beside it.
  holdable: ['shadow_blades', 'vanish', 'goremaws_bite'],
  skipLists: ['precombat', 'race', 'item', 'fill'],
  ignoredActions: ['stealth', 'shadowmeld', 'potion', 'use_item', 'use_items', 'snapshot_stats', 'apply_poison'],
};

module.exports = { addon: ADDON, spec: SPEC };
