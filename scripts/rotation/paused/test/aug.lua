CW=VARIANT=='chronowarden'
ID={ebon_might=395152,prescience=409311,eruption=395160,fire_breath=357208,upheaval=396286,breath_of_eons=403631,deep_breath=357210,tip_the_scales=370553,time_skip=404977,living_flame=361469,azure_strike=362969}
-- Chronowarden: Doubletime, Afterimage, Temporal Burst, Chrono Flame. Scalecommander: none of them.
known={[395152]=true,[409311]=true,[395160]=true,[357208]=true,[396286]=true,[403631]=true,[370553]=true,[404977]=true,[361469]=true,[362969]=true,
  [431874]=CW,[431875]=CW,[431695]=CW,[431442]=CW,[434300]=not CW}
casting=nil
UnitCastingInfo=function() if casting then return 'x','x',1,casting.s*1000,casting.e*1000,false,nil,false,casting.id end end
UnitChannelInfo=function() end
reload()
local t=why(); assert(t:find('addon version: Augmentation',1,true),'report')
local function line() local _,_,l=I.Evaluate(true); return l end
local function rank(n,msg) local l=line(); assert((l and l.empower)==n,msg..': rank '..tostring(l and l.empower)); n_=1 end
if CW then
  -- Doubletime: Ebon Might waits for Breath of Eons to be on cooldown.
  expect('breath_of_eons','sim','pull with Doubletime: Breath of Eons before Ebon Might'); cast('breath_of_eons',true)
  expect('ebon_might','sim','then Ebon Might'); cast('ebon_might',true)
  expect('tip_the_scales','sim','Tip the Scales with Fire Breath ready'); cast('tip_the_scales',true)
  expect('fire_breath','sim','Fire Breath'); rank(1,'Upheaval ready: Fire Breath at rank 1')
else
  expect('ebon_might','sim','pull: Ebon Might')
  casting={id=ID.ebon_might,s=now,e=now+1.5}
  expect('breath_of_eons','sim','while Ebon Might is being cast the icon shows what follows it'); casting=nil
  cast('ebon_might',true)
  expect('breath_of_eons','sim','Ebon Might up: Breath of Eons'); cast('breath_of_eons',true)
  expect('tip_the_scales','sim','Tip the Scales once Breath of Eons is down'); cast('tip_the_scales',true)
  expect('fire_breath','sim','Fire Breath'); rank(1,'Upheaval ready: Fire Breath at rank 1'); cast('fire_breath',true)
  expect('upheaval','sim','Upheaval'); rank(1,'Upheaval at rank 1'); cast('upheaval',true)
  expect('prescience','sim','Prescience'); rank(nil,'no rank on a plain spell'); cast('prescience')
  down[ID.prescience]=true; usable[ID.prescience]=false
  expect('time_skip','sim','Time Skip with Breath of Eons well away'); cast('time_skip',true)
  expect('eruption','sim','Eruption while Ebon Might lasts')
  now=now+20
  expect('azure_strike','sim','Ebon Might run out and on cooldown: filler')
  down[ID.ebon_might]=nil
  expect('ebon_might','sim','Ebon Might ready again')
  down[ID.fire_breath]=nil; cast('ebon_might',true)
  expect('fire_breath','sim','Fire Breath back'); rank(3,'Upheaval on cooldown: Fire Breath at rank 3')
  -- Eruption makes a running Ebon Might last a second longer.
  local before=I.State and I.State().buffs and I.State().buffs.ebon_might_self
  assert(why():find('ebon_might_self:',1,true),'Ebon Might in the report')
end

-- ── What the first session in the game showed ──
GetSpellBaseCooldown = function(id) if id == ID.fire_breath or id == ID.upheaval or id == ID.ebon_might then return 30000 end return 0 end
do
  local function fresh()
    reload(); now = now + 100
    for k in pairs(down) do down[k] = nil end
    for k in pairs(glow) do glow[k] = nil end
  end
  -- The client's cast bar ends before the server confirms: the icon does not flip back.
  fresh()
  down[ID.breath_of_eons] = true; down[ID.deep_breath] = true -- a Chronowarden would open with the breath
  expect("ebon_might", "sim", "Ebon Might on the icon")
  I.Refresh()
  local s = now
  casting = { id = ID.ebon_might, s = s, e = s + 1.5 }
  EV(nil, "UNIT_SPELLCAST_START", "player", "cast-1", ID.ebon_might)
  local during = I.TokenFor((I.Evaluate(true)))
  assert(during ~= "ebon_might", "while casting Ebon Might the icon has moved on")
  now = s + 1.55; casting = nil -- the bar is gone, the confirmation has not come yet
  local gap = I.TokenFor((I.Evaluate(true)))
  assert(gap == during, "between the end of the bar and the confirmation the icon stays on " .. tostring(during) .. ", got " .. tostring(gap))
  cast("ebon_might", 30)
  EV(nil, "UNIT_SPELLCAST_STOP", "player", "cast-1", ID.ebon_might)
  print("    ok: no flip back to Ebon Might just before its cast lands")
  -- The press is judged by the icon as it was when the cast began.
  local w = why()
  assert(w:find("ebon_might; icon: ebon_might", 1, true), "the Ebon Might press is judged against the icon at the start of its cast: " .. tostring(w:match("[^\n]*ago  ebon_might;[^\n]*")))
  print("    ok: a cast is judged by the icon it began under")

  -- While an empowered spell is held nothing else reads as usable: the icon shows what
  -- was worked out before the hold.
  down[ID.tip_the_scales] = true; down[ID.time_skip] = true; down[ID.prescience] = true
  local tok, _, line = I.TokenFor((I.Evaluate(true))), nil, select(3, I.Evaluate(true))
  assert(tok == "fire_breath" or tok == "upheaval", "an empowered spell is on the icon, got " .. tostring(tok))
  local held = tok
  EV(nil, "UNIT_SPELLCAST_EMPOWER_START", "player", "cast-2", ID[held])
  cast(held, 30)
  local saved = {}
  for id, v in pairs(usable) do saved[id] = v end
  for _, ids in pairs(I.State().rules.spells) do for _, id in ipairs(ids) do usable[id] = false end end
  local shown = I.TokenFor((I.Evaluate(true)))
  assert(shown and shown ~= held, "while " .. held .. " is held the icon shows what follows, got " .. tostring(shown))
  for _, ids in pairs(I.State().rules.spells) do for _, id in ipairs(ids) do usable[id] = saved[id] end end
  EV(nil, "UNIT_SPELLCAST_EMPOWER_STOP", "player", "cast-2", ID[held])
  print("    ok: while " .. held .. " is held the icon shows " .. shown)

  -- Essence Burst: one mark is one stack, two marks are two.
  fresh()
  cast("ebon_might", 30)
  glow[ID.eruption] = true
  EV(nil, "SPELL_ACTIVATION_OVERLAY_SHOW", 392268, 1, "LEFT", 1)
  assert(why():find("essence_burst:[^\n]*stacks 1 to 1"), "one mark is one stack: " .. tostring(why():match("essence_burst:[^\n]*")))
  EV(nil, "SPELL_ACTIVATION_OVERLAY_SHOW", 361519, 1, "RIGHT", 1)
  assert(why():find("essence_burst:[^\n]*stacks 2 to 2"), "two marks are two stacks: " .. tostring(why():match("essence_burst:[^\n]*")))
  EV(nil, "SPELL_ACTIVATION_OVERLAY_HIDE", 361519)
  EV(nil, "SPELL_ACTIVATION_OVERLAY_HIDE", 392268)
  glow[ID.eruption] = nil
  print("    ok: Essence Burst stacks are read from the marks")

  -- Chrono Flames is Living Flame.
  assert(I.TokenFor(431443) == "living_flame", "Chrono Flames counts as Living Flame")
  print("    ok: Chrono Flames is Living Flame")
end

-- ── Ebon Might's length, as the combat log of the second session had it ──
do
  reload(); now = now + 100
  local function left() return tonumber(why():match("ebon_might_self: ([%d.]+)s left")) or 0 end
  GetSpellCritChance = function() return 30 end
  cast("breath_of_eons", 120)
  assert(math.abs(left() - 3.8) < 0.2, "Breath of Eons with no Ebon Might up starts a 5 second one, got " .. left())
  now = now + 2.4
  cast("ebon_might", 30)
  assert(math.abs(left() - 10.2) < 0.2, "Ebon Might cast again keeps what was left (1.4s here), got " .. left())
  cast("eruption", 0)
  assert(math.abs(left() - 10.15) < 0.2, "Eruption adds 1 second, 1.15 on average with 30% crit, got " .. left())
  GetSpellCritChance = nil
  print("    ok: Ebon Might's timer follows the game (start from the breath, kept time, crit extensions)")
  -- Blizzard asking for an upkeep buff does not take the icon.
  blizz = 360827
  local tok = I.TokenFor((I.Evaluate(true)))
  assert(tok, "Blistering Scales suggested: the rotation stays on the icon")
  blizz = nil
  print("    ok: a Blistering Scales suggestion leaves " .. tostring(tok) .. " on the icon")
end

-- With Interwoven Threads, Time Skip is a passive: never on the icon.
do
  reload(); now = now + 100
  known[412713] = true; reload()
  for k in pairs(down) do down[k] = nil end
  for _, t in ipairs({'ebon_might','breath_of_eons','deep_breath','tip_the_scales','fire_breath','upheaval','prescience'}) do down[ID[t]] = true end
  cast('ebon_might', 30)
  local tok = I.TokenFor((I.Evaluate(true)))
  assert(tok ~= 'time_skip', 'Time Skip is passive with Interwoven Threads, got ' .. tostring(tok))
  known[412713] = nil; reload()
  print('    ok: no Time Skip with Interwoven Threads (' .. tostring(tok) .. ' instead)')
end

-- A short GCD (what is left after releasing an empowered spell) must not read as haste:
-- Prescience's hidden recharge is timed at its real length, not a third early.
do
  local hasteWas = UnitSpellHaste
  UnitSpellHaste = function() return 25 end -- GCD 1.2s
  for k in pairs(down) do down[k] = nil end
  charges[ID.prescience] = { maxCharges = 2, currentCharges = 2, cooldownDuration = 12, isActive = false }
  reload()
  charges[ID.prescience] = { maxCharges = 2, isActive = true } -- in combat: the count is hidden
  local gt, gl = 1.2, 1.2
  C_Spell.GetSpellCooldownDuration = function(id)
    if id ~= 61304 then return nil end
    return { GetRemainingDuration = function() return gl end, GetTotalDuration = function() return gt end }
  end
  down[61304] = true
  for _, total in ipairs({ 1.2, 1.2, 1.2, 0.84 }) do
    now = now + 2; gt, gl = total, total
    I.Evaluate(true)
  end
  local took = tonumber(why():match("prescience:[^\n]*one charge takes ([%d%.]+)s"))
  assert(took and math.abs(took - 12) < 0.05, "Prescience recharge after one short GCD: " .. tostring(took))
  down[61304] = nil; C_Spell.GetSpellCooldownDuration = nil; charges[ID.prescience] = nil
  UnitSpellHaste = hasteWas; reload()
  print("    ok: one short GCD leaves Prescience's recharge at " .. took .. "s")
end
