# HotsBB Rotation - Unholy DK (addon)

A next-cast icon for **Unholy Death Knight**. A separate addon from the Beast Mastery and
Frost DK ones: its own folder, saved settings and command (`/hbu`). It started as a copy of
the Frost DK addon and works the same way: follow SimulationCraft's default priority list
where the game lets an addon see enough to be sure, and Blizzard's Assisted Combat
suggestion everywhere else.

Status: first version, **not yet tried in the game**. The rule logic is tested outside the
game with a mocked client. `/hbu why` reports every read below, so one dummy test shows
which of them the game allows.

## What it goes by

| State | Where it comes from |
| --- | --- |
| Sudden Doom | Death Coil / Epidemic button glowing |
| Vampiric Strike | Scourge Strike's button having turned into it (or glowing) |
| Festering Scythe ready, Blightfall ready | the button having turned into it; else a timer from my own casts |
| Dark Transformation, Army of the Dead, Forbidden Knowledge, Festering Scythe's buff | timers from my own casts |
| Essence of the Blood Queen stacks | counted from my own Vampiric Strikes |
| lesser ghouls ready | counted as a range: Festering Strike readies 2-3, Scourge Strike uses 1, Soul Reaper up to 3 |
| Dread Plague | none out when no cast of mine could have left one; otherwise unknown |
| runes | from the game if it gives them, else from whether Festering Strike is affordable |
| runic power | from the game if it gives it, else above / below Death Coil's cost |

## Known gaps

- Runic power is normally hidden, so "about to cap" is never claimed; Death Coil is shown
  whenever it is affordable and the list has nothing better.
- Target health is not read, so Soul Reaper below 35% comes from Blizzard's suggestion.
- The ghoul count is a range. With "0 or 1" ready the icon shows Festering Strike unless
  Blizzard says Scourge Strike.
- Ghouls readied by anything but my own casts are not counted.
- Trinkets, potions and racials are left out.

## Regenerating the rules

`node scripts/export-rotation-unholydk.js` compiles `scripts/rotation/deathknight_unholy.simc`
into `Rules.lua` (`--fetch` refreshes the snapshot from SimulationCraft first, `--check`
fails if `Rules.lua` is stale).
