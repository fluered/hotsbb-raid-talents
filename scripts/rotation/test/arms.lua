SLAYER=VARIANT=='slayer'
ID={mortal_strike=12294,overpower=7384,execute=163201,colossus_smash=167105,sweeping_strikes=260708,cleave=845,slam=1464,heroic_strike=1269383,whirlwind=1680,rend=772,avatar=107574,ravager=228920,bladestorm=227847,champions_spear=376079,demolish=436358,wrecking_throw=384110,storm_bolt=107570}
known={[12294]=true,[7384]=true,[163201]=true,[167105]=true,[260708]=true,[772]=true,[107574]=true,[227847]=SLAYER,[436358]=not SLAYER,[429634]=not SLAYER,[444767]=SLAYER,[1464]=true,[1680]=true}
reload()
usable[ID.execute]=false; usable[281000]=false; usable[ID.storm_bolt]=false; usable[ID.wrecking_throw]=false; usable[262161]=false; usable[446035]=false
usable[ID.cleave]=false; usable[ID.ravager]=false; usable[ID.champions_spear]=false
if SLAYER then usable[ID.demolish]=false else usable[ID.bladestorm]=false end
local t=why(); assert(t:find('Arms Warrior reads',1,true) and t:find('rage:',1,true),'report'); assert(t:find('stack readout sudden_death',1,true) and t:find('stack readout opportunist',1,true),'readouts reported: '..t)
GetSpellBaseCooldown=function(id) return ({[107574]=90000,[227847]=90000,[260708]=30000,[12294]=6000,[7384]=6000,[845]=4500,[107570]=30000})[id] or 0 end
local function ahead(id) local f=I.Forecast(id) or {}; return tostring(f[1] and I.TokenFor(f[1]))..', '..tostring(f[2] and I.TokenFor(f[2])) end
if SLAYER then
  -- the forecast: what follows the icon's spell if nothing unexpected happens
  local got=ahead(ID.rend); assert(got=='colossus_smash, avatar','after Rend the forecast is Colossus Smash, Avatar: got '..got); n=n+1
  expect('rend','sim','pull: Rend first'); cast('rend')
  expect('colossus_smash','sim','Colossus Smash'); cast('colossus_smash',true)
  expect('avatar','sim','Avatar with Colossus Smash up'); cast('avatar',true)
  expect('bladestorm','sim','Bladestorm in Colossus Smash'); cast('bladestorm',true)
  got=ahead(ID.mortal_strike); assert(got=='overpower, slam','after Mortal Strike the forecast is Overpower, Slam: got '..got); n=n+1
  assert(why():find('likely next: ',1,true),'forecast in the report')
  expect('mortal_strike','sim','Mortal Strike'); cast('mortal_strike',true)
  expect('overpower','sim','Overpower'); cast('overpower',true)
  expect('slam','sim','filler: Slam')
  over[ID.slam]=ID.heroic_strike
  expect('heroic_strike','sim','Slam button turned into Heroic Strike'); over[ID.slam]=nil
  usable[ID.slam]='short'
  show('no rage, nothing ready')
  usable[ID.execute]=nil; glow[ID.execute]=true; usable[ID.slam]=nil
  show('Sudden Death lit (1 or 2 stacks: Blizzard decides between Execute and Slam)')
  glow[ID.execute]=nil
  show('Execute usable with no Sudden Death: execute phase')
  now=now+1
  show('execute phase seen for a second')
  glow[ID.execute]=true
  local w=why(); assert(not w:find('cleave,if=dot.rend_dot.remains<=gcd',1,true),'Sudden Death lit in execute phase: must stay on the execute list')
  assert(w:find('mortal_strike,if=buff.executioners_precision.stack=2',1,true),'execute list rules shown')
  print('    ok: execute phase remembered through a Sudden Death proc')
  EV(nil,'PLAYER_TARGET_CHANGED')
  w=why(); assert(w:find('cleave,if=dot.rend_dot.remains<=gcd',1,true),'new target with Sudden Death lit: execute phase unknown again')
  print('    ok: forgotten on a new target')
  glow[ID.execute]=nil; usable[ID.execute]=false
  show('Execute not usable, no proc: not the execute phase')
  glow[ID.execute]=true; usable[ID.execute]=nil
  w=why(); assert(not w:find('mortal_strike,if=buff.executioners_precision.stack=2',1,true),'Sudden Death lit right after a definite no: must stay off the execute list')
  print('    ok: "not the execute phase" held through a Sudden Death proc')
  now=now+16
  w=why(); assert(w:find('mortal_strike,if=buff.executioners_precision.stack=2',1,true),'a no older than 15s is not held')
  print('    ok: and let go after 15s')
  glow[ID.execute]=nil; usable[ID.execute]=false
  do -- Bladestorm's free Mortal Strikes are not presses
    local s=I.State(); local before=s.lastCast.mortal_strike
    I.OnPlayerCast(ID.bladestorm); now=now+0.8; I.OnPlayerCast(ID.mortal_strike); now=now+1.1; I.OnPlayerCast(ID.mortal_strike)
    assert(s.lastCast.mortal_strike==before,'free Mortal Strike counted as a press')
    assert(s.prevGcd[1]=='bladestorm','free Mortal Strike must not become the previous press')
    now=now+5; I.OnPlayerCast(ID.mortal_strike); assert(s.lastCast.mortal_strike==now,'a Mortal Strike after Bladestorm is a press again')
    print('    ok: Bladestorm\'s free Mortal Strikes are not presses')
    now=now+60
  end
  cast('rend'); local id=I.Evaluate(true); assert(I.TokenFor(id)~='rend','Rend is up')
  EV(nil,'PLAYER_REGEN_ENABLED')
  expect('rend','sim','after combat ends the Rend timer is gone: Rend first on the next target')
else
  expect('mortal_strike','sim','pull: Mortal Strike builds Colossal Might'); cast('mortal_strike',true)
  expect('rend','sim','Rend missing'); cast('rend')
  expect('colossus_smash','sim','Colossus Smash'); cast('colossus_smash',true)
  expect('avatar','sim','Avatar with Colossus Smash up'); cast('avatar',true)
  expect('demolish','sim','Demolish with Colossal Might in Colossus Smash'); cast('demolish',true)
  down[ID.mortal_strike]=false
  expect('mortal_strike','sim','Mortal Strike back'); cast('mortal_strike',true)
  expect('overpower','sim','Overpower'); cast('overpower',true)
  expect('slam','sim','filler: Slam')
  usable[ID.execute]=nil
  expect('execute','sim','execute phase: Execute first'); cast('execute')
  expect('execute','sim','still Execute')
  units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}
  expect('sweeping_strikes','sim','4 targets: Sweeping Strikes'); cast('sweeping_strikes',true)
end
print(why():match('Arms Warrior reads.-\n\n'))
-- Recorder: a boss pull is written down and can be pinned.
local function rec(...) for _,f in ipairs(made) do if f.scripts.OnEvent and f.scripts.OnEvent~=EV then f.scripts.OnEvent(nil,...) end end end
local fights=HotsBBRotationDB.record.fights
local before=#fights
rec('ENCOUNTER_START',1,'Test Boss'); rec('PLAYER_REGEN_DISABLED')
usable[ID.execute]=false; glow[ID.execute]=nil
I.Evaluate(true); cast('mortal_strike',true); now=now+1; down[ID.mortal_strike]=false
S('why')  -- a refresh happens on its own in game; the report forces an evaluation here
cast('overpower',true)
rec('ENCOUNTER_END',1,'Test Boss',1,1,1); rec('PLAYER_REGEN_ENABLED')
assert(#fights==before+1,'one fight recorded, got '..(#fights-before))
local f=fights[#fights]
assert(f.boss=='Test Boss' and f.result=='kill' and f.length and not f.t0,'boss, result and length kept')
local presses=0; for _,l in ipairs(f.lines) do if l:find(' press ',1,true) then presses=presses+1 end end
assert(presses==2,'two presses recorded, got '..presses)
for _,l in ipairs(f.lines) do print('      '..l:sub(1,150)) end
rec('PLAYER_REGEN_DISABLED'); rec('PLAYER_REGEN_ENABLED')
assert(#fights==before+1,'an empty fight is not kept')
S('keep'); assert(f.keep==true,'/keep pins the last boss')
S('reset'); assert(HotsBBRotationDB.record and #HotsBBRotationDB.record.fights==before+1,'reset leaves recordings alone')
print('    ok: recorder')
if SLAYER then -- hidden procs answered from my own presses
  known[334779]=true; known[845]=true; reload() -- Collateral Damage and Cleave talented
  now=now+300; down={}; over={}; glow={}; usable[ID.execute]=false; usable[281000]=false; usable[ID.cleave]=nil; usable[ID.slam]=nil
  units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}
  local function cd() return tostring(why():match("collateral_damage: [^\n]*")) end
  I.OnPlayerCast(ID.mortal_strike); now=now+1.2
  assert(cd():find("0 to 0",1,true),"no Sweeping Strikes, no stack: "..cd())
  I.OnPlayerCast(ID.sweeping_strikes); now=now+1.2; I.OnPlayerCast(ID.cleave); now=now+1.2
  assert(cd():find("1 to 1",1,true),"Cleave with Sweeping Strikes gets one back: "..cd())
  I.OnPlayerCast(ID.mortal_strike); now=now+1.2; I.OnPlayerCast(ID.overpower); now=now+1.2
  assert(cd():find("3 to 3",1,true),"two strikes later it is three: "..cd())
  down[ID.sweeping_strikes]=true; down[ID.avatar]=true; down[ID.colossus_smash]=true; down[ID.bladestorm]=true
  expect("cleave","sim","Collateral Damage at three by my count: Cleave")
  assert(why():find("chosen  cleave,if=buff.collateral_damage.stack=3",1,true),"by the Collateral Damage line: "..tostring(why():match("chosen[^\n]*")))
  units=2; melee={nameplate1=true,nameplate2=true}; I.OnPlayerCast(ID.cleave); now=now+1.2
  assert(cd():find("1 to 1",1,true),"Cleave on two gets one back too: "..cd())
  units=1; melee={}; I.OnPlayerCast(ID.mortal_strike); now=now+1.2; I.OnPlayerCast(ID.overpower); now=now+1.2
  assert(cd():find("1 to 1",1,true),"Sweeping Strikes up but nothing beside the target: no stacks: "..cd())
  units=2; melee={nameplate1=true,nameplate2=true}; I.OnPlayerCast(ID.mortal_strike); now=now+1.2
  assert(cd():find("2 to 2",1,true),"a second enemy in reach: the strike adds one: "..cd())
  -- Bladestorm's own Mortal Strikes (Unhinged) add none
  I.OnPlayerCast(ID.bladestorm); now=now+1; I.OnPlayerCast(ID.mortal_strike); now=now+1.2
  assert(cd():find("2 to 2",1,true),"Bladestorm's Mortal Strike adds none: "..cd())
  now=now+20; I.OnPlayerCast(ID.cleave); now=now+1.2; I.OnPlayerCast(ID.slam); now=now+13
  assert(cd():find("0 to 0",1,true),"stacks run out after 12s: "..cd())
  -- Sudden Death: one stack, or two once it has been lit for 6s
  units=1; melee={}; glow[ID.execute]=true; usable[ID.execute]=nil
  local function sd() return tostring(why():match("sudden_death:[^\n]*")) end
  assert(sd():find("stacks 1 to 1",1,true),"just lit: one: "..sd())
  now=now+7; assert(sd():find("stacks 2 to 2",1,true),"lit for 7s: two: "..sd())
  I.OnPlayerCast(ID.cleave); now=now+1.2 -- Rend up, so the list gets as far as Execute
  expect("execute","sim","Sudden Death taken as two stacks: Execute first")
  I.OnPlayerCast(ID.execute); now=now+1.2; assert(sd():find("stacks 1 to 1",1,true),"used one, still lit: one: "..sd())
  glow[ID.execute]=nil; assert(sd():find("stacks 0 to 0",1,true),"gone: "..sd()); glow[ID.execute]=true; assert(sd():find("stacks 1 to 1",1,true),"lit again: one")
  -- Executioner is taken as up: Sudden Death Execute comes before Overpower and Slam
  down[ID.mortal_strike]=true; down[ID.cleave]=true; I.OnPlayerCast(ID.cleave); now=now+1.2
  expect("execute","sim","one stack, Mortal Strike down: Execute before Overpower")
  assert(why():find("chosen  execute,if=buff.sudden_death.up&buff.executioner.up",1,true),"by the Executioner line: "..tostring(why():match("chosen[^\n]*")))
  -- Blizzard asking for Rend: it is not on this target
  glow[ID.execute]=nil; usable[ID.execute]=false; down[ID.cleave]=false; blizz=ID.rend
  expect("cleave","sim","Blizzard suggests Rend: Cleave to put it up"); blizz=nil
  print("    ok: hidden procs")
end
if SLAYER then -- a saved Colossus Smash keeps Bladestorm back on one or two targets, not on a pack
  local function shownNow() return tostring(why():match("showing: ([^\n]*)")) end
  local function until_bladestorm(msg)
    for _=1,4 do
      local s=shownNow(); if s:find("Spell"..ID.bladestorm,1,true) then return end
      for tok,id in pairs(ID) do if s:find("Spell"..id.." ",1,true) then I.OnPlayerCast(id); break end end
      now=now+1.2; I.Refresh()
    end
    error(msg..": still showing "..shownNow())
  end
  -- pack
  reload(); now=now+300; down={}; over={}; glow={}; blizz=nil; usable[ID.execute]=false; usable[281000]=false; usable[ID.cleave]=nil
  units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}
  I.OnPlayerCast(ID.sweeping_strikes); now=now+1.2; I.OnPlayerCast(ID.cleave); now=now+1.2; I.OnPlayerCast(ID.avatar); now=now+1.2
  down[ID.sweeping_strikes]=true; down[ID.avatar]=true
  I.Refresh(); expect("colossus_smash","sim","pack: Colossus Smash")
  now=now+1.2; I.Refresh(); I.OnPlayerCast(ID.overpower); now=now+1.2; I.Refresh(); I.OnPlayerCast(ID.mortal_strike); now=now+1.2; I.Refresh()
  assert(I.State().saved.colossus_smash,"Colossus Smash saved after two presses of something else")
  assert(not shownNow():find("Spell"..ID.colossus_smash.." ",1,true),"saved: off the main icon")
  until_bladestorm("pack, Colossus Smash saved: Bladestorm is still offered")
  print("    ok: on a pack Bladestorm does not wait for a saved Colossus Smash")
  -- two targets, Avatar up
  reload(); now=now+300; down={}; over={}; glow={}; blizz=nil; usable[ID.execute]=false; usable[281000]=false; usable[ID.cleave]=nil
  EV(nil,"PLAYER_REGEN_ENABLED"); EV(nil,"PLAYER_REGEN_DISABLED") -- a new fight: nothing saved
  units=2; melee={nameplate1=true,nameplate2=true}
  I.OnPlayerCast(ID.sweeping_strikes); now=now+1.2; I.OnPlayerCast(ID.cleave); now=now+1.2; I.OnPlayerCast(ID.avatar); now=now+1.2
  down[ID.sweeping_strikes]=true; down[ID.avatar]=true
  I.Refresh(); expect("colossus_smash","sim","two targets: Colossus Smash")
  now=now+1.2; I.Refresh(); I.OnPlayerCast(ID.overpower); now=now+1.2; I.Refresh(); I.OnPlayerCast(ID.mortal_strike); now=now+1.2; I.Refresh()
  assert(I.State().saved.colossus_smash,"Colossus Smash saved on two targets")
  local s=shownNow(); assert(not s:find("Spell"..ID.bladestorm.." ",1,true) and not s:find("Spell"..ID.colossus_smash.." ",1,true),"two targets: neither on the main icon: "..s)
  assert(not why():find("chosen  bladestorm",1,true),"two targets: Bladestorm held back")
  I.OnPlayerCast(ID.colossus_smash,true); down[ID.colossus_smash]=true; now=now+1.2; I.Refresh()
  until_bladestorm("two targets, Colossus Smash pressed: Bladestorm comes with it")
  print("    ok: on two targets Bladestorm waits with a saved Colossus Smash")
  -- pack, Colossus Smash a few seconds from ready: Bladestorm waits for it, but not for long
  reload(); now=now+300; down={}; over={}; glow={}; blizz=nil; usable[ID.execute]=false; usable[281000]=false; usable[ID.cleave]=nil
  EV(nil,"PLAYER_REGEN_ENABLED"); EV(nil,"PLAYER_REGEN_DISABLED")
  units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}
  I.OnPlayerCast(ID.sweeping_strikes); I.OnPlayerCast(ID.avatar); I.OnPlayerCast(ID.colossus_smash,true)
  down[ID.sweeping_strikes]=true; down[ID.avatar]=true; down[ID.colossus_smash]=true
  now=now+15; I.Refresh(); assert(why():find("bladestorm: not waiting",1,true),"15s after Colossus Smash: no wait")
  now=now+12; I.Refresh(); local w=why()
  assert(w:find("bladestorm: waiting, colossus_smash due in about 3s",1,true),"27s after: waiting: "..tostring(w:match("bladestorm: [^\n]*")))
  assert(not w:find("chosen  bladestorm",1,true),"27s after: Bladestorm held back")
  units=2; melee={nameplate1=true,nameplate2=true}; I.Refresh(); assert(why():find("bladestorm: not waiting",1,true),"two targets: no wait")
  units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}
  now=now+9; I.Refresh(); assert(why():find("bladestorm: waiting",1,true),"36s after, still on cooldown: a slow one, keep waiting")
  now=now+10; I.Refresh(); assert(why():find("bladestorm: not waiting",1,true),"past its longest length: the wait gives up")
  until_bladestorm("overdue Colossus Smash: Bladestorm is offered again")
  down[ID.colossus_smash]=nil; I.Refresh(); assert(why():find("bladestorm: not waiting",1,true),"Colossus Smash ready: no wait")
  print("    ok: on a pack Bladestorm waits up to 5s for Colossus Smash")
  -- the Overpower marker is put away on a pack and back on two targets
  assert(why():find("stack readout opportunist: put away right now",1,true),"pack: Overpower marker put away")
  units=2; melee={nameplate1=true,nameplate2=true}; I.Refresh()
  assert(why():find("stack readout opportunist: on show",1,true),"two targets: Overpower marker back")
  print("    ok: the Overpower marker is only shown on one or two targets")
end
-- marks around the character are noted
EV(nil,"SPELL_ACTIVATION_OVERLAY_SHOW",ID.execute,123,"LEFT",1)
EV(nil,"SPELL_ACTIVATION_OVERLAY_SHOW",ID.execute,123,"RIGHT",1)
local w=why(); assert(w:find("marks around my character right now: ",1,true) and w:find("LEFT+RIGHT",1,true),"overlay noted: "..tostring(w:match("marks around[^\n]*")))
EV(nil,"SPELL_ACTIVATION_OVERLAY_HIDE",ID.execute)
assert(why():find("marks around my character right now: none",1,true),"overlay cleared")
print("    ok: marks around the character")
do
  EV(nil,"PLAYER_REGEN_ENABLED"); now=now+30
  local start=now; I.OnPlayerCast(ID.cleave); now=now+12
  I.OnPlayerCast(ID.cleave)
  local left=15-(now-I.State().buffStart.rend_dot)
  assert(math.abs(left-18)<0.01,"Rend refreshed with 3s left runs 18s, got "..left)
  now=now+8; I.OnPlayerCast(ID.cleave)
  left=15-(now-I.State().buffStart.rend_dot)
  assert(math.abs(left-19.5)<0.01,"Rend refreshed with 10s left keeps only 4.5s, got "..left)
  now=now+25; I.OnPlayerCast(ID.cleave)
  left=15-(now-I.State().buffStart.rend_dot)
  assert(math.abs(left-15)<0.01,"Rend put back after it fell off runs 15s, got "..left)
  print("    ok: an early Rend refresh keeps up to 4.5s of the old one")
end
if SLAYER then
  -- Forecast on a pack: Cleave comes back every third press, Bladestorm leaves only Storm Bolt.
  reload(); units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}
  for k in pairs(down) do down[k]=nil end; for k in pairs(glow) do glow[k]=nil end
  usable[ID.execute]=false; usable[ID.cleave]=nil; usable[ID.storm_bolt]=nil; over[ID.slam]=nil
  down[ID.sweeping_strikes]=true; down[ID.avatar]=true; down[ID.colossus_smash]=true; down[ID.bladestorm]=true
  I.OnPlayerCast(ID.rend); now=now+1.2
  cast('cleave',true)
  now=now+0.4; local got=ahead(ID.overpower)
  assert(got:find('cleave',1,true),'Cleave is forecast to come back: got '..got); n=n+1
  down[ID.bladestorm]=nil
  got=ahead(ID.bladestorm)
  assert(got=='cleave, mortal_strike','no Storm Bolt talent: the forecast is for after the spin: got '..got); n=n+1
  known[ID.storm_bolt]=true; reload(); units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}
  got=ahead(ID.bladestorm)
  assert(got:match('^storm_bolt, '),'Storm Bolt while Bladestorm spins, then what follows the spin: got '..got); n=n+1
  known[ID.storm_bolt]=nil; reload()
end

-- Sweeping Strikes is not saved: passed over twice (two quick presses after it came up), it is
-- still the pick on two targets. (The Coiled Altar, 2026-12-29: it went to the small icon for 25s.)
do
  reload(); units=2; melee={nameplate1=true}; local enemiesWas = HotsBBRotationDB.enemies; HotsBBRotationDB.enemies = 2
  for k in pairs(down) do down[k]=nil end; for k in pairs(glow) do glow[k]=nil end
  for _, t in ipairs({'avatar','colossus_smash','bladestorm','ravager','champions_spear','demolish'}) do down[ID[t]]=true end
  I.OnPlayerCast(ID.rend); now=now+1.2
  local first = I.TokenFor((I.Evaluate(true)))
  assert(first == 'sweeping_strikes', 'two targets, Sweeping Strikes ready: it is the pick, got ' .. tostring(first))
  -- As in the game: the icon is on screen, has shown it for a moment, and two other presses follow.
  local function onScreen() HotsBBRotationIcon.shown=true; I.Refresh(); now=now+0.6; I.Refresh() end
  onScreen(); I.OnPlayerCast(ID.overpower); now=now+0.6
  onScreen(); I.OnPlayerCast(ID.cleave); now=now+0.6
  local after = I.TokenFor((I.Evaluate(true)))
  assert(after == 'sweeping_strikes' and not I.State().saved.sweeping_strikes, 'passed over twice, Sweeping Strikes is still asked for, got ' .. tostring(after))
  n = n + 1; print('    ok: Sweeping Strikes is not saved away on two targets')
  units=1; melee={}; HotsBBRotationDB.enemies = enemiesWas; reload()
end
