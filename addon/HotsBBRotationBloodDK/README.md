# HotsBB Rotation - Blood DK

A next-cast icon for Blood Death Knight. It follows SimulationCraft's priority list where the
game lets addons see enough, and Blizzard's Assisted Combat suggestion where it does not.
It is a separate addon from the Beast Mastery, Frost DK and Unholy DK ones and shares nothing
with them: own saved settings, own `/hbb` command.

**Damage rotation only.** Vampiric Blood and every other defensive are never shown: when to
press those is the player's call. Death Strike appears on the sim's damage schedule, not
when the healing is needed.

## Commands

`/hbb lock | unlock | on | off | targets auto|<n> | scale <0.5-3> | blizzard | keybind | gcd | why | reset`

`/hbb why` opens a copyable report of what the addon read and why it chose the spell.

## What it can and cannot see

- Runes: exact. Runic power: only whether Death Strike is affordable.
- Vampiric Strike: read from the Heart Strike button turning into it.
- Exterminate, Crimson Scourge, Boiling Point: read from the button glowing.
- Dancing Rune Weapon, Death and Decay, Essence of the Blood Queen: timed from your presses.
- Bone Shield: hidden, and hits take stacks away unseen. The addon only knows the most
  stacks your own casts can have built. Below that it is certain; otherwise it follows
  Blizzard's suggestion for Marrowrend and Death's Caress.

## Updating the rules

`node scripts/export-rotation-blooddk.js` recompiles `Rules.lua` from
`scripts/rotation/deathknight_blood.simc` (`--fetch` refreshes that snapshot first).
