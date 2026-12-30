# HotsBB Rotation: one addon for every spec

Beast Mastery, Survival and Marksmanship Hunter and Arms, Fury and Protection Warrior are one addon,
`addon/HotsBBRotation`: the shared code once and a
`Rules-<spec>.lua` per spec. The spec being played picks its rules in the game, and changing spec switches
them. Its files are **built**; do not edit them there. (Until 2026-12-28 each spec was its own addon.)

| Folder / file | What it holds |
| --- | --- |
| `base/` | `Core.lua`, `Engine.lua`, `addon.toc`: the shared code. Words like `@PFX@` are filled in by build.js. |
| `specs/<name>.js` | One spec: its names, old slash command (kept as an alias of `/hbr`) and build number, and everything particular to it (spells, talents, timers, how the priority list's terms are read). The names, power and range check reach the game as `rules.meta`. |
| `lib/compile.js` | Turns a SimulationCraft priority list into `Rules-<spec>.lua`. |
| `*.simc` | The priority lists as last fetched. |
| `test/`, `test.js` | Tests that run the addons outside the game against a stand-in for the WoW client. |
| `paused/` | Specs taken out of the released addon (Havoc, Augmentation, Windwalker, Subtlety), kept for later; see its README. |
| `notes/` | What each spec's addon README said before they became one addon (status, what was tried in game). |

What only some specs need is switched on from the spec file, not copied: `pet` (count the
enemies around the pet instead of around me) and `atNextPress` (a buff judged by what is left
when the next press lands) are Beast Mastery's. `casts` (a spell being cast counts as pressed; the icon shows what follows it) is
Marksmanship's; lines marked `use_while_casting` in a list are read first
during a cast, against the cast still going.

## Changing something

1. Shared behaviour: edit `base/`. One spec: edit `specs/<name>.js`.
2. Raise `build` in the spec file of every spec whose output changes (a base change means all of them).
3. `node scripts/rotation/build.js` rebuilds the addon; `node scripts/rotation/test.js` tests every spec;
   `node scripts/check-lua.js` checks the Lua parses.
4. Copy `addon/HotsBBRotation` into both WoW installs.
5. To publish for WowUp: raise `VERSION` in `build.js`, rebuild, then `node scripts/rotation/release.js`
   (`--dry-run` first to check). It releases to https://github.com/fluered/hotsbb-rotation, which WowUp
   installs from (Get Addons > Install from URL).

`Core.lua` is close to Lua's limit of 200 top-level locals: put new state in the `HBR` table.

`node scripts/rotation/build.js --check` changes nothing and fails if anything in `addon/` is out of date.
`--fetch` downloads the current priority lists first. `--verbose` lists the lines the addon cannot fully see.

## Not on the base yet

The three Death Knight addons (`export-rotation-{frostdk,unholydk,blooddk}.js`) are older copies of
this code with their own script each. Fixes to `base/` do not reach them.
