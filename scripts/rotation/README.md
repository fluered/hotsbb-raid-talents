# Rotation addons built from one base

Beast Mastery and Survival Hunter, Arms, Fury and Protection Warrior, Havoc Demon Hunter, Subtlety Rogue, Windwalker Monk and Augmentation Evoker are the same
addon with different settings. Their files in `addon/` are **built**; do not edit them there.

| Folder / file | What it holds |
| --- | --- |
| `base/` | `Core.lua`, `Engine.lua`, `addon.toc`: the code every addon gets. Words like `@PFX@` are filled in per addon. |
| `specs/<name>.js` | One addon: its names, slash command and build number, and everything particular to the spec (spells, talents, timers, how the priority list's terms are read). |
| `lib/compile.js` | Turns a SimulationCraft priority list into `Rules.lua`. |
| `*.simc` | The priority lists as last fetched. |
| `test/`, `test.js` | Tests that run the addons outside the game against a stand-in for the WoW client. |

What only some specs need is switched on from the spec file, not copied: `pet` (count the
enemies around the pet instead of around me) and `atNextPress` (a buff judged by what is left
when the next press lands) are Beast Mastery's.

## Changing something

1. Shared behaviour: edit `base/`. One spec: edit `specs/<name>.js`.
2. Raise `build` in the spec file of every addon whose output changes (a base change means all of them).
3. `node scripts/rotation/build.js` rebuilds every addon; `node scripts/rotation/test.js` tests them;
   `node scripts/check-lua.js` checks the Lua parses.
4. Copy the `*.lua` and `*.toc` files of each changed addon into both WoW installs.

`node scripts/rotation/build.js --check` changes nothing and fails if anything in `addon/` is out of date.
`--fetch` downloads the current priority lists first. `--verbose` lists the lines the addon cannot fully see.

## Not on the base yet

The three Death Knight addons (`export-rotation-{frostdk,unholydk,blooddk}.js`) are older copies of
this code with their own script each. Fixes to `base/` do not reach them.
