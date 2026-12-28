DS=VARIANT=='deathstalker'
ID={backstab=53,gloomblade=200758,shadowstrike=185438,shuriken_storm=197835,eviscerate=196819,black_powder=319175,secret_technique=280719,coup_de_grace=441776,shadow_dance=185313,shadow_blades=121471,vanish=1856,goremaws_bite=426591}
known={[53]=true,[185438]=true,[197835]=true,[196819]=true,[319175]=true,[280719]=true,[185313]=true,[121471]=true,[1856]=true,[457052]=DS,[457058]=DS,[441146]=not DS}
cp=0; stealth=false
UnitPower=function(u,t) if t==4 then return cp end return rp end
UnitPowerMax=function(u,t) if t==4 then return 7 end return 120 end
IsStealthed=function() return stealth end
reload()
local t=why(); assert(t:find('combo points: 0 of 7; stealthed: false',1,true),'combo points in the report')
-- every cooldown used, out of stealth: Shadowstrike cannot be pressed
for _,k in ipairs({'shadow_dance','shadow_blades','vanish','secret_technique'}) do down[ID[k]]=true end
usable[ID.shadowstrike]=false
expect('backstab','sim','no combo points, out of stealth: Backstab')
cp=7
expect('eviscerate','sim','full combo points, no Slice and Dice: Eviscerate'); cast('eviscerate'); cp=0
expect('backstab','sim','spent: build again')
cp=6; show('one short of full (Darkest Night unseen)')
I.OnPlayerCast(ID.secret_technique); now=now+5
cp=7; expect('eviscerate','sim','full, Slice and Dice up, Secret Technique 20s away: Eviscerate')
-- a pack: Shuriken Storm builds
units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true,nameplate4=true}; cp=0
expect('shuriken_storm','sim','four targets: Shuriken Storm')
units=1; melee={nameplate1=true}
-- Shadow Dance: Shadowstrike builds, Secret Technique finishes
usable[ID.shadowstrike]=true; cast('shadow_dance',true); cp=2
expect('shadowstrike','sim','in Shadow Dance: Shadowstrike')
cp=7; down[ID.secret_technique]=false
expect('secret_technique','sim','in Shadow Dance at full combo points: Secret Technique')
-- hidden combo points: nothing certain is claimed
UnitPower=function(u,t) if t==4 then return 'SECRET' end return rp end
issecretvalue=function(v) return v=='SECRET' end
local id,source=I.Evaluate(true); assert(source~='sim' or I.TokenFor(id)~='secret_technique','hidden combo points: no certain finisher')
print('    ok: hidden combo points are not guessed')
