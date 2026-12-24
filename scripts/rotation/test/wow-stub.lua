-- A stand-in for the parts of the WoW client the addon talks to, for tests run outside the game.
-- A test changes these globals (usable, down, glow, over, units, now ...) to set up a situation.
combat=true; made={}; unpack=table.unpack; tinsert=table.insert; UISpecialFrames={}
function wipe(t) for k in pairs(t) do t[k]=nil end return t end
local mt; mt={__index=function(t,k) if k:match('^%u') then return function(self,...) return nil end end end}
function CreateFrame(_,name) local f=setmetatable({scripts={},shown=true},mt)
  f.SetScript=function(s,e,h) s.scripts[e]=h end; f.SetText=function(s,x) s.text=x end
  f.IsShown=function(s) return s.shown end; f.GetFrameLevel=function() return 1 end
  f.CreateTexture=function() return CreateFrame() end; f.CreateFontString=f.CreateTexture
  made[#made+1]=f; if name then _G[name]=f end; return f end
UIParent=CreateFrame(); SlashCmdList={}
now=1000; GetTime=function() return now end; InCombatLockdown=function() return combat end
units=1; melee={}
UnitAffectingCombat=function(u) return true end
UnitReaction=function(u) return 2 end; UnitName=function(u) return 'Mob' end
IsInInstance=function() return true end; UnitCanAttack=function() return true end
UnitIsDead=function() return false end; IsShiftKeyDown=function() return false end
boss=false; UnitExists=function(u) if u=='pet' then return false end if u=='boss1' then return boss end local n=tonumber(u:match('%d+')); return not n or n<=units end
UnitSpellHaste=function() return 0 end
-- known[spellID]=true is how a test says which talents and spells the character has
known={}
IsPlayerSpell=function(id) return known[id]==true end
usable={}; down={}; glow={}; glowApi=true; rp=nil; runes=nil; charges={}
over={}; overApi=true
C_Spell={GetOverrideSpell=function(id) if not overApi then return nil end return over[id] or id end,GetSpellCastCount=function() return nil end,GetSpellName=function(i) return 'Spell'..i end,
 IsSpellUsable=function(id) local u=usable[id]; if u==nil then return true,false end if u=='short' then return false,true end return u,false end,
 GetSpellCooldown=function(id) return {isActive=down[id]==true,isOnGCD=false} end,GetSpellPowerCost=function() return {} end,
 GetSpellCharges=function(id) return charges[id] end,
 GetSpellInfo=function() return {castTime=0} end,GetSpellTexture=function() return 1 end,
 IsSpellInRange=function(id,u) if melee=='nil' then return nil end if overApi and over[id] and over[id]~=id then return nil end if u=='target' then return true end return melee[u]==true end}
C_SpellActivationOverlay={IsSpellOverlayed=function(id) if not glowApi then return nil end return glow[id]==true end}
UnitPower=function() return rp end; UnitPowerMax=function() return 120 end
GetRuneCooldown=function(i) if not runes then return nil end return 0,10,i<=runes end
blizz=nil; C_AssistedCombat={GetNextCastSpell=function() return blizz end}
C_Traits={}; @PFX@DB={}; C_SpecializationInfo={GetSpecialization=function() return 2 end,GetSpecializationInfo=function() return @SPECID@ end}
