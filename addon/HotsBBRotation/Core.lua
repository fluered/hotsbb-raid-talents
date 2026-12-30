-- BUILT FILE. Do not edit it here: change scripts/rotation/base/Core.lua and run
--   node scripts/rotation/build.js
-- HotsBB Rotation — one next-cast icon for every spec in Rules/, driven by SimulationCraft's
-- priority list (Rules/<spec>.lua, generated) and settled by Blizzard's Assisted Combat where
-- the client hides the state the list asks about. Engine.lua holds the rule logic; this file
-- is the WoW side: what can still be read in combat, cast tracking, the icon, slash commands.
-- The spec being played picks its rules; its names, power and range check are in rules.meta.
--
-- Spec reads, all reported by /hbr why so a dummy test shows which ones work:
--   C_SpellActivationOverlay.IsSpellOverlayed  procs, from the button glow
--   C_Spell.GetOverrideSpell                   a button that has become another spell:
--   UnitPower, C_Spell.IsSpellUsable          the spec's power, or which spells are affordable
--   C_Spell.IsSpellInRange(range spell, unit)  which enemies are in melee, for the count
--
-- What is read in combat, and nothing else:
--   C_AssistedCombat.GetNextCastSpell()       Blizzard's own suggestion
--   C_Spell.IsSpellUsable(id)                 usable right now (resources, pet, target)
--   C_Spell.GetSpellCooldown(id).isActive /   documented NeverSecret: on cooldown yes/no,
--     .isOnGCD, GetSpellCharges(id).isActive    only the GCD yes/no, below max charges yes/no
--   UNIT_SPELLCAST_SUCCEEDED for "player"     my own casts (cooldown and buff timers are
--                                             counted from these, locally)
-- Cooldown lengths, haste and talents are snapshotted out of combat, when they are plain.

local ADDON_NAME = ...

local Engine = HotsBBRotationEngine
local HBR = {}
_G.HotsBBRotation = HBR

local CHAT_PREFIX = "|cff7ec8ffHotsBB Rotation:|r "
local UPDATE_INTERVAL = 0.1
-- The spec being played: its names, power and range check (rules.meta, set by LoadSpec).
-- Until a spec with rules is loaded, neutral words.
local NO_META = { short = "Rotation", build = "", slash = "/hbr", powerType = 0, power = "power", Power = "Power",
  rangeName = "melee", rangeExtra = {}, rangeExtraNames = "none", overrideExample = "" }
local META = NO_META
local RUNIC_POWER = NO_META.powerType -- the spec's power type (see LoadSpec)
-- The specs this addon has rules for, by name.
function HBR.SpecList()
  local names = {}
  for _, r in pairs(HotsBBRotationRules or {}) do names[#names + 1] = r.label end
  table.sort(names)
  return table.concat(names, ", ")
end
-- The same, one line per class ("Warrior: Arms, Fury, Protection"), for the settings page.
-- The class is the end of each label; the longer names are tried first.
function HBR.SpecsByClass()
  local CLASS_NAMES = { "Demon Hunter", "Death Knight", "Warrior", "Hunter", "Evoker", "Rogue", "Monk", "Paladin",
    "Priest", "Shaman", "Mage", "Warlock", "Druid" }
  local byClass, classes = {}, {}
  for _, r in pairs(HotsBBRotationRules or {}) do
    local class, spec = "Other", r.label
    for _, c in ipairs(CLASS_NAMES) do
      if r.label:sub(-#c - 1) == " " .. c then class, spec = c, r.label:sub(1, -#c - 2) break end
    end
    if not byClass[class] then byClass[class] = {}; classes[#classes + 1] = class end
    table.insert(byClass[class], spec)
  end
  table.sort(classes)
  local lines = {}
  for _, c in ipairs(classes) do table.sort(byClass[c]); lines[#lines + 1] = c .. ": " .. table.concat(byClass[c], ", ") end
  return lines
end
-- Shown by /hbr why, to tell which files the game has loaded. Each spec raises its own.
local BUILD = "Rotation"

local DEFAULTS = {
  enabled = true,
  locked = false,
  scale = 1,
  enemies = "auto",     -- "auto" (hostile nameplates in combat) or a fixed number
  showBlizzard = false, -- small icon with Blizzard's pick when the sim rule overrides it (/hbr blizzard turns it on)
  showKeybind = true,   -- the key bound to the suggested spell, in the icon's corner
  showGCD = true,       -- global cooldown swipe over the icon
  showNext = true,      -- the two small "likely next" icons (specs with a forecast)
  point = { "CENTER", "CENTER", 0, -140 },
}

local db
local rules            -- HotsBBRotationRules[specID] for the active spec, or nil
local BuildReadouts -- the game-drawn stack counts beside the icon, built once per spec when first played
local readoutState = {}
-- (Kept in HBR rather than as locals: the file is near Lua's limit of 200 of them.)
HBR.readoutsFor = {} -- [specID] = that spec's readoutState: kept, and hidden while another spec is played
-- HBR.loadedSpecID: the spec LoadSpec last loaded, to tell a spec change from a loading screen.
-- HBR.ResetSpecState: clears what was learned about the last spec (defined near the end).
local idToToken = {}   -- spellID -> APL token
local nameToToken = {} -- localized spell name -> APL token (for IDs the data does not list)
local talents = {}     -- [spellID] = true for every talent taken
local snapshot = {}    -- [token] = { duration = seconds, maxCharges = n }, measured out of combat
local gcdMax = 1.5
local lastCast = {}    -- [token] = GetTime() of my last successful cast
local castBegan = {} -- the cast in progress or just finished: .token, .at, .ends, .shown (the icon when it began), .open, .empower, .guid
-- Spell crit chance as a fraction, from the last time the game let it be read.
local critSeen = 0.3
local function CritChance()
  pcall(function()
    local v = plain(GetSpellCritChance and GetSpellCritChance(3) or GetCritChance and GetCritChance())
    if type(v) == "number" and v > 0 then critSeen = math.min(1, v / 100) end
  end)
  return critSeen
end
-- How much longer a cast makes a running buff. A critical strike makes some extensions
-- longer (Ebon Might: half as long again); which casts crit is not something the addon
-- sees, so the average is used.
local function ExtendSeconds(buff, more)
  return more.seconds * (1 + (buff.extendCrit or 0) * CritChance())
end
local afterEmpower = {} -- [token] = what the icon showed would follow that empowered spell, worked out before it was held
local history = {}     -- my recent rotation casts for /hbr why, newest first
local frame            -- the icon
local shownLog = {}    -- what the icon showed and since when, newest first
local gcdLength, gcdLengthAt -- the GCD as last reported by the client, and when
local gcdSamples, gcdSampleAt = {}, nil -- recent GCD lengths, newest first; when the last one began
local chargeCount = {} -- [token] = { count, start }: charges counted from my casts
local lastPressAt      -- GetTime() of my last rotation cast, whatever it was
local prevGcd = {}     -- most recent rotation casts, newest first
local buffStacks = {}  -- [buff name] = stacks my own casts have built
local counters = {}    -- [counter name] = { lo, hi, at }: a hidden stack count, as a range
local buffStart = {}   -- [buff name] = GetTime() the cast-driven buff was applied
local buffPending = {}  -- [buff] = when the cast that leads to it was made (see "pending")
local lastError        -- text of the most recent evaluation error, shown by /hbr why
local retryAt = 0      -- after an error, show Blizzard's pick until this time, then try again
local lastErrorPrint = 0
local countReadable = true -- false when the client would not say which nameplates are hostile / in combat

local GCD_SPELL = 61304  -- Blizzard's dummy spell that carries the global cooldown
local onGCD = {}         -- [spellID] = isOnGCD as of the last SPELL_UPDATE_COOLDOWN
local flagsAt = 0        -- when that was
-- A cooldown I am saving (rules.holdable): after HOLD_AFTER presses of something else while
-- the icon shows it, the icon moves on to the next button and the cooldown is shown small
-- beside it, until I press it or the fight ends.
local HOLD_AFTER = 2
local saved = {}         -- [token] = true: being saved
local savedShown = nil   -- spellID of the saved cooldown the list wants right now
-- A cooldown that is only worth pressing together with one I am saving waits with it
-- (rules.savedWith: Bladestorm waits while Colossus Smash is saved).
local EnemyCountNow -- set once CountEnemies exists
local function SavedNow(token)
  if saved[token] then return true end
  local with = rules and rules.savedWith and rules.savedWith[token]
  -- Only up to savedWithMax enemies: on a pack the list wants these whenever they are ready.
  if with and rules.savedWithMax and (EnemyCountNow and EnemyCountNow() or 1) > rules.savedWithMax then with = nil end
  if with then for _, leader in ipairs(with) do if saved[leader] then return true end end end
  return false
end
local savedSkip = false  -- true while evaluating with the saved cooldowns left out
local passed = { token = nil, presses = 0 }
local refreshedAt = 0    -- when the icon was last brought up to date
local heldShort = {}     -- [spellID] = true: short of focus earlier in this GCD (see ShortOfPower)

local function Print(msg) print(CHAT_PREFIX .. msg) end

-- ── /hbr power: which class resources can an addon read in combat? ─────────────────────
-- Works on any class, with or without rules: it watches for 40 seconds, then prints for each
-- resource the character has whether its number could be read while fighting.
local function Unhidden(v) if issecretvalue and issecretvalue(v) then return nil end return v end
local PowerProbe = { types = {
  { 0, "Mana" }, { 1, "Rage" }, { 2, "Focus" }, { 3, "Energy" }, { 4, "Combo Points" }, { 5, "Runes" },
  { 6, "Runic Power" }, { 7, "Soul Shards" }, { 8, "Astral Power" }, { 9, "Holy Power" }, { 11, "Maelstrom" },
  { 12, "Chi" }, { 13, "Insanity" }, { 16, "Arcane Charges" }, { 17, "Fury" }, { 19, "Essence" },
} }
function PowerProbe.sample()
  local fighting = InCombatLockdown() and true or false
  local seen = PowerProbe.seen
  PowerProbe.samples = (PowerProbe.samples or 0) + 1
  if fighting then PowerProbe.fighting = (PowerProbe.fighting or 0) + 1 end
  for _, t in ipairs(PowerProbe.types) do
    local s = seen[t[1]] or { name = t[2], read = 0, hidden = 0 }
    seen[t[1]] = s
    local okMax, max = pcall(UnitPowerMax, "player", t[1])
    local okCur, cur = pcall(UnitPower, "player", t[1])
    local m = okMax and Unhidden(max) or nil
    if type(m) == "number" and m > 0 then s.has = true end
    if okMax and max ~= nil and m == nil then s.has, s.maxHidden = true, true end
    if fighting and okCur then
      local c = Unhidden(cur)
      if c == nil then s.hidden = s.hidden + 1
      else
        s.read = s.read + 1
        s.low = math.min(s.low or c, c); s.high = math.max(s.high or c, c)
      end
    end
    if C_Secrets and C_Secrets.ShouldUnitPowerBeSecret then
      local ok, secret = pcall(C_Secrets.ShouldUnitPowerBeSecret, "player", t[1])
      if ok and fighting then s.flag = secret and "the game says hidden" or "the game says readable" end
    end
  end
end
function PowerProbe.report()
  local lines = { string.format("power check: %d looks, %d of them in combat.", PowerProbe.samples or 0, PowerProbe.fighting or 0) }
  if (PowerProbe.fighting or 0) == 0 then
    lines[#lines + 1] = "  You were never in combat, so nothing was learned. Type /hbr power and hit a dummy."
  end
  for _, t in ipairs(PowerProbe.types) do
    local s = PowerProbe.seen[t[1]]
    if s and (s.has or s.hidden > 0) and (PowerProbe.fighting or 0) > 0 then
      local verdict
      if s.read > 0 and s.hidden == 0 then verdict = string.format("READABLE in combat (saw %s to %s)", tostring(s.low), tostring(s.high))
      elseif s.read == 0 and s.hidden > 0 then verdict = "HIDDEN in combat"
      elseif s.read > 0 then verdict = string.format("readable %d times, hidden %d times (saw %s to %s)", s.read, s.hidden, tostring(s.low), tostring(s.high))
      else verdict = "no answer" end
      lines[#lines + 1] = string.format("  %s: %s%s%s", s.name, verdict, s.flag and ("; " .. s.flag) or "", s.maxHidden and "; its maximum is hidden" or "")
    end
  end
  return lines
end
function PowerProbe.start()
  if PowerProbe.ticker then print("|cff7ec8ffHotsBB:|r power check already running.") return end
  PowerProbe.seen, PowerProbe.samples, PowerProbe.fighting = {}, 0, 0
  print("|cff7ec8ffHotsBB:|r power check started: fight a dummy for 40 seconds, spending and building your resources.")
  local function finish()
    PowerProbe.ticker = nil
    for _, line in ipairs(PowerProbe.report()) do print("|cff7ec8ffHotsBB:|r " .. line) end
    HotsBBRotationShared.powerReport = PowerProbe.report()
  end
  if C_Timer and C_Timer.NewTicker then
    local left = 80
    PowerProbe.ticker = C_Timer.NewTicker(0.5, function(self)
      PowerProbe.sample()
      left = left - 1
      if left <= 0 then self:Cancel() finish() end
    end)
  else
    PowerProbe.sample() finish()
  end
end

-- ── Recorder ─────────────────────────────────────────────────────────────────
-- Every fight is written down as it happens (icon changes and presses), so a pull can be
-- looked at afterwards without pasting /hbr why mid-raid. It lives in the saved variables,
-- which the game only writes to disk at /reload or logout. /hbr keep pins the last boss
-- so that it is never trimmed.
local REC_LINES_MAX, REC_FIGHT_MAX, REC_KEPT_MAX = 12000, 3000, 30
local rec, recFight, recBoss
local function RecInit()
  local r = db.record
  db.record = type(r) == "table" and type(r.fights) == "table" and r or { fights = {} }
  rec, recFight = db.record, nil
end
local function RecTrim()
  local total, kept = 0, 0
  for _, f in ipairs(rec.fights) do
    if f.keep then kept = kept + 1 else total = total + #f.lines end
  end
  local i = 1
  while i <= #rec.fights and (total > REC_LINES_MAX or kept > REC_KEPT_MAX) do
    local f = rec.fights[i]
    if f == recFight then
      i = i + 1
    elseif f.keep and kept > REC_KEPT_MAX then
      kept = kept - 1
      table.remove(rec.fights, i)
    elseif not f.keep and total > REC_LINES_MAX then
      total = total - #f.lines
      table.remove(rec.fights, i)
    else
      i = i + 1
    end
  end
end
local function RecLine(fmt, ...)
  local f = recFight
  if not f or #f.lines >= REC_FIGHT_MAX then return end
  local ok, text = pcall(string.format, fmt, ...)
  if ok and type(text) == "string" then
    f.lines[#f.lines + 1] = ("%.2f %s"):format(GetTime() - f.t0, text)
  end
end
local function RecOpen()
  if not rec or not rules then return end
  if not recFight then
    recFight = { started = date and date("%Y-%m-%d %H:%M:%S") or "?", t0 = GetTime(), build = BUILD, lines = {} }
    rec.fights[#rec.fights + 1] = recFight
    RecTrim()
    local c = shownLog[1]
    if c then RecLine("icon %s (%s) %s; showing since before the fight", tostring(c.label or "nothing"), tostring(c.source or "-"), tostring(c.targets or "-")) end
  end
  if recBoss then recFight.boss = recBoss end
end
local function RecClose()
  local f = recFight
  if not f then return end
  f.length = math.floor((GetTime() - f.t0) * 10 + 0.5) / 10
  f.t0 = nil
  recFight = nil
  if #f.lines <= 1 and rec.fights[#rec.fights] == f then table.remove(rec.fights) end
end
local function RecResult(name, success)
  local f = recFight or (rec and rec.fights[#rec.fights])
  if f and f.boss == name then f.result = success == 1 and "kill" or "wipe" end
end
local function RecKeep(arg)
  if not rec then return end
  local pick
  if arg ~= "last" then
    for i = #rec.fights, 1, -1 do
      if rec.fights[i].boss then pick = rec.fights[i] break end
    end
  end
  pick = pick or rec.fights[#rec.fights]
  if not pick then Print("nothing recorded yet.") return end
  pick.keep = true
  if arg and arg ~= "" and arg ~= "last" then pick.note = arg end
  Print(("kept %s (%s, %d lines). It is written to disk at your next /reload or logout."):format(
    pick.boss or "the last fight", pick.started, #pick.lines))
end
local recFrame = CreateFrame("Frame")
recFrame:RegisterEvent("PLAYER_REGEN_DISABLED")
recFrame:RegisterEvent("PLAYER_REGEN_ENABLED")
recFrame:RegisterEvent("ENCOUNTER_START")
recFrame:RegisterEvent("ENCOUNTER_END")
recFrame:SetScript("OnEvent", function(_, event, _, name, _, _, success)
  if event == "PLAYER_REGEN_DISABLED" then
    RecOpen()
  elseif event == "PLAYER_REGEN_ENABLED" then
    RecClose()
  elseif event == "ENCOUNTER_START" then
    recBoss = name
    if recFight or UnitAffectingCombat("player") then RecOpen() end
  elseif event == "ENCOUNTER_END" then
    RecResult(name, success)
    recBoss = nil
  end
end)

-- A value the client marked secret cannot be compared or branched on; treat it as absent.
local function plain(v)
  if issecretvalue and issecretvalue(v) then return nil end
  return v
end

-- ── Spell identity ───────────────────────────────────────────────────────────

local function SpellName(id)
  local name = C_Spell.GetSpellName and C_Spell.GetSpellName(id)
  return plain(name)
end

local function BuildSpellMaps()
  wipe(idToToken)
  wipe(nameToToken)
  if not rules then return end
  for token, ids in pairs(rules.spells) do
    for _, id in ipairs(ids) do
      idToToken[id] = token
      local name = SpellName(id)
      if name then nameToToken[name] = token end
    end
  end
  for id, token in pairs(rules.aliases or {}) do idToToken[id] = token end
end

-- Blizzard and cast events may report an override or a sibling ID of a rotation spell
-- (Arcane Shot for Cobra Shot, a hero-talent variant). Match by ID, then by what the ID
-- overrides to, then by the client's own name for it — never by a hardcoded English name.
local function TokenFor(spellID)
  if not spellID then return nil end
  local token = idToToken[spellID]
  if token then return token end
  local override = C_Spell.GetOverrideSpell and plain(C_Spell.GetOverrideSpell(spellID))
  if override and idToToken[override] then return idToToken[override] end
  local name = SpellName(spellID)
  return name and nameToToken[name] or nil
end

-- ── Out-of-combat snapshots ──────────────────────────────────────────────────

local function RefreshTalents()
  local found = {}
  local configID = C_ClassTalents and C_ClassTalents.GetActiveConfigID and C_ClassTalents.GetActiveConfigID()
  local config = configID and C_Traits.GetConfigInfo(configID)
  if not config then return end
  for _, treeID in ipairs(config.treeIDs or {}) do
    for _, nodeID in ipairs(C_Traits.GetTreeNodes(treeID) or {}) do
      local node = C_Traits.GetNodeInfo(configID, nodeID)
      -- A hero-tree node only counts while its sub-tree is the selected one.
      local live = node and node.activeEntry and (node.activeRank or 0) > 0
        and (not node.subTreeID or node.subTreeActive)
      if live then
        local entry = C_Traits.GetEntryInfo(configID, node.activeEntry.entryID)
        local def = entry and entry.definitionID and C_Traits.GetDefinitionInfo(entry.definitionID)
        if def and def.spellID then found[def.spellID] = true end
      end
    end
  end
  -- Keep the previous set if this read came back empty (tree not readable right now).
  if next(found) then talents = found end
end

local function HasTalent(spellID)
  if talents[spellID] then return true end
  if C_SpellBook and C_SpellBook.IsSpellKnown and plain(C_SpellBook.IsSpellKnown(spellID)) then return true end
  return IsPlayerSpell and IsPlayerSpell(spellID) or false
end

local function SnapshotSpells()
  if not rules or InCombatLockdown() then return end
  for token, ids in pairs(rules.spells) do
    local id = ids[1]
    local snap = snapshot[token] or {}
    local charges = C_Spell.GetSpellCharges(id)
    local duration = charges and plain(charges.cooldownDuration)
    snap.maxCharges = charges and plain(charges.maxCharges) or 1
    if not duration or duration <= 0 then
      -- GetSpellBaseCooldown is an old global the client may drop; the rules carry the
      -- base cooldown from simc's spell data for the spells whose timing matters.
      local base = GetSpellBaseCooldown and plain(GetSpellBaseCooldown(id))
      local model = rules.cooldownModel[token]
      duration = base and base > 0 and base / 1000 or (model and model.base) or nil
    end
    -- The client's base figure leaves out what talents take off it.
    local fixed = rules.cooldownModel[token]
    if fixed and fixed.model == "fixed" then
      duration = fixed.base - (fixed.cut and HasTalent(fixed.cut.talent) and fixed.cut.seconds or 0)
    end
    snap.duration = duration
    snapshot[token] = snap
  end
  local haste = plain(UnitSpellHaste("player")) or 0
  gcdMax = math.max(0.75, 1.5 / (1 + haste / 100))
end

local function LoadSpec()
  -- The bare globals are deprecated wrappers that are not always loaded.
  local spec = C_SpecializationInfo or {}
  local getIndex = spec.GetSpecialization or GetSpecialization
  local getInfo = spec.GetSpecializationInfo or GetSpecializationInfo
  local specIndex = getIndex and getIndex()
  local specID = specIndex and getInfo and getInfo(specIndex)
  rules = specID and HotsBBRotationRules and HotsBBRotationRules[specID] or nil
  META = rules and rules.meta or NO_META
  RUNIC_POWER = META.powerType
  BUILD = META.short .. " " .. META.build
  -- Each spec's readouts are its own: show this spec's, build them the first time it is played.
  for id, list in pairs(HBR.readoutsFor) do
    for _, st in ipairs(list) do if st.frame then pcall(st.frame.SetShown, st.frame, id == specID) end end
  end
  if rules and frame and not HBR.readoutsFor[specID] then
    readoutState = {}
    HBR.readoutsFor[specID] = readoutState
    local okR, errR = pcall(BuildReadouts)
    if not okR then readoutState.err = tostring(errR) end
  else
    readoutState = rules and HBR.readoutsFor[specID] or {}
  end
  wipe(snapshot); wipe(lastCast); wipe(prevGcd); wipe(buffStart); wipe(buffPending); wipe(buffStacks); wipe(counters); wipe(onGCD)
  lastPressAt = nil
  wipe(chargeCount)
  -- A different spec than before: nothing learned about the last one carries over, the
  -- /hbr why report included. (A loading screen or a talent change keeps the report.)
  if specID ~= HBR.loadedSpecID then
    HBR.loadedSpecID = specID
    HBR.ResetSpecState()
  end
  -- history and shownLog are kept: a loading screen must not empty the /hbr why report.
  if shownLog[1] then shownLog[1].label = "(loading screen or talent change)" end
  BuildSpellMaps()
  RefreshTalents()
  SnapshotSpells()
end

-- ── Cast tracking ────────────────────────────────────────────────────────────

local function SortedKeys(t)
  local keys = {}
  for key in pairs(t) do keys[#keys + 1] = key end
  table.sort(keys)
  return keys
end

local function Contains(list, value)
  if list then
    for _, v in ipairs(list) do if v == value then return true end end
  end
  return false
end

-- Barbed Shot and Kill Command charges, counted from my own casts because the client hides
-- the numbers. What it does reveal (nothing left / full / neither) corrects the count on
-- every read, so an error lasts at most one recharge.
local function RechargeTime(token)
  local snap = snapshot[token]
  local duration = snap and snap.duration
  if not duration then return nil end
  -- The GCD shrinks with haste exactly as these recharges do, and the client reveals it.
  if gcdLength and GetTime() - gcdLengthAt < 5 and gcdLength > 0.75 then
    duration = duration * gcdLength / gcdMax
  end
  return duration
end

local ReadCooldown, GCDLeft, GCDRunning
local CHARGE_GRACE = 0.3

-- When the client last really said a spell is on cooldown. During a GCD that is the last
-- SPELL_UPDATE_COOLDOWN, which does not fire when a cooldown simply runs out: a spell that
-- comes back mid-GCD keeps reading as down until the GCD ends.
local function DownSeenAt()
  return GCDRunning() and flagsAt or GetTime()
end

local function SyncCharges(token, depleted, recharging, max)
  local duration = RechargeTime(token)
  if not max or max < 2 or not duration then return nil end
  local now, c = GetTime(), chargeCount[token]
  if not recharging then
    c = { count = max }
    chargeCount[token] = c
    return c, duration
  end
  if not c then
    c = { count = depleted and 0 or 1, start = now } -- joined midway: assume it just began
    chargeCount[token] = c
  end
  -- Haste changed mid-recharge: what is done stays done, only the rest runs at the new pace.
  if c.start and c.duration and c.duration ~= duration then
    c.start = now - (now - c.start) * duration / c.duration
  end
  c.duration = duration
  if c.count >= max then
    -- No longer full: a cast is on its way to being confirmed.
    c.count, c.start, c.spentAt = max - 1, now, now
  end
  if depleted and c.count > 0 then
    c.count, c.spentAt = 0, now
  elseif not depleted and c.count == 0 then
    -- Seen coming back: the next recharge started when this one was due, as far as that fits
    -- between the last time it was seen down and now.
    c.count, c.start = 1, math.min(now, math.max(c.start + duration, c.downAt or now))
  end
  if depleted then c.downAt = DownSeenAt() end
  -- Should be back and was seen still down after that: stop predicting until it is.
  c.overdue = (depleted and c.downAt or now) > c.start + duration + CHARGE_GRACE
  return c, duration
end

-- Every spell, every time: a change nobody looked at would be dated wrong later.
local function SyncAllCharges()
  if not rules then return end
  for token, ids in pairs(rules.spells) do
    local depleted, recharging, max = ReadCooldown(ids[1])
    SyncCharges(token, depleted, recharging, max)
  end
end

-- [spellID] = when its button was last seen glowing (kept current while it glows).
local glowLastOn = {}
local glowOneAt = {} -- [glow name] = when a two-stack proc was last certainly at one (see GlowStacks)
local glowNow = {}

-- The proc was up for a cast that has just gone off: glowing now, or until a moment ago.
local function GlowAtCast(name)
  local glow = rules.glows and rules.glows[name]
  local now = GetTime()
  for _, id in ipairs(glow and glow.spells or {}) do
    if glowNow[id] or (glowLastOn[id] and now - glowLastOn[id] < 1.0) then return true end
  end
  return false
end

local function CountChargeSpent(token)
  local c = chargeCount[token]
  if c then
    local now = GetTime()
    if c.spentAt and now - c.spentAt < 0.5 then
      c.spentAt = nil -- already taken off when the client's flags changed
    else
      if not c.start then c.start = now end
      local due = c.start + (c.duration or 0)
      if c.count == 0 and due - now < 0.5 then
        -- Pressed the moment it came back, before that was seen: the next recharge has
        -- been running since then. (Due much later means a reset, which keeps the progress.)
        c.start = math.min(now, due)
      end
      c.count = math.max(0, c.count - 1)
    end
  end
  for _, cut in ipairs(rules.rechargeCuts or {}) do
    local other = cut.cast == token and chargeCount[cut.spell]
    if other and other.start and (not cut.talent or HasTalent(cut.talent))
      and (not cut.glow or GlowAtCast(cut.glow)) then
      -- A cut marked hasted shrinks with haste like the recharge itself (GCD / 1.5 is the haste factor).
      other.start = other.start - cut.seconds * (cut.hasted and (gcdLength or gcdMax) / 1.5 or 1)
    end
  end
end

-- Set further down, once enemies can be counted.
-- A buff timed from my own cast is still running.
local function BuffTimerUp(name, now)
  local buff, start = rules.buffs[name], buffStart[name]
  return buff and start and now - start < buff.duration or false
end

local unknownCasts = {} -- my recent casts that matched no rotation spell, for /hbr why

-- What a cast of `token` does to the stacks counted in rules.counters.
local autoCasts = 0 -- casts the game made for me this session (rules.autoCast), for /hbr why
local function UpdateCounters(token, now, auto)
  for name, counter in pairs(rules.counters or {}) do
    local s = counters[name] or { lo = 0, hi = 0 }
    counters[name] = s
    if s.at and now - s.at > counter.duration then s.lo, s.hi = 0, 0 end
    for _, spend in ipairs(counter.spend) do
      if spend.cast == token then
        s.lo, s.hi = math.max(0, s.lo - spend.n), math.max(0, s.hi - spend.n)
      end
    end
    for _, gain in ipairs(counter.gain) do
      -- A gain can depend on a buff of mine being up (Sweeping Strikes) and on how many
      -- enemies are in reach.
      -- A cast the game made for me can be left out (Bladestorm's Mortal Strikes add no
      -- Collateral Damage).
      if gain.cast == token and not (auto and gain.pressOnly) and (not gain.talent or HasTalent(gain.talent))
        and (not gain.whileBuff or BuffTimerUp(gain.whileBuff, now))
        and (not gain.minEnemies or (EnemyCountNow and EnemyCountNow() or 1) >= gain.minEnemies) then
        s.lo, s.hi = math.min(counter.max, s.lo + gain.min), math.min(counter.max, s.hi + gain.max)
        s.at = now
      end
    end
  end
end

local function OnPlayerCast(spellID)
  if not rules then return end
  local id = plain(spellID)
  -- One press can report several casts: each weapon's hit, or glaives a talent throws for
  -- you. Only the spell's own ID counts as a press here, and only once per press.
  local token = id and idToToken[id]
  if not token then
    local over = id and C_Spell.GetOverrideSpell and plain(C_Spell.GetOverrideSpell(id))
    token = over and over ~= id and idToToken[over] or nil
  end
  if token and lastCast[token] and GetTime() - lastCast[token] < 0.5 then return end
  if not token then
    -- A cast that is no button of the rotation can still start a buff (Unity Within).
    for name, buff in pairs(rules.buffs) do
      if id and Contains(buff.gainIds, id) then buffStart[name] = GetTime(); buffPending[name] = nil end
    end
    -- Procs fire many of these; keep one line per spell, with a count.
    local count = 1
    for i, u in ipairs(unknownCasts) do
      if id and u.id == id then count = u.count + 1; table.remove(unknownCasts, i) break end
    end
    table.insert(unknownCasts, 1, { id = id, name = id and SpellName(id), at = GetTime(), gcd = GCDLeft(), count = count })
    unknownCasts[13] = nil
    return
  end
  -- A spell a talent made passive still reports casts (Remorseless Winter with Frozen
  -- Dominion pulses about once a second); those are not presses.
  local passive = rules.passiveWith and rules.passiveWith[token]
  if passive and HasTalent(passive) then return end
  local now = GetTime()
  -- A cast the game makes for me (Bladestorm's free Mortal Strikes): it uses up what a real
  -- one would, but it is not a press and starts no cooldown of its own. A "free" one uses
  -- up nothing either (Fury's Bladestorm Bloodbaths leave the Whirlwind charges alone).
  local auto = rules.autoCast and rules.autoCast[token]
  local trigger = auto and lastCast[auto.after]
  if trigger and now - trigger < auto.seconds * (auto.hasted and (gcdLength or gcdMax) / 1.5 or 1) + 0.3 then
    if not auto.free then UpdateCounters(token, now, true) end
    autoCasts = autoCasts + 1
    return
  end
  lastCast[token] = now
  -- A button and the spell it turns into share one cooldown (Thunder Clap and Thunder
  -- Blast): a press of either starts it for both.
  for base, turned in pairs(rules.hiddenBy or {}) do
    if turned == token then lastCast[base] = now elseif base == token and rules.spells[turned] then lastCast[turned] = now end
  end
  lastPressAt = now
  -- Using one of a two-stack proc: if it stays lit there is exactly one left from now.
  for name, glow in pairs(rules.glows or {}) do
    if glow.second and glow.spender == token and glowOneAt[name] then glowOneAt[name] = now end
  end
  -- Pressing something else while the icon has been on a cooldown for a moment: saving it.
  saved[token] = nil
  local showing = shownLog[1]
  if showing and showing.label ~= token and rules.holdable and rules.holdable[showing.label] and now - showing.since >= 0.5
    and now - refreshedAt < 0.5 then -- only an icon that is being kept up to date counts
    if passed.token ~= showing.label then passed.token, passed.presses = showing.label, 0 end
    passed.presses = passed.presses + 1
    if passed.presses >= HOLD_AFTER and not saved[showing.label] then
      saved[showing.label] = true
      RecLine("saving %s: passed over %d times, the icon moves on", showing.label, passed.presses)
    end
  else
    passed.token, passed.presses = nil, 0
  end
  wipe(heldShort) -- whatever was short before this cast paid or brought focus is out of date
  CountChargeSpent(token)
  local press = { token = token, at = now }
  table.insert(history, 1, press)
  -- The icon moves on as soon as the press starts the GCD, before the cast is confirmed,
  -- so look up what it showed when that GCD began.
  local left = GCDLeft()
  local began = left > 0 and now + left - (gcdLength or gcdMax) or now
  -- A press off the GCD (Avatar) lands in the middle of someone else's GCD: that GCD began
  -- with the press before, so judge this one by what the icon shows now.
  if now - began > 0.3 then began = now end
  -- A spell with a cast time was "pressed" when its cast began.
  local atStart = castBegan.token == token and now - castBegan.at < 8 and castBegan.shown or nil
  if atStart then began = castBegan.at end
  if castBegan.token == token and not castBegan.empower then castBegan.open = false end
  for _, shown in ipairs(shownLog) do
    if atStart then shown = atStart end
    if atStart or shown.since < began - 0.02 then
      press.shown, press.source, press.targets = shown.label, shown.source, shown.targets
      press.shownFor = began - shown.since
      break
    end
  end
  history[31] = nil
  RecLine("press %s; icon %s for %.1fs (%s), %s", token, tostring(press.shown or "nothing"), press.shownFor or 0,
    tostring(press.source or "-"), tostring(press.targets or "-"))
  table.insert(prevGcd, 1, token)
  prevGcd[4] = nil
  for name, buff in pairs(rules.buffs) do
    local up = buffStart[name] and now - buffStart[name] < buff.duration
    if Contains(buff.lose, token) then buffStart[name], buffStacks[name], up = nil, nil, false end
    -- A buff that starts when the one a cast gave is used up: by the next press, or by
    -- itself a few seconds on (Unity Within after Celestial Conduit).
    if buff.pending and (not buff.talent or HasTalent(buff.talent)) then
      if token == buff.pending.cast then buffPending[name] = now
      elseif buffPending[name] then buffStart[name], buffPending[name] = now, nil end
    end
    -- Casts that make a running buff last longer (Ebon Might).
    for _, more in ipairs(buff.extend or {}) do
      if Contains(more.casts, token) and (not buff.talent or HasTalent(buff.talent)) then
        if up then buffStart[name] = buffStart[name] + ExtendSeconds(buff, more)
        -- A cast that puts a short one up when there is none (Breath of Eons).
        elseif more.starts then buffStart[name], up = now - (buff.duration - more.seconds), true end
      end
    end
    if Contains(buff.gain, token) and (not buff.talent or HasTalent(buff.talent)) then
      buffStacks[name] = math.min(buff.maxStacks or 1, (up and buffStacks[name] or 0) + 1)
      -- A bleed refreshed early keeps some of what was left (Rend: up to 30% of its
      -- length), so the new timer starts that much "later".
      local carry = up and buff.carry and math.min(buff.carry, buff.duration - (now - buffStart[name])) or 0
      buffStart[name] = now + math.max(0, carry)
    end
  end
  UpdateCounters(token, now)
end

-- ── Reading combat state ─────────────────────────────────────────────────────

-- The client documents isOnGCD as trustworthy only while SPELL_UPDATE_COOLDOWN is being
-- handled, so it is recorded there instead of being read whenever the icon refreshes.
local function RecordGCDFlags()
  if not rules then return end
  flagsAt = GetTime()
  for _, ids in pairs(rules.spells) do
    for _, id in ipairs(ids) do
      local cd = C_Spell.GetSpellCooldown(id)
      onGCD[id] = cd and plain(cd.isOnGCD) == true or false
    end
  end
end

-- true / false, or nil when the client does not answer.
function GCDRunning()
  local cd = C_Spell.GetSpellCooldown(GCD_SPELL)
  return cd and plain(cd.isActive)
end

-- Seconds until the next press is possible, and whether that is the client's own figure.
-- Where the client hides it, it is counted from my last cast with the pre-fight GCD length,
-- which runs slightly long while haste procs are up.
function GCDLeft()
  if GCDRunning() ~= true then return 0, true end
  local ok, left = pcall(function()
    return plain(C_Spell.GetSpellCooldownDuration(GCD_SPELL):GetRemainingDuration())
  end)
  local gotTotal, total = pcall(function()
    return plain(C_Spell.GetSpellCooldownDuration(GCD_SPELL):GetTotalDuration())
  end)
  if gotTotal and type(total) == "number" and total > 0 and total <= 1.5 then
    -- One sample per GCD, and the length taken is the middle of the last few: a single
    -- odd one (the half-second left after releasing an empowered spell) must not read as
    -- a burst of haste, or every hasted recharge runs a third early.
    local now = GetTime()
    local began = ok and type(left) == "number" and now - (total - left) or now
    if not gcdSampleAt or math.abs(began - gcdSampleAt) > 0.2 then
      gcdSampleAt = began
      table.insert(gcdSamples, 1, total)
      gcdSamples[8] = nil
      local sorted = { unpack(gcdSamples) }
      table.sort(sorted)
      gcdLength = sorted[math.floor((#sorted + 1) / 2) + (#sorted % 2 == 0 and 1 or 0)]
    end
    gcdLengthAt = now
  end
  if ok and type(left) == "number" then return math.min(math.max(left, 0), 1.5), true end
  if not lastPressAt then return 0, false end
  return math.min(math.max(lastPressAt + gcdMax - GetTime(), 0), gcdMax), false
end

-- depleted: no charge left / on a real cooldown (the GCD does not count: the icon should
-- already show the next press while the GCD rolls). recharging: below max charges.
function ReadCooldown(id)
  local depleted, recharging, maxCharges = false, false, nil
  local cd = C_Spell.GetSpellCooldown(id)
  if cd then
    local active = plain(cd.isActive)
    if active == nil then
      local duration = plain(cd.duration)
      active = duration ~= nil and duration > 1.5
    end
    local gcdOnly = onGCD[id]
    if gcdOnly == nil then gcdOnly = plain(cd.isOnGCD) == true end
    -- A recorded flag outlives its GCD; once none is running, "active" is a real cooldown.
    if gcdOnly and GCDRunning() == false then gcdOnly = false end
    depleted = active and not gcdOnly or false
  end
  local charges = C_Spell.GetSpellCharges(id)
  if charges then
    maxCharges = plain(charges.maxCharges)
    recharging = plain(charges.isActive) == true
  end
  return depleted, recharging or depleted, maxCharges
end

-- The client's own cooldown figures for a spell, as they will stand when the next press
-- lands. Every field is nil where the client hides it. ready: castable by then.
-- Charges the client hides are estimated (estimated = true). One due within QUEUE_SLACK of
-- the press counts as ready: the game queues a press made that early.
local usableLatch = {}
-- [token] = true / "short" / false: what the game said of each button the last time no
-- button-locking buff (rules.forecastOnly: Bladestorm) was up. While one spins, the game
-- calls nearly everything unusable, which says nothing about the moment it ends.
local usableBefore = {}
local QUEUE_SLACK = 0.1
local function ExactCooldown(token, id)
  local depleted, recharging, maxCharges = ReadCooldown(id)
  local exact = {}
  local wait = (GCDLeft())
  if depleted then
    local ok, left = pcall(function()
      return plain(C_Spell.GetSpellCooldownDuration(id, true):GetRemainingDuration())
    end)
    if ok and type(left) == "number" and left > 0 then -- 0 would contradict "on cooldown"
      exact.remains = math.max(0, left - wait)
      exact.ready = exact.remains == 0
    end
  end
  local info = C_Spell.GetSpellCharges(id)
  local current, max = info and plain(info.currentCharges), info and plain(info.maxCharges)
  local start, duration = info and plain(info.cooldownStartTime), info and plain(info.cooldownDuration)
  if current and max and start and duration and duration > 0 then
    local charges = current
    if current < max then
      charges = current + math.max(0, GetTime() + wait - start) / duration
    end
    exact.charges = math.min(max, charges)
    exact.fullRecharge = (max - exact.charges) * duration
  else
    local c, recharge = SyncCharges(token, depleted, recharging, maxCharges)
    if c and c.start and recharging and not c.overdue then
      local left = math.max(0, c.start + recharge - GetTime() - wait)
      if left <= QUEUE_SLACK then left = 0 end
      exact.estimated = true
      exact.charges = math.min(maxCharges, c.count + math.max(0, 1 - left / recharge))
      exact.fullRecharge = left + (maxCharges - c.count - 1) * recharge
      if depleted and not exact.remains then
        exact.remains = left
        exact.ready = left == 0
      end
    end
  end
  -- A single cooldown the rules can time from my cast (Bestial Wrath, Wild Thrash).
  local model, cast = rules.cooldownModel[token], lastCast[token]
  if depleted and not exact.remains and model and cast and not model.min then
    local length = snapshot[token] and snapshot[token].duration
    if model.model == "hasted" then length = model.base * (gcdLength or gcdMax) / 1.5 end
    -- A buff of mine that halves this cooldown while it is up (Avatar and Thunder Clap).
    local half = model.halfDuring and rules.buffs[model.halfDuring]
    if length and half and buffStart[model.halfDuring] and GetTime() - buffStart[model.halfDuring] < half.duration then
      length = length / 2
    end
    if length and DownSeenAt() < cast + length + CHARGE_GRACE then
      local left = math.max(0, cast + length - GetTime() - wait)
      if left <= QUEUE_SLACK then left = 0 end
      exact.estimated, exact.remains, exact.ready = true, left, left == 0
    end
  end
  return exact
end

-- A cooldown that is better pressed just after another one (rules.waitFor: on a pack
-- Bladestorm waits when Colossus Smash is a few seconds from ready). The game hides the time
-- left, so the leader's length is learned: from my cast to the moment its button comes back.
local leaderDown = {}   -- [token] = true while the leader was last seen on cooldown
local function LeaderLength(token, typical)
  local seen = db and db.cooldownLengths and db.cooldownLengths[token]
  if not seen or #seen == 0 then return typical end
  local sorted = { unpack(seen) }
  table.sort(sorted)
  return sorted[math.ceil(#sorted / 2)]
end
local function WatchLeaders()
  if not rules or not rules.waitFor then return end
  for _, wait in pairs(rules.waitFor) do
    local token, ids = wait.leader, rules.spells[wait.leader]
    local down = ids and ReadCooldown(ids[1]) or false
    if leaderDown[token] and not down and lastCast[token] and db then
      local length = GetTime() - lastCast[token]
      if length > wait.typical * 0.5 and length < wait.typical * 1.6 then
        db.cooldownLengths = db.cooldownLengths or {}
        local seen = db.cooldownLengths[token] or {}
        seen[#seen + 1] = length
        while #seen > 7 do table.remove(seen, 1) end
        db.cooldownLengths[token] = seen
      end
    end
    leaderDown[token] = down
  end
end
-- Seconds until the leader is expected back if `token` should wait for it, else nil.
local function WaitingFor(token)
  local wait = rules and rules.waitFor and rules.waitFor[token]
  if not wait or saved[wait.leader] then return nil end -- a saved leader is not coming
  if wait.minEnemies and (EnemyCountNow and EnemyCountNow() or 1) < wait.minEnemies then return nil end
  local ids, cast = rules.spells[wait.leader], lastCast[wait.leader]
  if not ids or not cast or not ReadCooldown(ids[1]) then return nil end
  local exact = ExactCooldown(wait.leader, ids[1])
  local left = exact.remains
  if not left then
    -- The length varies (rage spent shortens Colossus Smash), so an overdue leader that the
    -- game still shows on cooldown is simply a slow one: keep waiting, it is the last few
    -- seconds either way. Only past its longest possible length is my cast time wrong.
    if GetTime() - cast > wait.longest then return nil end
    left = math.max(0, cast + LeaderLength(wait.leader, wait.typical) - GetTime())
  end
  if left <= wait.within then return left end
  return nil
end

-- Training dummies only carry the in-combat flag on and off, so the flag alone makes the count
-- jump around (and stay at 1 until something cleaves them). Outside instances, neutral mobs
-- that share the target's name count without it. Neutral only: hostile neighbours that are
-- not fighting are packs nobody pulled.
local function NeutralLookalikeName()
  if IsInInstance and IsInInstance() then return nil end
  if not plain(UnitExists("target")) or not plain(UnitCanAttack("player", "target")) then return nil end
  if plain(UnitReaction("target", "player")) ~= 4 then return nil end
  return plain((UnitName("target")))
end

-- One nameplate: is it counted, and what the client said about it (nil = would not say).
local function ReadNameplate(unit, lookalike)
  local info = {
    hostile = plain(UnitCanAttack("player", unit)),
    fighting = plain(UnitAffectingCombat(unit)),
    dead = plain(UnitIsDead(unit)),
    reaction = plain(UnitReaction(unit, "player")),
    name = plain((UnitName(unit))),
  }
  info.lookalike = lookalike ~= nil and info.reaction == 4 and info.name == lookalike
  -- A flag the client will not reveal (nil) is not a "no": count the unit rather than
  -- quietly collapsing to one target, which would switch the whole rotation to the
  -- single-target list. The label shows a "?" while that is happening.
  info.counted = info.hostile ~= false and info.dead ~= true
    and (info.fighting ~= false or info.lookalike)
  info.unreadable = info.hostile == nil or info.fighting == nil
  return info
end

-- The list switches to its AoE rules at three enemies. The ones that matter are those
-- standing together where the fight is. No distance is readable, but "is this unit in
-- range of the spec's melee strike" (rules.rangeSpell) is.
-- A spec whose pet does the fighting (rules.pet) measures from the pet instead: "is this unit
-- in range of my pet's short-range attack". Claw, Bite and Smack reach 5 yards, so a mob at
-- the edge of a 10 yard cleave can be missed; the longest pet attack up to rules.pet.radius
-- is preferred, and rules.pet.memory keeps a mob counted for longer after it was last in reach.
local PET_COUNT_HOLD = 3 -- seconds to keep the last count while running to a new target
local NEAR_PET_MEMORY = 3 -- seconds a mob stays counted after it was last in melee range
local petAttacks         -- { { name, range, check = function(unit) } }, longest first; nil = rescan
local petCount, petCountAt, petCountMode
local nearPetAt = {}       -- [nameplate unit] = when it was last in melee range
local petCheckWorks = false -- the range check has given a usable answer this session

-- A button that has turned into another spell (Arms: Execute into Sudden Death's) stops answering
-- the range question under its own id, so ask each melee strike (META.rangeExtra) and whatever it
-- has turned into, and take the first answer.
local function InMelee(unit)
  local first = rules and rules.rangeSpell
  if not (first and C_Spell.IsSpellInRange) then return nil end
  local sawFalse = false
  local function ask(id)
    if not id then return nil end
    local r = plain(C_Spell.IsSpellInRange(id, unit))
    if r == true or r == 1 then return true end
    if r ~= nil then sawFalse = true end
    return nil
  end
  local function askBoth(id)
    if ask(id) then return true end
    local over
    if C_Spell.GetOverrideSpell then
      local ok, o = pcall(C_Spell.GetOverrideSpell, id)
      if ok then over = plain(o) end
    end
    if over and over ~= id and ask(over) then return true end
    return nil
  end
  if askBoth(first) then return true end
  for _, id in ipairs(META.rangeExtra) do
    if askBoth(id) then return true end
  end
  if sawFalse then return false end
  return nil
end

local function ScanPetAttacks()
  petAttacks = {}
  local bank = Enum and Enum.SpellBookSpellBank and Enum.SpellBookSpellBank.Pet
  local book = C_SpellBook
  if not (bank and book and book.HasPetSpells and book.GetSpellBookItemInfo and book.IsSpellBookItemInRange) then return end
  local onBar = C_ActionBar and C_ActionBar.IsActionInRange or IsActionInRange
  for index = 1, plain((book.HasPetSpells())) or 0 do
    local item = book.GetSpellBookItemInfo(index, bank)
    local id = item and not plain(item.isPassive) and plain(item.spellID)
    local info = id and C_Spell.GetSpellInfo(id)
    local range = info and plain(info.maxRange)
    if range and range > 0 and range <= rules.pet.radius then
      local name = SpellName(id) or tostring(id)
      petAttacks[#petAttacks + 1] = { name = name .. " (pet spellbook)", range = range,
        check = function(unit) return plain(book.IsSpellBookItemInRange(index, bank, unit)) end }
      local slots = onBar and C_ActionBar and C_ActionBar.FindSpellActionButtons and C_ActionBar.FindSpellActionButtons(id)
      for _, slot in ipairs(slots or {}) do
        petAttacks[#petAttacks + 1] = { name = name .. " (action bar)", range = range,
          check = function(unit) return plain(onBar(slot, unit)) end }
      end
    end
  end
  table.sort(petAttacks, function(a, b)
    if a.range ~= b.range then return a.range > b.range end
    return a.name < b.name
  end)
end

-- The range check to count with, or nil. It is trusted only while it says the current
-- target is in range: that proves the check works at all, and that I am in the pack.
local function PetRangeCheck()
  if not plain(UnitExists("target")) or not plain(UnitCanAttack("player", "target")) then return nil end
  if rules and rules.pet then
    if not plain(UnitExists("pet")) or plain(UnitIsDead("pet")) then return nil end
    if not petAttacks then ScanPetAttacks() end
    for _, attack in ipairs(petAttacks) do
      if attack.check("target") == true then return attack end
    end
    return nil
  end
  if InMelee("target") == true then return { name = META.rangeName .. "'s range", check = InMelee } end
  return nil
end

-- Unit tokens rather than fields on the nameplate frames, which are Blizzard's to rename.
-- visit(unit, info) is called for every nameplate, for the /hbr why report.
local function AutoCountEnemies(visit)
  local n = 0
  local mode = "every nameplate in the fight"
  local gotAttack, attack = pcall(PetRangeCheck)
  if not gotAttack then attack = nil end
  local ok = pcall(function()
    local unreadable = false
    if attack then petCheckWorks = true end
    -- Unflagged lookalikes may be dummies across the room, so the pet's range check has to
    -- vouch for them. Where that check has never worked the name is all there is to go on,
    -- and then only during a fight.
    local lookalike = (attack or not petCheckWorks and plain(UnitAffectingCombat("player")))
      and NeutralLookalikeName() or nil
    for i = 1, 40 do
      local unit = "nameplate" .. i
      if plain(UnitExists(unit)) then
        local info = ReadNameplate(unit, lookalike)
        if info.unreadable then unreadable = true end
        if attack then
          info.nearPet = attack.check(unit)
          -- nil is "could not check", not "far away".
          -- The attack reaches half as far as the cleave and the pet moves around in a pack,
          -- so a mob that was in reach a moment ago still counts.
          if info.nearPet then
            nearPetAt[unit] = GetTime()
          elseif info.nearPet == false then
            info.recently = nearPetAt[unit] ~= nil and GetTime() - nearPetAt[unit] < (rules.pet and rules.pet.memory or NEAR_PET_MEMORY)
            if not info.recently then info.counted = false end
          end
        end
        if info.counted then n = n + 1 end
        if visit then visit(unit, info) end
      end
    end
    countReadable = not unreadable
  end)
  if not ok then countReadable = false end
  if not ok or n < 1 then n = 1 end
  local now = GetTime()
  if attack and ok then
    petCount, petCountAt = n, now
    mode = (rules.pet and "near the pet, by " or "in melee, by ") .. attack.name
  elseif petCount and now - petCountAt < PET_COUNT_HOLD and (not rules.pet or plain(UnitExists("pet"))) then
    n, mode = petCount, rules.pet and "near the pet, held while it changes target" or "in melee, held while changing target"
  end
  petCountMode = mode
  return n
end

local function CountEnemies()
  if type(db.enemies) == "number" then return db.enemies end
  return AutoCountEnemies()
end
EnemyCountNow = CountEnemies

-- ── Spec reads ──────────────────────────────────────────────────────────────

local glowSeen = {}      -- [spellID] = true while a glow-show event stands for it
-- The marks the game draws around my character for a proc (spell activation overlays). Which
-- sides are lit may say how many stacks a proc has, so they are noted for /hbr why and the
-- fight recording until that is known.
local overlaySeen = false -- any mark event at all this session
local overlayNow = {}    -- [spellID or "?"] = { where = { "LEFT", ... }, at = time, gone = time }
-- An "off" with no spell is the game hiding every mark; the ones still up are drawn again at
-- once (seen with Fire's Heating Up and Pyroclasm, and how Blizzard's own overlay code reads
-- it). A mark not drawn again within a moment is gone.
HBR.MarkLit = function(o)
  return o ~= nil and (not o.gone or GetTime() - o.gone < 0.1)
end
local overlayLog = {}    -- newest first
local function ShowText(v) local ok, t = pcall(tostring, v) return ok and t or "?" end
local function OverlayEvent(shown, ...)
  local n = select("#", ...)
  local parts = {}
  for i = 1, math.min(n, 7) do parts[i] = ShowText((select(i, ...))) end
  local id = plain((select(1, ...)))
  local key = id or "?"
  local text = ("%s %s (%s)"):format(shown and "on" or "off", id and (SpellName(id) or id) or "?", table.concat(parts, ", "))
  overlaySeen = true
  if shown then
    local o = overlayNow[key]
    if not o or o.gone then o = { where = {} } overlayNow[key] = o end
    table.insert(o.where, parts[3] or "?")
    o.at = GetTime()
  elseif id then
    overlayNow[key] = nil
  else
    for k, o in pairs(overlayNow) do
      if o.gone and GetTime() - o.gone >= 0.1 then overlayNow[k] = nil else o.gone = o.gone or GetTime() end
    end
  end
  -- The game sends "off" in bursts with nothing attached: one line for a burst, and the "on"
  -- events are never pushed out by them.
  local last = overlayLog[1]
  if last and last.text == text and GetTime() - last.at < 0.5 then
    last.n = (last.n or 1) + 1
  else
    table.insert(overlayLog, 1, { at = GetTime(), text = text, on = shown })
    local offs = 0
    for i = #overlayLog, 1, -1 do
      if not overlayLog[i].on then offs = offs + 1 end
    end
    for i = #overlayLog, 1, -1 do
      if (not overlayLog[i].on and offs > 6) then table.remove(overlayLog, i); offs = offs - 1 end
    end
    overlayLog[41] = nil
  end
  RecLine("overlay %s", text)
end
local glowEvents = 0     -- glow events seen this session (0 = the events may not reach addons)
-- Every button glow and every rotation button turning into another spell this session, by
-- spell: what a buff the addon does not read yet shows of itself (/hbr why lists them).
local seenGlows, seenTurns, lastTurn = {}, {}, {}
local function NoteSeen(list, key, name, on)
  local e = list[key] or { name = name, on = 0, off = 0 }
  list[key] = e
  if on then e.on = e.on + 1 else e.off = e.off + 1 end
  e.at = GetTime()
end
local powerMaxSnap -- the spec's power cap, read out of combat
-- RUNIC_POWER (declared at the top) is the spec's power; the name is a leftover from the
-- Death Knight addons.

-- true / false, or nil when the client will not say.
local function Overlayed(id)
  local api = C_SpellActivationOverlay and C_SpellActivationOverlay.IsSpellOverlayed or IsSpellOverlayed
  if not api then return nil end
  local ok, r = pcall(api, id)
  if not ok then return nil end
  r = plain(r)
  if r == nil then return nil end
  return r == true
end

-- Has the button turned into the proc's spell? true / false, or nil when the client will not say.
local function OverrideIs(o)
  if not o or not (C_Spell and C_Spell.GetOverrideSpell) then return nil end
  local any
  for _, base in ipairs(o.bases) do
    local ok, id = pcall(C_Spell.GetOverrideSpell, base)
    id = ok and plain(id) or nil
    if type(id) == "number" then
      -- "any": whatever the button has turned into, when only one thing can take it over.
      if id == o.to or (o.any and id ~= base) then return true end
      any = true
    end
  end
  if any then return false end
  return nil
end

-- A hidden stack count kept from my own casts, as a range.
local function CounterRange(name)
  local counter, s = rules.counters and rules.counters[name], counters[name]
  if not counter or not s then return 0, 0 end
  if s.at and GetTime() - s.at > counter.duration then s.lo, s.hi = 0, 0 end
  return s.lo, s.hi
end

-- Stacks a proc could have, as a range: up -> 1..max, not up -> 0. Asked in order: has the
-- button turned into the proc's spell, is it glowing, and last the timer from my own casts.
-- A proc that stacks to two shows the same glow for one and for two. How long it has been
-- since it was certainly one (it appeared, or I used one and it stayed lit) is the best
-- guide: glow.second seconds on, a second one has usually arrived.
local GlowStacksRaw
local function GlowStacks(name)
  local lo, hi = GlowStacksRaw(name)
  local glow = rules.glows and rules.glows[name]
  -- A proc the game draws one mark around the character for per stack (Essence Burst): the
  -- marks that are lit are the stacks. Only believed while the button glows too.
  if glow and glow.marks and overlaySeen and lo > 0 then
    local n = 0
    for _, id in ipairs(glow.marks) do if HBR.MarkLit(overlayNow[id]) then n = n + 1 end end
    if n > 0 then return n, n end
  end
  if not glow or not glow.second then return lo, hi end
  if hi == 0 then glowOneAt[name] = nil return lo, hi end
  if lo == 0 then return lo, hi end -- may or may not be up: nothing to time
  local now = GetTime()
  if not glowOneAt[name] then glowOneAt[name] = now end
  if now - glowOneAt[name] >= glow.second then return 2, 2 end
  return 1, 1
end

GlowStacksRaw = function(name)
  local glow = rules.glows and rules.glows[name]
  if not glow then return 0, 0 end
  local over = OverrideIs(glow.override)
  if over == true then return 1, glow.max end
  local answered = over == false
  for _, id in ipairs(glow.spells) do
    local r = Overlayed(id)
    if r == true then return 1, glow.max end
    if r == false then answered = true end
  end
  if answered then return 0, 0 end
  -- The direct question went unanswered: fall back to the show/hide events, if any arrive.
  if glowEvents > 0 and #glow.spells > 0 then
    for _, id in ipairs(glow.spells) do
      if glowSeen[id] then return 1, glow.max end
    end
    return 0, 0
  end
  local buff = glow.buff and rules.buffs[glow.buff]
  if buff then
    local start = buffStart[glow.buff]
    if start and GetTime() - start < buff.duration then return 1, glow.max end
    return 0, 0
  end
  return 0, glow.max
end

-- Runes ready for the next press. Exact when the client gives each rune's cooldown;
-- only Death Knights have them.
local function RuneCount()
  if not rules.runeSpell then return 0, 0, true end
  local wait, now = (GCDLeft()), GetTime()
  if GetRuneCooldown then
    local n, readable = 0, true
    for i = 1, 6 do
      local ok, start, duration, ready = pcall(GetRuneCooldown, i)
      start, duration, ready = plain(start), plain(duration), plain(ready)
      if not ok or ready == nil then readable = false break end
      if ready == true or (start and duration and start + duration <= now + wait) then n = n + 1 end
    end
    if readable then return n, n, true end
  end
  local usable, short = C_Spell.IsSpellUsable(rules.runeSpell)
  usable, short = plain(usable), plain(short)
  if usable == true then return rules.runeCost, 6, false end
  if usable == false and short == true then return 0, rules.runeCost - 1, false end
  return 0, 6, false
end

local function PowerMax() return powerMaxSnap or 100 end

-- The spec's power now. Exact when the client gives it. Otherwise it is bracketed by which of the
-- spells in rules.powerAnchors are affordable: one that is says "at least its cost", one
-- that is not for lack of power says "less than its cost".
local anchorCost = {} -- [spellID] = cost read out of combat
local function PowerRange()
  local p = plain(UnitPower("player", RUNIC_POWER))
  if type(p) == "number" then return p, p, true end
  local lo, hi = 0, PowerMax()
  for _, anchor in ipairs(rules.powerAnchors or {}) do
    if (not anchor.talent or HasTalent(anchor.talent)) and not (anchor.freeGlow and select(2, GlowStacks(anchor.freeGlow)) > 0) then
      local cost = anchorCost[anchor.spell] or anchor.cost
      local usable, short = C_Spell.IsSpellUsable(anchor.spell)
      usable, short = plain(usable), plain(short)
      if usable == true and not anchor.onlyBelow then lo = math.max(lo, cost)
      elseif usable == false and short == true then hi = math.min(hi, cost - 1) end
    end
  end
  if lo > hi then lo = hi end -- "not enough for it" outranks "enough for that"
  return lo, hi, false
end

local function SnapshotPower()
  if not rules or InCombatLockdown() then return end
  local max = plain(UnitPowerMax("player", RUNIC_POWER))
  if type(max) == "number" and max > 0 then powerMaxSnap = max end
  for _, anchor in ipairs(rules.powerAnchors or {}) do
    local costs = C_Spell.GetSpellPowerCost and C_Spell.GetSpellPowerCost(anchor.spell)
    for _, cost in ipairs(costs or {}) do
      local kind, amount = plain(cost.type), plain(cost.cost)
      if kind == RUNIC_POWER and type(amount) == "number" and amount > 0 then anchorCost[anchor.spell] = amount end
    end
  end
end

local LeftAtNextPress
-- One line of what the addon believes, kept with each icon change for /hbr why.
local function StateLine()
  if not rules then return "" end
  local function range(lo, hi, exact) return lo == hi and tostring(lo) or (lo .. "-" .. hi) end
  local parts = {}
  for _, name in ipairs(SortedKeys(rules.glows or {})) do
    local lo, hi = GlowStacks(name)
    if hi > 0 then parts[#parts + 1] = name .. " " .. range(lo, hi) end
  end
  for _, name in ipairs(SortedKeys(rules.counters or {})) do
    parts[#parts + 1] = name .. " " .. range(CounterRange(name))
  end
  local nlo, nhi = RuneCount()
  local plo, phi = PowerRange()
  if rules.runeSpell then parts[#parts + 1] = "runes " .. range(nlo, nhi) end
  parts[#parts + 1] = META.power .. " " .. range(plo, phi)
  if rules.atNextPress then parts[#parts + 1] = ("%s left at next press %.1f"):format(rules.atNextPress.label, LeftAtNextPress()) end
  return table.concat(parts, ", ")
end

-- What the client lets this addon read, for /hbr why. The first dummy test is to find out.
local function ProbeReport()
  local out = {}
  if not rules then return out end
  out[#out + 1] = META.short .. " reads (what the game lets the addon see right now):"
  if rules.resourceType then
    local v, m = plain(UnitPower("player", rules.resourceType)), plain(UnitPowerMax("player", rules.resourceType))
    local s = IsStealthed and select(2, pcall(IsStealthed))
    out[#out + 1] = ("  %s: %s of %s; stealthed: %s"):format(rules.resourceName or "resource", v == nil and "hidden" or tostring(v),
      m == nil and "hidden" or tostring(m), plain(s) == nil and "hidden" or tostring(plain(s)))
  end
  for _, name in ipairs(SortedKeys(rules.glows or {})) do
    local glow = rules.glows[name]
    local parts = {}
    if glow.override then
      for _, base in ipairs(glow.override.bases) do
        local ok, id = pcall(C_Spell.GetOverrideSpell, base)
        id = ok and plain(id) or nil
        parts[#parts + 1] = ("%s button is now %s"):format(SpellName(base) or base, id and (SpellName(id) or id) or "hidden")
      end
    end
    for _, id in ipairs(glow.spells) do
      parts[#parts + 1] = ("%s glowing=%s (event says %s)"):format(SpellName(id) or id, tostring(Overlayed(id)), tostring(glowSeen[id] or false))
    end
    local lo, hi = GlowStacks(name)
    out[#out + 1] = ("  %s: %s -> stacks %d to %d"):format(name, table.concat(parts, ", "), lo, hi)
  end
  out[#out + 1] = "  glow events seen this session: " .. glowEvents
  local marks = {}
  for key, o in pairs(overlayNow) do if HBR.MarkLit(o) then marks[#marks + 1] = ("%s at %s"):format(type(key) == "number" and (SpellName(key) or key) or "?", table.concat(o.where, "+")) end end
  table.sort(marks)
  out[#out + 1] = "  marks around my character right now: " .. (#marks > 0 and table.concat(marks, "; ") or "none")
  for i = 1, math.min(#overlayLog, 30) do
    out[#out + 1] = ("    %.1fs ago  %s%s"):format(GetTime() - overlayLog[i].at, overlayLog[i].text, overlayLog[i].n and (", %d times"):format(overlayLog[i].n) or "")
  end
  for _, name in ipairs(SortedKeys(rules.counters or {})) do
    local lo, hi = CounterRange(name)
    local shown = "hidden"
    out[#out + 1] = ("  %s: %d to %d by my count; number the game shows: %s"):format(name, lo, hi, shown)
  end
  local nlo, nhi, nexact = RuneCount()
  if rules.runeSpell then out[#out + 1] = ("  runes at next press: %d to %d (%s)"):format(nlo, nhi, nexact and "exact, from the game" or "hidden") end
  local plo, phi, pexact = PowerRange()
  out[#out + 1] = ("  " .. META.power .. ": %d to %d (%s); cap %s"):format(plo, phi,
    pexact and "exact, from the game" or "hidden, judged from which spells are affordable",
    tostring(powerMaxSnap or "unread"))
  for _, anchor in ipairs(rules.powerAnchors or {}) do
    local usable, short = C_Spell.IsSpellUsable(anchor.spell)
    out[#out + 1] = ("    %s: cost %s, usable=%s short=%s"):format(SpellName(anchor.spell) or anchor.spell,
      tostring(anchorCost[anchor.spell] or (anchor.cost .. " (assumed)")), tostring(plain(usable)), tostring(plain(short)))
  end
  return out
end

-- How much focus there is stays hidden; that a spell is unusable for lack of it does not.
-- A spell that was unaffordable at some point in a GCD stays so until the next one: focus
-- trickling in would otherwise swap the icon just before the press. If no press follows,
-- that ends SHORT_HOLD after the GCD.
local SHORT_HOLD = 0.5
local SHORT_SETTLE = 0.15 -- after a cast is confirmed, before its focus cost and gains have arrived
local heldGCDEnd = 0
local function ShortOfPower(id)
  local now, left = GetTime(), (GCDLeft())
  if left > 0 then
    if now + left > heldGCDEnd + 0.3 then wipe(heldShort) end -- a new GCD
    heldGCDEnd = now + left
  elseif now > heldGCDEnd + SHORT_HOLD then
    wipe(heldShort)
  end
  local usable, short = C_Spell.IsSpellUsable(id)
  if plain(usable) == false and plain(short) == true then
    if left > 0 and (not lastPressAt or now - lastPressAt > SHORT_SETTLE) then heldShort[id] = true end
    return true
  end
  -- Already on the icon, waiting for this focus: holding it back now would cause the swap.
  if frame and frame.current and frame.current.spellID == id then heldShort[id] = nil end
  return heldShort[id] == true
end

-- A token with several spell IDs (Execute and its Massacre version): the ones the player
-- has. The client calls a spell that is not known "usable", so the others must be left out.
local function LiveIds(token)
  local ids = rules.spells[token] or {}
  if #ids < 2 then return ids end
  local live = {}
  for _, id in ipairs(ids) do
    if (IsPlayerSpell and IsPlayerSpell(id)) or (IsSpellKnown and IsSpellKnown(id)) then live[#live + 1] = id end
  end
  if #live == 0 then return ids end
  return live
end

-- A buff a button shows for as long as it lasts (Recklessness keeps Bloodthirst turned into
-- Bloodbath): true / false, or nil when that button says nothing (talent not taken, or the
-- client will not say). My own timer cannot know what lengthens the buff; the button does.
local function BuffShown(name)
  local buff = rules.buffs[name]
  if not buff or not buff.shownBy or not HasTalent(buff.shownByTalent) then return nil end
  local glow = rules.glows and rules.glows[buff.shownBy]
  local over = glow and OverrideIs(glow.override)
  -- The button takes a moment to turn after the cast.
  if over == false and buffStart[name] and GetTime() - buffStart[name] < 1 then return nil end
  return over
end

-- rules.atNextPress names a buff the list keeps up with one spell (Beast Cleave with Wild
-- Thrash). What matters for it is what is left when the next press lands, not now.
function LeftAtNextPress()
  local cfg = rules and rules.atNextPress
  local buff, start = cfg and rules.buffs[cfg.buff], cfg and buffStart[cfg.buff]
  if not buff or not start then return 0 end
  return math.max(0, buff.duration - (GetTime() - start) - (GCDLeft()))
end

-- ending: evaluate as if the atNextPress buff had already run out.
local function BuildEnv(blizzardToken, ending)
  local now = GetTime()
  local enemies = CountEnemies()
  local env = { blizzard = blizzardToken }

  function env.talent(spellID) return HasTalent(spellID) end
  function env.enemies() return enemies end
  -- The sim's "this pull has a boss": a boss frame is up. Unreadable means either.
  function env.boss()
    local b = plain(UnitExists("boss1"))
    if b == nil then return 0, 1 end
    if b == true or b == 1 then return 1, 1 end
    return 0, 0
  end
  -- Haste gained in combat (Heroism, procs) only shortens the GCD and is not readable.
  function env.gcdNow() return gcdLength and now - gcdLengthAt < 5 and gcdLength or nil end
  function env.gcd()
    local length = env.gcdNow()
    if length then return length, length end
    return math.max(0.75, gcdMax * 0.7), gcdMax
  end
  function env.prevGcd(n) return prevGcd[n] end
  function env.glow(name) return GlowStacks(name) end
  function env.runes() local lo, hi = RuneCount(); return lo, hi end
  -- Usable apart from its cooldown: true, false (and not for lack of power), or nil.
  function env.usableNow(token)
    local id = LiveIds(token)[1]
    if not id then return nil end
    local usable, short = C_Spell.IsSpellUsable(id)
    usable, short = plain(usable), plain(short)
    if usable == true then return true end
    if usable == false and short ~= true then return false end
    return nil
  end
  -- "Usable with no proc lit" as a fact about the target that stays true once seen (Execute
  -- below 20/35% health): while the proc is lit, or rage is short, the last answer for this
  -- target stands. Cleared when the target changes and when combat ends.
  function env.latchedUsable(token, glowName)
    local l = usableLatch[token] or {}
    usableLatch[token] = l
    local _, hi = GlowStacks(glowName)
    local glowing = hi > 0
    local u = nil
    if not glowing then u = env.usableNow(token) end
    if u == true then
      l.since = l.since or GetTime()
      if GetTime() - l.since >= 0.5 then l.on = true end
    else
      l.since = nil
    end
    if l.on then return true end
    -- "Not usable, and not for lack of power" is as definite the other way, and health only
    -- falls: while a proc hides the answer, the last "no" for this target stands for a while.
    if u == false then l.noAt = GetTime() end
    if u == nil and l.noAt and GetTime() - l.noAt < 15 then return false end
    return u
  end
  function env.power() local lo, hi = PowerRange(); return lo, hi end
  -- A class resource the game lets addons read in combat (combo points): the exact number.
  function env.resource()
    local t = rules.resourceType
    local v = t and plain(UnitPower("player", t))
    if type(v) == "number" then return v, v end
    local _, hi = env.resourceMax()
    return 0, hi
  end
  function env.resourceMax()
    local t = rules.resourceType
    local m = t and plain(UnitPowerMax("player", t))
    if type(m) == "number" and m > 0 then return m, m end
    return 5, 7
  end
  -- A buff the game draws marks around the character for (Ancient Arts, Heating Up): up while
  -- the mark is, and never longer than the buff lasts.
  function env.overlay(spellID, longest)
    if not overlaySeen then return nil end -- no mark event yet this session: cannot tell
    local o = overlayNow[spellID]
    if HBR.MarkLit(o) and o.at and GetTime() - o.at < (longest or 30) then return true end
    return false
  end
  function env.stealthed()
    if not IsStealthed then return nil end
    local ok, v = pcall(IsStealthed)
    if not ok then return nil end
    v = plain(v)
    if v == nil then return nil end
    return v and true or false
  end
  function env.powerMax() return PowerMax() end
  function env.counter(name) return CounterRange(name) end
  function env.buffStacks(name)
    local lo, hi = env.buffRemains(name)
    if lo > 0 then local n = buffStacks[name] or 1; return n, n end
    if hi > 0 then return 0, rules.buffs[name].maxStacks or 1 end
    return 0, 0
  end

  function env.castTime(token)
    local id = token and rules.spells[token] and rules.spells[token][1]
    local info = id and C_Spell.GetSpellInfo(id)
    local ms = info and plain(info.castTime)
    -- A channel reports no cast time: its length is the spec's (Rapid Fire, Boomstick), and
    -- haste can shorten it.
    local channel = rules.channels and rules.channels[token]
    if channel and (not ms or ms == 0) then return channel * 0.7, channel end
    if ms then return ms / 1000 * 0.7, ms / 1000 end
    return 0, 3
  end

  function env.cooldown(token)
    -- While a button is another spell (Blade Dance as Death Sweep), its cooldown is that
    -- spell's: the client may answer for the plain one as if it were ready.
    local turned = rules.hiddenBy and rules.hiddenBy[token]
    if turned and rules.spells[turned] and GlowStacks(turned) > 0 then token = turned end
    local ids = rules.spells[token]
    if not ids then return nil end
    local depleted, recharging, maxCharges = ReadCooldown(ids[1])
    local snap = snapshot[token] or {}
    local model = rules.cooldownModel[token]
    local exact = ExactCooldown(token, ids[1])
    if exact.ready then depleted = false end
    if model and model.own then
      -- The button is another spell for part of this cooldown, so what the client says
      -- about it may be about that spell: go by my own cast.
      local since = lastCast[token] and (now - lastCast[token])
      if since and since < model.base then
        depleted, recharging = true, true
        exact = { remains = model.base - since }
      end
    end
    return {
      depleted = depleted,
      recharging = recharging,
      remains = exact.remains,
      charges = exact.charges,
      fullRecharge = exact.fullRecharge,
      -- GCD / 1.5 is the haste factor: the current one if the client reveals it.
      expected = model and model.model == "hasted" and model.base * (env.gcdNow() or gcdMax) / 1.5 or nil,
      maxCharges = maxCharges or snap.maxCharges or 1,
      duration = snap.duration,
      sinceCast = lastCast[token] and (now - lastCast[token]) or nil,
      minLength = model and model.min,
      model = model and model.model,
    }
  end

  function env.buffRemains(name)
    local buff = rules.buffs[name]
    if not buff or (buff.talent and not HasTalent(buff.talent)) then return 0, 0 end
    local start = buffStart[name]
    local left = start and (buff.duration - (now - start)) or 0
    if rules.atNextPress and name == rules.atNextPress.buff then left = ending and 0 or LeftAtNextPress() end
    local shown = BuffShown(name)
    if shown == true then return math.max(left, 0.1), math.max(left, buff.longest) end
    if shown == false then return 0, 0 end
    if left > 0 then return left, left end
    -- Expired by my own clock; another source may have re-applied it without a cast.
    if buff.otherSources and HasTalent(buff.otherSources) then return 0, buff.duration end
    return 0, 0
  end

  local function learned(token)
    local passive = rules.passiveWith and rules.passiveWith[token]
    if passive and HasTalent(passive) then return false end
    local talent = rules.learned[token]
    return not talent or HasTalent(talent)
  end

  -- Off cooldown for the next press, but there is not enough focus for it right now.
  function env.shortOfPower(token)
    if not learned(token) then return false end
    if rules.noWait and rules.noWait[token] then return false end -- its resource does not regenerate
    for _, id in ipairs(LiveIds(token)) do
      if ShortOfPower(id) and (not ReadCooldown(id) or ExactCooldown(token, id).ready) then return true end
    end
    return false
  end

  function env.castable(token)
    if not learned(token) then return false end
    if savedSkip and SavedNow(token) then return false end
    if WaitingFor(token) then return false end
    -- A spell that only exists while a proc or a buff of mine is up (a button that has
    -- turned into it), and the plain spell that button is not while it has.
    local need = rules.needs and rules.needs[token]
    if need then
      if need.glow and select(2, GlowStacks(need.glow)) == 0 then return false end
      if need.buff and select(2, env.buffRemains(need.buff)) <= 0 then return false end
    end
    local hidden = rules.hiddenBy and rules.hiddenBy[token]
    if hidden and GlowStacks(hidden) > 0 then return false end
    local alt = rules.altSpell and rules.altSpell[token]
    if alt and GlowStacks(alt.glow) > 0 then return true end -- the button is the proc's spell now
    for _, id in ipairs(LiveIds(token)) do
      -- A spell the game calls unusable for a moment that is over by the next press
      -- (Felblade while Vengeful Retreat's leap is still in the air).
      local during = rules.usableDuring and rules.usableDuring[token]
      local soon = during and select(2, env.buffRemains(during)) > 0
      -- With energy, being a little short is over in a moment: the spell stays on the icon.
      local short = ShortOfPower(id)
      -- Only for spells that cost that power: short of chi or combo points is not a short wait.
      if short and (rules.waitForPower == true or (type(rules.waitForPower) == "table" and rules.waitForPower[token])) then return true end
      if (soon or plain(C_Spell.IsSpellUsable(id))) and not short then
        local depleted = ReadCooldown(id)
        -- Coming off cooldown before the GCD ends counts: it is there for the next press.
        if not depleted or ExactCooldown(token, id).ready then return true end
      end
    end
    return false
  end

  return env
end

local function BlizzardPick()
  if not (C_AssistedCombat and C_AssistedCombat.GetNextCastSpell) then return nil end
  local ok, spellID = pcall(C_AssistedCombat.GetNextCastSpell, false)
  return ok and plain(spellID) or nil
end

-- True when a spell that is down now will be back for the next press. Blizzard's suggestion
-- only knows what is ready now, so until then it names a filler instead.
local function SomethingComingBack()
  for token, ids in pairs(rules.spells) do
    if ReadCooldown(ids[1]) and ExactCooldown(token, ids[1]).ready then return true end
  end
  return false
end

-- Returns: spellID to show, source, rule line (or nil), Blizzard's spellID.
-- A marker that only outranks the main icon on a few targets is put away on a pack.
local function ShowReadouts()
  local count
  for _, st in ipairs(readoutState) do
    if st.frame and st.maxEnemies then
      count = count or (EnemyCountNow and EnemyCountNow() or 1)
      local show = count <= st.maxEnemies
      if st.shown ~= show then
        st.shown = show
        pcall(st.frame.SetShown, st.frame, show)
      end
    end
  end
end

-- A spell with a cast time is as good as pressed while it is being cast: the icon shows
-- what follows it, read as of the end of the cast (see WrapForCast, after ForecastEnv).
local WrapForCast, CastingNow, AfterEmpower, AfterLock
-- The spell being cast right now and the seconds until it lands (Fire Mage's list presses
-- Fire Blast and Combustion during a cast). Not for a held empowered spell.
HBR.AddCasting = function(env)
  function env.executing(token)
    local t, _, held = CastingNow()
    return t == token and not held
  end
  function env.executeRemains(token)
    local t, left, held = CastingNow()
    return t == token and not held and left or 0
  end
  return env
end
local function Env(blizzardToken, ending)
  local env = HBR.AddCasting(BuildEnv(blizzardToken, ending))
  return WrapForCast and WrapForCast(env) or env
end

local function EvaluateOnce(wantTrace)
  for name, at in pairs(buffPending) do
    local pending = rules.buffs[name] and rules.buffs[name].pending
    local haste = UnitSpellHaste and plain(UnitSpellHaste("player")) or 0
    local wait = pending and pending.seconds / (1 + (type(haste) == "number" and haste or 0) / 100)
    if not wait then buffPending[name] = nil
    elseif GetTime() - at >= wait then buffStart[name], buffPending[name] = at + wait, nil end
  end
  WatchLeaders()
  ShowReadouts()
  local blizzardID = BlizzardPick()
  if not rules then return blizzardID, "blizzard", nil, blizzardID end
  local blizzardToken = TokenFor(blizzardID)
  -- Blizzard is asking for something outside the rotation (Call Pet, Revive Pet…): the
  -- priority list has no opinion on that and nothing in it would work anyway.
  -- A buff to keep on someone (Blistering Scales) is not a reason to stop the rotation.
  if blizzardID and rules.blizzardIgnore and rules.blizzardIgnore[blizzardID] then blizzardID = nil end
  if blizzardID and not blizzardToken then return blizzardID, "blizzard", nil, blizzardID end
  -- Blizzard asking for the spell that puts a debuff up (Rend) means it is not on this
  -- target, whatever my timer says: a missed hit or a new target is not something I see.
  for name, buff in pairs(rules.buffs) do
    if buff.goneWhenSuggested and buff.goneWhenSuggested == blizzardToken then buffStart[name], buffStacks[name] = nil, nil end
  end
  -- Blizzard asking for the cooldown I am saving says nothing about what to press meanwhile.
  if savedSkip and blizzardToken and SavedNow(blizzardToken) then blizzardToken = nil end
  local result, trace
  -- During a cast, the lines meant for pressing mid-cast come first, read against the cast
  -- still going (Fire Blast to turn Heating Up into Hot Streak before the cast lands,
  -- Combustion as it lands). Only a line that certainly applies, or that Blizzard agrees
  -- with, takes the icon; otherwise it shows what follows the cast, as for any cast.
  if rules.whileCasting then
    local casting, _, holding = CastingNow()
    if casting and not holding then
      local r, tr = Engine.Recommend(rules, HBR.AddCasting(BuildEnv(blizzardToken)), { trace = wantTrace, whileCasting = true })
      if r and (r.source == "sim" or r.source == "agree") and rules.spells[r.spell] and not r.short then
        local id = rules.spells[r.spell][1]
        if r.spell == blizzardToken then id = blizzardID end
        return id, r.source, r.line, blizzardID, tr
      end
    end
  end
  -- Between targets Blizzard falls back to a filler too, which says nothing about the next mob.
  local noTarget = plain(UnitExists("target")) == false or plain(UnitIsDead("target")) == true
  if blizzardToken and (noTarget or SomethingComingBack()) then
    result, trace = Engine.Recommend(rules, Env(nil), { trace = wantTrace })
    if result and (result.source ~= "sim" or result.short) then result = nil end
  end
  if not result then
    result, trace = Engine.Recommend(rules, Env(blizzardToken), { trace = wantTrace })
  end
  -- While a spin locks the buttons (Bladestorm) the game calls nearly everything unusable
  -- and Blizzard's pick is something that cannot be pressed: show what comes when it ends.
  if rules.forecastOnly and not (result and result.source == "sim") then
    local after, afterTrace = AfterLock(wantTrace)
    if after then result, trace = after, afterTrace end
  end
  -- In the last quarter GCD of the atNextPress buff the list presses nothing and waits for
  -- the spell that renews it. Show what it is waiting for; pressing that little early sims
  -- about the same.
  local held = rules.atNextPress
  if held and not (result and result.source == "sim") then
    local left = LeftAtNextPress()
    if left > 0 and left <= gcdMax * 0.25 then
      local ahead, aheadTrace = Engine.Recommend(rules, BuildEnv(blizzardToken, true), { trace = wantTrace })
      if ahead and ahead.source == "sim" and ahead.spell == held.spell then result, trace = ahead, aheadTrace end
    end
  end
  if not result then return nil, nil, nil, blizzardID, trace end
  local spellID = rules.spells[result.spell][1]
  if result.spell == blizzardToken then spellID = blizzardID end
  return spellID, result.source, result.line, blizzardID, trace
end

-- What the icon shows. If that would be a cooldown I am saving, the list is read again
-- without it, and the cooldown goes in the small icon instead (savedShown).
local function Evaluate(wantTrace)
  savedSkip, savedShown = false, nil
  if rules and C_Spell.GetOverrideSpell then
    for _, ids in pairs(rules.spells) do
      local base = ids[1]
      local now = plain(C_Spell.GetOverrideSpell(base))
      if now and now ~= (lastTurn[base] or base) then
        if now ~= base then NoteSeen(seenTurns, base .. ">" .. now, (SpellName(base) or base) .. " button turned into " .. (SpellName(now) or "?") .. " (" .. now .. ")", true)
        else NoteSeen(seenTurns, base .. ">" .. lastTurn[base], (SpellName(base) or base) .. " button turned into " .. (SpellName(lastTurn[base]) or "?") .. " (" .. lastTurn[base] .. ")", false) end
      end
      lastTurn[base] = now
    end
  end
  if rules and rules.forecastOnly then
    local locked = false
    for name in pairs(rules.forecastOnly) do
      local buff, start = rules.buffs[name], buffStart[name]
      if buff and start and GetTime() - start < buff.duration then locked = true end
    end
    if not locked then
      for token, ids in pairs(rules.spells) do
        local usable, short = C_Spell.IsSpellUsable(LiveIds(token)[1] or ids[1])
        usable, short = plain(usable), plain(short)
        if usable == true then usableBefore[token] = true
        elseif usable == false then usableBefore[token] = short == true and "short" or false end
      end
    end
  end
  -- While an empowered spell is being held the game calls everything else unusable, so
  -- nothing read now says what comes next: show what was worked out before the hold.
  if rules and rules.casts then
    local token, _, held = CastingNow()
    local after = held and afterEmpower[token]
    if after and GetTime() - after.at < 8 then return after.id, "sim", after.line, BlizzardPick() end
  end
  local id, source, line, blizzardID, trace = EvaluateOnce(wantTrace)
  if rules and rules.casts and id and line and line.empower and not select(3, CastingNow()) then
    local token = TokenFor(id)
    if token then AfterEmpower(token, line) end
  end
  local token = id and next(saved) and TokenFor(id)
  if token and saved[token] then
    savedSkip = true
    local ok, id2, source2, line2, _, trace2 = pcall(EvaluateOnce, wantTrace)
    savedSkip = false
    if not ok then error(id2, 0) end
    if id2 and id2 ~= id then
      savedShown = id
      return id2, source2, line2, blizzardID, trace2
    end
  end
  return id, source, line, blizzardID, trace
end

-- ── Forecast ─────────────────────────────────────────────────────────
-- The two presses after the one on the icon, if nothing unexpected happens. The list is
-- read again as if the icon's spell had just been pressed: it is on cooldown, a GCD has
-- gone by, the buffs and counts it gives or uses up have changed. A proc in between is
-- not something that can be foreseen, so these are a forecast and drawn smaller.
local forecastText, forecastError

local function ForecastCooldown(token)
  local id = rules.spells[token] and rules.spells[token][1]
  local model = rules.cooldownModel[token]
  if model then
    if model.model == "hasted" then return model.base * (gcdLength or gcdMax) / 1.5 end
    return model.min or model.base
  end
  local ok, ms = pcall(function() return GetSpellBaseCooldown and plain((GetSpellBaseCooldown(id))) end)
  if ok and type(ms) == "number" and ms > 0 then
    -- Shortened by haste, as the GCD is.
    if rules.forecastHasted and rules.forecastHasted[token] then return ms / 1000 * (gcdLength or gcdMax) / 1.5 end
    return ms / 1000
  end
  local snap = snapshot[token]
  return snap and snap.duration or 0
end

-- presses: the tokens pressed between now and the moment asked about, in order.
-- ago[i]: how long before that moment press i was made.
-- wait: what is left of the GCD running now. The cooldown readings are already as of the
-- next press; buffs and my own cast times are as of now.
-- counted: the presses' effect on stack counts is already in the live counts (Forecast
-- runs UpdateCounters for each press ahead); otherwise this view applies it itself.
local function ForecastEnv(base, presses, ago, wait, counted)
  local n, ahead = #presses, ago[1]
  wait = wait or 0
  local env = setmetatable({}, { __index = base })

  -- A button and the spell it turns into share one cooldown.
  local function pressedAgo(token)
    local best
    for i, t in ipairs(presses) do
      local same = t == token
      for b, turned in pairs(rules.hiddenBy or {}) do
        if (b == token and turned == t) or (turned == token and b == t) then same = true end
      end
      if same then best = ago[i] end
    end
    return best
  end

  function env.prevGcd(k)
    if k <= n then return presses[n - k + 1] end
    return base.prevGcd(k - n)
  end

  function env.buffRemains(name)
    local buff = rules.buffs[name]
    if not buff or (buff.talent and not HasTalent(buff.talent)) then return 0, 0 end
    local lo, hi = base.buffRemains(name)
    lo, hi = math.max(0, lo - ahead - wait), math.max(0, hi - ahead - wait)
    for i, t in ipairs(presses) do
      for _, more in ipairs(hi > 0 and buff.extend or {}) do
        if Contains(more.casts, t) then local x = ExtendSeconds(buff, more); lo, hi = lo + x, hi + x end
      end
      if Contains(buff.lose, t) then lo, hi = 0, 0 end
      if Contains(buff.gain, t) then
        local left = math.max(0, buff.duration - ago[i])
        lo, hi = math.max(lo, left), math.max(hi, left)
      end
    end
    return lo, hi
  end

  function env.buffStacks(name)
    local lo, hi = env.buffRemains(name)
    if hi <= 0 then return 0, 0 end
    local a, b = base.buffStacks(name)
    if lo > 0 then return math.max(a, 1), math.max(b, 1) end
    return a, math.max(b, 1)
  end

  -- A proc is used up by the spell that spends it.
  local function glowAfter(name)
    local lo, hi = base.glow(name)
    local glow = rules.glows and rules.glows[name]
    if not glow then return lo, hi, false end
    local used = false
    for _, t in ipairs(presses) do
      local uses = glow.spender == t or (rules.needs and rules.needs[t] and rules.needs[t].glow == name)
      if not uses then
        for _, id in ipairs(rules.spells[t] or {}) do
          if Contains(glow.spells, id) then uses = true end
        end
      end
      if uses then lo, hi, used = math.max(0, lo - 1), math.max(0, hi - 1), true end
    end
    return lo, hi, used
  end
  function env.glow(name) local lo, hi = glowAfter(name); return lo, hi end

  -- A stack count kept from my casts (Precise Shots, Executioner's Precision): the presses
  -- ahead spend and build it as a real press would.
  if not counted then function env.counter(name)
    local lo, hi = base.counter(name)
    local counter = rules.counters and rules.counters[name]
    if not counter then return lo, hi end
    for _, t in ipairs(presses) do
      for _, spend in ipairs(counter.spend) do
        if spend.cast == t then lo, hi = math.max(0, lo - spend.n), math.max(0, hi - spend.n) end
      end
      for _, gain in ipairs(counter.gain) do
        if gain.cast == t and (not gain.talent or HasTalent(gain.talent))
          and (not gain.whileBuff or select(2, env.buffRemains(gain.whileBuff)) > 0)
          and (not gain.minEnemies or (EnemyCountNow and EnemyCountNow() or 1) >= gain.minEnemies) then
          lo, hi = math.min(counter.max, lo + gain.min), math.min(counter.max, hi + gain.max)
        end
      end
    end
    return lo, hi
  end end

  -- What the presses so far have spent of the spec's power.
  local function Spent()
    local spent = 0
    for _, t in ipairs(presses) do
      local id = rules.spells[t] and rules.spells[t][1]
      local ok, costs = pcall(C_Spell.GetSpellPowerCost, id)
      local known = false
      for _, c in ipairs(ok and type(costs) == "table" and costs or {}) do
        local cost = plain(c.cost)
        if plain(c.type) == RUNIC_POWER and type(cost) == "number" then spent, known = spent + cost, true end
      end
      -- The client may hide the cost in combat: a spender the spec names (Rampage's 80
      -- rage) still empties the bar, or the forecast offers it again and again.
      if not known then
        for _, anchor in ipairs(rules.powerAnchors or {}) do
          if Contains(rules.spells[t] or {}, anchor.spell) and not anchor.onlyBelow then
            spent = spent + (anchorCost[anchor.spell] or anchor.cost)
            break
          end
        end
      end
    end
    return spent
  end

  function env.power()
    local lo, hi = base.power()
    local spent = Spent()
    if spent > 0 then lo = math.max(0, lo - spent) end -- what comes in meanwhile is not known
    return lo, hi
  end

  -- A spender the spec names that the forecast has already pressed: offered again only if
  -- what is certainly left still pays for it (no Rampage straight after Rampage on 80 rage).
  -- A different spender is left to the game's reading: rage keeps coming in from swings.
  local function Unaffordable(token)
    if not pressedAgo(token) or Spent() <= 0 then return false end
    for _, anchor in ipairs(rules.powerAnchors or {}) do
      if Contains(rules.spells[token] or {}, anchor.spell) and not anchor.onlyBelow then
        return (env.power()) < (anchorCost[anchor.spell] or anchor.cost)
      end
    end
    return false
  end

  function env.cooldown(token)
    local cd = base.cooldown(token)
    if not cd then return nil end
    local out = {}
    for k, v in pairs(cd) do out[k] = v end
    local pressed = pressedAgo(token)
    local max = cd.maxCharges or 1
    if max > 1 and cd.charges then
      -- Charges: each press takes one, and they come back at the rate seen now (or, from
      -- full, at the length of one recharge).
      local used = 0
      for _, t in ipairs(presses) do if t == token then used = used + 1 end end
      local recharge = cd.fullRecharge and cd.charges < max and cd.fullRecharge / (max - cd.charges) or nil
      local gained = 0
      if recharge and recharge > 0 then
        gained = ahead / recharge
      elseif pressed then
        recharge = ForecastCooldown(token)
        if recharge and recharge > 0 then gained = pressed / recharge else recharge = nil end
      end
      local c = math.max(0, math.min(max, cd.charges - used + gained))
      out.charges, out.depleted, out.recharging = c, c < 1, c < max
      out.fullRecharge = recharge and (max - c) * recharge or (c >= max and 0 or nil)
      out.remains = c >= 1 and 0 or (recharge and (1 - c) * recharge or nil)
      if pressed then out.sinceCast = pressed elseif cd.sinceCast then out.sinceCast = cd.sinceCast + ahead end
      return out
    end
    if pressed then
      local length = ForecastCooldown(token)
      out.sinceCast = pressed
      if (cd.maxCharges or 1) > 1 and cd.charges and cd.charges >= 2 then
        out.charges, out.depleted, out.recharging = cd.charges - 1, false, true
        out.fullRecharge = nil
      elseif (cd.maxCharges or 1) > 1 then
        -- The last charge (or an unknown number of them): gone until it recharges.
        out.depleted, out.recharging, out.charges, out.fullRecharge = true, true, cd.charges and math.max(0, cd.charges - 1) or 0, nil
        out.remains = length > pressed and length - pressed or nil
      elseif length > pressed + 0.3 then
        out.depleted, out.recharging, out.remains = true, true, length - pressed
        out.charges = (cd.maxCharges or 1) > 1 and 0 or nil
        out.fullRecharge = nil
      end
    else
      if cd.sinceCast then out.sinceCast = cd.sinceCast + ahead end
      if cd.remains then
        out.remains = math.max(0, cd.remains - ahead)
        if out.remains == 0 then out.depleted = false end
      end
      if cd.fullRecharge then
        out.fullRecharge = math.max(0, cd.fullRecharge - ahead)
        if out.fullRecharge == 0 then out.charges, out.depleted, out.recharging = out.maxCharges, false, false end
      end
      -- On cooldown with the time left hidden: go by when I pressed it.
      -- Only for the short cooldowns the spec names: the length the game gives for a long
      -- one leaves out what talents take off it.
      if cd.depleted and not cd.remains and cd.sinceCast and (cd.maxCharges or 1) <= 1
        and rules.forecastHasted and rules.forecastHasted[token] then
        local length = ForecastCooldown(token)
        -- (Not when my timing says it should be back already: then I do not know.)
        if length > cd.sinceCast then
          out.remains = math.max(0, length - cd.sinceCast - wait - ahead)
          if out.remains <= 0.3 then out.remains, out.depleted, out.recharging = 0, false, false end
        end
      end
    end
    return out
  end

  function env.shortOfPower(token)
    if pressedAgo(token) then return false end
    return base.shortOfPower(token)
  end

  function env.castable(token)
    if saved[token] then return false end
    for name, allowed in pairs(rules.forecastOnly or {}) do
      local left = env.buffRemains(name)
      if left > 0 and not Contains(allowed, token) then env.locked = math.max(env.locked or 0, left); return false end
    end
    local need = rules.needs and rules.needs[token]
    if need then
      if need.glow and select(2, env.glow(need.glow)) == 0 then return false end
      if need.buff and select(2, env.buffRemains(need.buff)) <= 0 then return false end
    end
    local hidden = rules.hiddenBy and rules.hiddenBy[token]
    if hidden and env.glow(hidden) > 0 then return false end
    local cd = env.cooldown(token)
    if pressedAgo(token) and cd and cd.depleted then return false end
    -- Pressable now only because of a proc that has been used up by then (Execute on
    -- Sudden Death above the execute range).
    for name, glow in pairs(rules.glows or {}) do
      if glow.spender == token then
        local _, hi, used = glowAfter(name)
        if used and hi == 0 and base.latchedUsable(token, name) ~= true then return false end
      end
    end
    if Unaffordable(token) then return false end
    -- Locked now (Bladestorm), free by then: judge by the buttons as they were before the
    -- lock and by the cooldowns, not by the game's "unusable" while it spins.
    for name in pairs(rules.forecastOnly or {}) do
      if usableBefore[token] ~= nil and base.buffRemains(name) > 0 and env.buffRemains(name) <= 0 then
        if usableBefore[token] ~= true then return false end
        local talent = rules.learned[token]
        if talent and not HasTalent(talent) then return false end
        local cdThen = env.cooldown(token)
        return not (cdThen and cdThen.depleted)
      end
    end
    if base.castable(token) then return true end
    -- On cooldown now and back by then.
    local now = base.cooldown(token)
    if now and now.depleted and cd and not cd.depleted and base.usableNow(token) ~= false
      and not (need and need.glow) then
      local talent = rules.learned[token]
      return not talent or HasTalent(talent)
    end
    return false
  end

  return env
end

-- What the list asks for the moment a button-locking buff (rules.forecastOnly) ends, or
-- nil when none is up or the list is not sure then either.
AfterLock = function(wantTrace)
  local base = BuildEnv(nil)
  local left = 0
  for name in pairs(rules.forecastOnly) do left = math.max(left, (base.buffRemains(name))) end
  if left <= 0 then return nil end
  local wait = plain((GCDLeft())) or 0
  local fenv = ForecastEnv(base, {}, { math.max(0, left - wait) }, wait)
  local result, trace = Engine.Recommend(rules, fenv, { trace = wantTrace })
  if result and result.source == "sim" and rules.spells[result.spell] then return result, trace end
  return nil
end

-- The spell being cast (or held, for an empowered one) and how long until it lands. Nil
-- once its cast is on record: from then on the timers and counts already include it.
CastingNow = function()
  if not (rules and rules.casts) then return nil end
  local c = castBegan
  if c.open and c.token then
    local now = GetTime()
    -- An empowered spell is on record from the moment it starts; it is still being held.
    if c.empower then
      if now - c.at <= 4.5 then return c.token, 0, true end
      c.open = false
    elseif lastCast[c.token] and lastCast[c.token] >= c.at - 0.1 then
      c.open = false
    elseif now <= (c.ends or c.at + 3) + 1 then
      -- The client's cast bar ends a moment before the server confirms the cast: until
      -- then the cast is still the one in progress.
      return c.token, math.max(0, (c.ends or now) - now)
    else
      c.open = false
    end
  end
  local startMS, endMS, spellID
  local ok = pcall(function()
    local name, _, _, s, e, _, _, _, id = UnitCastingInfo("player")
    if name then startMS, endMS, spellID = s, e, id return end
    local cname, _, _, cs, ce, _, _, cid = UnitChannelInfo("player")
    if cname then startMS, endMS, spellID = cs, ce, cid end
  end)
  local id = ok and plain(spellID) or nil
  local token = id and idToToken[id]
  if id and not token then
    for t, ids in pairs(rules.spells) do
      local over = C_Spell.GetOverrideSpell and plain(C_Spell.GetOverrideSpell(ids[1]))
      if over == id then token = t break end
    end
  end
  if not token then return nil end
  local s, e = plain(startMS), plain(endMS)
  if lastCast[token] and type(s) == "number" and lastCast[token] >= s / 1000 - 0.1 then return nil end
  return token, type(e) == "number" and math.max(0, e / 1000 - GetTime()) or 0
end

WrapForCast = function(env)
  local token, left, held = CastingNow()
  if not token or held then return env end
  local wait = plain((GCDLeft())) or 0
  local out = ForecastEnv(env, { token }, { math.max(0, left - wait) }, wait)
  -- Blizzard's suggestion is for the moment before this cast lands.
  rawset(out, "blizzard", false)
  rawset(out, "casting", token)
  -- Read as of the end of the cast: it has landed.
  rawset(out, "executing", function() return false end)
  rawset(out, "executeRemains", function() return 0 end)
  return out
end

AfterEmpower = function(token, line)
  local ok, id2, line2 = pcall(function()
    local wait = plain((GCDLeft())) or 0
    local fenv = ForecastEnv(BuildEnv(nil), { token }, { (gcdLength or gcdMax) * 0.5 * (line.empower or 1) }, wait)
    local result = Engine.Recommend(rules, fenv, {})
    if result and rules.spells[result.spell] then return rules.spells[result.spell][1], result.line end
  end)
  afterEmpower[token] = ok and id2 and { id = id2, line = line2, at = GetTime() } or nil
end

local function Forecast(firstID)
  if not (rules and rules.forecast and db and db.showNext ~= false) then return nil end
  local first = firstID and TokenFor(firstID)
  if not first then return nil end
  local gcd = gcdLength or gcdMax
  local kept = {}
  for k, s in pairs(counters) do kept[k] = { lo = s.lo, hi = s.hi, at = s.at } end
  local presses, out = { first }, {}
  local ok, err = pcall(function()
    local base = BuildEnv(nil)
    -- The icon's spell is pressed when the GCD running now ends, not now.
    local wait = plain((GCDLeft())) or 0
    for step = 1, 2 do
      UpdateCounters(presses[#presses], GetTime())
      local ago, total = {}, 0
      for i = #presses, 1, -1 do
        total = total + math.max(gcd, rules.channels and rules.channels[presses[i]] or 0)
        ago[i] = total
      end
      local fenv = ForecastEnv(base, presses, ago, wait, true)
      local result = Engine.Recommend(rules, fenv, {})
      if not (result and rules.spells[result.spell]) and fenv.locked then
        -- Nothing to press until the spin ends: look at the moment it does.
        for i = 1, #ago do ago[i] = ago[i] + fenv.locked end
        result = Engine.Recommend(rules, ForecastEnv(base, presses, ago, wait, true), {})
      end
      if not result or not rules.spells[result.spell] then break end
      out[step] = rules.spells[result.spell][1]
      presses[#presses + 1] = result.spell
    end
  end)
  wipe(counters)
  for k, s in pairs(kept) do counters[k] = s end
  forecastError = not ok and tostring(err) or nil
  return out
end

-- ── Keybinds ─────────────────────────────────────────────────────────────────
-- The key for a spell is the key bound to an action bar slot that holds it (directly or
-- through a macro currently showing it). Looked up lazily and cached until the bars or
-- the bindings change.

local keybindCache = {} -- [spellID] = short key text, or false for "none found"

-- Action slot -> binding command, for Blizzard's bars.
local SLOT_BARS = {
  { 1, "ACTIONBUTTON" },            -- main bar
  { 61, "MULTIACTIONBAR1BUTTON" },  -- bottom left
  { 49, "MULTIACTIONBAR2BUTTON" },  -- bottom right
  { 25, "MULTIACTIONBAR3BUTTON" },  -- right
  { 37, "MULTIACTIONBAR4BUTTON" },  -- right 2
  { 145, "MULTIACTIONBAR5BUTTON" },
  { 157, "MULTIACTIONBAR6BUTTON" },
  { 169, "MULTIACTIONBAR7BUTTON" },
}

local function SlotKey(slot)
  if not GetBindingKey then return nil end
  local page = GetActionBarPage and GetActionBarPage() or 1
  -- Slots 13-24 are the main bar's second page: same keys, but only while paged there.
  if slot >= 13 and slot <= 24 then
    return page == 2 and GetBindingKey("ACTIONBUTTON" .. (slot - 12)) or nil
  end
  for _, bar in ipairs(SLOT_BARS) do
    local index = slot - bar[1] + 1
    if index >= 1 and index <= 12 and not (bar[1] == 1 and page ~= 1) then
      local key = GetBindingKey(bar[2] .. index)
      if key then return key end
    end
  end
  -- Bar addons that keep Blizzard's slot numbers but bind their own buttons.
  return GetBindingKey("CLICK BT4Button" .. slot .. ":Keybind")
    or GetBindingKey("CLICK BT4Button" .. slot .. ":LeftButton")
    or GetBindingKey("CLICK DominosActionButton" .. slot .. ":HOTKEY")
end

local KEY_SHORT = {
  { "SHIFT%-", "S" }, { "CTRL%-", "C" }, { "ALT%-", "A" }, { "META%-", "M" },
  { "MOUSEWHEELUP", "WU" }, { "MOUSEWHEELDOWN", "WD" }, { "BUTTON", "M" },
  { "NUMPAD", "N" }, { "SPACE", "Spc" }, { "BACKSPACE", "Bksp" }, { "ESCAPE", "Esc" },
}
local function ShortKey(key)
  for _, r in ipairs(KEY_SHORT) do key = key:gsub(r[1], r[2]) end
  return key
end

local function SlotsFor(spellID)
  local slots = {}
  local found = C_ActionBar and C_ActionBar.FindSpellActionButtons and C_ActionBar.FindSpellActionButtons(spellID)
  for _, slot in ipairs(found or {}) do slots[#slots + 1] = slot end
  if GetActionInfo then
    -- Macros: a macro slot reports the spell it would cast right now.
    for slot = 1, 180 do
      local kind, id, subType = GetActionInfo(slot)
      if kind == "macro" and subType == "spell" and plain(id) == spellID then slots[#slots + 1] = slot end
    end
  end
  return slots
end

local function LookupKeybind(spellID)
  for _, slot in ipairs(SlotsFor(spellID)) do
    local key = SlotKey(slot)
    if key then return ShortKey(key) end
  end
  return nil
end

-- The shown ID may be a variant Blizzard reported; the bars may hold the canonical one.
local function KeybindFor(spellID)
  if not spellID then return nil end
  local cached = keybindCache[spellID]
  if cached == nil then
    local ok, key = pcall(LookupKeybind, spellID)
    if not (ok and key) then
      local token = TokenFor(spellID)
      for _, id in ipairs(token and rules and rules.spells[token] or {}) do
        if id ~= spellID then
          ok, key = pcall(LookupKeybind, id)
          if ok and key then break end
        end
      end
    end
    cached = ok and key or false
    keybindCache[spellID] = cached
  end
  return cached or nil
end

-- ── Icon ─────────────────────────────────────────────────────────────────────

local SOURCE_COLOR = {
  sim = { 0.30, 0.90, 0.40 },      -- the priority list is certain
  agree = { 0.95, 0.80, 0.25 },    -- list unsure, Blizzard picked this line
  blizzard = { 0.60, 0.60, 0.60 }, -- Blizzard's pick, the list had nothing certain
  maybe = { 0.60, 0.60, 0.60 },
  error = { 0.90, 0.20, 0.20 },    -- evaluation failed: Blizzard's pick only
}
local SOURCE_TEXT = {
  sim = "Priority list rule (certain)",
  agree = "Priority list rule, confirmed by Blizzard's suggestion",
  blizzard = "Blizzard's suggestion (no priority rule could be confirmed)",
  error = "Blizzard's suggestion only: the rule evaluation hit an error (/hbr why)",
  maybe = "First priority rule that might apply (Blizzard has no suggestion, or the list rules its suggestion out)",
}

local function EnemyLabel()
  if type(db.enemies) == "number" then
    return db.enemies .. (db.enemies == 1 and " target" or " targets") .. " (set)"
  end
  local n = CountEnemies()
  local nearPet = petCountMode and (petCountMode:find("^near") and " near pet" or petCountMode:find("^in melee") and " in melee") or ""
  return "auto: " .. n .. (countReadable and "" or "?") .. nearPet
end

local function ShouldShow()
  if not db.enabled or not rules then return false end
  if not db.locked then return true end
  if UnitAffectingCombat("player") then return true end
  return UnitExists("target") and UnitCanAttack("player", "target") and not UnitIsDead("target")
end

-- The client's own GCD timer goes straight into the swipe: exact, haste included, and it
-- works while the numbers themselves are hidden from addons.
local function UpdateSwipe()
  local swipe = frame and frame.swipe
  if not swipe then return end
  local ok, duration = pcall(function()
    if not db.showGCD then return nil end
    -- A channel (Boomstick, Eye Beam) outlasts the GCD, and a press before it ends cuts it
    -- short: sweep until the channel is over.
    local channel = UnitChannelDuration and UnitChannelDuration("player")
    if channel then return channel end
    -- So does a cast (Aimed Shot's 2.5 seconds against a GCD of about 1.3): sweep until it lands.
    local cast = UnitCastingDuration and UnitCastingDuration("player")
    if cast then return cast end
    return GCDRunning() ~= false and C_Spell.GetSpellCooldownDuration(GCD_SPELL) or nil
  end)
  if ok and duration then
    ok = pcall(swipe.SetCooldownFromDurationObject, swipe, duration, true)
    if ok then return end
  end
  swipe:Clear()
end

-- What the client says about the GCD right after a press, kept for /hbr why.
local function RecordGCD()
  local press = history[1]
  if not press or press.gcdEnd then return end
  local running, age = GCDRunning(), GetTime() - press.at
  if running and not press.gcdLeft then
    press.gcdLeft, press.gcdExact = GCDLeft()
    press.gcdAge = age
  elseif running == false and press.gcdLeft then
    press.gcdEnd = age
  end
end

local function Refresh()
  SyncAllCharges()
  RecordGCD()
  if not frame then return end
  if not ShouldShow() then frame:Hide() return end
  if not frame:IsShown() then
    frame:Show()
    UpdateSwipe()
  end

  local spellID, source, line, blizzardID
  local failed = GetTime() < retryAt
  if not failed then
    local ok, a, b, c, d = pcall(Evaluate)
    if ok then
      spellID, source, line, blizzardID = a, b, c, d
    else
      -- Never stay in this state: retry shortly, and make it visible.
      failed = true
      lastError = tostring(a)
      retryAt = GetTime() + 2
      if GetTime() - lastErrorPrint > 60 then
        lastErrorPrint = GetTime()
        Print("rule evaluation failed, showing Blizzard's suggestion for now (red border). /hbr why has the error.")
      end
    end
  end
  if failed then spellID, source, blizzardID = BlizzardPick(), "error", nil; savedShown = nil end
  -- What is likely to follow, small and below the icon.
  local ahead = not failed and Forecast(spellID) or {}
  local names = {}
  for i, small in ipairs(frame.next or {}) do
    local id = ahead[i]
    if id then
      small.icon:SetTexture(C_Spell.GetSpellTexture(id))
      small.keybind:SetText(db.showKeybind and KeybindFor(id) or "")
      small:Show()
      names[#names + 1] = TokenFor(id) or tostring(id)
    else
      small:Hide()
    end
  end
  local text = table.concat(names, ", ")
  if text ~= forecastText then
    forecastText = text
    if rules and rules.forecast then RecLine("next %s", text ~= "" and text or "nothing") end
  end
  if savedShown then
    frame.saved.icon:SetTexture(C_Spell.GetSpellTexture(savedShown))
    frame.saved.keybind:SetText(db.showKeybind and KeybindFor(savedShown) or "")
    frame.saved:ClearAllPoints()
    if rules and rules.forecast and db.showNext ~= false then frame.saved:SetPoint("TOP", frame, "BOTTOM", 0, -18) else frame.saved:SetPoint("RIGHT", frame, "LEFT", -4, 0) end
    frame.saved:Show()
  else
    frame.saved:Hide()
  end

  frame.current = { spellID = spellID, source = source, line = line, blizzardID = blizzardID }
  if spellID then
    frame.icon:SetTexture(C_Spell.GetSpellTexture(spellID))
    frame.icon:SetDesaturated(false)
  else
    frame.icon:SetTexture(134400) -- question mark
    frame.icon:SetDesaturated(true)
  end
  local c = SOURCE_COLOR[source or "maybe"]
  for _, edge in ipairs(frame.edges) do edge:SetColorTexture(c[1], c[2], c[3], 1) end

  local differs = db.showBlizzard and blizzardID and spellID and blizzardID ~= spellID
  if differs then
    frame.alt.icon:SetTexture(C_Spell.GetSpellTexture(blizzardID))
    frame.alt:Show()
  else
    frame.alt:Hide()
  end
  frame.current.targets = EnemyLabel()
  frame.label:SetText(frame.current.targets)
  local token = spellID and TokenFor(spellID)
  local label = token or spellID and SpellName(spellID) -- Revive Pet and such have no token
  if not shownLog[1] or shownLog[1].label ~= label then
    local target = "no target"
    if plain(UnitExists("target")) then target = plain(UnitIsDead("target")) and "target dead" or "target alive" end
    local id = token and rules.spells[token][1]
    local short = {}
    for name, ids in pairs(rules and rules.spells or {}) do
      if ShortOfPower(ids[1]) then short[#short + 1] = name end
    end
    table.sort(short)
    table.insert(shownLog, 1, { label = label, source = source, targets = frame.current.targets, since = GetTime(),
      target = target, gcdLeft = (GCDLeft()), state = StateLine(),
      ready = id and not ReadCooldown(id), flagsAge = GetTime() - flagsAt,
      short = #short > 0 and "; not enough " .. META.power .. " for " .. table.concat(short, ", ") or "" })
    shownLog[61] = nil
    local shown = shownLog[1]
    RecLine("icon %s (%s) %s, %s; gcd %.2f; %s; %s%s; blizzard %s; rule %s", tostring(shown.label or "nothing"), tostring(shown.source or "-"),
      tostring(shown.targets or "-"), tostring(shown.target or "-"), shown.gcdLeft or 0, tostring(shown.state or "-"), shown.ready and "ready" or "not ready",
      tostring(shown.short or ""), blizzardID and SpellName(blizzardID) or "nothing", line and line.raw or "-")
  else
    shownLog[1].source = source -- same spell, but maybe for another reason by now
  end
  frame.keybind:SetText(db.showKeybind and KeybindFor(spellID) or "")
  -- An empowered spell: how far to charge it.
  if frame.rank then frame.rank:SetText(line and line.empower and tostring(line.empower) or "") end
  refreshedAt = GetTime()
end

local function ShowTooltip(self)
  local cur = self.current
  GameTooltip:SetOwner(self, "ANCHOR_RIGHT")
  GameTooltip:AddLine("HotsBB Rotation - " .. META.short)
  if cur and cur.spellID then
    GameTooltip:AddLine(SpellName(cur.spellID) or "?", 1, 1, 1)
    GameTooltip:AddLine(SOURCE_TEXT[cur.source] or "", 0.8, 0.8, 0.8, true)
    if cur.line then GameTooltip:AddLine(cur.line.raw, 0.5, 0.8, 1, true) end
    if cur.blizzardID and cur.blizzardID ~= cur.spellID then
      GameTooltip:AddLine("Blizzard suggests: " .. (SpellName(cur.blizzardID) or "?"), 0.8, 0.8, 0.8)
    end
  end
  GameTooltip:AddLine("Targets: " .. EnemyLabel(), 0.8, 0.8, 0.8)
  GameTooltip:AddLine("Drag to move. Shift-right-click: target count. /hbr lock when placed.", 0.6, 0.6, 0.6, true)
  GameTooltip:Show()
end

local ENEMY_CYCLE = { "auto", 1, 2, 3, 5 }
local function CycleEnemies()
  local at = 1
  for i, v in ipairs(ENEMY_CYCLE) do if v == db.enemies then at = i end end
  db.enemies = ENEMY_CYCLE[at % #ENEMY_CYCLE + 1]
  Print("target count: " .. (db.enemies == "auto" and "automatic" or (db.enemies .. " (fixed)")) .. ". Shift-right-click the icon or /hbr targets auto to change.")
  Refresh()
end

local function ApplyLayout()
  frame:SetScale(db.scale)
  frame:ClearAllPoints()
  frame:SetPoint(db.point[1], UIParent, db.point[2], db.point[3], db.point[4])
  frame:EnableMouse(not db.locked)
end

-- Stack readouts (rules.readouts): a proc's stack count is hidden from addons in combat, but
-- the game will draw it itself in an aura container that is told which buff to watch. The
-- addon never learns the number; the player reads it. Each step is noted for /hbr why.
-- A readout with over = true is drawn full size on top of the main icon instead of beside it:
-- at that many stacks the spell's icon covers whatever the list picked ("press this now").
BuildReadouts = function()
  local row = 0
  for i, r in ipairs(rules.readouts or {}) do
    local st = {}
    readoutState[i] = st
    st.name = r.name .. (r.over and " (over the icon)" or "")
    local size = r.over and math.max(frame:GetWidth() or 0, 1) or 28
    if not r.over then row = row + 1 end
    local okC, cont = pcall(CreateFrame, "AuraContainer", nil, frame, "CustomAuraContainerTemplate")
    st.container = okC and cont ~= nil
    if not st.container then st.err = tostring(cont) end
    if st.container then
      st.frame, st.maxEnemies = cont, r.maxEnemies
      if r.over then
        cont:SetPoint("TOPLEFT", frame, "TOPLEFT", 0, 0)
        cont:SetFrameLevel(frame:GetFrameLevel() + 30) -- above the keybind text of the spell underneath
      else
        cont:SetPoint("TOPLEFT", frame, "TOPRIGHT", 4, -(row - 1) * 32)
      end
      pcall(cont.EnableMouse, cont, false)
      local okU, errU = pcall(cont.SetUnit, cont, "player")
      st.unit = okU
      if not okU then st.err = tostring(errU) end
      if okU then
        local okS, errS = pcall(cont.AddAuraSlot, cont, "hbr" .. r.name .. i, "HELPFUL|PLAYER", {
          candidateFilters = { includeSpellIDs = { [r.aura] = true } },
          initializeFrame = function(button)
            local okI, errI = pcall(function()
              button:SetSize(size, size)
              button:ClearAllPoints()
              button:SetPoint("TOPLEFT", cont, "TOPLEFT", 0, 0)
              -- The spell's icon is the fill of a bar the game drives from the stack count, spanning
              -- at-1 to at: empty below that many stacks, full at it. So the icon is only there
              -- when the proc is at "use it now".
              local bar = CreateFrame("StatusBar", nil, button)
              bar:SetAllPoints(button)
              bar:SetStatusBarTexture(C_Spell.GetSpellTexture(r.icon))
              local opts = { minApplications = r.at - 1, maxApplications = r.at }
              if Enum and Enum.StatusBarInterpolation then opts.interpolation = Enum.StatusBarInterpolation.Immediate end
              -- at = 1: the icon is simply there whenever the proc is up, and the number says two.
              local okB, errB = r.at > 1, nil
              if okB then okB, errB = pcall(button.SetApplicationBar, button, bar, opts) end
              st.bar = r.at > 1 and okB or nil
              if not okB then
                if errB then st.err = tostring(errB) end
                bar:Hide()
                if r.over then return end -- never cover the main icon without the game deciding when
                local tex = button:CreateTexture(nil, "ARTWORK") -- shown whenever the proc is up
                tex:SetAllPoints()
                tex:SetTexture(C_Spell.GetSpellTexture(r.icon))
                tex:SetTexCoord(0.07, 0.93, 0.07, 0.93)
              end
              local fs = (r.over and bar or button):CreateFontString(nil, "OVERLAY", "NumberFontNormalHuge")
              if r.over then fs:SetPoint("BOTTOMRIGHT", button, "BOTTOMRIGHT", -3, 3) else fs:SetPoint("LEFT", button, "RIGHT", 4, 0) end
              fs:SetTextColor(1, 0.82, 0)
              local okN, errN = pcall(button.SetApplicationCount, button, fs, {})
              st.count = okN
              if not okN then st.err = tostring(errN) end
            end)
            st.init = okI
            if not okI then st.err = tostring(errI) end
          end,
        })
        st.slot = okS
        if not okS then st.err = tostring(errS) end
      end
    end
  end
end

local function CreateIcon()
  frame = CreateFrame("Frame", "HotsBBRotationIcon", UIParent)
  frame:SetSize(52, 52)
  frame:SetFrameStrata("MEDIUM")
  frame:SetMovable(true)
  frame:SetClampedToScreen(true)
  frame:RegisterForDrag("LeftButton")
  frame:SetScript("OnDragStart", function(self) if not db.locked then self:StartMoving() end end)
  frame:SetScript("OnDragStop", function(self)
    self:StopMovingOrSizing()
    local point, _, relPoint, x, y = self:GetPoint(1)
    db.point = { point, relPoint, x, y }
  end)
  -- Shift is required: a plain right-click is also how the camera is turned, and pinning the
  -- count by accident silently switches the rotation to the single-target list.
  frame:SetScript("OnMouseUp", function(_, button)
    if button == "RightButton" and IsShiftKeyDown() then CycleEnemies() end
  end)
  frame:SetScript("OnEnter", ShowTooltip)
  frame:SetScript("OnLeave", function() GameTooltip:Hide() end)

  frame.icon = frame:CreateTexture(nil, "ARTWORK")
  frame.icon:SetPoint("TOPLEFT", 2, -2)
  frame.icon:SetPoint("BOTTOMRIGHT", -2, 2)
  frame.icon:SetTexCoord(0.07, 0.93, 0.07, 0.93)

  frame.edges = {}
  local function Edge(p1, p2, w, h)
    local t = frame:CreateTexture(nil, "BORDER")
    t:SetPoint(p1); t:SetPoint(p2)
    if w then t:SetWidth(w) else t:SetHeight(h) end
    frame.edges[#frame.edges + 1] = t
  end
  Edge("TOPLEFT", "TOPRIGHT", nil, 2)
  Edge("BOTTOMLEFT", "BOTTOMRIGHT", nil, 2)
  Edge("TOPLEFT", "BOTTOMLEFT", 2)
  Edge("TOPRIGHT", "BOTTOMRIGHT", 2)

  frame.swipe = CreateFrame("Cooldown", nil, frame, "CooldownFrameTemplate")
  frame.swipe:SetAllPoints(frame.icon)
  frame.swipe:SetDrawBling(false)
  frame.swipe:SetDrawEdge(false)
  frame.swipe:SetHideCountdownNumbers(true)
  frame.swipe.noCooldownCount = true -- keeps cooldown-text addons off it
  frame.swipe:EnableMouse(false)     -- the icon underneath is what gets dragged

  -- Text and the corner icon sit above the swipe so it does not darken them.
  local top = CreateFrame("Frame", nil, frame)
  top:SetAllPoints()
  top:SetFrameLevel(frame.swipe:GetFrameLevel() + 2)

  frame.alt = CreateFrame("Frame", nil, top)
  frame.alt:SetSize(22, 22)
  frame.alt:SetPoint("BOTTOMRIGHT", frame, "BOTTOMRIGHT", 8, -8)
  frame.alt.bg = frame.alt:CreateTexture(nil, "BACKGROUND")
  frame.alt.bg:SetAllPoints()
  frame.alt.bg:SetColorTexture(0, 0, 0, 1)
  frame.alt.icon = frame.alt:CreateTexture(nil, "ARTWORK")
  frame.alt.icon:SetPoint("TOPLEFT", 1, -1)
  frame.alt.icon:SetPoint("BOTTOMRIGHT", -1, 1)
  frame.alt.icon:SetTexCoord(0.07, 0.93, 0.07, 0.93)
  frame.alt.icon:SetDesaturated(true)

  -- The two presses likely to follow, small and to the left of the icon, the nearer one
  -- first (see Forecast).
  frame.next = {}
  for i = 1, 2 do
    local small = CreateFrame("Frame", nil, top)
    small:SetSize(28, 28)
    small:SetPoint("RIGHT", frame, "LEFT", -4 - (i - 1) * 32, 0)
    small:SetAlpha(0.8)
    small.icon = small:CreateTexture(nil, "ARTWORK")
    small.icon:SetAllPoints()
    small.icon:SetTexCoord(0.07, 0.93, 0.07, 0.93)
    small.keybind = small:CreateFontString(nil, "OVERLAY", "NumberFontNormalSmall")
    small.keybind:SetPoint("TOPRIGHT", small, "TOPRIGHT", -1, -1)
    small.keybind:SetTextColor(1, 1, 1)
    small:Hide()
    frame.next[i] = small
  end

  -- The cooldown I am saving, small and to the left: ready whenever I want it. Below the
  -- icon instead where the forecast has the left side.
  frame.saved = CreateFrame("Frame", nil, top)
  frame.saved:SetSize(30, 30)
  frame.saved:SetPoint("RIGHT", frame, "LEFT", -4, 0)
  frame.saved.bg = frame.saved:CreateTexture(nil, "BACKGROUND")
  frame.saved.bg:SetAllPoints()
  frame.saved.bg:SetColorTexture(1, 0.82, 0, 1)
  frame.saved.icon = frame.saved:CreateTexture(nil, "ARTWORK")
  frame.saved.icon:SetPoint("TOPLEFT", 2, -2)
  frame.saved.icon:SetPoint("BOTTOMRIGHT", -2, 2)
  frame.saved.icon:SetTexCoord(0.07, 0.93, 0.07, 0.93)
  frame.saved.keybind = frame.saved:CreateFontString(nil, "OVERLAY", "NumberFontNormalSmall")
  frame.saved.keybind:SetPoint("TOPRIGHT", frame.saved, "TOPRIGHT", -2, -2)
  frame.saved.keybind:SetTextColor(1, 1, 1)
  frame.saved:Hide()

  frame.keybind = top:CreateFontString(nil, "OVERLAY", "NumberFontNormalLarge")
  frame.keybind:SetPoint("TOPRIGHT", frame, "TOPRIGHT", -3, -3)
  frame.keybind:SetJustifyH("RIGHT")
  frame.keybind:SetTextColor(1, 1, 1)

  frame.rank = top:CreateFontString(nil, "OVERLAY", "NumberFontNormalHuge")
  frame.rank:SetPoint("BOTTOMLEFT", frame, "BOTTOMLEFT", 4, 3)
  frame.rank:SetTextColor(1, 0.82, 0)

  frame.label = frame:CreateFontString(nil, "OVERLAY", "GameFontNormalSmall")
  frame.label:SetPoint("TOP", frame, "BOTTOM", 0, -3)

  local elapsedSince = 0
  local ticker = CreateFrame("Frame")
  ticker:SetScript("OnUpdate", function(_, elapsed)
    elapsedSince = elapsedSince + elapsed
    if elapsedSince >= UPDATE_INTERVAL then
      elapsedSince = 0
      Refresh()
    end
  end)

  ApplyLayout()
end

-- ── Slash commands ───────────────────────────────────────────────────────────

-- The /hbr why report as plain text, one entry per line.
local function BuildWhy()
  local out = {}
  local function Add(text) out[#out + 1] = text end
  Add("addon version: " .. BUILD)
  Add("settings panel: " .. tostring(HBR.settingsState or "not registered yet"))
  if not rules then Add("No rules for this spec. The addon covers: " .. HBR.SpecList() .. ".") return out end
  Add("in combat: " .. (UnitAffectingCombat("player") and "yes" or "no"))
  if lastError then Add("last evaluation error: " .. lastError) end
  local ok, spellID, source, line, blizzardID, trace = pcall(Evaluate, true)
  if not ok then Add("evaluation error: " .. tostring(spellID)) return out end
  Add(("showing: %s - %s"):format(spellID and SpellName(spellID) or "nothing", SOURCE_TEXT[source] or "no recommendation"))
  Add("Blizzard suggests: " .. (blizzardID and SpellName(blizzardID) or "nothing"))
  if rules and rules.forecast then
    Add("likely next: " .. (db.showNext == false and "turned off" or (forecastText and forecastText ~= "" and forecastText or "nothing")) .. (forecastError and ("; error: " .. forecastError) or ""))
  end
  for _, st in ipairs(readoutState) do
    Add(("stack readout %s (drawn by the game beside the icon): container=%s unit=%s slot=%s frame=%s icon=%s count=%s%s"):format(st.name,
      tostring(st.container), tostring(st.unit), tostring(st.slot), tostring(st.init), st.bar == nil and "whenever up" or st.bar and "only at full stacks" or "whenever up (bar refused)", tostring(st.count), st.err and "; error: " .. st.err or ""))
  end
  for _, st in ipairs(readoutState) do
    if st.maxEnemies then
      Add(("stack readout %s: %s (only shown on up to %d enemies)"):format(st.name, st.shown == false and "put away right now" or "on show", st.maxEnemies))
    end
  end
  if readoutState.err then Add("stack readouts failed: " .. readoutState.err) end
  if next(saved) then
    Add("saving (passed over " .. HOLD_AFTER .. " times; back on the icon after the fight): " .. table.concat(SortedKeys(saved), ", ")
      .. (savedShown and "; shown small now: " .. (SpellName(savedShown) or savedShown) or ""))
  end
  local plates = {}
  local auto = AutoCountEnemies(function(unit, p)
    plates[#plates + 1] = ("  %s %s: counted=%s attackable=%s inCombat=%s dead=%s reaction=%s sameNeutralAsTarget=%s inMelee=%s"):format(
      unit, p.name or "(name hidden)", tostring(p.counted), tostring(p.hostile), tostring(p.fighting),
      tostring(p.dead), tostring(p.reaction), tostring(p.lookalike),
      p.recently and "a moment ago" or tostring(p.nearPet)):gsub("inMelee=", rules.pet and "nearPet=" or "inMelee=")
  end)
  Add("targets used: " .. EnemyLabel() .. "; automatic count: " .. auto .. (countReadable and "" or " (some nameplates unreadable)"))
  local gcdLeft, exact = GCDLeft()
  Add(("GCD left: %.2fs (%s)"):format(gcdLeft, exact and "from the game" or "estimated")
    .. (rules.atNextPress and ("; %s left at next press: %.2fs"):format(rules.atNextPress.label, LeftAtNextPress()) or ""))
  Add("keybind shown: " .. (KeybindFor(spellID) or "none found on the action bars"))
  if rules.pet then
    Add("counting: " .. tostring(petCountMode) .. "; pet range check has worked this session: " .. (petCheckWorks and "yes" or "no"))
    for _, a in ipairs(petAttacks or {}) do
      Add(("  pet attack %s: range=%s targetInRange=%s"):format(a.name, tostring(a.range), tostring(select(2, pcall(a.check, "target")))))
    end
    if not petAttacks or #petAttacks == 0 then Add("  no short-range pet attack found to measure with") end
  else
    Add("counting: " .. tostring(petCountMode) .. "; melee range check has worked this session: " .. (petCheckWorks and "yes" or "no")
      .. "; target in melee right now: " .. tostring(select(2, pcall(InMelee, "target"))))
  end
  for _, text in ipairs(ProbeReport()) do Add(text) end
  if rules.autoCast then Add("casts the game made for me, not counted as presses: " .. autoCasts) end
  Add("")
  Add("Recent presses, newest first (what the icon showed just before each):")
  if #history == 0 then Add("  none") end
  for _, p in ipairs(history) do
    local gcd = "no GCD seen"
    if p.gcdLeft then
      gcd = ("GCD %.2fs left %.2fs after the press (%s)"):format(p.gcdLeft, p.gcdAge, p.gcdExact and "from the game" or "estimated")
      if p.gcdEnd then gcd = gcd .. (", really ended at about %.1fs"):format(p.gcdEnd) end
    end
    Add(("  %.1fs ago  %s; icon: %s for %.1fs (%s), %s; %s"):format(GetTime() - p.at, p.token, p.shown or "nothing",
      p.shownFor or 0, p.source or "-", p.targets or "-", gcd))
  end
  Add("")
  Add("Icon changes, newest first:")
  for _, c in ipairs(shownLog) do
    Add(("  %.1fs ago  %s (%s), %s, %s; GCD left %.2f, %s; %s; cooldowns last reported %.1fs before%s"):format(GetTime() - c.since,
      c.label or "nothing", c.source or "-", c.targets or "-", c.target, c.gcdLeft, c.state or "-",
      c.ready and "ready" or "predicted, not ready yet", c.flagsAge, c.short))
  end
  Add("")
  Add("Nameplates:")
  if #plates == 0 then Add("  none") end
  for _, text in ipairs(plates) do Add(text) end
  for token, wait in pairs(rules and rules.waitFor or {}) do
    local left = WaitingFor(token)
    Add(("  %s: %s (%s comes back after about %.0fs by my timing)"):format(token,
      left and ("waiting, %s due in about %.0fs"):format(wait.leader, left) or "not waiting",
      wait.leader, LeaderLength(wait.leader, wait.typical)))
  end
  Add("")
  Add("Rules considered:")
  for _, step in ipairs(trace or {}) do Add(("  %s  %s"):format(step.verdict, step.line.raw)) end
  if line then Add("  chosen  " .. line.raw) end
  -- What the addon believes about each spell and buff, for diagnosing a wrong pick.
  local now = GetTime()
  local function SortedKeys(t)
    local keys = {}
    for k in pairs(t) do keys[#keys + 1] = k end
    table.sort(keys)
    return keys
  end
  Add("")
  Add("Spells:")
  for _, token in ipairs(SortedKeys(rules.spells)) do
    local id = rules.spells[token][1]
    local depleted, recharging = ReadCooldown(id)
    local exact = ExactCooldown(token, id)
    local figures = "hidden by the game"
    if not depleted and not recharging then figures = "ready"
    elseif exact.remains or exact.charges then
      figures = (exact.remains and ("%.1fs left"):format(exact.remains) or "")
        .. (exact.charges and (" %.2f charges, full in %.1fs"):format(exact.charges, exact.fullRecharge) or "")
        .. (exact.estimated and exact.charges and RechargeTime(token) and (", one charge takes %.1fs by my count (GCD taken as %.2fs)"):format(RechargeTime(token), gcdLength or gcdMax) or "")
        .. (exact.estimated and " (estimated)" or "")
    end
    Add(("  %s: at next press: %s; usable=%s onCooldown=%s recharging=%s lastCast=%s"):format(token, figures,
      tostring(plain(C_Spell.IsSpellUsable(id))), tostring(depleted), tostring(recharging),
      lastCast[token] and ("%.1fs ago"):format(now - lastCast[token]) or "never"))
  end
  Add("")
  Add("Casts of mine that matched no rotation spell, newest first:")
  if #unknownCasts == 0 then Add("  none") end
  for _, u in ipairs(unknownCasts) do
    Add(("  %.1fs ago  %s (%s)%s"):format(now - u.at, u.name or "name hidden", u.id and tostring(u.id) or "id hidden by the game", (u.count or 1) > 1 and (", " .. u.count .. " times") or ""))
  end
  Add("")
  Add("What the game showed this session (button glows; buttons turning into another spell):")
  local shownAny = false
  for _, pair in ipairs({ { seenGlows, "glowed" }, { seenTurns, "" } }) do
    for key, e in pairs(pair[1]) do
      shownAny = true
      local label = pair[2] == "glowed" and (("%s (%s) glowed"):format(e.name or "name hidden", tostring(key))) or e.name
      Add(("  %s: %d on, %d off, last %.1fs ago"):format(label, e.on, e.off, now - e.at))
    end
  end
  if not shownAny then Add("  nothing") end
  Add("")
  Add("Buffs:")
  for _, name in ipairs(SortedKeys(rules.buffs)) do
    local buff = rules.buffs[name]
    local talented = not buff.talent or HasTalent(buff.talent)
    local left = buffStart[name] and (buff.duration - (now - buffStart[name])) or 0
    local stacks = left > 0 and buff.maxStacks and (", %d stacks by my count"):format(buffStacks[name] or 1) or ""
    local shown = talented and BuffShown(name)
    local live = shown == true and "; up, by its button" or shown == false and "; down, by its button" or ""
    Add(("  %s: %s%s%s"):format(name, not talented and "not talented" or left > 0 and ("%.1fs left by my timer"):format(left) or "down by my timer", stacks, live))
  end
  return out
end

local whyFrame
local function CreateWhyFrame()
  local f = CreateFrame("Frame", "HotsBBRotationWhyFrame", UIParent)
  f:SetSize(640, 460)
  f:SetPoint("CENTER")
  f:SetFrameStrata("DIALOG")
  f:SetClampedToScreen(true)
  f:SetMovable(true)
  f:EnableMouse(true)
  f:RegisterForDrag("LeftButton")
  f:SetScript("OnDragStart", f.StartMoving)
  f:SetScript("OnDragStop", f.StopMovingOrSizing)
  f:Hide()
  tinsert(UISpecialFrames, "HotsBBRotationWhyFrame") -- Escape closes it

  local bg = f:CreateTexture(nil, "BACKGROUND")
  bg:SetAllPoints()
  bg:SetColorTexture(0.05, 0.05, 0.07, 0.95)

  local title = f:CreateFontString(nil, "OVERLAY", "GameFontNormal")
  title:SetPoint("TOPLEFT", 12, -12)
  title:SetText("HotsBB Rotation: why this spell")
  local hint = f:CreateFontString(nil, "OVERLAY", "GameFontHighlightSmall")
  hint:SetPoint("BOTTOMLEFT", 12, 10)
  hint:SetText("Click the text to select it all, then Ctrl+C. Escape closes. /hbr why again refreshes.")
  local close = CreateFrame("Button", nil, f, "UIPanelCloseButton")
  close:SetPoint("TOPRIGHT", 0, 0)
  -- The template's own click handler goes through HideUIPanel, which the game can block
  -- for addon windows in combat; hide the window directly.
  close:SetFrameLevel(f:GetFrameLevel() + 10)
  close:SetScript("OnClick", function() f:Hide() end)

  local scroll = CreateFrame("ScrollFrame", nil, f, "UIPanelScrollFrameTemplate")
  scroll:SetPoint("TOPLEFT", 12, -36)
  scroll:SetPoint("BOTTOMRIGHT", -32, 30)
  local box = CreateFrame("EditBox", nil, scroll)
  box:SetMultiLine(true)
  box:SetAutoFocus(false)
  box:SetFontObject("ChatFontNormal")
  box:SetWidth(590)
  box:SetScript("OnEscapePressed", function() f:Hide() end)
  box:SetScript("OnMouseUp", function(self) self:SetFocus() self:HighlightText() end)
  -- Read-only: put the report back if a key press replaced the selection.
  box:SetScript("OnTextChanged", function(self, userInput)
    if userInput then self:SetText(f.report or "") self:HighlightText() end
  end)
  scroll:SetScrollChild(box)
  f.box, f.scroll = box, scroll
  return f
end

local function ShowWhy()
  whyFrame = whyFrame or CreateWhyFrame()
  -- "|" starts an escape code in WoW text, and the priority list uses it for "or".
  -- Spelled out, it displays and copies the same.
  whyFrame.report = table.concat(BuildWhy(), "\n"):gsub("|", " or ")
  whyFrame.box:SetText(whyFrame.report)
  whyFrame.box:SetCursorPosition(0)
  whyFrame.scroll:SetVerticalScroll(0)
  whyFrame:Show()
  -- Taking keyboard focus mid-fight would swallow ability keys, so only do it out of combat.
  if InCombatLockdown() then
    whyFrame.box:ClearFocus()
  else
    whyFrame.box:SetFocus()
    whyFrame.box:HighlightText()
  end
end

-- ── Settings panel ───────────────────────────────────────────────────────────
-- A page in the game's Options (AddOns tab) for what the slash commands set. The Settings API
-- has shifted across patches, so every call is guarded; the slash commands always work.
-- Kept in HBR, not as locals: the file is near Lua's limit of 200 of them.
function HBR.RegisterSettings()
  if HBR.settingsCategory then return end
  if not (Settings and Settings.RegisterVerticalLayoutCategory and Settings.RegisterAddOnSetting and Settings.CreateCheckbox) then
    HBR.settingsState = "not available in this client (the slash commands still work)"
    return
  end
  local ok, err = pcall(function()
    local category, layout = Settings.RegisterVerticalLayoutCategory("HotsBB Rotation")
    local function changed()
      if frame then ApplyLayout(); UpdateSwipe(); Refresh() end
    end
    local function watch(variable)
      if Settings.SetOnValueChangedCallback then Settings.SetOnValueChangedCallback(variable, changed) end
    end
    local function checkbox(key, label, tooltip)
      local variable = "HotsBBRotation_" .. key
      local setting = Settings.RegisterAddOnSetting(category, variable, key, db, "boolean", label, DEFAULTS[key])
      watch(variable)
      Settings.CreateCheckbox(category, setting, tooltip)
    end
    if layout and layout.AddInitializer and CreateSettingsListSectionHeaderInitializer then
      layout:AddInitializer(CreateSettingsListSectionHeaderInitializer("The icon (the same on every spec)"))
    end
    checkbox("enabled", "Show the icon", "Off hides it on every spec. Same as /hbr on / /hbr off.")
    checkbox("locked", "Lock the icon", "Unlocked, the icon can be dragged, and it stays on screen out of combat so you can place it.")
    if Settings.CreateSliderOptions and Settings.CreateSlider then
      local setting = Settings.RegisterAddOnSetting(category, "HotsBBRotation_scale", "scale", db, "number", "Icon size", DEFAULTS.scale)
      local options = Settings.CreateSliderOptions(0.5, 3, 0.05)
      if options.SetLabelFormatter and MinimalSliderWithSteppersMixin then
        options:SetLabelFormatter(MinimalSliderWithSteppersMixin.Label.Right, function(v) return string.format("%d%%", v * 100 + 0.5) end)
      end
      watch("HotsBBRotation_scale")
      Settings.CreateSlider(category, setting, options, "How big the icon is. Same as /hbr scale.")
    end
    if layout and layout.AddInitializer and CreateSettingsButtonInitializer then
      layout:AddInitializer(CreateSettingsButtonInitializer("Icon position", "Reset position", function()
        db.point = { unpack(DEFAULTS.point) }
        changed()
      end, "Puts the icon back just below the middle of the screen.", true))
    end
    -- The target count is "auto" or a number in the saved settings; the dropdown shows 0 for auto.
    local createDropdown = Settings.CreateDropdown or Settings.CreateDropDown
    if Settings.RegisterProxySetting and createDropdown and Settings.CreateControlTextContainer then
      local setting = Settings.RegisterProxySetting(category, "HotsBBRotation_enemies", "number", "Target count", 0,
        function() return db.enemies == "auto" and 0 or tonumber(db.enemies) or 0 end,
        function(v) db.enemies = v == 0 and "auto" or v; changed() end)
      local function options()
        local list = Settings.CreateControlTextContainer()
        list:Add(0, "Automatic")
        for n = 1, 8 do list:Add(n, n == 1 and "1 (single target)" or tostring(n)) end
        return list:GetData()
      end
      createDropdown(category, setting, options, "Automatic counts the enemies in melee range (Beast Mastery: near the pet). A fixed number pins it, e.g. to stay on the single-target rotation. Shift-right-click on the icon cycles it.")
    end
    if layout and layout.AddInitializer and CreateSettingsListSectionHeaderInitializer then
      layout:AddInitializer(CreateSettingsListSectionHeaderInitializer("On and around the icon"))
    end
    checkbox("showNext", "Likely next spells", "Two small icons beside the main one: the presses most likely to follow it (specs that have a forecast).")
    checkbox("showKeybind", "Keybind text", "The key bound to the suggested spell, in the icon's corner.")
    checkbox("showGCD", "Global cooldown swipe", "The global cooldown drawn over the icon.")
    checkbox("showBlizzard", "Blizzard's pick", "A small icon with Blizzard's own suggestion when the priority list picks something else.")
    -- Which specs the addon has a priority list for. On any other spec the icon stays hidden.
    if layout and layout.AddInitializer and CreateSettingsListSectionHeaderInitializer then
      layout:AddInitializer(CreateSettingsListSectionHeaderInitializer("Works on these specs (others: no icon)"))
      for _, line in ipairs(HBR.SpecsByClass()) do
        layout:AddInitializer(CreateSettingsListSectionHeaderInitializer(line))
      end
    end
    Settings.RegisterAddOnCategory(category)
    HBR.settingsCategory = category
  end)
  HBR.settingsState = ok and "in Options, AddOns tab (/hbr options)" or ("failed to register: " .. tostring(err))
end

function HBR.OpenSettings()
  if not (HBR.settingsCategory and Settings and Settings.OpenToCategory) then
    Print("the settings panel is not available (" .. tostring(HBR.settingsState) .. "). /hbr lists the commands.")
    return
  end
  if InCombatLockdown() then Print("the settings can't open in combat.") return end
  Settings.OpenToCategory(HBR.settingsCategory:GetID())
end

local function Slash(msg)
  local cmd, arg = (msg or ""):lower():match("^%s*(%S*)%s*(.-)%s*$")
  if cmd == "lock" then db.locked = true
  elseif cmd == "unlock" then db.locked = false
  elseif cmd == "on" then db.enabled = true
  elseif cmd == "off" then db.enabled = false
  elseif cmd == "blizzard" then db.showBlizzard = not db.showBlizzard
  elseif cmd == "next" then
    db.showNext = db.showNext == false
    Print("the two small 'likely next' icons are " .. (db.showNext and "on" or "off") .. (rules and not rules.forecast and " (this spec has no forecast yet)" or "") .. ".")
  elseif cmd == "keybind" or cmd == "keybinds" then
    db.showKeybind = not db.showKeybind
    Print("keybind text " .. (db.showKeybind and "on" or "off") .. ".")
  elseif cmd == "gcd" then
    db.showGCD = not db.showGCD
    UpdateSwipe()
    Print("global cooldown swipe " .. (db.showGCD and "on" or "off") .. ".")
  elseif cmd == "scale" and tonumber(arg) then db.scale = math.min(3, math.max(0.5, tonumber(arg)))
  elseif cmd == "targets" or cmd == "enemies" then
    if arg == "auto" then db.enemies = "auto"
    elseif tonumber(arg) then db.enemies = math.max(1, math.floor(tonumber(arg)))
    else Print("usage: /hbr targets auto | <number>") return end
  elseif cmd == "keep" or cmd == "save" or cmd == "boss" then RecKeep(arg) return
  elseif cmd == "why" then ShowWhy() return
  elseif cmd == "options" or cmd == "settings" or cmd == "config" then HBR.OpenSettings() return
  elseif cmd == "reset" then
    lastError, retryAt = nil, 0
    local record = db.record -- settings go back to default; recorded fights stay
    for k in pairs(db) do db[k] = nil end
    db.record = record
    for k, v in pairs(DEFAULTS) do db[k] = type(v) == "table" and { unpack(v) } or v end
  else
    Print("/hbr (or the spec's own: " .. META.slash .. ") lock | unlock | on | off | targets auto|<n> | scale <0.5-3> | blizzard | next | keybind | gcd | why | keep | reset | power. /hbr options opens the settings.")
    return
  end
  ApplyLayout()
  Refresh()
end

-- Everything learned about the spec being played, cleared when another spec is loaded.
HBR.ResetSpecState = function()
  wipe(saved); wipe(afterEmpower); wipe(usableLatch); wipe(usableBefore); wipe(leaderDown); wipe(heldShort)
  wipe(anchorCost); wipe(castBegan); wipe(glowOneAt); petAttacks = nil
  wipe(history); wipe(shownLog); wipe(unknownCasts); wipe(seenGlows); wipe(seenTurns); wipe(lastTurn)
end

-- ── Events ───────────────────────────────────────────────────────────────────

local events = CreateFrame("Frame")
events:RegisterEvent("ADDON_LOADED")
events:SetScript("OnEvent", function(_, event, arg1, arg2, arg3, ...)
  if event == "ADDON_LOADED" then
    if arg1 ~= ADDON_NAME then return end
    HotsBBRotationDB = type(HotsBBRotationDB) == "table" and HotsBBRotationDB or {}
    db = HotsBBRotationDB
    for k, v in pairs(DEFAULTS) do
      if db[k] == nil then db[k] = type(v) == "table" and { unpack(v) } or v end
    end
    -- The small Blizzard icon is off unless asked for again: it used to be on by default.
    if not db.blizzardIconAsked then db.blizzardIconAsked = true; db.showBlizzard = false end
    RecInit()
    HBR.RegisterSettings()
    events:RegisterEvent("PLAYER_ENTERING_WORLD")
    events:RegisterEvent("PLAYER_SPECIALIZATION_CHANGED")
    events:RegisterEvent("TRAIT_CONFIG_UPDATED")
    events:RegisterEvent("PLAYER_TALENT_UPDATE")
    events:RegisterEvent("SPELLS_CHANGED")
    events:RegisterEvent("PLAYER_REGEN_ENABLED")
    events:RegisterEvent("PLAYER_TARGET_CHANGED")
    events:RegisterEvent("UNIT_SPELL_HASTE")
    events:RegisterEvent("ACTIONBAR_SLOT_CHANGED")
    events:RegisterEvent("ACTIONBAR_PAGE_CHANGED")
    events:RegisterEvent("UPDATE_BINDINGS")
    events:RegisterEvent("NAME_PLATE_UNIT_REMOVED")
    events:RegisterEvent("SPELL_UPDATE_COOLDOWN")
    events:RegisterUnitEvent("UNIT_SPELLCAST_SUCCEEDED", "player")
    events:RegisterUnitEvent("UNIT_SPELLCAST_CHANNEL_START", "player")
    events:RegisterUnitEvent("UNIT_SPELLCAST_CHANNEL_UPDATE", "player")
    events:RegisterUnitEvent("UNIT_SPELLCAST_CHANNEL_STOP", "player")
    for _, e in ipairs({ "UNIT_SPELLCAST_START", "UNIT_SPELLCAST_STOP", "UNIT_SPELLCAST_INTERRUPTED", "UNIT_SPELLCAST_FAILED",
      "UNIT_SPELLCAST_EMPOWER_START", "UNIT_SPELLCAST_EMPOWER_STOP" }) do
      pcall(events.RegisterUnitEvent, events, e, "player")
    end
    events:RegisterUnitEvent("UNIT_PET", "player")
    events:RegisterEvent("SPELL_ACTIVATION_OVERLAY_GLOW_SHOW")
    pcall(events.RegisterEvent, events, "SPELL_ACTIVATION_OVERLAY_SHOW")
    pcall(events.RegisterEvent, events, "SPELL_ACTIVATION_OVERLAY_HIDE")
    events:RegisterEvent("SPELL_ACTIVATION_OVERLAY_GLOW_HIDE")
    -- Besides the shared /hbr below: /hotsbbrotation, and each spec's own old command (/hba,
    -- /hbfu, ...) from when every spec was a separate addon.
    local own, seen = { "/hotsbbrotation" }, { ["/hbr"] = true, ["/hotsbbrotation"] = true }
    for _, specID in ipairs((function() local ids = {} for id in pairs(HotsBBRotationRules or {}) do ids[#ids + 1] = id end table.sort(ids) return ids end)()) do
      local slash = HotsBBRotationRules[specID].meta and HotsBBRotationRules[specID].meta.slash
      if slash and not seen[slash] then seen[slash] = true; own[#own + 1] = slash end
    end
    for i, text in ipairs(own) do _G["SLASH_HOTSBBROTATION" .. i] = text end
    SlashCmdList.HOTSBBROTATION = Slash
    -- One command for every HotsBB rotation addon: /hbr goes to whichever of them has rules
    -- for the spec being played. Each addon adds itself here; the first one loaded owns the
    -- command. (The same lines are in the Death Knight addons, which are separate copies.)
    HotsBBRotationShared = HotsBBRotationShared or { addons = {} }
    table.insert(HotsBBRotationShared.addons, { active = function() return rules ~= nil end, slash = Slash })
    -- (Re)defined by the first addon built from this base, even if a Death Knight copy got
    -- there first: this version also has "/hbr power", which works on any class.
    if not SlashCmdList.HOTSBB or not HotsBBRotationShared.power then
      SLASH_HOTSBB1 = "/hbr" -- not /hb: the Homebound addon has that
      SLASH_HOTSBB2 = "/hotsbb"
      HotsBBRotationShared.power = PowerProbe
      SlashCmdList.HOTSBB = function(msg)
        if (msg or ""):lower():match("^%s*power") then return HotsBBRotationShared.power.start() end
        for _, addon in ipairs(HotsBBRotationShared.addons) do
          if addon.active() then return addon.slash(msg) end
        end
        print("|cff7ec8ffHotsBB:|r none of the rotation addons has rules for this spec. (/hbr power works on any class.)")
      end
    end
  elseif event == "SPELL_ACTIVATION_OVERLAY_SHOW" or event == "SPELL_ACTIVATION_OVERLAY_HIDE" then
    pcall(OverlayEvent, event == "SPELL_ACTIVATION_OVERLAY_SHOW", arg1, arg2, arg3, ...)
  elseif event == "SPELL_ACTIVATION_OVERLAY_GLOW_SHOW" or event == "SPELL_ACTIVATION_OVERLAY_GLOW_HIDE" then
    local id = plain(arg1)
    if id then
      glowEvents = glowEvents + 1
      NoteSeen(seenGlows, id, SpellName(id), event == "SPELL_ACTIVATION_OVERLAY_GLOW_SHOW")
      glowSeen[id] = event == "SPELL_ACTIVATION_OVERLAY_GLOW_SHOW" or nil
      glowNow[id] = glowSeen[id]
      glowLastOn[id] = GetTime()
    end
  elseif event == "UNIT_SPELLCAST_SUCCEEDED" then
    OnPlayerCast(arg3)
  elseif event == "UNIT_SPELLCAST_CHANNEL_START" or event == "UNIT_SPELLCAST_CHANNEL_UPDATE" or event == "UNIT_SPELLCAST_CHANNEL_STOP" then
    UpdateSwipe()
  elseif event == "UNIT_SPELLCAST_START" or event == "UNIT_SPELLCAST_EMPOWER_START" then
    local id = plain(arg3)
    local token = id and rules and idToToken[id]
    if token then
      local c = castBegan
      c.token, c.at, c.shown, c.guid, c.open = token, GetTime(), shownLog[1], plain(arg2), true
      c.empower = event == "UNIT_SPELLCAST_EMPOWER_START"
      c.ends = nil
      pcall(function()
        local name, _, _, _, e = UnitCastingInfo("player")
        e = name and plain(e)
        if type(e) == "number" then c.ends = e / 1000 end
      end)
    end
    UpdateSwipe()
    if rules and rules.casts then Refresh() end
  elseif event == "UNIT_SPELLCAST_STOP" or event == "UNIT_SPELLCAST_INTERRUPTED" or event == "UNIT_SPELLCAST_FAILED"
    or event == "UNIT_SPELLCAST_EMPOWER_STOP" then
    local c = castBegan
    if event == "UNIT_SPELLCAST_EMPOWER_STOP" then
      if c.empower then c.open = false end
    elseif event == "UNIT_SPELLCAST_FAILED" then
      -- A press that fails while something else is being cast says nothing about that cast.
      local guid = plain(arg2)
      if not c.empower and guid and guid == c.guid then c.open = false end
    elseif not c.empower then
      c.open = false
    end
    UpdateSwipe()
    if rules and rules.casts then Refresh() end
  elseif event == "SPELL_UPDATE_COOLDOWN" then
    RecordGCDFlags()
    SyncAllCharges()
    UpdateSwipe()
  elseif event == "ACTIONBAR_SLOT_CHANGED" or event == "ACTIONBAR_PAGE_CHANGED" or event == "UPDATE_BINDINGS" then
    wipe(keybindCache)
    petAttacks = nil
  elseif event == "NAME_PLATE_UNIT_REMOVED" then
    if arg1 then nearPetAt[arg1] = nil end -- the token goes to another mob next
  elseif event == "UNIT_PET" then
    petAttacks, petCount = nil, nil
    wipe(nearPetAt)
  elseif event == "PLAYER_ENTERING_WORLD" or event == "PLAYER_SPECIALIZATION_CHANGED" then
    if event == "PLAYER_SPECIALIZATION_CHANGED" and arg1 and arg1 ~= "player" then return end
    if not frame then CreateIcon() end
    wipe(keybindCache)
    LoadSpec()
    SnapshotPower()
    Refresh()
  elseif event == "PLAYER_TARGET_CHANGED" then
    wipe(usableLatch); wipe(usableBefore)
  elseif event == "PLAYER_REGEN_ENABLED" then
    wipe(prevGcd)
    wipe(saved)
    passed.token, passed.presses = nil, 0
    wipe(usableLatch); wipe(usableBefore)
    -- Timers for my debuffs on a target: the fight is over, so the next target has none.
    for name, buff in pairs(rules and rules.buffs or {}) do
      if buff.onTarget then buffStart[name], buffStacks[name] = nil, nil end
    end
    SnapshotSpells()
    SnapshotPower()
  elseif event == "UNIT_SPELL_HASTE" then
    if arg1 == "player" then SnapshotSpells() end
  else -- talents or spellbook changed
    petAttacks = nil
    RefreshTalents()
    BuildSpellMaps()
    SnapshotSpells()
    SnapshotPower()
  end
end)

HBR._internal = {
  Evaluate = Evaluate, Forecast = Forecast,
  OnPlayerCast = OnPlayerCast,
  TokenFor = TokenFor,
  LoadSpec = LoadSpec,
  Refresh = Refresh,
  Slash = Slash,
  State = function() return { rules = rules, lastCast = lastCast, prevGcd = prevGcd, buffStart = buffStart, counters = counters, snapshot = snapshot, db = db, saved = saved, savedShown = savedShown, shown = shownLog[1] and shownLog[1].label } end,
}
