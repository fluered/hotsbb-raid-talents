# HotsBB Rotation - Fury Warrior

A next-cast icon for Fury Warrior. It follows SimulationCraft's priority list where the game lets
addons see enough, and Blizzard's Assisted Combat suggestion where it does not. It is a
separate addon from the other HotsBB Rotation ones and shares nothing with them: own saved
settings, own `/hbfu` command.

## Commands

`/hbfu lock | unlock | on | off | targets auto|<n> | scale <0.5-3> | blizzard | keybind | gcd | why | reset`

`/hbfu why` opens a copyable report of what the addon read and why it chose the spell.

## What it can and cannot see

- Both hero trees: Slayer and Mountain Thane.
- Rage: hidden. Only known as above or below what Rampage costs.
- Bloodbath and Crushing Blow: read from Bloodthirst and Raging Blow turning into them.
- Thunder Blast: read from the Thunder Clap button turning into it.
- Sudden Death: read from Execute glowing.
- Recklessness, Avatar, Bladestorm: timed from your presses.
- Enrage: timed from Rampage. Bloodthirst crits also cause it unseen, so once that timer
  runs out it may or may not be up.
- Whirlwind's cleave charges: counted from your presses.
- Hack and Slash and the set bonus: hidden; Blizzard's suggestion settles those rules.
- Charge, Heroic Leap and Pummel are never shown.

## Updating the rules

`node scripts/export-rotation-furywarrior.js` recompiles `Rules.lua` from the list in `scripts/rotation/`
(`--fetch` downloads the current list first, `--check` only reports whether it is stale).
