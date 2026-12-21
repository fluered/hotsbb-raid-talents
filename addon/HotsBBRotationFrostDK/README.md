# HotsBB Rotation - Frost DK (addon)

A next-cast icon for **Frost Death Knight**. A separate addon from HotsBB Rotation (Beast
Mastery): its own folder, saved settings and command (`/hbf`), so neither affects the other.
It started as a copy of that addon and works the same way: follow SimulationCraft's default
priority list where the game lets an addon see enough to be sure, and Blizzard's Assisted
Combat suggestion everywhere else.

Status: first version, **not yet tried in the game**. The rule logic is tested outside the
game with a mocked client. Whether the reads below work in combat is the first thing to
find out; `/hbf why` reports each of them.

## What it reads beyond the Beast Mastery addon

| Read | Used for | If the game hides it |
| --- | --- | --- |
| button glow (`C_SpellActivationOverlay.IsSpellOverlayed`, glow show/hide events) | Killing Machine, Rime | the proc is unknown and Blizzard's suggestion decides |
| `GetRuneCooldown` | rune count | "2 or more" / "fewer than 2", from whether Obliterate is affordable |
| `UnitPower` (runic power) | pooling for Breath of Sindragosa | above / below Frost Strike's cost |
| `C_Spell.IsSpellInRange(Obliterate, unit)` | enemies in melee, for the target count | every enemy nameplate in the fight |

Pillar of Frost, Breath of Sindragosa, Reaper's Mark and Remorseless Winter are timed from
your own casts (nothing in the sim shortens their cooldowns).

## Known gaps

- A glow says "at least one" Killing Machine, not whether there are two.
- With runic power hidden, two comparisons are assumed rather than known: in the last four
  global cooldowns before Breath of Sindragosa the addon pools (no Frost Strike), and Pillar
  of Frost is offered for Breath as soon as Frost Strike is affordable (35, where the list
  wants 40).
- Frostwyrm's Fury conditions depend on buffs the addon cannot see; Blizzard's suggestion
  decides.
- Off-global-cooldown presses (Pillar of Frost, Breath of Sindragosa, Empower Rune Weapon,
  Raise Dead) are shown on the main icon like any other press.

## Regenerating the rules

`node scripts/export-rotation-frostdk.js` compiles `scripts/rotation/deathknight_frost.simc`
into `Rules.lua` (`--fetch` refreshes the snapshot from SimulationCraft first, `--check`
fails if `Rules.lua` is stale).
