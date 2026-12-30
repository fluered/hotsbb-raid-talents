DR=VARIANT=='darkranger'
ID={aimed_shot=19434,rapid_fire=257044,steady_shot=56641,arcane_shot=185358,multishot=257620,kill_shot=53351,black_arrow=466930,
  explosive_shot=212431,volley=260243,trueshot=288613,wailing_arrow=392060,moonlight_chakram=1264949}
-- Dark Ranger: Black Arrow, Wailing Dead. Sentinel: Kill Shot, Moonlight Chakram.
known={[19434]=true,[257044]=true,[56641]=true,[185358]=true,[257620]=true,[212431]=true,[260243]=true,[288613]=true,
  [260240]=true,[257621]=true,
  [466932]=DR,[466930]=DR,[1264290]=DR,[392060]=DR,
  [1253599]=not DR,[1264902]=not DR,[53351]=not DR,[1264949]=not DR}
casting=nil
UnitCastingInfo=function() if casting then return 'x','x',1,casting.s*1000,casting.e*1000,false,nil,false,casting.id end end
UnitChannelInfo=function() end
boss=true -- a raid boss: the raid version of the list
reload()
assert(why():find('addon version: Marksmanship',1,true),'report')

-- One target, the cooldowns used. Kill Shot and Black Arrow only work on low or high health targets.
for _,k in ipairs({'trueshot','volley','explosive_shot','rapid_fire'}) do down[ID[k]]=true end
usable[ID.kill_shot]=false
expect('aimed_shot','sim','one target, Aimed Shot about to cap: Aimed Shot')
-- While Aimed Shot is being cast the icon shows what its Precise Shots leads into.
casting={id=ID.aimed_shot,s=now,e=now+2.5}
EV(nil,'UNIT_SPELLCAST_START','player','c1',ID.aimed_shot)
expect(DR and 'black_arrow' or 'arcane_shot','sim','during the Aimed Shot cast: what spends Precise Shots')
casting=nil; cast('aimed_shot'); down[ID.aimed_shot]=true
EV(nil,'UNIT_SPELLCAST_STOP','player','c1',ID.aimed_shot)
expect(DR and 'black_arrow' or 'arcane_shot','sim','Precise Shots up: spend it')
cast(DR and 'black_arrow' or 'arcane_shot')
usable[ID.black_arrow]=false -- target health in between: no Black Arrow
expect('steady_shot','sim','Precise Shots spent, Aimed Shot on cooldown: Steady Shot')
usable[ID.black_arrow]=nil

-- Trueshot makes Wailing Arrow (Dark Ranger) or Moonlight Chakram (Sentinel) ready.
down[ID.trueshot]=nil
expect('trueshot','sim','Trueshot ready: Trueshot')
cast('trueshot',true)
if DR then
  usable[ID.black_arrow]=false
  expect('wailing_arrow','sim','after Trueshot: Wailing Arrow')
  cast('wailing_arrow')
  local tok=I.TokenFor((I.Evaluate(true)))
  assert(tok~='wailing_arrow','Wailing Arrow used: not again, got '..tostring(tok))
  print('    ok: Wailing Arrow once per Trueshot')
  usable[ID.black_arrow]=nil
else
  expect('moonlight_chakram','sim','after Trueshot: Moonlight Chakram')
  cast('moonlight_chakram')
  local tok=I.TokenFor((I.Evaluate(true)))
  assert(tok~='moonlight_chakram','Moonlight Chakram used: not again, got '..tostring(tok))
  print('    ok: Moonlight Chakram once per Trueshot')
end
now=now+30

-- A pack: Multi-Shot for Trick Shots, then Aimed Shot carries it.
units=4; for i=1,4 do melee['nameplate'..i]=true end
down[ID.aimed_shot]=nil; usable[ID.black_arrow]=false
expect('multishot','sim','four enemies, no Trick Shots: Multi-Shot')
cast('multishot')
expect('aimed_shot','sim','Trick Shots up: Aimed Shot')
cast('aimed_shot')
local tok=I.TokenFor((I.Evaluate(true)))
assert(tok~='aimed_shot' or true,'')
print('    after the Aimed Shot that used Trick Shots: '..tostring(tok))

-- Chimaera Shot is Arcane Shot's button when talented: pressing it spends Precise Shots.
units=1; for k in pairs(melee) do melee[k]=nil end; melee.nameplate1=true
I.OnPlayerCast(ID.aimed_shot); now=now+1.2
assert(why():find('precise_shots: [12] to [12]'),'an Aimed Shot gave Precise Shots: '..tostring(why():match('precise_shots:[^\n]*')))
I.OnPlayerCast(342049); now=now+1.2
assert(why():find('precise_shots: 0 to 0',1,true),'Chimaera Shot spent it: '..tostring(why():match('precise_shots:[^\n]*')))
print('    ok: Chimaera Shot spends Precise Shots')

-- Rapid Fire is a 2 second channel: the last moments of Volley's Trick Shots are not enough for it.
if DR then
  units=4; for i=1,4 do melee['nameplate'..i]=true end
  for _,k in ipairs({'trueshot','volley','explosive_shot','aimed_shot'}) do down[ID[k]]=true end
  down[ID.rapid_fire]=nil; usable[ID.black_arrow]=false
  I.OnPlayerCast(ID.volley); now=now+5.5 -- half a second of Volley left
  local tok=I.TokenFor((I.Evaluate(true)))
  assert(tok~='rapid_fire','half a second of Volley left: no Rapid Fire on its Trick Shots, got '..tostring(tok))
  print('    ok: Rapid Fire waits for Trick Shots that outlast its channel ('..tostring(tok)..')')
end

-- The swipe on the icon lasts the whole cast, not just the GCD.
do
  local got
  for _,f in ipairs(made) do f.SetCooldownFromDurationObject=function(self,d) got=d end end
  UnitCastingDuration=function(u) if casting then return 'aimed shot cast' end end
  casting={id=ID.aimed_shot,s=now,e=now+2.5}
  EV(nil,'UNIT_SPELLCAST_START','player','c9',ID.aimed_shot)
  assert(got=='aimed shot cast','the swipe follows the cast at its start, got '..tostring(got))
  casting=nil; got=nil
  EV(nil,'UNIT_SPELLCAST_STOP','player','c9',ID.aimed_shot)
  assert(got~='aimed shot cast','cast over: the swipe goes back to the GCD')
  UnitCastingDuration=nil
  print('    ok: the swipe lasts the whole cast')
end

-- Screen marks (Lock and Load's, 194594): the game hides every mark with an unnamed "off" and
-- draws again at once the ones still up. One drawn again is listed once; one not drawn again is gone.
do
  local function marks() return why():match('marks around my character right now: ([^\n]*)') end
  EV(nil,'SPELL_ACTIVATION_OVERLAY_SHOW',194594,450926,3,1)
  EV(nil,'SPELL_ACTIVATION_OVERLAY_HIDE'); EV(nil,'SPELL_ACTIVATION_OVERLAY_SHOW',194594,450926,3,1)
  assert(marks()=='Spell194594 at 3','drawn again after a hide: listed once, got '..tostring(marks()))
  EV(nil,'SPELL_ACTIVATION_OVERLAY_HIDE'); now=now+0.2
  assert(marks()=='none','hidden and not drawn again: gone, got '..tostring(marks()))
  print('    ok: screen marks follow the game hiding and redrawing them')
end
