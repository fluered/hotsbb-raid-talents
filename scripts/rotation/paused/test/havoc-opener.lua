ID={chaos_strike=162794,annihilation=201427,blade_dance=188499,death_sweep=210152,eye_beam=198013,abyssal_gaze=452497,metamorphosis=191427,essence_break=258860,the_hunt=370965,vengeful_retreat=198793,felblade=232893,immolation_aura=258920,throw_glaive=185123,reavers_glaive=442294,fel_rush=195072}
known={[162794]=true,[188499]=true,[198013]=true,[191427]=true,[258860]=true,[370965]=true,[198793]=true,[232893]=true,[258920]=true,[185123]=true,[388108]=true,[213410]=true,[388112]=true,[442290]=true,[206476]=true}
basecd={[198013]=30000,[191427]=120000,[188499]=15000,[210152]=9000,[258860]=40000,[370965]=90000,[198793]=25000,[232893]=12000,[258920]=30000}
GetSpellBaseCooldown=function(id) return basecd[id] or 0 end
reload()
usable[452487]=false; usable[1283344]=false
expect('the_hunt','sim','pull: The Hunt'); cast('the_hunt',true)
expect('eye_beam','sim','Exergy talented, Metamorphosis ready: Eye Beam, no Vengeful Retreat on cooldown'); cast('eye_beam',true)
-- Felblade stays on the icon through the leap, when the game calls it unusable for a moment.
down[ID.vengeful_retreat]=false; down[ID.metamorphosis]=true; now=now+31; down[ID.eye_beam]=false; down[ID.felblade]=false
expect('vengeful_retreat','sim','Eye Beam ready, Metamorphosis on cooldown: Vengeful Retreat'); cast('vengeful_retreat',true)
usable[ID.felblade]=false
expect('felblade','sim','mid-leap, Felblade reads unusable: still Felblade, not Eye Beam')
usable[ID.felblade]=nil; cast('felblade',true)
expect('eye_beam','sim','back in melee: Eye Beam'); cast('eye_beam',true)
-- Blade Dance's cooldown is Death Sweep's while the button is Death Sweep.
over[ID.chaos_strike]=ID.annihilation; over[ID.blade_dance]=ID.death_sweep
down[ID.blade_dance]=false; down[ID.death_sweep]=true; down[ID.metamorphosis]=false; down[ID.vengeful_retreat]=false; now=now+6
expect('vengeful_retreat','sim','Metamorphosis ready, Eye Beam and Death Sweep on cooldown: Vengeful Retreat')
