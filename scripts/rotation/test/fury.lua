THANE=VARIANT=='thane'
ID={rampage=184367,bloodthirst=23881,raging_blow=85288,bloodbath=335096,crushing_blow=335097,execute=5308,whirlwind=190411,odyns_fury=385059,recklessness=1719,avatar=107574,bladestorm=227847,thunder_clap=6343,thunder_blast=435222,storm_bolt=107570}
known={[184367]=true,[23881]=true,[85288]=true,[396749]=true,[385059]=true,[1719]=true,[107574]=true,[227847]=not THANE,[6343]=true,[12950]=true,[5308]=true,[THANE and 434969 or 444767]=true,[435607]=THANE}
reload()
usable[ID.execute]=false; usable[280735]=false; usable[ID.storm_bolt]=false; usable[446035]=false
local t=why(); assert(t:find('Fury Warrior reads',1,true) and t:find('rage:',1,true),'report')
expect('recklessness','sim','pull: Recklessness'); cast('recklessness',true)
over[ID.bloodthirst]=ID.bloodbath; over[ID.raging_blow]=ID.crushing_blow
if THANE then
  expect('avatar','sim','Avatar'); cast('avatar',true)
  usable[ID.rampage]='short'
  expect('bloodbath','sim','Recklessness: the Bloodthirst button is Bloodbath'); cast('bloodbath',true)
  expect('crushing_blow','sim','and Raging Blow is Crushing Blow'); cast('crushing_blow',true)
  over[ID.thunder_clap]=ID.thunder_blast
  expect('thunder_blast','sim','Thunder Blast charge during Avatar'); cast('thunder_blast'); over[ID.thunder_clap]=nil
  usable[ID.rampage]=nil
  expect('rampage','sim','80 rage in Recklessness: Rampage'); cast('rampage')
  now=now+12; over={}; down[ID.bloodthirst]=false; down[ID.raging_blow]=false
  usable[ID.rampage]='short'
  expect('bloodthirst','sim','Recklessness over, no rage: Bloodthirst'); cast('bloodthirst',true)
  expect('raging_blow','sim','Raging Blow'); cast('raging_blow',true)
  down[ID.odyns_fury]=true
  expect('thunder_clap','sim','nothing else: Thunder Clap')
  units=3; melee={nameplate1=true,nameplate2=true}; down[ID.odyns_fury]=false
  expect('odyns_fury','sim','3 targets: Odyns Fury first'); cast('odyns_fury',true)
  expect('thunder_clap','sim','3 targets, no cleave charges: Thunder Clap')
else
  expect('rampage','sim','Recklessness up, Bladestorm ready: Rampage'); cast('rampage'); usable[ID.rampage]='short'
  expect('bladestorm','sim','Bladestorm in Recklessness'); cast('bladestorm',true)
  usable[ID.execute]=nil; glow[ID.execute]=true
  expect('execute','sim','Sudden Death in Recklessness: Execute'); glow[ID.execute]=nil; usable[ID.execute]=false
  usable[ID.rampage]='short'
  expect('crushing_blow','sim','Crushing Blow (Raging Blow button)'); cast('crushing_blow',true)
  expect('odyns_fury','sim','Odyns Fury in Recklessness'); cast('odyns_fury',true)
  expect('bloodbath','sim','Bloodbath (Bloodthirst button)'); cast('bloodbath',true)
  now=now+12; over={}; down[ID.bloodthirst]=false; down[ID.raging_blow]=false
  expect('raging_blow','sim','Recklessness over, no rage: Raging Blow'); cast('raging_blow',true)
  expect('bloodthirst','sim','Bloodthirst'); cast('bloodthirst',true)
  expect('whirlwind','sim','nothing else: Whirlwind')
  usable[ID.rampage]=nil; expect('rampage','sim','80 rage: Rampage')
  units=3; melee={nameplate1=true,nameplate2=true}; cast('rampage'); cast('rampage')
  expect('whirlwind','sim','3 targets, cleave charges used up: Whirlwind'); cast('whirlwind')
  expect('avatar','sim','3 targets: Avatar'); cast('avatar',true)
  expect('rampage','sim','3 targets with charges: Rampage')
end
print(why():match('Fury Warrior reads.-\n\n'))
do -- Bladestorm's own Bloodbaths are not presses and leave the Whirlwind charges alone
  now=now+60; I.OnPlayerCast(ID.whirlwind); now=now+1.2
  local s=I.State(); local before=s.lastCast.bloodbath
  I.OnPlayerCast(ID.bladestorm); now=now+0.4; I.OnPlayerCast(ID.bloodbath); now=now+0.7; I.OnPlayerCast(ID.bloodbath); now=now+0.7; I.OnPlayerCast(ID.bloodthirst)
  assert(s.lastCast.bloodbath==before,'Bladestorm Bloodbath counted as a press')
  assert(s.prevGcd[1]=='bladestorm','Bladestorm Bloodbath must not become the previous press')
  assert(why():find('whirlwind: 4 to 4',1,true),'Bladestorm Bloodbaths must not use Whirlwind charges: '..tostring(why():match('whirlwind: [^\n]*')))
  now=now+6; I.OnPlayerCast(ID.bloodbath); assert(s.lastCast.bloodbath==now,'a Bloodbath after Bladestorm is a press again')
  assert(why():find('whirlwind: 3 to 3',1,true),'a pressed Bloodbath uses a charge: '..tostring(why():match('whirlwind: [^\n]*')))
  print('    ok: Bladestorm\'s own Bloodbaths are not presses')
end
do -- a cooldown passed over twice is saved: the icon moves on and shows it small
  now=now+200; down={}; over={}; units=1; melee={}; I.Refresh()
  expect('recklessness','sim','Recklessness ready again')
  now=now+1; I.Refresh(); I.OnPlayerCast(ID.whirlwind)
  assert(not next(I.State().saved),'one press past it is not saving yet')
  now=now+1; I.Refresh(); I.OnPlayerCast(ID.whirlwind)
  assert(I.State().saved.recklessness,'passed over twice: saved')
  local id=I.Evaluate(); assert(I.TokenFor(id)~='recklessness','the icon must move on, got '..tostring(I.TokenFor(id)))
  assert(I.State().savedShown==ID.recklessness,'Recklessness shown small')
  assert(why():find('saving',1,true),'the report says what is being saved')
  now=now+1; I.Refresh(); I.OnPlayerCast(ID.recklessness); assert(not next(I.State().saved),'pressing it ends the saving')
  now=now+200; down={}; I.Refresh(); now=now+1; I.Refresh(); I.OnPlayerCast(ID.whirlwind); now=now+1; I.Refresh(); I.OnPlayerCast(ID.whirlwind)
  assert(I.State().saved.recklessness,'saved again; icon shows '..tostring(I.State().shown)..' eval '..tostring(I.TokenFor((I.Evaluate()))))
  EV(nil,'PLAYER_REGEN_ENABLED'); assert(not next(I.State().saved),'the end of the fight puts it back on the icon')
  print('    ok: a cooldown passed over twice is saved')
end
if not THANE then -- hidden rage: in Recklessness an affordable Rampage is taken as 100 or more
  now=now+200; down={}; over={}; units=1; melee={}
  I.OnPlayerCast(ID.recklessness); now=now+1.2; down[ID.recklessness]=true; down[ID.bladestorm]=true
  over[ID.bloodthirst]=ID.bloodbath; over[ID.raging_blow]=ID.crushing_blow; usable[ID.rampage]=nil
  I.OnPlayerCast(ID.rampage); now=now+1.2 -- Enraged, so the Enrage line is not what asks for it
  expect('rampage','sim','Recklessness, Rampage affordable: Rampage before Crushing Blow')
  assert(why():find('chosen  rampage,if=buff.recklessness.up&rage>=100',1,true),'by the 100 rage line: '..tostring(why():match('chosen[^\n]*')))
  usable[ID.rampage]='short'; expect('crushing_blow','sim','Rampage not affordable: Crushing Blow')
end
if not THANE then -- Recklessness is read from the Bloodbath button, not from a 12s timer
  now=now+200; down={}; over={}; units=1; melee={}; usable[ID.rampage]=nil
  I.OnPlayerCast(ID.recklessness); now=now+1.2; down[ID.recklessness]=true; down[ID.bladestorm]=true
  over[ID.bloodthirst]=ID.bloodbath; over[ID.raging_blow]=ID.crushing_blow
  I.OnPlayerCast(ID.rampage); now=now+18 -- well past 12s, the buttons still turned
  I.OnPlayerCast(ID.rampage); now=now+1.2
  expect('rampage','sim','18s into Recklessness, buttons still turned: still the Recklessness Rampage')
  assert(why():find('chosen  rampage,if=buff.recklessness.up&rage>=100',1,true),'by the Recklessness line: '..tostring(why():match('chosen[^\n]*')))
  assert(why():find('recklessness: down by my timer; up, by its button',1,true),'the report shows both readings: '..tostring(why():match('recklessness: [^\n]*')))
  over={}; now=now+0.1
  local id=I.Evaluate(); assert(not why():find('chosen  rampage,if=buff.recklessness',1,true),'buttons turned back: Recklessness is over')
  print('    ok: Recklessness follows the Bloodbath button')
end

-- Forecast: a Rampage spends the 80 rage that made it affordable, so the next one waits
-- for rage; Bloodthirst's cooldown keeps it from coming straight back.
do
  local function ahead(id) local f=I.Forecast(id) or {}; return tostring(f[1] and I.TokenFor(f[1]))..', '..tostring(f[2] and I.TokenFor(f[2])) end
  local baseWas = GetSpellBaseCooldown
  GetSpellBaseCooldown = function(id) if id == ID.bloodthirst or id == ID.bloodbath then return 4500 end return 0 end
  reload(); over={}; for k in pairs(down) do down[k]=nil end; usable[ID.rampage]=nil; units=1; melee={}
  down[ID.recklessness]=true; down[ID.avatar]=true; down[ID.bladestorm]=true; down[ID.odyns_fury]=true
  for _, first in ipairs({ 'rampage', 'bloodthirst', 'raging_blow' }) do
    local got = ahead(ID[first])
    assert(not (first .. ', ' .. got):find('rampage, rampage', 1, true), 'no Rampage straight after Rampage: ' .. first .. ' -> ' .. got)
    assert(not (first .. ', ' .. got):find('bloodthirst, bloodthirst', 1, true) and not got:find('^bloodthirst, bloodthirst'), 'Bloodthirst is on cooldown for the next two presses: ' .. first .. ' -> ' .. got)
    n = n + 1; print('    ok: forecast after ' .. first .. ': ' .. got)
  end
  GetSpellBaseCooldown = baseWas; reload()
end

-- Bladestorm spinning: the game calls the buttons unusable and Blizzard asks for Whirlwind,
-- which cannot be pressed. The icon shows what comes when the spin ends instead.
if not THANE then
  reload(); over={}; for k in pairs(down) do down[k]=nil end; for k in pairs(glow) do glow[k]=nil end
  units=5; melee={nameplate1=true,nameplate2=true,nameplate3=true,nameplate4=true}
  down[ID.recklessness]=true; down[ID.avatar]=true; down[ID.odyns_fury]=true
  usable[ID.rampage]='short'; usable[ID.execute]=false
  I.Evaluate(true) -- the buttons as they are before the spin
  I.OnPlayerCast(ID.bladestorm); down[ID.bladestorm]=true; now=now+1.2
  local saved={}
  for _, ids in pairs(I.State().rules.spells) do for _, id in ipairs(ids) do saved[id]=usable[id]; usable[id]=false end end
  blizz=ID.whirlwind -- everything reads unusable while it spins, as in the game
  local id, source = I.Evaluate(true)
  local tok = id and I.TokenFor(id)
  assert(source == 'sim' and tok ~= 'bladestorm' and tok ~= 'rampage', 'during the spin the icon shows what follows it, got ' .. tostring(tok) .. ' (' .. tostring(source) .. ')')
  n = n + 1; print('    ok: Bladestorm spinning: the icon shows ' .. tostring(tok) .. ' for when it ends')
  for id2, v in pairs(saved) do usable[id2]=v end; blizz=nil; units=1; melee={}; reload()
end

-- The report lists button swaps and glows by spell, for reading buffs not followed yet.
do
  over[ID.raging_blow]=ID.crushing_blow; I.Evaluate(true); over[ID.raging_blow]=nil; I.Evaluate(true)
  EV(nil, "SPELL_ACTIVATION_OVERLAY_GLOW_SHOW", 999001)
  local t = why()
  assert(t:find("Spell85288 button turned into Spell335097 %(335097%): %d+ on, %d+ off"), "button swap listed: " .. tostring(t:match("What the game showed[^\n]*\n[^\n]*\n[^\n]*")))
  assert(t:find("Spell999001 (999001) glowed: 1 on, 0 off", 1, true), "glow listed")
  n = n + 1; print("    ok: the report lists button swaps and glows")
end

-- Hack and Slash: the Raging Blow button lit after a Rampage. Thane presses the lit Raging
-- Blow before Bloodthirst. (Slayer's one rule for it sits under rules that already take Rampage
-- whenever it is affordable, so there it changes nothing.)
if THANE then
  known[383877]=true; reload(); over={}; for k in pairs(down) do down[k]=nil end; for k in pairs(glow) do glow[k]=nil end
  units=1; melee={}; usable[ID.execute]=false
  for _, t in ipairs({'avatar','recklessness','odyns_fury','thunder_clap'}) do down[ID[t]]=true end
  I.OnPlayerCast(ID.rampage); now=now+1.2; usable[ID.rampage]='short' -- enraged, rage spent
  local before = I.TokenFor((I.Evaluate(true)))
  glow[ID.raging_blow]=true; EV(nil, "SPELL_ACTIVATION_OVERLAY_GLOW_SHOW", ID.raging_blow)
  blizz=ID.bloodthirst -- as in the game, Blizzard always has a pick
  local id, source = I.Evaluate(true); local lit = id and I.TokenFor(id); blizz=nil
  print('    Hack and Slash: nothing lit ' .. tostring(before) .. ', Raging Blow lit ' .. tostring(lit) .. ' (' .. tostring(source) .. ')')
  assert(before ~= 'raging_blow', 'nothing lit: not Raging Blow first, got ' .. tostring(before))
  assert(lit == 'raging_blow' and source == 'sim', 'Hack and Slash lit: the free Raging Blow, got ' .. tostring(lit) .. ' (' .. tostring(source) .. ')')
  glow[ID.raging_blow]=nil; EV(nil, "SPELL_ACTIVATION_OVERLAY_GLOW_HIDE", ID.raging_blow)
  usable[ID.rampage]=nil; known[383877]=nil; reload(); n = n + 1
end
