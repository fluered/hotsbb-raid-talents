# HotsBB Rotation - Survival Hunter

A next-cast icon for Survival Hunter. It follows SimulationCraft's priority list where the game
lets addons see enough, and Blizzard's Assisted Combat suggestion where it does not. It is a
separate addon from the other HotsBB Rotation ones: own saved settings, own `/hbsv` command.
`/hbr` reaches whichever HotsBB Rotation addon matches the character you are on.

## Commands

`/hbsv lock | unlock | on | off | targets auto|<n> | scale <0.5-3> | blizzard | keybind | gcd | why | keep | reset`

`/hbsv why` opens a copyable report of what the addon read and why it chose the spell.

## What it can and cannot see

- Both hero trees: Pack Leader and Sentinel.
- Tip of the Spear: counted from your presses. Kill Command gives it; Raptor Strike, Wildfire
  Bomb, Boomstick, Moonlight Chakram and Takedown use it.
- Takedown: its cooldown and buff are timed from your press.
- Raptor Swipe: read from the Raptor Strike button turning into it.
- Focus: hidden. The addon only knows whether the game calls a spell affordable.
- Pack Leader beasts: one is known to be ready after Takedown with Stampede!; otherwise hidden.
- Moonlight Chakram: offered only in the 15 seconds after Takedown, until you throw it.
- Sentinel's Mark on enemies: hidden; Blizzard's suggestion settles those rules.
- Enemies are counted in melee, by Raptor Strike's range.
- Muzzle and Aspect of the Eagle are never shown.

## Updating the rules

`node scripts/rotation/build.js sv` recompiles `Rules.lua` from the list in `scripts/rotation/`
(`--fetch` downloads the current list first, `--check` only reports whether it is stale).
