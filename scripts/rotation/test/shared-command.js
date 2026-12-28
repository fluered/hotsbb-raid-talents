// Several rotation addons loaded at once, as in the game: /hbr must reach only the one
// that has rules for the spec being played.   node shared-command.js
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
const arms = require('../specs/arms').addon, fury = require('../specs/fury').addon;
// playing Arms (spec 71), with the Arms, Fury and Blood DK addons all loaded
run(read(path.join(__dirname, 'wow-stub.lua')).split('@PFX@').join(arms.prefix).split('@SPECID@').join('71') + '\nHotsBBFuryWarDB={}; HotsBBBloodDB={}\n', 'stub');
const dirs = [arms.dir, fury.dir, 'HotsBBRotationBloodDK'];
for (const dir of dirs) for (const f of ['Rules', 'Engine', 'Core']) run(read(path.join(ROOT, 'addon', dir, f + '.lua')), '@' + dir + '/' + f, dir);
run(`
for _, f in ipairs(made) do if f.scripts.OnEvent then
  for _, dir in ipairs({ ${dirs.map(d => `'${d}'`).join(', ')} }) do f.scripts.OnEvent(nil, 'ADDON_LOADED', dir) end
  combat = false; f.scripts.OnEvent(nil, 'PLAYER_ENTERING_WORLD'); combat = true
end end
assert(#HotsBBRotationShared.addons == 3, 'three addons registered, got ' .. #HotsBBRotationShared.addons)
SlashCmdList.HOTSBB('why')
assert(${arms.prefix}WhyFrame and ${arms.prefix}WhyFrame.box.text:find('addon version: Arms Warrior', 1, true), 'Arms answers /hbr why')
assert(not ${fury.prefix}WhyFrame and not HotsBBBloodWhyFrame, 'the other addons stay quiet')
assert(SLASH_HOTSBB1 == '/hbr' and SLASH_HOTSBBARMSWAR1 == '/hba', 'shared and own commands')
-- /hbr power works whatever the spec, and tells readable from hidden
local P = HotsBBRotationShared.power; assert(P, 'power check registered')
local real = UnitPower
issecretvalue = function(v) return v == 'SECRET' end
UnitPower = function(u, t) if t == 3 then return 'SECRET' elseif t == 4 then return 5 end return 0 end
UnitPowerMax = function(u, t) if t == 3 then return 100 elseif t == 4 then return 7 end return 0 end
SlashCmdList.HOTSBB('power')
local text = table.concat(P.report(), ' | ')
assert(text:find('Energy: HIDDEN in combat', 1, true), 'energy hidden: ' .. text)
assert(text:find('Combo Points: READABLE in combat (saw 5 to 5)', 1, true), 'combo points readable: ' .. text)
assert(not text:find('Rage', 1, true), 'resources the class lacks are left out')
print('ALL PASS 5')
`, 'test');
