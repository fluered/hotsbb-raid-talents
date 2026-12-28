THANE=VARIANT=='thane'
ID={shield_slam=23922,thunder_clap=6343,thunder_blast=435222,revenge=6572,execute=163201,devastate=20243,demoralizing_shout=1160,avatar=107574,ravager=228920,shield_charge=385952,champions_spear=376079,champions_leap=1271985,demolish=436358,wrecking_throw=384110,shattering_throw=64382}
known={[6343]=true,[6572]=true,[1160]=true,[107574]=true,[228920]=true,[385952]=true,[202743]=true,[1269311]=true,[THANE and 434969 or 436358]=true,[435607]=THANE,[429634]=not THANE}
reload()
known[163201]=true; usable[ID.execute]=false; usable[ID.wrecking_throw]=false; usable[ID.shattering_throw]=false
local t=why(); assert(t:find('Prot Warrior reads',1,true) and t:find('rage:',1,true) and not t:find('runes'),'report: '..t:sub(1,600))
expect('avatar','sim','pull: Avatar'); cast('avatar',true)
expect('ravager','sim','Ravager'); cast('ravager',true)
expect('demoralizing_shout','sim','Demoralizing Shout with Booming Voice'); cast('demoralizing_shout',true)
expect('shield_charge','sim','Shield Charge'); cast('shield_charge',true)
if THANE then
  expect('shield_slam','sim','Thane, no Thunder Blast charge: Shield Slam'); cast('shield_slam',true)
  expect('thunder_clap','sim','Shield Slam away: Thunder Clap'); cast('thunder_clap',true)
  down[ID.thunder_clap]=false; over[ID.thunder_clap]=ID.thunder_blast
  expect('thunder_blast','sim','button turned into Thunder Blast: Thunder Blast'); cast('thunder_blast'); over[ID.thunder_clap]=nil; down[ID.thunder_clap]=true
  glow[ID.revenge]=true; expect('revenge','sim','free Revenge lit'); glow[ID.revenge]=nil
  expect('revenge','sim','nothing else up, Revenge affordable: Revenge')
  usable[ID.revenge]='short'; expect('devastate','sim','no rage for Revenge: Devastate'); usable[ID.revenge]=nil
  units=4; melee={nameplate1=true,nameplate2=true,nameplate3=true}; down[ID.thunder_clap]=false; down[ID.shield_slam]=false
  expect('shield_slam','sim','3 targets, Phalanx up from the last Thunder Clap: Shield Slam'); cast('shield_slam',true)
  expect('thunder_clap','sim','3 targets: Thunder Clap')
else
  expect('shield_slam','sim','Colossus: Shield Slam'); cast('shield_slam',true)
  expect('thunder_clap','sim','no Phalanx: Thunder Clap'); cast('thunder_clap',true)
  usable[ID.execute]=nil; glow[ID.execute]=true
  expect('execute','sim','Sudden Death lit: Execute'); glow[ID.execute]=nil; usable[ID.execute]=false
  glow[ID.revenge]=true; expect('revenge','sim','free Revenge lit'); glow[ID.revenge]=nil
  expect('revenge','sim','Revenge'); usable[ID.revenge]='short'
  expect('devastate','sim','no rage for Revenge: Devastate'); usable[ID.revenge]=nil
  down[ID.shield_slam]=false; cast('shield_slam',true); down[ID.shield_slam]=false; cast('shield_slam',true); down[ID.shield_slam]=false; cast('shield_slam',true); down[ID.shield_slam]=false; cast('shield_slam',true)
  show('after 5 Shield Slams (5 to 10 Colossal Might)')
  cast('shield_slam',true)
  expect('demolish','sim','at least 5 Colossal Might for certain: Demolish'); cast('demolish',true)
  down[ID.shield_slam]=false; expect('shield_slam','sim','Shield Slam again')
end
down[ID.champions_spear]=false; known[376079]=true; reload()
expect('champions_spear','sim',"Champion's Spear talented and ready"); cast('champions_spear',true)
expect('champions_leap','sim',"Champion's Leap while the spear is out"); now=now+6
local id=I.Evaluate(); assert(I.TokenFor(id)~='champions_leap','no leap once the spear is gone'); n=n+1
print(why():match('Prot Warrior reads.-\n\n'))
-- Thunder Clap's cooldown, timed from my press: shown again once it will be back by the next press.
if THANE then
  now=now+60; reload(); units=5; melee={nameplate1=true,nameplate2=true,nameplate3=true,nameplate4=true}
  usable[ID.execute]=false; usable[281000]=false
  for _,k in ipairs({'demoralizing_shout','shield_charge','ravager','champions_spear','demolish','champions_leap'}) do if ID[k] then down[ID[k]]=true end end
  over={}; glow={}; down[ID.thunder_clap]=false; down[ID.shield_slam]=true; down[ID.avatar]=true
  local t0=now; cast('thunder_clap',true)
  now=t0+3.0
  local tok=why():match('showing: (%S+)')
  assert(not why():find('chosen  thunder_clap',1,true),'3s into a 6s Thunder Clap cooldown it must not be shown yet')
  print('ok  3s after Thunder Clap, no Avatar: not shown yet')
  now=t0+6.0; expect('thunder_clap','sim','6s after Thunder Clap: back by the next press')
  down[ID.avatar]=false; cast('avatar',true); down[ID.thunder_clap]=false
  t0=now; cast('thunder_clap',true); now=t0+3.0
  expect('thunder_clap','sim','during Avatar, 3s after Thunder Clap: already back')
end

-- Forecast: Shield Slam and Thunder Clap do not come straight back off their cooldowns.
do
  local function ahead(id) local f=I.Forecast(id) or {}; return tostring(f[1] and I.TokenFor(f[1]))..', '..tostring(f[2] and I.TokenFor(f[2])) end
  local baseWas = GetSpellBaseCooldown
  GetSpellBaseCooldown = function(id) if id == ID.shield_slam then return 9000 end if id == ID.thunder_clap then return 6000 end return 0 end
  reload(); over={}; for k in pairs(down) do down[k]=nil end
  for _, t in ipairs({'avatar','ravager','champions_spear','shield_charge','demoralizing_shout','demolish'}) do down[ID[t]]=true end
  for _, pack in ipairs({ 1, 4 }) do
    units = pack; melee = pack > 1 and {nameplate1=true,nameplate2=true,nameplate3=true} or {}
    for _, first in ipairs({ 'shield_slam', 'thunder_clap', 'revenge' }) do
      local got = ahead(ID[first])
      for _, cd in ipairs({ 'shield_slam', 'thunder_clap' }) do
        local seq = first .. ', ' .. got
        local _, count = seq:gsub(cd, '')
        assert(count <= 1, cd .. ' twice in three presses on ' .. pack .. ' target(s): ' .. seq)
      end
      n = n + 1; print('    ok: forecast on ' .. pack .. ' after ' .. first .. ': ' .. got)
    end
  end
  units=1; melee={}; GetSpellBaseCooldown = baseWas; reload()
end
