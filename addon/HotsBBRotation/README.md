# HotsBB Rotation (addon)

A next-cast icon for **Beast Mastery and Survival Hunter, Arms, Fury and Protection Warrior, Havoc Demon Hunter, Subtlety Rogue, Windwalker Monk and Augmentation Evoker**, one addon that switches with the spec you play. It uses SimulationCraft's default priority
list where the game lets an addon see enough to be sure, and Blizzard's Assisted Combat
suggestion everywhere else. `/hbr` lists the commands.

Status: first version. The rule engine is tested outside the game (below). Tried in game on
training dummies and dungeon packs, not yet in a raid or checked under Bloodlust.

## Why it is not a full priority-list evaluator

Since 12.0 the client hides cooldown times, charges, buffs, focus and haste from addons in
combat. What is still readable:

| Readable in combat | Used for |
| --- | --- |
| `C_AssistedCombat.GetNextCastSpell()` | Blizzard's own suggestion |
| `C_Spell.IsSpellUsable` | can I press it (focus, pet, target) |
| `GetSpellCooldown().isActive` / `.isOnGCD`, `GetSpellCharges().isActive` / `.maxCharges` | on cooldown yes/no, at max charges yes/no |
| my own `UNIT_SPELLCAST_SUCCEEDED` | previous cast, and local timers for cooldowns and cast-driven buffs |
| talents, nameplates | which list applies, target count |

So every value in the priority list is a range of what it could be, and every condition
comes out **true**, **false** or **unknown**:

1. Walk SimC's list top to bottom, skipping lines that are false or not castable.
2. The first line that is certainly true wins (green border).
3. A line that is unknown wins only if its spell is what Blizzard suggests right now
   (yellow border) — Blizzard's engine sees the real state.
4. If nothing is certain, Blizzard's suggestion is shown as is (grey border).
   Exception: if the list rules Blizzard's spell out for certain (Wild Thrash while Beast
   Cleave is still up), the first line that might apply is shown instead.

When the icon overrides Blizzard, Blizzard's pick is shown small in the corner. A red border
means the rule evaluation hit an error and only Blizzard's pick is shown; it retries every
couple of seconds and `/hbr why` prints the error.

What that buys over Blizzard's helper alone, for BM: talent-specific lists (Dark Ranger vs
Pack Leader, single target vs cleave), Barbed Shot before Bestial Wrath, Wild Thrash right
after Bestial Wrath, holding Bestial Wrath for Wild Thrash in cleave, Black Arrow / Wailing
Arrow timing inside Withering Fire, Kill Command gated on Nature's Ally.

What it cannot see and leaves to Blizzard: focus, Cobra Fang stacks (tier set), Howl of the
Pack Leader summons, exact Barbed Shot / Kill Command recharge time. `node
scripts/rotation/build.js bm --verbose` prints the affected lines.

Assumptions baked in: the fight is not about to end (`fight_remains` clauses are off), and
cooldowns, trinkets, potions and racials are out of scope — only the GCD rotation is shown.

**Not measured:** nobody has simmed this hybrid. SimC can sim its own list and Blizzard's
(`ActionPriorityLists/assisted_combat`), and the hybrid should land between them, but that
is an expectation, not a result.

## Using it

- Drag the icon into place, then `/hbr lock` (locked = click-through, shown only in combat
  or with an attackable target).
- Target count: automatic from hostile nameplates in combat, which counts mobs out of
  cleave range too. Shift-right-click the unlocked icon or `/hbr targets 1|2|3|…|auto` to pin it.
  Outside instances, neutral mobs with your target's name that are near your pet count even
  when not flagged in combat, because training dummies drop that flag on and off.
  Once the pet is on your target, only mobs near the pet count (`auto: 1 near pet`), since
  Beast Cleave and Wild Thrash hit within 10 yards of it. That is measured with the pet's own
  short-range attack (5 yards for Claw, Bite and Smack), so a widely spread pack can read low.
- The target count is always shown under the icon (`auto: 3`, `1 target (set)`; a `?` means
  the client would not say which nameplates are hostile or in combat, so all are counted).
  With one target the single-target list is used, which never asks for Wild Thrash.
- The icon shows the global cooldown as a swipe, drawn from the game's own timer (haste
  included). `/hbr gcd` toggles it.
- Beast Cleave is judged at the moment your next press lands, not now, so Wild Thrash shows
  up as soon as it is certain to be next instead of when the buff drops.
- Cooldowns and charges use the game's own figures wherever it reveals them, as they will
  stand at your next press. Where it hides them they are worked out from your own casts,
  with your current haste taken from the length of the global cooldown;
  `/hbr why` shows which ("hidden by the game").
- `/hbr why` opens a window with text you can copy: your last 30 presses, every icon change, the lines considered, which one was chosen, and what the addon believes
  about every spell's cooldown and every tracked buff.
- The key bound to the suggested spell is shown in the icon's top-right corner (`S2` =
  Shift-2, `M4` = mouse button 4, `WU` = wheel up). It is found through the action bar slot
  holding the spell or a macro currently showing it, on Blizzard's bars; Bartender4 and
  Dominos bindings are looked up too but are untested, ElvUI's own bars are not covered.
  `/hbr keybind` turns it off.
- `/hbr on|off`, `/hbr scale 0.5-3`, `/hbr blizzard` (toggle the corner icon), `/hbr reset`.

## Files

| File | Purpose |
| --- | --- |
All three are built by `scripts/rotation/build.js`; never edit them here. The code is shared
with the Warrior and Havoc addons (`scripts/rotation/base/`), and what is particular to Beast
Mastery is in `scripts/rotation/specs/bm.js`. See `scripts/rotation/README.md`.

| `Rules.lua` | The priority list, compiled. |
| `Engine.lua` | Interval / three-valued evaluation of the rules. No WoW API. |
| `Core.lua` | Reads game state, tracks casts, draws the icon, slash commands. |

## Regenerating Rules.lua

```
node scripts/rotation/build.js bm --fetch   # refresh the priority list from simc, rebuild
node scripts/rotation/build.js bm           # rebuild from the list as last fetched
node scripts/rotation/build.js --check      # CI: fail if any built file is out of date
node scripts/rotation/test.js               # run the tests outside the game
```

The script owns everything spec-specific: spell and talent IDs, which cooldowns nothing
shortens, which buffs follow from the player's own casts. Those come from simc's data
(`trait_data.inc`, `sc_spell_data.inc`, `sc_hunter.cpp`). An APL action or talent the script
does not know is a hard error, so a changed priority list cannot silently drop a line.
Adding a spec means adding an entry to `SPECS` and vendoring its `.simc`.

## Testing without the game

Same approach as HotsBB Talents: `scripts/check-lua.js` syntax-checks the Lua, and a
`fengari` harness with a stubbed WoW API (kept in the Claude scratchpad, not the repo)
loads all three files and drives 90 checks through `HotsBBRotation._internal` — openers,
cleave sequencing, Withering Fire, Nature's Ally, off-spec, slash commands, dragging and locking the icon.

To verify in a real client: `isActive` / `isOnGCD` behave as documented in combat, the
nameplate count works inside instances, the Bestial
Wrath (90s) and Wild Thrash (8s) cooldowns match your talents, and Wailing Arrow reports as spell 392060.

## Releasing

Not wired up. The release workflows package `addon/HotsBBTalents` only; this addon is
installed by copying the folder into `_retail_/Interface/AddOns/`.
