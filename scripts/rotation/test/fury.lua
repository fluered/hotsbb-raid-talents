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
