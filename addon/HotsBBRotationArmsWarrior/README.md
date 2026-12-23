# HotsBB Rotation - Arms Warrior

A next-cast icon for Arms Warrior. It follows SimulationCraft's priority list where the game lets
addons see enough, and Blizzard's Assisted Combat suggestion where it does not. It is a
separate addon from the other HotsBB Rotation ones and shares nothing with them: own saved
settings, own `/hba` command.

## Commands

`/hba lock | unlock | on | off | targets auto|<n> | scale <0.5-3> | blizzard | keybind | gcd | why | reset`

`/hba why` opens a copyable report of what the addon read and why it chose the spell.

## What it can and cannot see

- Both hero trees: Colossus and Slayer.
- Rage: hidden. Only known as above or below what Slam and Mortal Strike cost.
- Heroic Strike: read from the Slam button turning into it.
- Sudden Death: read from Execute glowing (one or two stacks cannot be told apart).
- Colossus Smash, Avatar, Sweeping Strikes, Bladestorm: timed from your presses.
- Rend: timed from your Rend and Cleave presses. A change of target is not seen.
- Colossal Might and Executioner's Precision: counted from your presses.
- Execute phase: read from Execute being usable. While Sudden Death is lit it cannot be told.
- Collateral Damage, Opportunist, Executioner and Imminent Demise: hidden; Blizzard's
  suggestion settles those rules.
- Charge and Pummel are never shown.

## Updating the rules

`node scripts/export-rotation-armswarrior.js` recompiles `Rules.lua` from the list in `scripts/rotation/`
(`--fetch` downloads the current list first, `--check` only reports whether it is stale).
