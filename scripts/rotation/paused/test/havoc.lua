FS=VARIANT=='felscarred'
ID={chaos_strike=162794,annihilation=201427,blade_dance=188499,death_sweep=210152,eye_beam=198013,abyssal_gaze=452497,metamorphosis=191427,essence_break=258860,the_hunt=370965,vengeful_retreat=198793,felblade=232893,immolation_aura=258920,throw_glaive=185123,reavers_glaive=442294,fel_rush=195072}
known={[162794]=true,[188499]=true,[198013]=true,[191427]=true,[258860]=true,[370965]=true,[198793]=true,[232893]=true,[258920]=true,[185123]=true,[388108]=true,[213410]=true,[388112]=true,[452402]=FS,[452415]=FS,[1270898]=FS,[1270901]=FS,[442290]=not FS}
basecd={[198013]=30000,[191427]=120000,[188499]=15000,[210152]=9000,[258860]=40000,[370965]=90000,[198793]=25000,[232893]=12000,[258920]=30000,[452497]=30000}
GetSpellBaseCooldown=function(id) return basecd[id] or 0 end
reload()
usable[452487]=false; usable[1283344]=false
local t=why(); assert(t:find('Havoc DH reads',1,true) and t:find('fury:',1,true),'report')
-- pull: Metamorphosis is held while Blade Dance is up (Chaotic Transformation)
if FS then
  expect('eye_beam','sim','pull, Fel-Scarred: Eye Beam before The Hunt'); cast('eye_beam',true)
  over[ID.chaos_strike]=ID.annihilation; over[ID.blade_dance]=ID.death_sweep
  expect('the_hunt','sim','Eye Beam down, Metamorphosis ready: The Hunt'); cast('the_hunt',true)
  expect('essence_break','sim','Demonsurge ready: Essence Break first'); cast('essence_break',true)
  expect('death_sweep','sim','Death Sweep in Essence Break'); cast('death_sweep',true); down[ID.blade_dance]=true
  expect('vengeful_retreat','sim','Metamorphosis ready, Eye Beam and Blade Dance down: Vengeful Retreat'); cast('vengeful_retreat',true)
  expect('felblade','sim','Felblade back in after Vengeful Retreat'); cast('felblade',true)
  expect('annihilation','sim','Annihilation in Essence Break'); cast('annihilation')
  now=now+5
  expect('metamorphosis','sim','both Demonsurges spent, Blade Dance and Eye Beam down: Metamorphosis'); cast('metamorphosis',true)
  down[ID.eye_beam]=false; down[ID.death_sweep]=false; down[ID.blade_dance]=false; over[ID.eye_beam]=ID.abyssal_gaze
  expect('death_sweep','sim','Demonsurge on Death Sweep'); cast('death_sweep',true)
  expect('annihilation','sim','Demonsurge on Annihilation'); cast('annihilation')
  expect('abyssal_gaze','sim','then Abyssal Gaze (Eye Beam button)'); cast('abyssal_gaze',true)
  over={}; now=now+20; down[ID.eye_beam]=true; down[ID.blade_dance]=true; down[ID.felblade]=false
  expect('chaos_strike','sim','out of Metamorphosis: Chaos Strike')
  usable[ID.chaos_strike]='short'; down[ID.immolation_aura]=true
  expect('felblade','sim','out of Metamorphosis, low fury: Felblade')
else
  expect('the_hunt','sim','pull, Aldrachi: The Hunt'); cast('the_hunt',true)
  expect('eye_beam','sim','Eye Beam'); cast('eye_beam',true)
  over[ID.chaos_strike]=ID.annihilation; over[ID.blade_dance]=ID.death_sweep
  over[ID.throw_glaive]=ID.reavers_glaive
  expect('reavers_glaive','sim','Throw Glaive turned into Reavers Glaive'); cast('reavers_glaive')
  over[ID.throw_glaive]=nil
  expect('essence_break','sim','Essence Break (Eye Beam on cooldown)'); cast('essence_break',true)
  expect('death_sweep','sim','Death Sweep in Essence Break (uses Glaive Flurry)'); cast('death_sweep',true)
  down[ID.blade_dance]=true
  expect('vengeful_retreat','sim','opener: Metamorphosis ready, Eye Beam and Death Sweep down: Vengeful Retreat'); cast('vengeful_retreat',true)
  expect('metamorphosis','sim','then Metamorphosis, not Felblade'); cast('metamorphosis',true)
  down[ID.eye_beam]=false; down[ID.blade_dance]=false; down[ID.death_sweep]=false
  expect('annihilation','sim','Annihilation with Rending Strike'); cast('annihilation')
  expect('eye_beam','sim','Metamorphosis reset Eye Beam'); cast('eye_beam',true)
  expect('death_sweep','sim','Death Sweep'); cast('death_sweep',true); down[ID.blade_dance]=true
  expect('annihilation','sim','Annihilation'); cast('annihilation')
  over={}; now=now+25; down[ID.felblade]=false
  expect('chaos_strike','sim','out of Metamorphosis: Chaos Strike')
  usable[ID.chaos_strike]='short'
  expect('felblade','sim','no fury: Felblade'); cast('felblade',true)
  expect('immolation_aura','sim','then Immolation Aura'); cast('immolation_aura',true)
end
print(why():match('Havoc DH reads.-\n\n'))
