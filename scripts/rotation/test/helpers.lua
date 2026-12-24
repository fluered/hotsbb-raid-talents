-- Loaded after the addon: starts it up and gives the tests expect(), show(), cast(), why().
local ev; for _,f in ipairs(made) do if f.scripts.OnEvent then ev=f.scripts.OnEvent end end
EV=ev
ev(nil,'ADDON_LOADED','@DIR@'); combat=false; ev(nil,'PLAYER_ENTERING_WORLD'); combat=true
I=@DIR@._internal; S=SlashCmdList.@PFXU@
assert(SlashCmdList.HOTSBBBLOOD==nil and SlashCmdList.HOTSBBFROST==nil and HotsBBBloodRules==nil and HotsBBRotationRules==nil,'must not touch the other addons')
n=0
-- the shared command reaches this addon, and says so when no addon has rules for the spec
SlashCmdList.HOTSBB('why'); assert(@PFX@WhyFrame.box.text:find('addon version',1,true),'/hbr why')
do local a=HotsBBRotationShared.addons; assert(#a==1 and a[1].active()==true,'registered once, active for this spec') end
function why() S('why'); return @PFX@WhyFrame.box.text end
function expect(tok,src,msg)
  local id,source=I.Evaluate(true); local got=id and I.TokenFor(id) or tostring(id)
  if got~=tok or (src and source~=src) then print(why()); error(msg..': wanted '..tok..'/'..tostring(src)..' got '..tostring(got)..'/'..tostring(source)) end
  n=n+1; print(('ok  %-70s %s (%s)'):format(msg,got,source)) end
function show(msg) local id,source=I.Evaluate(true); print(('    %-70s %s (%s)'):format(msg,tostring(id and I.TokenFor(id)),tostring(source))) end
function cast(tok,cd) I.OnPlayerCast(ID[tok]); if cd then down[ID[tok]]=true end; now=now+1.2 end
function reload() combat=false; ev(nil,'PLAYER_TALENT_UPDATE'); combat=true end
