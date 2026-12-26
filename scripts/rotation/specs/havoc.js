// Havoc Demon Hunter: everything that is particular to this addon. The code comes from ../base.
// Fury is hidden in combat, so it is only bracketed by which spells are affordable.
// Metamorphosis is read from Chaos Strike and Blade Dance turning into Annihilation and
// Death Sweep. Vengeful Retreat, Felblade and The Hunt are part of the rotation here.
//
const path = require('path');

// Names, and the few words the shared code needs filled in. Raise "build" with every change.
const ADDON = {
  dir: "HotsBBRotationHavocDH",
  prefix: "HotsBBHavoc",
  slash: "hbh",
  label: "Havoc Demon Hunter",
  short: "Havoc DH",
  build: "2026-12-25 #17",
  icon: "Interface\\Icons\\Ability_DemonHunter_ChaosStrike",
  power: {
    name: "fury",
    Name: "Fury",
    type: 17
  },
  rangeExtra: [
    201427
  ],
  rangeExtraNames: "Annihilation",
  rangeName: "Chaos Strike",
  overrideExample: "Chaos Strike into Annihilation"
};

const dsAvail = (glow, counter) => ['and', ['glow', glow], ['gt', ['counter', counter], ['num', 0]]];
const SPEC = {
  specID: 577,
  label: 'Havoc Demon Hunter',
  powerName: 'fury',
  apl: path.join(__dirname, '..', 'demonhunter_havoc.simc'),
  url: 'https://raw.githubusercontent.com/simulationcraft/simc/midnight/ActionPriorityLists/default/demonhunter_havoc.simc',
  spells: {
    chaos_strike: [162794],
    annihilation: [201427],
    blade_dance: [188499],
    death_sweep: [210152],
    eye_beam: [198013],
    abyssal_gaze: [452497],
    metamorphosis: [191427],
    essence_break: [258860],
    the_hunt: [370965],
    vengeful_retreat: [198793],
    felblade: [232893],
    immolation_aura: [258920, 452487], // 452487: Consuming Fire, what it becomes in a Fel-Scarred Metamorphosis
    throw_glaive: [185123],
    reavers_glaive: [442294, 1283344],
    fel_rush: [195072], // never shown; followed because it uses up the Inertia trigger
  },
  talents: {
    violent_transformation: 452409, a_fire_inside: 427775, chaotic_transformation: 388112, eternal_hunt: 1270898,
    burning_wound: 391189, screaming_brutality: 1220506, initiative: 388108, inertia: 427640, demonic: 213410,
  },
  heroTrees: { felscarred: 452402, aldrachi_reaver: 442290 },
  // Cooldowns the rules compare against a number: timed from my own cast, since the game
  // hides the time left. Resets and talent cuts make these an upper bound.
  cooldownModel: { eye_beam: { model: 'cast', base: 30 }, metamorphosis: { model: 'cast', base: 120 }, blade_dance: { model: 'hasted', base: 15 }, death_sweep: { model: 'hasted', base: 9 } },
  rechargeCuts: [],
  buffs: {
    essence_break: { gain: ['essence_break'], duration: 4 },
    // Just jumped back with Vengeful Retreat and not yet returned to the target.
    retreated: { gain: ['vengeful_retreat'], lose: ['felblade', 'fel_rush', 'metamorphosis', 'the_hunt'], duration: 4 },
    initiative: { gain: ['vengeful_retreat'], duration: 5, talent: 388108 },
    // Vengeful Retreat and The Hunt arm Inertia; Felblade or Fel Rush sets it off.
    inertia_trigger: { gain: ['vengeful_retreat', 'the_hunt'], lose: ['felblade', 'fel_rush'], duration: 12, talent: 427640 },
    eternal_hunt: { gain: ['eye_beam', 'abyssal_gaze'], lose: ['blade_dance', 'death_sweep'], duration: 12, talent: 1270901 },
    // Reaver's Glaive empowers the next Chaos Strike and the next Blade Dance.
    rending_strike: { gain: ['reavers_glaive'], lose: ['chaos_strike', 'annihilation'], duration: 30 },
    glaive_flurry: { gain: ['reavers_glaive'], lose: ['blade_dance', 'death_sweep'], duration: 30 },
  },
  glows: {
    // Buttons that turn into another spell: the one sure sign of Metamorphosis and of a
    // Reaver's Glaive being ready.
    annihilation: { spells: [], max: 1, override: { bases: [162794], to: 201427 } },
    death_sweep: { spells: [], max: 1, override: { bases: [188499], to: 210152 } },
    abyssal_gaze: { spells: [], max: 1, override: { bases: [198013], to: 452497 } },
    reavers_glaive: { spells: [442294, 1283344], max: 1, override: { bases: [185123], to: 442294 } },
  },
  // Demonsurge (Fel-Scarred): entering Metamorphosis, by the button or by Eye Beam, readies a
  // Demonsurge on Annihilation and Death Sweep; using the spell spends it.
  counters: {
    ds_annihilation: {
      max: 1, duration: 30,
      gain: [{ cast: 'metamorphosis', min: 1, max: 1, talent: 452402 }, { cast: 'eye_beam', min: 1, max: 1, talent: 452402 },
        { cast: 'abyssal_gaze', min: 1, max: 1, talent: 452402 }],
      spend: [{ cast: 'annihilation', n: 1 }],
    },
    ds_death_sweep: {
      max: 1, duration: 30,
      gain: [{ cast: 'metamorphosis', min: 1, max: 1, talent: 452402 }, { cast: 'eye_beam', min: 1, max: 1, talent: 452402 },
        { cast: 'abyssal_gaze', min: 1, max: 1, talent: 452402 }],
      spend: [{ cast: 'death_sweep', n: 1 }],
    },
    // Only the Metamorphosis button readies the one on Immolation Aura (Consuming Fire).
    ds_immolation: {
      max: 1, duration: 30,
      gain: [{ cast: 'metamorphosis', min: 1, max: 1, talent: 452415 }],
      spend: [{ cast: 'immolation_aura', n: 1 }],
    },
  },
  learned: {
    eye_beam: 198013, essence_break: 258860, the_hunt: 370965, vengeful_retreat: 198793, felblade: 232893,
    reavers_glaive: 442290, abyssal_gaze: 452415,
  },
  needs: {
    annihilation: { glow: 'annihilation' }, death_sweep: { glow: 'death_sweep' },
    abyssal_gaze: { glow: 'abyssal_gaze' }, reavers_glaive: { glow: 'reavers_glaive' },
  },
  hiddenBy: { chaos_strike: 'annihilation', blade_dance: 'death_sweep', eye_beam: 'abyssal_gaze', throw_glaive: 'reavers_glaive' },
  usableDuring: { felblade: 'retreated' },
  passiveWith: {},
  aliases: {},
  noWait: [],
  altSpell: {},
  durations: {},
  rangeSpell: 162794, // Chaos Strike: an enemy in its range is in melee
  powerAnchors: [
    { spell: 198013, cost: 30 },  // Eye Beam
    { spell: 188499, cost: 35 },  // Blade Dance
    { spell: 162794, cost: 40 },  // Chaos Strike
  ],
  assume: {},
  resolve(id, p, ctx) {
    if (id === 'action.annihilation.demonsurge_available') return dsAvail('annihilation', 'ds_annihilation');
    if (id === 'action.death_sweep.demonsurge_available') return dsAvail('death_sweep', 'ds_death_sweep');
    if (id === 'action.immolation_aura.demonsurge_available') return dsAvail('annihilation', 'ds_immolation');
    if (id === 'buff.reavers_glaive.up') return ['glow', 'reavers_glaive'];
    // After the first empowered strike the mark stands at 1; the addon cannot see it.
    if (id === 'debuff.reavers_mark.stack') return ['num', 1];
    // The sim's own default: Burning Wound is spread by changing target, not by Throw Glaive.
    if (id === 'variable.tab_target_burning_wound') return ['num', 1];
    if (id === 'active_dot.burning_wound') return ctx.unk();
    if (id === 'buff.demonsurge.remains') return ctx.unk();
    // The icon shows the next press, which happens as the global cooldown ends.
    if (id === 'gcd.remains') return ['num', 0];
  },
  // Always false with the sim's default (Burning Wound is spread by changing target), and it
  // uses an operator the compiler has no need for.
  skipLine(line) { return line.action === 'throw_glaive' && JSON.stringify(line).includes('active_dot.burning_wound'); },
  // The one place this addon leaves the sim's list. Vengeful Retreat itself keeps the sim's
  // timing (around Eye Beam and Metamorphosis).
  patchApl(text) {
    const from = 'actions+=/vengeful_retreat,use_off_gcd=1,if=';
    if (text.split(from).length !== 2) throw new Error('Vengeful Retreat line not found in the Havoc list');
    // Vengeful Retreat throws you out of melee. Unless Metamorphosis is the next press (it
    // sits higher in the list and lands you back on the target), Felblade is shown next to
    // get back in. Also asked for by the player; the sim does not model the distance.
    const lines = text.split('\n');
    const i = lines.findIndex(l => l.startsWith(from));
    const retreat = lines[i];
    lines[i] = 'actions+=/felblade,if=buff.retreated.up';
    // Vengeful Retreat is off the global cooldown. The sim fires such a line during the
    // global cooldown of the press before it, so it goes off ahead of whatever on-cooldown
    // spell would be next, even one higher in the list (Metamorphosis in the opener). An
    // icon that reads the list top to bottom gets the same order with the line moved to the top.
    const first = lines.findIndex(l => l.startsWith('actions+=/') && !/^actions\+=\/(auto_attack|retarget_auto_attack)/.test(l));
    if (first < 0 || first > i) throw new Error('Havoc list has changed shape');
    lines.splice(first, 0, retreat);
    return lines.join('\n');
  },
  // Cooldowns worth saving for the next pull: passed over twice, the icon moves on and
  // shows them small beside it.
  holdable: ['metamorphosis', 'the_hunt', 'eye_beam', 'essence_break'],
  skipLists: ['precombat', 'items'],
  ignoredActions: ['auto_attack', 'retarget_auto_attack', 'pick_up_fragment', 'potion', 'snapshot_stats', 'use_items', 'use_item',
    'arcane_torrent'],
};

module.exports = { addon: ADDON, spec: SPEC };
