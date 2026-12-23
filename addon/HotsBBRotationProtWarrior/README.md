# HotsBB Rotation - Protection Warrior

A next-cast icon for Protection Warrior. It follows SimulationCraft's priority list where the game lets
addons see enough, and Blizzard's Assisted Combat suggestion where it does not. It is a
separate addon from the other HotsBB Rotation ones and shares nothing with them: own saved
settings, own `/hbp` command.

## Commands

`/hbp lock | unlock | on | off | targets auto|<n> | scale <0.5-3> | blizzard | keybind | gcd | why | reset`

`/hbp why` opens a copyable report of what the addon read and why it chose the spell.

## What it can and cannot see

**Damage rotation only.** Shield Block, Ignore Pain and Shield Wall are never shown: when to
press those is the player's call.

- Both hero trees: Colossus and Mountain Thane.
- Rage: hidden. Only known as above or below what Revenge, Shield Block and Ignore Pain cost.
- Thunder Blast: read from the Thunder Clap button turning into it.
- Free Revenge and Sudden Death: read from the button glowing.
- Avatar, Ravager, Champion's Spear, Phalanx: timed from your presses.
- Colossal Might: counted from your presses as a range (crits add stacks unseen).
- Execute phase: read from Execute being usable. While Sudden Death is lit it cannot be told.
- Violent Outburst and Seeing Red: hidden; Blizzard's suggestion settles those rules.

## Updating the rules

`node scripts/export-rotation-protwarrior.js` recompiles `Rules.lua` from the list in `scripts/rotation/`
(`--fetch` downloads the current list first, `--check` only reports whether it is stale).
