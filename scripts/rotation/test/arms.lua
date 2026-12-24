SLAYER=VARIANT=='slayer'
ID={mortal_strike=12294,overpower=7384,execute=163201,colossus_smash=167105,sweeping_strikes=260708,cleave=845,slam=1464,heroic_strike=1269383,whirlwind=1680,rend=772,avatar=107574,ravager=228920,bladestorm=227847,champions_spear=376079,demolish=436358,wrecking_throw=384110,storm_bolt=107570}
known={[12294]=true,[7384]=true,[163201]=true,[167105]=true,[260708]=true,[772]=true,[107574]=true,[227847]=SLAYER,[436358]=not SLAYER,[429634]=not SLAYER,[444767]=SLAYER,[1464]=true,[1680]=true}
reload()
usable[ID.execute]=false; usable[281000]=false; usable[ID.storm_bolt]=false; usable[ID.wrecking_throw]=false; usable[262161]=false; usable[446035]=false
usable[ID.cleave]=false; usable[ID.ravager]=false; usable[ID.champions_spear]=false
if SLAYER then usable[ID.demolish]=false else usable[ID.bladestorm]=false end
local t=why(); assert(t:find('Arms Warrior reads',1,true) and t:find('rage:',1,true),'report')
if SLAYER then
  expect('rend','sim','pull: Rend first'); cast('rend')
  expect('colossus_smash','sim','Colossus Smash'); cast('colossus_smash',true)
  expect('avatar','sim','Avatar with Colossus Smash up'); cast('avatar',true)
  expect('bladestorm','sim','Bladestorm in Colossus Smash'); cast('bladestorm',true)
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
local fights=HotsBBArmsWarDB.record.fights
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
S('reset'); assert(HotsBBArmsWarDB.record and #HotsBBArmsWarDB.record.fights==before+1,'reset leaves recordings alone')
print('    ok: recorder')
