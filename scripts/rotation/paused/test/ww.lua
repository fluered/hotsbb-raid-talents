SP=VARIANT=='shadopan'
ID={tiger_palm=100780,blackout_kick=100784,rising_sun_kick=107428,rushing_wind_kick=467307,fists_of_fury=113656,spinning_crane_kick=101546,whirling_dragon_punch=152175,strike_of_the_windlord=392983,touch_of_death=322109,slicing_winds=1217413,zenith=1249625,zenith_stomp=1272694,invoke_xuen_the_white_tiger=123904,celestial_conduit=443028}
known={[100780]=true,[100784]=true,[107428]=true,[113656]=true,[101546]=true,[152175]=true,[392983]=true,[322109]=true,[1249625]=true,[450615]=SP,[1248989]=not SP,[123904]=not SP,[443294]=not SP}
chi=0
UnitPower=function(u,t) if t==12 then return chi end return rp end
UnitPowerMax=function(u,t) if t==12 then return 5 end return 100 end
charges[ID.zenith]={currentCharges=0,maxCharges=2,cooldownStartTime=now,cooldownDuration=90,chargeModRate=1}
reload()
local t=why(); assert(t:find('chi: 0 of 5',1,true),'chi in the report')
for _,k in ipairs({'zenith','touch_of_death','invoke_xuen_the_white_tiger','celestial_conduit','strike_of_the_windlord','whirling_dragon_punch','fists_of_fury','rising_sun_kick'}) do down[ID[k]]=true end
usable[ID.touch_of_death]=false; usable[ID.whirling_dragon_punch]=false
expect('tiger_palm','sim','no chi, everything on cooldown: Tiger Palm')
cast('tiger_palm'); chi=2
expect('blackout_kick','sim','2 chi after Tiger Palm: Blackout Kick')
down[ID.rising_sun_kick]=false; expect('rising_sun_kick','sim','Rising Sun Kick ready: Rising Sun Kick')
cast('rising_sun_kick'); down[ID.rising_sun_kick]=true; chi=0
expect('tiger_palm','sim','spent: Tiger Palm')
cast('tiger_palm'); chi=2; do local id=I.Evaluate(true); assert(I.TokenFor(id)~='tiger_palm','never the same button twice (Combo Strikes)'); n=n+1 end
down[ID.fists_of_fury]=false; chi=3; expect('fists_of_fury','sim','Fists of Fury ready with 3 chi: Fists of Fury')
glow[ID.blackout_kick]=true; down[ID.fists_of_fury]=true; chi=1; expect('blackout_kick','sim','free Blackout Kick lit: Blackout Kick')
glow[ID.blackout_kick]=false
units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true,nameplate4=true}; chi=4
expect('spinning_crane_kick','sim','four targets with chi: Spinning Crane Kick')
units=1; melee={nameplate1=true}; down[ID.fists_of_fury]=false; chi=3; expect('fists_of_fury','sim','one target, Fists of Fury ready: Fists of Fury')
-- Rushing Wind Kick takes over the Rising Sun Kick button when it lights up
down[ID.fists_of_fury]=true; over[ID.rising_sun_kick]=ID.rushing_wind_kick; glow[ID.rushing_wind_kick]=true; known[1250566]=true; down[ID.rising_sun_kick]=false; chi=2; now=now+2
expect('rushing_wind_kick','sim','Rushing Wind Kick lit: Rushing Wind Kick')
over[ID.rising_sun_kick]=nil; glow[ID.rushing_wind_kick]=false; down[ID.rising_sun_kick]=true
-- hidden chi: nothing certain is claimed from it
UnitPower=function(u,t) if t==12 then return 'SECRET' end return rp end
issecretvalue=function(v) return v=='SECRET' end
local id,source=I.Evaluate(true); assert(id,'still shows something with chi hidden')
print('    ok: hidden chi still gives a suggestion: '..tostring(I.TokenFor(id))..' ('..tostring(source)..')')
-- Conduit: Xuen is called for with Zenith ready, and Celestial Conduit is known by its talent
if not SP then
  UnitPower=function(u,t) if t==12 then return 3 end return rp end
  down[ID.invoke_xuen_the_white_tiger]=false; charges[ID.zenith]={currentCharges=2,maxCharges=2,cooldownStartTime=0,cooldownDuration=90,chargeModRate=1}; down[ID.zenith]=false; reload(); now=now+2
  expect('invoke_xuen_the_white_tiger','sim','Conduit, Zenith ready, 3 chi: Xuen')
end
-- The Zenith button turns into Zenith Stomp: asked for at low chi, and Zenith itself is not shown meanwhile
if not SP then
  known[1272694]=true; reload(); chi=1; UnitPower=function(u,t) if t==12 then return chi end return rp end
  cast('invoke_xuen_the_white_tiger',true); cast('zenith'); over[ID.zenith]=ID.zenith_stomp
  expect('zenith_stomp','sim','in Zenith with 1 chi, button is Zenith Stomp: Zenith Stomp')
  chi=4; local id=I.Evaluate(true); assert(I.TokenFor(id)~='zenith_stomp' and I.TokenFor(id)~='zenith','4 chi mid-Zenith: a spender, not the stomp'); n=n+1
  over[ID.zenith]=nil; chi=1; id=I.Evaluate(true); assert(I.TokenFor(id)~='zenith_stomp','button back to Zenith: no stomp'); n=n+1
end
-- no chi: a chi spender the game calls "short of power" is passed over, Tiger Palm is shown
UnitPower=function(u,t) if t==12 then return chi end return rp end; issecretvalue=nil
chi=0; over[ID.zenith]=nil; now=now+30; I.OnPlayerCast(ID.blackout_kick); now=now+1.2
for _,k in ipairs({'fists_of_fury','rising_sun_kick','blackout_kick','spinning_crane_kick'}) do usable[ID[k]]='short'; down[ID[k]]=false end
units=5; melee={nameplate1=true,nameplate2=true,nameplate3=true,nameplate4=true,nameplate5=true}
do local id,src=I.Evaluate(true); local got=I.TokenFor(id); if got=='fists_of_fury' then print(src); print((why():match('Rules considered:.-\n\n'))) end assert(got=='tiger_palm' or got=='slicing_winds' or got=='whirling_dragon_punch','no chi on a pack: not a chi spender, got '..tostring(got)); n=n+1 end
-- Tiger Palm a little short of energy stays on the icon
usable[ID.tiger_palm]='short'; I.OnPlayerCast(ID.blackout_kick); now=now+1.2
do local id=I.Evaluate(true); print('    short of energy and chi: '..tostring(I.TokenFor(id))) end
usable[ID.tiger_palm]=nil
for _,k in ipairs({'fists_of_fury','rising_sun_kick','blackout_kick','spinning_crane_kick'}) do usable[ID[k]]=nil end
if not SP then
  -- whatever the Zenith button turns into is the stomp, and Unity Within's own cast starts its buff
  over[ID.zenith]=999999; chi=1; local g=why(); assert(g:find('zenith_stomp'),'report')
  known[443589]=true; reload(); I.OnPlayerCast(443591)
  assert(why():find('heart_of_the_jade_serpent_unity_within: [%d.]+s left'),'Unity Within cast starts its Heart of the Jade Serpent'); n=n+1
  over[ID.zenith]=nil
end
if not SP then
  -- Celestial Conduit, then any press: Unity Within turns into Heart of the Jade Serpent at that press
  now=now+20; I.OnPlayerCast(ID.celestial_conduit); now=now+0.8
  assert(not why():find('heart_of_the_jade_serpent_unity_within: [%d.]+s left'),'not before the next press')
  I.OnPlayerCast(ID.tiger_palm); now=now+1
  assert(why():find('heart_of_the_jade_serpent_unity_within: 5.0s left'),'starts at the press after Celestial Conduit, 6s long'); n=n+1
  -- no press: it starts by itself 4s after the cast
  now=now+20; I.OnPlayerCast(ID.celestial_conduit); now=now+5; I.Evaluate(true)
  assert(why():find('heart_of_the_jade_serpent_unity_within: 5.0s left'),'starts by itself after 4s'); n=n+1
end
