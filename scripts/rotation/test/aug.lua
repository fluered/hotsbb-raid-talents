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
