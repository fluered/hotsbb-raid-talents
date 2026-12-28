const {lua,lauxlib,lualib,to_luastring,to_jsstring}=require('fengari');const fs=require('fs');
const L=lauxlib.luaL_newstate();lualib.luaL_openlibs(L);
function run(src,name,arg){if(lauxlib.luaL_loadbuffer(L,to_luastring(src),null,to_luastring(name)))throw new Error(to_jsstring(lua.lua_tostring(L,-1)));lua.lua_pushstring(L,to_luastring('HotsBBRotation'));if(lua.lua_pcall(L,1,0,0))throw new Error(to_jsstring(lua.lua_tostring(L,-1)));}
run(`
combat=true; shift=false; units=5; made={}; unpack=table.unpack; tinsert=table.insert; UISpecialFrames={}
function wipe(t) for k in pairs(t) do t[k]=nil end return t end
local mt; mt={__index=function(t,k)
  if k:match('^%u') then return function(self,...) return nil end end end}
function CreateFrame(_,name) local f=setmetatable({scripts={},shown=true},mt)
  f.SetScript=function(s,e,h) s.scripts[e]=h end; f.SetText=function(s,x) s.text=x end
  f.IsShown=function(s) return s.shown end; f.GetFrameLevel=function() return 1 end; f.SetCooldownFromDurationObject=function(s,d) if d=='bad' then error('x') end s.timer=d end; f.Clear=function(s) s.timer=nil end; f.Show=function(s) s.shown=true end; f.Hide=function(s) s.shown=false end
  f.SetFocus=function(s) s.focus=true end; f.ClearFocus=function(s) s.focus=false end
  f.HighlightText=function(s) s.hl=true end
  f.CreateTexture=function() return CreateFrame() end; f.CreateFontString=f.CreateTexture
  made[#made+1]=f; if name then _G[name]=f end; return f end
UIParent=CreateFrame(); SlashCmdList={}
GetTime=function() return 100 end; InCombatLockdown=function() return combat end
inst=false; react=4; flags={}; names={}
UnitAffectingCombat=function(u) if u=='player' then return combat end return flags[u]~=false end
UnitReaction=function(u) return react end; UnitName=function(u) if u=='target' then return tname end return names[u] or 'Dummy' end; tname='Dummy'
IsInInstance=function() return inst end; UnitCanAttack=function() return true end
UnitIsDead=function() return false end; IsShiftKeyDown=function() return shift end
UnitExists=function(u) local n=tonumber(u:match('%d+')); return not n or n<=units end
UnitSpellHaste=function() return 0 end; IsPlayerSpell=function() return true end
C_SpecializationInfo={GetSpecialization=function() return 1 end,GetSpecializationInfo=function() return 253 end}
C_Spell={GetSpellName=function(i) return 'Spell'..i end,IsSpellUsable=function() return true end,
 GetSpellCooldown=function() return {isActive=false,isOnGCD=false} end,GetSpellCharges=function() end,
 GetSpellInfo=function() return {castTime=0} end,GetSpellTexture=function() return 1 end}
UnitPower=function() return nil end; UnitPowerMax=function() return 100 end; GetRuneCooldown=function() return nil end
C_SpellActivationOverlay={IsSpellOverlayed=function() return false end}
C_Spell.GetOverrideSpell=function(id) return id end; C_Spell.GetSpellPowerCost=function() return {} end
C_Traits={}; HotsBBRotationDB={enemies=1}
`,'stub');
const R=process.argv[2];const rules=fs.readFileSync(R+'/HotsBBRotation.toc','utf8').split(/\r?\n/).filter(l=>/^Rules-.*\.lua$/.test(l));for(const f of [...rules,'Engine.lua','Core.lua'])run(fs.readFileSync(R+'/'+f,'utf8'),'@'+f);
run(`
local ev; for _,f in ipairs(made) do if f.scripts.OnEvent then ev=f.scripts.OnEvent end end
ev(nil,'ADDON_LOADED','HotsBBRotation'); ev(nil,'PLAYER_ENTERING_WORLD')
do local own={} for i=1,20 do local c=_G['SLASH_HOTSBBROTATION'..i] if c then own[c]=true end end
  assert(SLASH_HOTSBB1=='/hbr' and own['/hotsbbrotation'] and own['/hba'] and own['/hbfu'] and own['/hbp'] and not own['/hbr'],'/hbr shared, the old per-spec commands kept as aliases') end
local S=SlashCmdList.HOTSBBROTATION; local db=HotsBBRotationDB
local up=HotsBBRotationIcon.scripts.OnMouseUp
up(nil,'RightButton'); assert(db.enemies==1,'plain right-click must not cycle')
shift=true; up(nil,'RightButton'); assert(db.enemies==2,'shift cycles')
db.enemies=1; S('why'); local w=HotsBBRotationWhyFrame; local box=w.box
assert(w.shown and not box.focus,'no focus in combat')
assert(box.text:find('1 target %(set%); automatic count: 5')); assert(not box.text:find('|',1,true))
print(box.text)
box:SetText('x'); box.scripts.OnTextChanged(box,true); assert(box.text==w.report,'read-only')
S('targets auto'); S('why'); assert(box.text:find('auto: 5'))
print('---- auto:'); print(box.text:match('showing[^\\n]*'), box.text:match('chosen[^\\n]*'))
for i=1,5 do flags['nameplate'..i]=false end
combat=false; S('why'); assert(box.text:find('auto: 1;'),'before pull, check never worked'); box.scripts.OnEscapePressed(box); box.focus=false; combat=true
S('why'); assert(box.text:find('auto: 5'),'unflagged dummies count'); print(box.text:match('Nameplates:.-Rules'))
names.nameplate5='Other'; S('why'); assert(box.text:find('auto: 4'),'other name excluded')
react=2; S('why'); assert(box.text:find('auto: 1'),'unpulled hostile pack excluded'); react=4
inst=true; S('why'); assert(box.text:find('auto: 1'),'instance uses flag only')
flags.nameplate1=true; flags.nameplate2=true; S('why'); assert(box.text:find('auto: 2')); inst=false
tname=nil; names={}; S('why'); assert(box.text:find('auto: 2'),'hidden target name falls back to flag'); tname='Dummy'
combat=false; S('why'); assert(box.focus and box.hl,'focus out of combat')
box.scripts.OnEscapePressed(box); assert(not w.shown)

-- pet range
local now=200; GetTime=function() return now end
local near={target=true,nameplate1=true}; flags={}; units=4; names={}; inst=false; react=2; combat=true
Enum={SpellBookSpellBank={Pet=1}}
C_SpellBook={HasPetSpells=function() return 3,'PET' end,
 GetSpellBookItemInfo=function(i) return {spellID=({16827,61684,7})[i],isPassive=i==3} end,
 IsSpellBookItemInRange=function(i,b,u) if near=='nil' then return nil end return near[u]==true end}
C_Spell.GetSpellInfo=function(id) return {castTime=0,maxRange=id==16827 and 5 or 40} end
local ev2; for _,f in ipairs(made) do if f.scripts.OnEvent then ev2=f.scripts.OnEvent end end
ev2(nil,'UNIT_PET','player')
local function has(x,m) S('why'); assert(box.text:find(x,1,true),m..' :: '..box.text) end
has('auto: 1 near pet;','lone target with 3 mobs elsewhere'); print(box.text:match('targets used.-Rules'))
near.nameplate2=true; near.nameplate3=true; has('auto: 3 near pet;','pack of 3')
near={}; now=201; has('auto: 3 near pet;','held while pet runs')
now=205; has('auto: 4;','falls back after hold')
near='nil'; has('auto: 4;','unusable check falls back')
now=now+4; near={target=true}; has('auto: 1 near pet;','recovers')
-- pet moves around in the pack
near={target=true,nameplate1=true,nameplate2=true,nameplate3=true}; has('auto: 3 near pet;','pack'); now=now+2; near={target=true,nameplate1=true}; has('auto: 3 near pet;','remembered'); assert(box.text:find('a moment ago',1,true))
ev2(nil,'NAME_PLATE_UNIT_REMOVED','nameplate3'); has('auto: 2 near pet;','removed plate forgotten'); now=now+9; has('auto: 1 near pet;','forgotten after a while')
-- before the pull, pet standing at the dummies
react=4; combat=false; for i=1,4 do flags['nameplate'..i]=false end; now=now+4; near={target=true,nameplate1=true,nameplate2=true,nameplate3=true}; has('auto: 3 near pet;','pre-pull, pet at the dummies')
combat=true; react=2; flags={}; now=now+4; near={target=true}
react=4; for i=1,4 do flags['nameplate'..i]=false end
near={}; now=now+20; has('auto: 1;','unflagged dummies across the room, pet not there yet')
near={target=true,nameplate1=true,nameplate2=true}; has('auto: 2 near pet;','dummies by the pet count')
near={}; now=now+30; combat=false; has('auto: 1;','screenshot: before the pull, pets beside me'); combat=true
react=2; flags={}
C_SpellBook.IsSpellBookItemInRange=function() error('boom') end; now=300; ev2(nil,'UNIT_PET','player')
assert(pcall(HotsBBRotation._internal.Refresh)); has('auto: 4;','range check error falls back'); 

-- gcd
local I=HotsBBRotation._internal; local sw=HotsBBRotationIcon.swipe; local st={}; local obj='timer'
C_Spell.GetSpellCooldown=function(id) return st[id] or {isActive=false,isOnGCD=false} end
C_Spell.GetSpellCooldownDuration=function(id) assert(id==61304) return obj end
local ids=I.State().rules.spells; local bw=ids.bestial_wrath[1]
local function line() S('why'); return box.text:match('  bestial_wrath: at next%C*') end
local function cd() ev2(nil,'SPELL_UPDATE_COOLDOWN') end
st[61304]={isActive=true}; st[bw]={isActive=true,isOnGCD=true}; cd()
assert(sw.timer=='timer','swipe runs'); assert(line():find('onCooldown=false'),'gcd only')
st[bw]={isActive=true,isOnGCD=false}; assert(line():find('onCooldown=false'),'unreliable live flag ignored')
st[61304]={isActive=false}; assert(line():find('onCooldown=true'),'stale flag dropped after gcd')
cd(); assert(sw.timer==nil,'swipe cleared')
st[61304]={isActive=true}; cd(); assert(line():find('onCooldown=true'),'real cooldown during gcd')
S('gcd'); assert(sw.timer==nil and HotsBBRotationDB.showGCD==false,'toggle off'); S('gcd'); assert(sw.timer=='timer','toggle on')
UnitChannelDuration=function(u) assert(u=='player') return 'channel' end; ev2(nil,'UNIT_SPELLCAST_CHANNEL_START','player'); assert(sw.timer=='channel','a channel takes over the swipe')
st[61304]={isActive=false}; cd(); assert(sw.timer=='channel','and holds it after the GCD ends')
UnitChannelDuration=function() return nil end; ev2(nil,'UNIT_SPELLCAST_CHANNEL_STOP','player'); assert(sw.timer==nil,'channel over: swipe cleared')
st[61304]={isActive=true}; cd(); assert(sw.timer=='timer','GCD swipe again'); print('ok  swipe follows a channel to its end')
obj='bad'; cd(); assert(sw.timer==nil,'bad timer clears, no error')
C_Spell.GetSpellCooldownDuration=nil; cd(); assert(sw.timer==nil)

-- look-ahead: replay the Raidbots log (gcd ~1.3s, exact game timer, then estimated)
flags={}; react=2; inst=false; C_SpellBook=nil; ev2(nil,'UNIT_PET','player'); units=5; combat=true
IsPlayerSpell=function(id) return id~=466930 and id~=466990 end
local hid=false; local gl=0
C_Spell.GetSpellCooldownDuration=function(id) return {GetRemainingDuration=function() if hid then return nil end return id==61304 and gl or 60 end} end
C_Spell.GetSpellCharges=function(id) return {isActive=true,maxCharges=2} end
UnitSpellHaste=function() return 13.6 end
combat=false; now=1000; I.LoadSpec(); combat=true
local function name() local id,src=I.Evaluate(); for k,x in pairs(ids) do for _,i in ipairs(x) do if i==id then return k,src end end end end
local function at(left,g)
  st={}; st[bw]={isActive=true,isOnGCD=false}; st[61304]={isActive=g>0}; gl=g
  local s=I.State(); s.buffStart.beast_cleave=now-(10-left); s.lastCast.wild_thrash=now-(10-left); s.lastCast.bestial_wrath=now-30
  if hid then I.OnPlayerCast(ids.cobra_shot[1]); local p=now; now=now+(1.5/1.136-g); s.buffStart.beast_cleave=now-(10-left) end
  cd(); return (name()) end
for _,h in ipairs({false,true}) do hid=h
 assert(at(0.785,1.214)=='wild_thrash','5:22.657 right after Cobra Shot')
 for _,g in ipairs({1.2,0.9,0.6,0.3,0.1}) do assert(at(g-0.4,g)=='wild_thrash','steady through the gcd') end
 for _,g in ipairs({1.2,0.9,0.6,0.3,0.1}) do assert(at(g+2,g)~='wild_thrash','not early: 2s left at next press') end
 assert(at(2.1,1.3)~='wild_thrash','5:21.336: one more button fits')
end
hid=false; assert(at(0.2,0)=='wild_thrash','last quarter gcd'); assert(at(0.5,0)~='wild_thrash','half a second left')
hid=true; S('why'); print(box.text:match('GCD left%C*'))

-- press history
local left=1.2; C_Spell.GetSpellCooldownDuration=function() return {GetRemainingDuration=function() if hid then return nil end return left end} end
hid=false; now=5000; st={}; I.LoadSpec(); HotsBBRotationIcon.shown=true; I.Refresh()
I.OnPlayerCast(bw); st[61304]={isActive=true}; now=now+0.1; I.Refresh(); now=now+1.2; st[61304]={isActive=false}; I.Refresh()
hid=true; I.OnPlayerCast(ids.cobra_shot[1]); st[61304]={isActive=true}; now=now+0.1; I.Refresh()
S('why'); print(box.text:match('Recent presses.-Nameplates'))
assert(box.text:find('bestial_wrath; icon: ',1,true)); assert(box.text:find('from the game), really ended at about 1.3s',1,true)); assert(box.text:find('(estimated)',1,true))
for i=1,40 do now=now+1; I.OnPlayerCast(bw) end; S('why'); local _,c=box.text:gsub('ago  bestial_wrath',''); assert(c==30,'capped')
C_Spell.GetSpellCooldownDuration=nil; S('why'); assert(pcall(I.Evaluate)); I.Refresh()

-- exact cooldowns: the pull from the user's log. Wild Thrash 4.5s ago, Blizzard wants Bestial Wrath.
local cdl={}; local ch={}; local secret=false
C_Spell.GetSpellCooldownDuration=function(id) local l=id==61304 and gl or cdl[id]
  return {GetRemainingDuration=function() if secret then return nil end return l end,GetTotalDuration=function() if secret then return nil end return 1.3 end} end
C_Spell.GetSpellCharges=function(id) return ch[id] end
C_AssistedCombat={GetNextCastSpell=function() return bw end}
local wt,kc,bs=ids.wild_thrash[1],ids.kill_command[1],ids.barbed_shot[1]
local function set(since,wtleft,g)
  gl=g; st={}; st[61304]={isActive=g>0}; cdl={[wt]=wtleft}; st[wt]={isActive=wtleft>0,isOnGCD=false}
  for _,id in ipairs({kc,bs}) do ch[id]={isActive=true,maxCharges=2,currentCharges=secret and nil or 1,cooldownStartTime=secret and nil or now-3,cooldownDuration=secret and nil or 10} end
  I.State().buffStart.beast_cleave=now-since; I.State().lastCast.wild_thrash=now-since; I.State().lastCast.bestial_wrath=nil; ev2(nil,'SPELL_UPDATE_COOLDOWN') end
for _,h in ipairs({false,true}) do secret=h
  now=now+100; combat=false; I.LoadSpec(); combat=true
  I.State().lastCast.cobra_shot=now
  set(5.45,2.55,0); assert(name()~='bestial_wrath','BW too early, hidden='..tostring(h)..' got '..tostring(name()))
  set(6.6,1.4,0); assert(name()~='bestial_wrath','dungeon log: Wild Thrash is 1.4s away, hidden='..tostring(h))
  set(7.25,0.75,0); assert(name()=='bestial_wrath','BW once Wild Thrash is < 1 gcd away, hidden='..tostring(h)..' got '..tostring(name()))
  set(8.1,0,0); assert(name()=='bestial_wrath','BW with Wild Thrash ready')
end
-- a charge that returns before the gcd ends is offered for the whole gcd
secret=false; C_AssistedCombat=nil; now=now+100; combat=false; I.LoadSpec(); combat=true
local env_; for _,g in ipairs({1.2,0.6,0.1}) do set(3,4,g); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=60
  st[kc]={isActive=true,isOnGCD=false}; cdl[kc]=g-0.05; ch[kc]={isActive=true,maxCharges=2,currentCharges=0,cooldownStartTime=now+g-0.05-10,cooldownDuration=10}
  st[bs]={isActive=true,isOnGCD=false}; cdl[bs]=8; ch[bs]={isActive=true,maxCharges=2,currentCharges=0,cooldownStartTime=now-2,cooldownDuration=10}
  I.State().buffStart.natures_ally=now; cd(); assert(name()=='kill_command','charge back before gcd end, got '..tostring(name())) end
cdl[kc]=1.5; cd(); assert(name()~='kill_command','not back in time')
S('why'); print(box.text:match('Spells:.-Buffs'))
-- contradictory answer: on cooldown with 0s left is not "ready"
set(3,4,0); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=0; cd(); S('why'); assert(box.text:find('bestial_wrath: at next press: hidden',1,true))
I.Refresh(); S('why'); local ic=box.text:match('Icon changes.-Nameplates'); print(ic); assert(ic:find('target alive',1,true))
-- target dies: Blizzard drops to Cobra Shot, the icon must not follow
combat=false; now=now+100; I.LoadSpec(); combat=true; units=5; C_AssistedCombat={GetNextCastSpell=function() return ids.cobra_shot[1] end}
local UE=UnitExists; set(3,4,0); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=60; I.State().lastCast.bestial_wrath=now-5; cd()
db.enemies=4; local alive,s1=name(); UnitExists=function(u) if u=='target' then return false end return UE(u) end
local gone,s2=name(); print('target alive:',alive,s1,'target gone:',gone,s2); assert(s2=='sim' and gone~='cobra_shot','no filler between targets')
C_AssistedCombat={GetNextCastSpell=function() return 982 end}; now=now+1; HotsBBRotationIcon.shown=true; I.Refresh(); S('why'); assert(box.text:find('0.0s ago  Spell982 (blizzard)',1,true),'names Revive Pet')
-- log: after Kill Command, Blizzard still says Kill Command; Nature's Ally is spent
UnitExists=UE
for _,n in ipairs({1,3}) do db.enemies=n; now=now+100; combat=false; I.LoadSpec(); combat=true
 C_AssistedCombat={GetNextCastSpell=function() return kc end}
 local function setup(last) set(3,4,0); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=20; local s=I.State(); s.lastCast.bestial_wrath=now-10
  I.OnPlayerCast(last); s.buffStart.natures_ally=nil; s.buffStart.beast_cleave=now-3; cd() return name() end
 -- No Howl beast ready (Kill Command not glowing): the list itself decides, not Blizzard.
 local a,sa=setup(wt); print(n,"after Wild Thrash, no beast ready:",a,sa); assert(sa=="sim" and a~="kill_command","no beast ready: the list decides")
 -- A beast ready (Kill Command glowing): Kill Command brings it.
 local o=C_SpellActivationOverlay.IsSpellOverlayed; C_SpellActivationOverlay.IsSpellOverlayed=function(id) return id==kc end; ev2(nil,"SPELL_ACTIVATION_OVERLAY_GLOW_SHOW",kc)
 local h,sh=setup(wt); print(n,"after Wild Thrash, beast ready:",h,sh); assert(h=="kill_command" and sh~="blizzard","a beast ready: Kill Command")
 C_SpellActivationOverlay.IsSpellOverlayed=o; ev2(nil,"SPELL_ACTIVATION_OVERLAY_GLOW_HIDE",kc)
 local b,sb=setup(kc); print(n,'after Kill Command:',b,sb); assert(b~='kill_command','not twice in a row') end
db.enemies=5; set(3,4,0); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=20; I.OnPlayerCast(kc); I.State().buffStart.beast_cleave=now-3; cd(); print(5,'after Kill Command:',(name()))
S('why'); assert(box.text:find('addon version: Beast Mastery 2026',1,true)); -- log: Beast Cleave ending, Wild Thrash 0.4s short of focus, Blizzard names a filler
local U=C_Spell.IsSpellUsable; local poor={}
C_Spell.IsSpellUsable=function(id) if poor[id] then return false,true end return true,false end
db.enemies=5; now=now+100; combat=false; I.LoadSpec(); combat=true; C_AssistedCombat={GetNextCastSpell=function() return bs end}
set(3,0,1.19); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=20; local s0=I.State(); s0.lastCast.bestial_wrath=now-10; s0.lastCast.wild_thrash=now-9.8; s0.buffStart.beast_cleave=now-9.8; cd()
assert(name()=='wild_thrash','affordable'); poor[wt]=true; poor[cs or ids.cobra_shot[1]]=true
local a,sa=name(); print('short of focus, cleave ending:',a,sa); assert(a=='wild_thrash','waits for focus')
now=now+1; HotsBBRotationIcon.shown=true; I.Refresh(); S('why'); assert(box.text:find('not enough focus for cobra_shot, wild_thrash',1,true),'logged')
s0.buffStart.beast_cleave=now-3; s0.lastCast.wild_thrash=now-3; cd(); local b=name(); print('short of focus, cleave up:',b); assert(b~='wild_thrash' and b~='cobra_shot','other buttons still win')
-- log: Kill Command becomes affordable 0.4s into the GCD; the icon must not swap until the next press
poor={}; now=now+100; combat=false; I.LoadSpec(); combat=true; C_AssistedCombat={GetNextCastSpell=function() return bs end}
local cob=ids.cobra_shot[1]
local function at2(g) gl=g; st[61304]={isActive=g>0}; cd(); return (name()) end
set(3,4,1.06); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=20; s0=I.State(); s0.lastCast.bestial_wrath=now-10; s0.buffStart.beast_cleave=now-1; s0.buffStart.natures_ally=now
poor={[kc]=true,[cob]=true,[wt]=true}; local f1=at2(1.06); now=now+0.42; poor={}; local f2=at2(0.64); now=now+0.64; local f3=at2(0); now=now+0.2; local f4=at2(0); now=now+0.4; local f5=at2(0)
print('held focus:',f1,f2,f3,f4,'then',f5)
assert(f1=='barbed_shot' and f2==f1 and f3==f1 and f4==f1,'steady through the press'); assert(f5=='kill_command','released when no press follows')
poor={[kc]=true,[cob]=true,[wt]=true}; assert(at2(1.2)=='barbed_shot'); now=now+1.25; poor={}; assert(at2(1.25)=='kill_command','next GCD starts fresh')
-- single target build: no Wild Thrash, no Beast Cleave
local TALL=IsPlayerSpell; IsPlayerSpell=function(id) return TALL(id) and id~=1264359 and id~=115939 and id~=424558 end
poor={}; now=now+100; combat=false; I.LoadSpec(); combat=true; C_AssistedCombat={GetNextCastSpell=function() return cob end}
for _,n in ipairs({2,3,5}) do db.enemies=n; set(30,0,0); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=20; I.State().lastCast.bestial_wrath=now-10; cd(); local x=name(); print('ST build',n,'targets:',x); bad=bad or x=='wild_thrash' end
-- Kill Command, Bestial Wrath: Stampede! has a beast ready although Nature's Ally is spent
db.enemies=1; set(30,0,0); I.OnPlayerCast(kc); I.OnPlayerCast(bw); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=30; I.State().buffStart.natures_ally=nil
for _,id in ipairs({kc,bs}) do ch[id]={isActive=true,maxCharges=2,currentCharges=1,cooldownStartTime=now-2,cooldownDuration=10} end
cd(); local y,ys=name(); print('after Bestial Wrath:',y,ys)
now=now+1.3; I.OnPlayerCast(kc); cd(); print('then:',(name())); assert(not bad,'unlearned Wild Thrash shown'); assert(y=='kill_command' and ys=='sim','summon ready'); assert(name()~='kill_command','used up')
IsPlayerSpell=TALL
-- log 1: Kill Command short for an instant as the GCD starts, then Barbed Shot brings the focus
IsPlayerSpell=function(id) return TALL(id) and id~=1264359 and id~=115939 and id~=424558 end
now=now+100; combat=false; I.LoadSpec(); combat=true; C_AssistedCombat={GetNextCastSpell=function() return cob end}
db.enemies=3; set(30,0,1.3); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=20; I.State().lastCast.bestial_wrath=now-10; I.State().buffStart.natures_ally=now
for _,id in ipairs({kc,bs}) do ch[id]={isActive=true,maxCharges=2,currentCharges=1,cooldownStartTime=now-2,cooldownDuration=10} end
poor={[kc]=true}; at2(1.3); now=now+0.1; I.OnPlayerCast(bs); poor={}; local g1=at2(1.2); now=now+0.6; local g2=at2(0.6)
print('focus arrives with the cast:',g1,g2)
-- log 2: everything short, Blizzard wants Kill Command, the list cannot rule it out
db.enemies=1; now=now+100; combat=false; I.LoadSpec(); combat=true; C_AssistedCombat={GetNextCastSpell=function() return kc end}
set(30,0,1.2); st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=20; st[bs]={isActive=true,isOnGCD=false}; cdl[bs]=8; ch[bs]={isActive=true,maxCharges=2,currentCharges=0,cooldownStartTime=now-2,cooldownDuration=10}; ch[kc]={isActive=true,maxCharges=2,currentCharges=1,cooldownStartTime=now-2,cooldownDuration=10}
I.OnPlayerCast(cob); I.State().lastCast.bestial_wrath=now-10; now=now+0.2; poor={[kc]=true,[cob]=true}; local h1,hs=at2(1.0),nil; now=now+0.5; poor={[cob]=true}; local h2=at2(0.5)
print('all short:',h1,'then',h2)
assert(g1=='kill_command' and g2=='kill_command','not held from before the cast'); assert(h1=='kill_command' and h2=='kill_command','the one Blizzard wants, steady')
IsPlayerSpell=TALL
-- log: Kill Command is on the icon waiting for focus; then both it and Cobra Shot become affordable
IsPlayerSpell=function(id) return TALL(id) and id~=1264359 and id~=115939 and id~=424558 end
now=now+100; I.OnPlayerCast(cob); I.State().lastCast.bestial_wrath=now-10; I.State().buffStart.natures_ally=now; poor={[kc]=true,[cob]=true}; HotsBBRotationIcon.shown=true
now=now+0.05; at2(1.18); I.Refresh(); now=now+0.2; at2(1.0); I.Refresh(); local j1=at2(1.0); now=now+0.77; poor={}; local j2=at2(0.23); print('waiting on the icon:',j1,'then',j2); assert(j1=='kill_command' and j2=='kill_command','stays')
IsPlayerSpell=TALL
-- a loading screen keeps the report
I.OnPlayerCast(kc); HotsBBRotationIcon.shown=true; I.Refresh(); ev2(nil,'PLAYER_ENTERING_WORLD'); S('why')
assert(box.text:find('ago  kill_command; icon',1,true),'presses kept'); assert(box.text:find('(loading screen or talent change)',1,true),'marked'); assert(pcall(I.Evaluate))
-- dungeon pack: two mobs drift out of the pet's 5 yard reach for a few seconds
C_AssistedCombat=nil; db.enemies='auto'; flags={}; react=2; inst=true; units=3; combat=true; now=now+100
local reach={target=true,nameplate1=true,nameplate2=true,nameplate3=true}
Enum={SpellBookSpellBank={Pet=1}}; C_SpellBook={HasPetSpells=function() return 1,'PET' end,GetSpellBookItemInfo=function() return {spellID=16827,isPassive=false} end,IsSpellBookItemInRange=function(i,b,u) return reach[u]==true end}
local GI=C_Spell.GetSpellInfo; C_Spell.GetSpellInfo=function(id) if id==16827 then return {castTime=0,maxRange=5} end return GI(id) end
ev2(nil,'UNIT_PET','player'); local function cnt() S('why'); return tonumber(box.text:match('automatic count: (%d+)')) end
assert(cnt()==3,'pack of 3 '..tostring(cnt())); reach={target=true,nameplate1=true}; now=now+5; local n5=cnt(); now=now+5; local n10=cnt(); print('count 5s after two drift away:',n5,' after 10s:',n10)
assert(n5==3,'still a pack'); assert(n10==1,'forgotten in the end'); C_Spell.GetSpellInfo=GI; C_SpellBook=nil; inst=false
-- Howl of the Pack Leader: a beast is ready while Kill Command glows, and the glow is read.
do local o=C_SpellActivationOverlay.IsSpellOverlayed
  C_SpellActivationOverlay.IsSpellOverlayed=function(id) return id==kc end
  ev2(nil,"SPELL_ACTIVATION_OVERLAY_GLOW_SHOW",kc); S("why")
  assert(box.text:find("howl_ready:[^\\n]*stacks 1 to 1"),"Kill Command glowing: a beast is ready :: "..tostring(box.text:match("howl_ready:[^\\n]*")))
  C_SpellActivationOverlay.IsSpellOverlayed=o; ev2(nil,"SPELL_ACTIVATION_OVERLAY_GLOW_HIDE",kc); S("why")
  assert(box.text:find("howl_ready:[^\\n]*stacks 0 to 0"),"glow gone: no beast ready :: "..tostring(box.text:match("howl_ready:[^\\n]*")))
  print("Howl of the Pack Leader read from the Kill Command glow")
end
-- Forecast: Barbed Shot and Kill Command charges are spent and not offered once gone
do local function tk(id) for k,x in pairs(ids) do for _,i in ipairs(x) do if i==id then return k end end end end
  local function ahead(id) local f=I.Forecast(id) or {}; return tostring(f[1] and tk(f[1]))..", "..tostring(f[2] and tk(f[2])) end
  db.enemies=1; now=now+100; combat=false; I.LoadSpec(); combat=true; C_AssistedCombat=nil; poor={}
  st[bw]={isActive=true,isOnGCD=false}; cdl[bw]=60
  for _,c in ipairs({{2,2},{1,2},{0,1},{2,0}}) do
    ch[kc]={isActive=c[1]<2,maxCharges=2,currentCharges=c[1],cooldownStartTime=now-1,cooldownDuration=7.5}
    ch[bs]={isActive=c[2]<2,maxCharges=2,currentCharges=c[2],cooldownStartTime=now-1,cooldownDuration=10}
    st[kc]={isActive=c[1]==0,isOnGCD=false}; st[bs]={isActive=c[2]==0,isOnGCD=false}; cd()
    local id=I.Evaluate(); local got=ahead(id); print("forecast with Kill Command "..c[1].." Barbed Shot "..c[2]..": "..tostring(tk(id)).." -> "..got)
    -- Charges run out: never more Barbed Shots in the three presses than there are charges.
    local seq=tostring(tk(id))..", "..got; local _,bsN=seq:gsub("barbed_shot",""); local _,kcN=seq:gsub("kill_command","")
    assert(bsN<=c[2] and kcN<=c[1],"more presses than charges: "..seq)
  end
end
print('ALL PASS 22')`,'test');
