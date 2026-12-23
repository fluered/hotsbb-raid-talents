# HotsBB Rotation - Havoc Demon Hunter

A next-cast icon for Havoc Demon Hunter. It follows SimulationCraft's priority list where the game lets
addons see enough, and Blizzard's Assisted Combat suggestion where it does not. It is a
separate addon from the other HotsBB Rotation ones and shares nothing with them: own saved
settings, own `/hbh` command.

## Commands

`/hbh lock | unlock | on | off | targets auto|<n> | scale <0.5-3> | blizzard | keybind | gcd | why | reset`

`/hbh why` opens a copyable report of what the addon read and why it chose the spell.

## What it can and cannot see

- Both hero trees: Fel-Scarred and Aldrachi Reaver.
- Vengeful Retreat, Felblade and The Hunt are part of the rotation and are shown.
- Two places leave the sim's list, both asked for by the player:
  - With Exergy talented, Vengeful Retreat is shown whenever it is ready, to keep that buff
    up. The sim's list only presses it around Eye Beam and Metamorphosis.
  - After Vengeful Retreat the next press shown is Metamorphosis when the sim wants it,
    otherwise Felblade, to get back to the target.
- Fury: hidden. Only known as above or below what Eye Beam, Blade Dance and Chaos Strike cost.
- Metamorphosis: read from Chaos Strike and Blade Dance turning into Annihilation and
  Death Sweep.
- Reaver's Glaive: read from the Throw Glaive button turning into it. Rending Strike and
  Glaive Flurry are followed from your presses.
- Demonsurge: counted from your presses (Metamorphosis and Eye Beam ready it, Annihilation
  and Death Sweep spend it).
- Abyssal Gaze: read from the Eye Beam button turning into it.
- Essence Break, Initiative, Inertia: timed from your presses.
- Eye Beam, Metamorphosis and Blade Dance cooldowns: the time left is hidden and is estimated
  from your press, so talents that shorten them make the estimate run long.
- Burning Wound on other targets: hidden. The sim's default (spread it by changing target)
  is kept, so Throw Glaive is not shown for it.

## Updating the rules

`node scripts/export-rotation-havocdh.js` recompiles `Rules.lua` from the list in `scripts/rotation/`
(`--fetch` downloads the current list first, `--check` only reports whether it is stale).
