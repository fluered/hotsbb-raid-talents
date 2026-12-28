PL=VARIANT=='packleader'
ID={kill_command=259489,raptor_strike=186270,raptor_swipe=1262293,wildfire_bomb=259495,takedown=1250646,boomstick=1261193,moonlight_chakram=1264949}
-- Pack Leader: Howl of the Pack Leader and Stampede!, no Twin Fangs. Sentinel: Twin Fangs and Moonlight Chakram.
known={[259489]=true,[186270]=true,[259495]=true,[1250646]=true,[1261193]=true,[471876]=PL,[472741]=PL,[1272139]=not PL,[1264902]=not PL}
reload()
local t=why(); assert(t:find('Survival Hunter reads',1,true) and t:find('tip_of_the_spear',1,true),'report')
local function tip(lo,hi,msg) local c=I.State().counters.tip_of_the_spear or {lo=0,hi=0}; assert(c.lo==lo and c.hi==hi,msg..': Tip of the Spear '..c.lo..'-'..c.hi) end
local function ahead(id) local f=I.Forecast(id) or {}; return tostring(f[1] and I.TokenFor(f[1]))..', '..tostring(f[2] and I.TokenFor(f[2])) end
if PL then
  charges[ID.kill_command]={currentCharges=2,maxCharges=2,cooldownStartTime=0,cooldownDuration=5}
  local got=ahead(ID.kill_command); assert(got=='kill_command, takedown','forecast at the pull: got '..got); n=n+1
  expect('kill_command','sim','pull: Kill Command for Tip of the Spear before Takedown'); cast('kill_command'); tip(1,1,'one Kill Command')
  expect('kill_command','sim','second Kill Command, to 2 stacks'); got=ahead(ID.kill_command); assert(got=='takedown, kill_command','forecast after one Kill Command: got '..got); n=n+1; tip(1,1,'the forecast leaves the count alone'); cast('kill_command'); tip(2,2,'two Kill Commands')
  got=ahead(ID.takedown); assert(got=='kill_command, wildfire_bomb','forecast after Takedown: got '..got); n=n+1; charges[ID.kill_command]=nil
  expect('takedown','sim','Takedown with Tip of the Spear up'); cast('takedown',true); tip(1,1,'Takedown used one')
  expect('kill_command','sim','Stampede! readied a beast: Kill Command'); cast('kill_command'); tip(2,2,'and back to 2')
  expect('wildfire_bomb','sim','Wildfire Bomb with Tip of the Spear'); cast('wildfire_bomb',true); tip(1,1,'bomb used one')
  expect('boomstick','sim','Boomstick with Tip of the Spear'); cast('boomstick',true); tip(0,0,'Boomstick used one')
  expect('raptor_strike','sim','no Tip, no Raptor Swipe: Raptor Strike'); cast('raptor_strike')
  over[ID.raptor_strike]=ID.raptor_swipe
  expect('kill_command','sim','Raptor Swipe waiting, no Tip: Kill Command first'); cast('kill_command')
  expect('raptor_strike','sim','Raptor Swipe with Tip of the Spear'); I.OnPlayerCast(ID.raptor_swipe); now=now+1.2; over[ID.raptor_strike]=nil
  tip(0,0,'Raptor Swipe is a Raptor Strike press and used the Tip')
  cast('kill_command'); now=now+11; tip(1,1,'count is only dropped at the next cast')
  cast('raptor_strike'); tip(0,0,'Tip of the Spear ran out after 10s')
  usable[ID.raptor_strike]='short'
  expect('kill_command','sim','not enough focus for Raptor Strike: Kill Command')
  usable[ID.raptor_strike]=nil
  units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}; down[ID.wildfire_bomb]=false
  local w=why(); assert(w:find('wildfire_bomb,if=full_recharge_time<gcd',1,true),'3+ targets: the cleave list')
  print('    ok: 3 or more targets use the cleave list')
else
  expect('wildfire_bomb','sim','pull, Twin Fangs: bombs are full'); down[ID.wildfire_bomb]=true
  expect('takedown','sim','Twin Fangs: Takedown at no Tip'); cast('takedown',true); tip(2,2,'Twin Fangs Takedown leaves 2')
  expect('boomstick','sim','Boomstick with Tip of the Spear'); cast('boomstick',true); tip(1,1,'Boomstick used one')
  usable[ID.moonlight_chakram]=nil -- the game calls it usable all the time
  expect('moonlight_chakram','sim','Moonlight Chakram after Takedown'); cast('moonlight_chakram'); tip(0,0,'Chakram used one')
  expect('kill_command','sim','no Tip, Takedown on cooldown: Kill Command'); cast('kill_command'); tip(1,1,'Kill Command gave one')
  expect('raptor_strike','sim','Raptor Strike')
end
if not PL then
  cast('raptor_strike'); cast('kill_command')
  expect('raptor_strike','sim','Moonlight Chakram already thrown: never shown again until the next Takedown')
  now=now+100; down[ID.takedown]=false; cast('takedown',true); now=now+16
  local id=I.Evaluate(true); assert(I.TokenFor(id)~='moonlight_chakram','Moonlight Chakram offer ran out after 15s')
  n=n+1; print('    ok: an unused Moonlight Chakram is dropped after 15s')
end
