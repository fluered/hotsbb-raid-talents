// HotsBB Rotation (every spec's rules in one addon) and a Death Knight copy loaded at once, as in
// the game: /hbr must reach only the addon with rules for the spec being played, and changing
// spec must switch the rules.   node shared-command.js
const fs = require('fs');
const path = require('path');
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');
const ROOT = path.join(__dirname, '..', '..', '..');
const read = f => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
const L = lauxlib.luaL_newstate();
lualib.luaL_openlibs(L);
function run(src, name, arg) {
  if (lauxlib.luaL_loadbuffer(L, to_luastring(src), null, to_luastring(name))) throw new Error(to_jsstring(lua.lua_tostring(L, -1)));
  lua.lua_pushstring(L, to_luastring(arg || ''));
  if (lua.lua_pcall(L, 1, 0, 0)) throw new Error(to_jsstring(lua.lua_tostring(L, -1)));
}
const DIR = 'HotsBBRotation';
const rules = read(path.join(ROOT, 'addon', DIR, DIR + '.toc')).split('\n').filter(l => /^Rules-.*\.lua$/.test(l));
// playing Arms (spec 71) to begin with
run(read(path.join(__dirname, 'wow-stub.lua')).split('@PFX@').join(DIR).split('@SPECID@').join('71') + '\nHotsBBBloodDB={}\nSPEC_NOW=71\n' + read(path.join(__dirname, 'settings-stub.lua')), 'stub');
for (const f of [...rules, 'Engine.lua', 'Core.lua']) run(read(path.join(ROOT, 'addon', DIR, f)), '@' + f, DIR);
for (const f of ['Rules', 'Engine', 'Core']) run(read(path.join(ROOT, 'addon', 'HotsBBRotationBloodDK', f + '.lua')), '@Blood/' + f, 'HotsBBRotationBloodDK');
run(`
C_SpecializationInfo.GetSpecializationInfo = function() return SPEC_NOW end
local function fire(event, ...)
  for _, f in ipairs(made) do if f.scripts.OnEvent then combat = false; f.scripts.OnEvent(nil, event, ...); combat = true end end
end
for _, dir in ipairs({ '${DIR}', 'HotsBBRotationBloodDK' }) do fire('ADDON_LOADED', dir) end
fire('PLAYER_ENTERING_WORLD')
assert(#HotsBBRotationShared.addons == 2, 'two addons registered, got ' .. #HotsBBRotationShared.addons)
SlashCmdList.HOTSBB('why')
assert(HotsBBRotationWhyFrame and HotsBBRotationWhyFrame.box.text:find('addon version: Arms Warrior', 1, true), 'Arms answers /hbr why')
assert(not HotsBBBloodWhyFrame, 'the Death Knight addon stays quiet')
assert(SLASH_HOTSBB1 == '/hbr', 'the shared command')
-- Changing spec: the same addon answers for Fury, with Fury's names and power.
SPEC_NOW = 72; fire('PLAYER_SPECIALIZATION_CHANGED', 'player')
SlashCmdList.HOTSBB('why')
local w = HotsBBRotationWhyFrame.box.text
assert(w:find('addon version: Fury Warrior', 1, true) and w:find('Fury Warrior reads', 1, true) and w:find('rage:', 1, true), 'after the spec change Fury answers: ' .. w:sub(1, 300))
-- A spec with no rules: the addon says which specs it covers.
SPEC_NOW = 105; fire('PLAYER_SPECIALIZATION_CHANGED', 'player')
SlashCmdList.HOTSBBROTATION('why')
w = HotsBBRotationWhyFrame.box.text
assert(w:find('No rules for this spec. The addon covers: ', 1, true) and w:find('Arms Warrior', 1, true) and w:find('Beast Mastery Hunter', 1, true), 'no rules: it lists the specs: ' .. w:sub(1, 300))
SPEC_NOW = 71; fire('PLAYER_SPECIALIZATION_CHANGED', 'player')
-- The settings panel: one page, every setting on it, and changing one changes the addon.
assert(Settings.registered and Settings.registered.name == 'HotsBB Rotation', 'settings page registered')
local S = Settings.settings
for _, key in ipairs({ 'enabled', 'locked', 'showNext', 'showKeybind', 'showGCD', 'showBlizzard' }) do
  assert(S['HotsBBRotation_' .. key] and S['HotsBBRotation_' .. key].control == 'checkbox', 'checkbox for ' .. key)
end
assert(S.HotsBBRotation_scale.control == 'slider' and S.HotsBBRotation_scale.options.min == 0.5, 'icon size slider')
local db = HotsBBRotationDB
S.HotsBBRotation_scale:SetValue(1.5); assert(db.scale == 1.5, 'the slider sets the icon size')
S.HotsBBRotation_showKeybind:SetValue(false); assert(db.showKeybind == false, 'the checkbox sets keybind text off')
SlashCmdList.HOTSBB('keybind'); assert(S.HotsBBRotation_showKeybind:GetValue() == true, 'the slash command and the panel share the setting')
local T = S.HotsBBRotation_enemies
assert(T.control == 'dropdown' and T:GetValue() == 0, 'target count: automatic shows as 0')
local labels = {}; for _, o in ipairs(T.options()) do labels[o.value] = o.label end
assert(labels[0] == 'Automatic' and labels[1] == '1 (single target)' and labels[8] == '8', 'the target count choices')
T:SetValue(3); assert(db.enemies == 3, 'a fixed count'); T:SetValue(0); assert(db.enemies == 'auto', 'back to automatic')
local reset; for _, init in ipairs(Settings.layout.inits) do if init.text == 'Reset position' then reset = init end end
db.point = { 'TOP', 'TOP', 10, 10 }; reset.click(); assert(db.point[1] == 'CENTER' and db.point[4] == -140, 'reset position')
combat = false; SlashCmdList.HOTSBB('options'); combat = true
assert(Settings.opened == 7, '/hbr options opens the page')
SlashCmdList.HOTSBB('why'); assert(HotsBBRotationWhyFrame.box.text:find('settings panel: in Options, AddOns tab', 1, true), 'the report says where the settings are')
S.HotsBBRotation_scale:SetValue(1)
-- /hbr power works whatever the spec, and tells readable from hidden
local P = HotsBBRotationShared.power; assert(P, 'power check registered')
issecretvalue = function(v) return v == 'SECRET' end
UnitPower = function(u, t) if t == 3 then return 'SECRET' elseif t == 4 then return 5 end return 0 end
UnitPowerMax = function(u, t) if t == 3 then return 100 elseif t == 4 then return 7 end return 0 end
SlashCmdList.HOTSBB('power')
local text = table.concat(P.report(), ' | ')
assert(text:find('Energy: HIDDEN in combat', 1, true), 'energy hidden: ' .. text)
assert(text:find('Combo Points: READABLE in combat (saw 5 to 5)', 1, true), 'combo points readable: ' .. text)
assert(not text:find('Rage', 1, true), 'resources the class lacks are left out')
print('ALL PASS 7')
`, 'test');
