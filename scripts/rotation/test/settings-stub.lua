-- A stand-in for the game's Settings API (Options > AddOns), recording what an addon registers.
-- Changing a setting calls its value-changed callback, as the game does.
Settings = { settings = {}, callbacks = {}, controls = {} }
function Settings.RegisterVerticalLayoutCategory(name)
  local category = { name = name, GetID = function() return 7 end }
  local layout = { inits = {} }
  function layout:AddInitializer(init) table.insert(self.inits, init) end
  Settings.category, Settings.layout = category, layout
  return category, layout
end
local function notify(var) if Settings.callbacks[var] then Settings.callbacks[var]() end end
function Settings.RegisterAddOnSetting(category, var, key, tbl, kind, name, default)
  local st = { var = var, key = key, kind = kind, name = name, default = default }
  function st:GetValue() return tbl[key] end
  function st:SetValue(v) tbl[key] = v; notify(var) end
  Settings.settings[var] = st
  return st
end
function Settings.RegisterProxySetting(category, var, kind, name, default, get, set)
  local st = { var = var, kind = kind, name = name, default = default }
  function st:GetValue() return get() end
  function st:SetValue(v) set(v); notify(var) end
  Settings.settings[var] = st
  return st
end
function Settings.SetOnValueChangedCallback(var, f) Settings.callbacks[var] = f end
function Settings.CreateCheckbox(category, st, tooltip) st.control, st.tooltip = "checkbox", tooltip end
function Settings.CreateSliderOptions(min, max, step) return { min = min, max = max, step = step } end
function Settings.CreateSlider(category, st, options, tooltip) st.control, st.options = "slider", options end
function Settings.CreateControlTextContainer()
  local data = {}
  return { Add = function(self, value, label) data[#data + 1] = { value = value, label = label } end, GetData = function() return data end }
end
function Settings.CreateDropdown(category, st, options, tooltip) st.control, st.options = "dropdown", options end
function Settings.RegisterAddOnCategory(category) Settings.registered = category end
function Settings.OpenToCategory(id) Settings.opened = id end
function CreateSettingsButtonInitializer(name, text, click) return { name = name, text = text, click = click } end
function CreateSettingsListSectionHeaderInitializer(text) return { header = text } end
