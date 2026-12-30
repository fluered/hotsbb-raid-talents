-- BUILT FILE. Do not edit it here: change scripts/rotation/base/Engine.lua (shared by every addon built
-- from that base) and run  node scripts/rotation/build.js
-- HotsBB Rotation — rule engine. Pure Lua: no WoW API in this file, everything it knows
-- about the game arrives through the `env` table Core.lua builds each evaluation. That
-- keeps it runnable outside the client (see README, "Testing without the game").
--
-- The problem it solves: Rules.lua is SimulationCraft's priority list, but in combat the
-- client hides most of what that list asks about. So every value is an INTERVAL [lo, hi]
-- of what it could be, and every condition comes out true, false or unknown:
--
--   cooldown.bestial_wrath.remains   ready -> [0,0]; on cooldown -> 90 - time since my cast
--   full_recharge_time               at max charges -> [0,0]; else a bounded guess
--   buff.beast_cleave.remains        10s after my Wild Thrash, counted down locally
--   focus, cobra_fang stacks, ...    [0, inf) — unknown
--
-- Walking the list top-down, the first castable line whose condition is certainly true
-- wins. A line whose condition is unknown wins only if it is the spell Blizzard's Assisted
-- Combat is suggesting right now — Blizzard's engine sees the real state, so its pick
-- settles what this one cannot see. If nothing is certain, Blizzard's pick stands, unless
-- the list ruled that spell out for certain; then the first line that might apply is shown.

local Engine = {}
HotsBBRotationEngine = Engine

local HUGE = math.huge
local STOP = {} -- walk() result meaning "stop searching, nothing was certain"
local EPS = 0.001

-- Truth of an interval, SimC style (non-zero is true): true, false, or nil for unknown.
local function truth(lo, hi)
  if lo > 0 or hi < 0 then return true end
  if lo == 0 and hi == 0 then return false end
  return nil
end

local function fromTruth(t)
  if t == true then return 1, 1 end
  if t == false then return 0, 0 end
  return 0, 1
end

local eval

local function cooldownValue(env, token, field)
  local cd = env.cooldown(token)
  if not cd then return 0, HUGE end
  local max = cd.maxCharges or 1
  -- depleted: no charge to spend. recharging: below max charges.
  local depleted, recharging = cd.depleted, cd.recharging or cd.depleted
  local recharge = cd.duration or HUGE -- one cooldown / one charge, as measured out of combat

  -- Figures the client gave outright beat anything worked out below.
  if field == "max_charges" then return max, max end
  if field == "full_recharge_time" and cd.fullRecharge then return cd.fullRecharge, cd.fullRecharge end
  if field == "charges_fractional" and cd.charges then return cd.charges, cd.charges end
  if field == "charges" and cd.charges then local n = math.floor(cd.charges); return n, n end

  if field == "remains" or field == "ready" or field == "up" then
    local lo, hi
    if not depleted then
      lo, hi = 0, 0
    elseif cd.remains then
      lo = math.max(EPS, cd.remains)
      hi = lo
    else
      lo, hi = EPS, recharge
      if cd.sinceCast and recharge < HUGE then
        -- Counted from my own cast. Always an upper bound (resets and reductions only
        -- shorten it); a lower bound too when the rules say nothing shortens this one.
        hi = math.max(EPS, recharge - cd.sinceCast)
        -- Spending shortens it (Anger Management), but never below minLength.
        if cd.minLength then lo = math.max(EPS, cd.minLength - cd.sinceCast) end
        if cd.model == "fixed" then
          lo = hi
        elseif cd.model == "hasted" then
          -- Taken at the pre-fight haste. More haste in combat only ends it sooner, and then
          -- the client's own "ready" flag takes over; a wide range here instead would let
          -- Blizzard's pick through seconds early (Bestial Wrath long before Wild Thrash).
          hi = math.max(EPS, (cd.expected or recharge) - cd.sinceCast)
          lo = hi
        end
      end
    end
    if field == "remains" then return lo, hi end
    if hi == 0 then return 1, 1 end
    if lo > 0 then return 0, 0 end
    return 0, 1
  elseif field == "full_recharge_time" then
    if not recharging then return 0, 0 end
    if depleted then
      -- At least the charges after this one still have to recharge in full. Halved
      -- because haste gained in combat shortens a recharge by an amount we cannot read.
      return math.max(EPS, (max - 1) * recharge * 0.5), max * recharge
    end
    return EPS, math.max(EPS, (max - 1) * recharge)
  elseif field == "charges_fractional" then
    if not recharging then return max, max end
    if depleted then return 0, 1 - EPS end
    return 1, max - EPS
  elseif field == "charges" then
    if not recharging then return max, max end
    if depleted then return 0, 0 end
    return 1, math.max(1, max - 1)
  end
  return 0, HUGE
end

local function buffValue(env, name, field)
  local lo, hi = env.buffRemains(name)
  if field == "remains" then return lo, hi end
  local up
  if lo > 0 then up = true elseif hi == 0 then up = false end
  if field == "down" and up ~= nil then up = not up end
  return fromTruth(up)
end

local function compare(op, alo, ahi, blo, bhi)
  local t
  if op == "lt" then
    if ahi < blo then t = true elseif alo >= bhi then t = false end
  elseif op == "le" then
    if ahi <= blo then t = true elseif alo > bhi then t = false end
  elseif op == "gt" then
    if alo > bhi then t = true elseif ahi <= blo then t = false end
  elseif op == "ge" then
    if alo >= bhi then t = true elseif ahi < blo then t = false end
  else -- eq / ne
    if alo == ahi and blo == bhi and alo == blo then t = true
    elseif ahi < blo or alo > bhi then t = false end
    if op == "ne" and t ~= nil then t = not t end
  end
  return fromTruth(t)
end

local function product(alo, ahi, blo, bhi)
  local lo, hi = HUGE, -HUGE
  for _, a in ipairs({ alo, ahi }) do
    for _, b in ipairs({ blo, bhi }) do
      local v = (a == 0 or b == 0) and 0 or a * b -- 0 * inf is 0 here, not NaN
      if v < lo then lo = v end
      if v > hi then hi = v end
    end
  end
  return lo, hi
end

-- Returns lo, hi for a compiled condition node (see scripts/export-rotation.js).
eval = function(node, env, token)
  local kind = node[1]
  if kind == "num" then return node[2], node[2]
  elseif kind == "unk" then return 0, HUGE
  elseif kind == "talent" then return fromTruth(env.talent(node[2]) and true or false)
  elseif kind == "enemies" then local n = env.enemies(); return n, n
  elseif kind == "boss" then return env.boss()
  elseif kind == "gcd" then return env.gcd()
  elseif kind == "exec" then return env.castTime(token)
  elseif kind == "prev" then return fromTruth(env.prevGcd(node[2]) == node[3])
  elseif kind == "cd" then return cooldownValue(env, node[2], node[3])
  elseif kind == "buff" then return buffValue(env, node[2], node[3])
  elseif kind == "glow" then return env.glow(node[2])
  elseif kind == "counter" then return env.counter(node[2])
  elseif kind == "bstack" then return env.buffStacks(node[2])
  elseif kind == "rune" then return env.runes()
  elseif kind == "usable" then return fromTruth(env.usableNow(node[2]))
  elseif kind == "latched" then return fromTruth(env.latchedUsable(node[2], node[3]))
  elseif kind == "res" then return env.resource()
  elseif kind == "resmax" then return env.resourceMax()
  elseif kind == "stealth" then return fromTruth(env.stealthed())
  elseif kind == "overlay" then return fromTruth(env.overlay(node[2], node[3]))
  elseif kind == "power" then return env.power()
  -- The spell being cast right now (not yet landed), and the seconds left on its cast.
  elseif kind == "executing" then return fromTruth(env.executing and env.executing(node[2]) or false)
  elseif kind == "exec_remains" then local r = env.executeRemains and env.executeRemains(node[2]) or 0; return r, r
  elseif kind == "deficit" then
    local lo, hi = env.power()
    local max = env.powerMax()
    return math.max(0, max - hi), math.max(0, max - lo)
  elseif kind == "assume" then
    -- A comparison the addon often cannot settle, with the answer to use when it cannot.
    local lo, hi = eval(node[3], env, token)
    if truth(lo, hi) == nil then return node[2], node[2] end
    return lo, hi
  elseif kind == "if" then
    local t = truth(eval(node[2], env, token))
    if t == true then return eval(node[3], env, token) end
    if t == false then return eval(node[4], env, token) end
    local alo, ahi = eval(node[3], env, token)
    local blo, bhi = eval(node[4], env, token)
    return math.min(alo, blo), math.max(ahi, bhi)
  elseif kind == "not" then
    local t = truth(eval(node[2], env, token))
    if t ~= nil then t = not t end
    return fromTruth(t)
  end

  local alo, ahi = eval(node[2], env, token)
  local blo, bhi = eval(node[3], env, token)
  if kind == "and" or kind == "or" or kind == "xor" then
    local a, b = truth(alo, ahi), truth(blo, bhi)
    local t
    if kind == "and" then
      if a == false or b == false then t = false elseif a and b then t = true end
    elseif kind == "or" then
      if a or b then t = true elseif a == false and b == false then t = false end
    elseif a ~= nil and b ~= nil then
      t = a ~= b
    end
    return fromTruth(t)
  elseif kind == "add" then return alo + blo, ahi + bhi
  elseif kind == "sub" then return alo - bhi, ahi - blo
  elseif kind == "mul" then return product(alo, ahi, blo, bhi)
  elseif kind == "div" then
    if blo > 0 and bhi < HUGE then return product(alo, ahi, 1 / bhi, 1 / blo) end
    return -HUGE, HUGE
  end
  return compare(kind, alo, ahi, blo, bhi)
end

local function condition(line, env)
  if not line.cond then return true end
  return truth(eval(line.cond, env, line.spell))
end

-- Walks one action list. `certain` is false once we are inside a list whose own call
-- condition was unknown: nothing found there can be more than a "maybe".
-- Returns a result table when the walk should stop, or nil to continue with the caller.
local function walk(rules, listName, env, state, certain, depth)
  if depth > 8 then return nil end
  for _, line in ipairs(rules.lists[listName] or {}) do
    local t = condition(line, env)
    if line.call then
      if t ~= false then
        local found = walk(rules, line.call, env, state, certain and t == true, depth + 1)
        if found then return found end
        -- run_action_list never returns to the calling list.
        if line.run and t == true then return STOP end
      end
    elseif state.whileCasting and not line.whileCasting then
      -- Only what can be pressed during a cast is asked about while one is going.
    elseif t ~= false and env.castable(line.spell) then
      local sure = certain and t == true
      if state.trace then
        state.trace[#state.trace + 1] = { line = line, verdict = sure and "true" or "unknown" }
      end
      if sure then
        return { spell = line.spell, line = line, source = "sim" }
      elseif line.spell == state.blizzard then
        return { spell = line.spell, line = line, source = "agree" }
      elseif not state.maybe then
        state.maybe = line
      end
    else
      -- The list certainly does not want Blizzard's spell on this line.
      if t == false and line.spell == state.blizzard then state.rejected = true end
      -- Wanted (for certain, or Blizzard says so) and only short of focus: worth waiting
      -- for if nothing else fits.
      local sure = t == true and certain
      if (sure or t ~= false and line.spell == state.blizzard) and not state.short
        and env.shortOfPower and env.shortOfPower(line.spell) then
        state.short, state.shortSource = line, sure and "sim" or "agree"
      end
      if state.trace then
        state.trace[#state.trace + 1] = { line = line, verdict = t == false and "false" or "not castable" }
      end
    end
  end
  return nil
end

-- rules: one spec's entry from HotsBBRotationRules. env: see Core.lua BuildEnv.
-- env.blizzard is the token of Blizzard's suggested spell (nil if it has none or the
-- spell is outside the rotation). opts.trace = true collects a per-line trace.
-- Returns { spell = token, source = "sim" | "agree" | "blizzard" | "maybe", line = rule }
-- or nil when there is nothing to recommend.
function Engine.Recommend(rules, env, opts)
  local state = { blizzard = env.blizzard, trace = opts and opts.trace and {} or nil, whileCasting = opts and opts.whileCasting }
  local result = walk(rules, "default", env, state, true, 0)
  if result == STOP then result = nil end
  if not result then
    -- Reaching here with a Blizzard pick means no line for that spell could apply. If the
    -- list ruled the spell out for certain (say, Wild Thrash while Beast Cleave is still
    -- up), do not fall back to it: show the first line that might apply instead.
    if state.short then
      result = { spell = state.short.spell, line = state.short, source = state.shortSource, short = true }
    elseif state.rejected and state.maybe then
      result = { spell = state.maybe.spell, line = state.maybe, source = "maybe" }
    elseif env.blizzard then
      result = { spell = env.blizzard, source = "blizzard" }
    elseif state.maybe then
      result = { spell = state.maybe.spell, line = state.maybe, source = "maybe" }
    end
  end
  if result then result.trace = state.trace end
  return result, state.trace
end

Engine._eval = eval
Engine._truth = truth
