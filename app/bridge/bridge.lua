-- Bridge between the app and the Path of Building engine. Runs after the official HeadlessWrapper.lua.
-- Reads one JSON request per line and answers with one line that starts with "@@".
-- It only calls engine functions: no damage or defence maths is done here.
--
-- Naming rule: code, field names and comments are English. Only the texts the user reads (error messages) are in Portuguese.

local json = require("dkjson")
local configVariables = require("Modules.ConfigOptions")
local main = __mainObject__.main

-- The engine writes numbers in Brazilian style: 216.852,5
main.thousandsSeparator, main.decimalSeparator = ".", ","

local commands = {}          -- command name -> function(request)
local lastXml, lastName = nil, nil
local array = function(t) return setmetatable(t or {}, { __jsontype = "array" }) end

---------------------------------------------------------------------------
-- Engine state helpers
---------------------------------------------------------------------------

-- The engine reports some failures through a popup message instead of an error. Turn that into an error.
local function raiseEnginePrompt()
	local msg = __mainObject__.promptMsg
	__mainObject__.promptMsg = nil
	if msg then error(StripEscapes(msg):match("^Error:%s*(.-)%s*Press Enter") or StripEscapes(msg), 0) end
end

-- Runs one calculation pass. The automatic level can change after the first pass, so a second pass is needed then.
local function recalculate()
	local level = build.characterLevel
	build.buildFlag = true
	runCallback("OnFrame")
	if build.characterLevel ~= level then
		build.buildFlag = true
		runCallback("OnFrame")
	end
	raiseEnginePrompt()
end

local function loadBuild(xml, name)
	if not xml:find("<PathOfBuilding2[%s>]") then
		error("Este arquivo não é uma build de Path of Exile 2 no formato do Path of Building.", 0)
	end
	loadBuildFromXML(xml, name)
	raiseEnginePrompt()
	if not build.targetVersion then error("Esta build é antiga demais. Abra e converta no Path of Building primeiro.", 0) end
	recalculate()
end

---------------------------------------------------------------------------
-- Numbers shown on the screen
---------------------------------------------------------------------------

-- Picks the same lines the engine shows in its side panel (buildMode:AddDisplayStatList).
-- Only the biggest hit differs: the engine merges the three elements when they are equal, here they always stay apart so before and after match.
local function collectNumbers(out, stats, actor, prefix)
	local group = 0
	for _, s in ipairs(stats) do
		if s.label == "Elemental Max Hit" or s.flag and not actor.mainSkill.activeEffect.statSet.skillFlags[s.flag] then
			-- does not apply to this skill
		elseif s.stat == "SkillDPS" then
			for _, k in ipairs(actor.output.SkillDPS or {}) do
				local total = k.dps * (k.count or 1)
				out[#out + 1] = { id = prefix .. "SkillDPS:" .. k.name .. (k.skillPart or ""), skill = k.name, group = "full", decimals = 1,
					n = tonumber(string.format("%.1f", total)), text = StripEscapes(build:FormatStat({ fmt = ".1f" }, total)) }
			end
		elseif s.stat then
			local v = actor.output[s.stat]
			if v and s.childStat then v = v[s.childStat] end
			if type(v) == "number" and not s.hideStat and (s.stat:match("MaximumHitTaken$") or (s.condFunc and s.condFunc(v, actor.output)) or (not s.condFunc and v ~= 0)) then
				local seen = v * ((s.pc or s.mod) and 100 or 1) - (s.mod and 100 or 0)
				local finite = seen == seen and math.abs(seen) ~= math.huge
				out[#out + 1] = {
					id = prefix .. s.stat .. (s.childStat or ""), label = s.label, lowerIsBetter = s.lowerIsBetter,
					group = prefix ~= "" and "minion" or s.stat:match("^Full") and "full" or group == 0 and "damage" or "defence",
					decimals = tonumber(s.fmt:match("%.(%d)f")) or 0, suffix = s.fmt:match("[df](.*)$"):gsub("%%%%", "%%"),
					n = finite and tonumber((string.format("%" .. s.fmt:match("^%+?(.-[df])"), seen))) or nil,
					text = finite and StripEscapes(build:FormatStat(s, v, actor.output[s.overCapStat])) or "sem limite",
				}
			end
		elseif s.label and s.condFunc and s.condFunc(actor.output) then
			out[#out + 1] = { id = prefix .. s.labelStat, label = s.label, group = "defence", text = actor.output[s.labelStat] .. "% (" .. s.val .. ")" }
		elseif not s.label then
			group = group + 1
		end
	end
end

-- Main skill: name, level, supports and the average or DPS line.
local function mainSkill()
	local env = build.calcsTab.mainEnv
	local actor = env.minion or env.player
	local skill = env.player.mainSkill
	local showAverage = actor.mainSkill.activeEffect.statSet.skillFlags.showAverage
	-- effectList holds the supports the engine really applies to this skill; supportList also keeps the ones that do not fit it.
	local supports = array()
	for _, s in ipairs(skill.effectList or {}) do
		local gem = s.srcInstance and s.srcInstance.gemData
		if s ~= skill.activeEffect and not s.grantedEffect.fromItem then supports[#supports + 1] = gem and gem.name or s.grantedEffect.name end
	end
	local v = actor.output[showAverage and "CombinedAvg" or "CombinedDPS"] or 0
	return {
		name = skill.activeEffect.grantedEffect.name, level = skill.activeEffect.level, supports = supports,
		minion = env.minion and env.minion.minionData and env.minion.minionData.name,
		info = skill.infoMessage and StripEscapes(skill.infoMessage), info2 = skill.infoMessage2 and StripEscapes(skill.infoMessage2),
		disabled = skill.activeEffect.statSet.skillFlags.disable and StripEscapes(skill.disableReason or "") or nil,
		average = showAverage, n = tonumber(string.format("%.1f", v)), text = StripEscapes(build:FormatStat({ fmt = ".1f" }, v)), raw = v,
	}
end

-- Enemy settings: resistances, armour, evasion, level, boss type and the conditions that are set.
local function enemy()
	local tab = build.configTab
	local set = tab.configSets[tab.activeConfigSetId]
	local value = function(v) if set.input[v] ~= nil then return set.input[v] end return set.placeholder[v] end
	local r = { conditions = array(), quests = 0, level = build.calcsTab.mainEnv.enemyLevel,
		fire = value("enemyFireResist"), cold = value("enemyColdResist"), lightning = value("enemyLightningResist"), chaos = value("enemyChaosResist"),
		armour = value("enemyArmour"), evasion = value("enemyEvasion") }
	for _, d in ipairs(configVariables) do
		local v = d.var and set.input[d.var]
		if d.var == "enemyIsBoss" then
			for _, o in ipairs(d.list) do if o.val == v then r.type, r.typeId = o.label, o.val end end
		elseif v ~= nil and v ~= tab.defaultState[d.var] and v ~= false and v ~= "" then
			if d.var:match("^quest") then
				r.quests = r.quests + 1
			else
				local text = v
				for _, o in ipairs(d.list or {}) do if o.val == v then text = o.label end end
				r.conditions[#r.conditions + 1] = { var = d.var, label = StripEscapes(d.label or d.var), value = text }
			end
		end
	end
	return r
end

---------------------------------------------------------------------------
-- Items, passives and lines that the engine leaves out of the calculation
---------------------------------------------------------------------------

local itemLineGroups = { "enchantModLines", "runeModLines", "classRequirementModLines", "implicitModLines", "explicitModLines" }

-- Lines of an item. "outside" marks a line the engine does not count.
local function itemLines(item)
	local lines = array()
	for _, group in ipairs(itemLineGroups) do
		for _, m in ipairs(item[group] or {}) do
			local t = item:CheckModLineVariant(m) and itemLib.formatModLine(m, false, true)
			if t then lines[#lines + 1] = { text = StripEscapes(t), outside = m.extra ~= nil or nil, rune = group == "runeModLines" or nil } end
		end
	end
	return lines
end

-- Rune sockets of an item, in order: the rune name ("None" for an empty socket) and the lines that rune gives, the same ones
-- ItemClass:UpdateRunes gathers. nil when the item has no sockets.
local function itemSockets(item)
	if not item.itemSocketCount or item.itemSocketCount < 1 then return nil end
	local baseType, specificType = item:GetSocketedAugmentTypes()
	local r = array()
	for i = 1, item.itemSocketCount do
		local name, lines = item.runes[i] or "None", array()
		local rune = name ~= "None" and data.itemMods.Runes[name] or nil
		for _, kind in ipairs({ baseType, specificType }) do
			local mod = rune and kind and rune[kind]
			for _, line in ipairs(mod or {}) do lines[#lines + 1] = StripEscapes(line) end
			for _, line in ipairs(mod and mod.bonded or {}) do lines[#lines + 1] = "Bonded: " .. StripEscapes(line) end
		end
		r[i] = { name = name, lines = lines, unknown = name ~= "None" and rune == nil or nil }
	end
	return r
end

-- Item slots of the Items tab, with the options that fit each one and the item in it.
local function itemSlots()
	build.itemsTab:UpdateSockets() -- without this, the first build opened shows jewel slots it does not have
	local r = array()
	for _, s in ipairs(build.itemsTab.orderedSlots) do
		if not s.inactive and s:IsShown() then
			local item = build.itemsTab.items[s.selItemId]
			local options = array()
			for _, id in ipairs(s.items) do
				local o = build.itemsTab.items[id]
				if o then options[#options + 1] = { id = id, name = o.name, baseName = o.baseName, title = o.title, rarity = o.rarity } end
			end
			table.sort(options, function(a, b) return a.name < b.name end)
			-- arm and leg slots only matter to someone who already has the piece
			if item or options[1] or not s.slotName:match("^Arm ") and not s.slotName:match("^Leg ") then r[#r + 1] = { slot = s.slotName, label = StripEscapes(s.label or s.slotName), weaponSet = s.weaponSet, jewel = s.nodeId ~= nil or s.slotName:match("Socket") ~= nil, options = options,
				item = item and { id = item.id, name = item.name, baseName = item.baseName, title = item.title, rarity = item.rarity, lines = itemLines(item), sockets = itemSockets(item), text = item:BuildRaw() } or nil } end
		end
	end
	return r
end

-- Gem groups come straight from the engine, including disabled and granted skills.
-- "gameId" is the game's own id for the gem. The artwork catalogue is keyed by it, while the engine's id and name can differ.
local function skillGroups()
	local groups = array()
	for index, group in ipairs(build.skillsTab.socketGroupList) do
		local gems = array()
		for gemIndex, gem in ipairs(group.gemList) do
			local effect = gem.grantedEffect or gem.gemData and gem.gemData.grantedEffect
			gems[#gems + 1] = {
				index = gemIndex, id = gem.gemId, gameId = (build.data.gems[gem.gemId] or {}).gameId, name = gem.nameSpec ~= "" and gem.nameSpec or effect and effect.name or "Gem",
				level = gem.level, quality = gem.quality, enabled = gem.enabled ~= false,
				support = effect and effect.support or false, color = effect and effect.color,
				readOnly = gemIndex == 1 and (group.source ~= nil or group.sourceItem ~= nil or group.sourceNode ~= nil),
				error = gem.errMsg and StripEscapes(gem.errMsg), unsupported = effect and effect.unsupported or false,
				requirements = { level = gem.reqLevel, strength = gem.reqStr, dexterity = gem.reqDex, intelligence = gem.reqInt },
			}
		end
		groups[#groups + 1] = { index = index, label = group.label, source = group.source, slot = group.slot,
			enabled = group.enabled ~= false, main = index == build.mainSocketGroup, gems = gems }
	end
	return groups
end

-- Lines of a passive node. "outside" marks a line the engine does not count.
local function passiveLines(node)
	local lines = array()
	for i, t in ipairs(node.sd or {}) do
		local m = node.mods and node.mods[i]
		lines[i] = { text = StripEscapes(t), outside = m and (m.extra ~= nil or not m.list) or nil }
	end
	return lines
end

-- Every line the engine does not count: item lines, passive lines, and gem errors or unsupported skills.
local function outsideAccount(items)
	local r = array()
	local function add(origin, lines)
		for _, l in ipairs(lines) do if l.outside then r[#r + 1] = { origin = origin, line = l.text } end end
	end
	for _, e in ipairs(items) do if e.item then add(e.item.name, e.item.lines) end end
	local nodes = {}
	for _, n in pairs(build.spec.allocNodes) do nodes[#nodes + 1] = n end
	table.sort(nodes, function(a, b) return a.id < b.id end)
	for _, n in ipairs(nodes) do add(n.dn, passiveLines(n)) end
	for _, g in ipairs(build.skillsTab.socketGroupList) do
		for _, gem in ipairs(g.gemList) do
			local name = gem.nameSpec ~= "" and gem.nameSpec or "Gem"
			if gem.errMsg then r[#r + 1] = { origin = name, line = StripEscapes(gem.errMsg) } end
			if gem.gemData and gem.gemData.grantedEffect.unsupported then r[#r + 1] = { origin = name, line = "skill inteira" } end
		end
	end
	return r
end

-- Read the engine's final requirement breakdown; item requirements are deliberately excluded.
-- No gem requirement formula or support-count rule is reproduced here.
local function gemRequirements()
	local actor = build.calcsTab.calcsEnv and build.calcsTab.calcsEnv.player
	if not actor or not actor.breakdown then return nil end
	local ignored = actor.modDB:Flag(nil, "IgnoreAttributeRequirements") or false
	local attributes = array()
	for _, definition in ipairs({ { "Str", "Strength" }, { "Dex", "Dexterity" }, { "Int", "Intelligence" } }) do
		local breakdown = actor.breakdown["Req" .. definition[1]]
		if not breakdown then return nil end
		local required, met, sources = 0, true, array()
		for _, row in ipairs(breakdown.rowList or {}) do
			if (row.source == "Gem" or row.source == "Support Gems") and row.reqNum then
				if row.reqNum > required then required, sources = row.reqNum, array() end
				if row.reqNum == required and row.reqNum > 0 then sources[#sources + 1] = StripEscapes(row.sourceName or "Gem") end
				if type(row.req) == "string" and row.req:sub(1, #colorCodes.NEGATIVE) == colorCodes.NEGATIVE then met = false end
			end
		end
		attributes[#attributes + 1] = { name = definition[2], required = ignored and 0 or required, met = ignored or met, sources = sources }
	end
	return { attributes = attributes, ignored = ignored }
end

-- Full state after a change: numbers, points, warnings, items, the build XML, and lines the engine leaves out.
local function state()
	local env, spec = build.calcsTab.mainEnv, build.spec
	local nums, points, warnings = array(), array(), array()
	if env.minion then collectNumbers(nums, build.minionDisplayStats, env.minion, "minion:") end
	collectNumbers(nums, build.displayStats, env.player, "")
	for u, m in StripEscapes(build.controls.pointDisplay.str):gmatch("(%d+)%s*/%s*(%d+)") do points[#points + 1] = { tonumber(u), tonumber(m) } end
	for _, a in ipairs(build.controls.warnings.lines) do warnings[#warnings + 1] = StripEscapes(a) end
	local items = itemSlots()
	-- The search text is a view setting: it is kept out of the saved XML.
	local viewer = build.treeTab.viewer
	local savedSearch = viewer.searchStr
	viewer.searchStr = ""
	lastXml = build:SaveDB("copia")
	viewer.searchStr = savedSearch
	raiseEnginePrompt()
	-- Keys are the wire names the screen reads.
	return {
		name = lastName, xml = lastXml, importHash = build.importTab.lastCharacterHash, level = build.characterLevel, class = spec.curClassName, ascendancy = spec.curAscendClassName,
		attributes = { Strength = env.player.output.Str, Dexterity = env.player.output.Dex, Intelligence = env.player.output.Int },
		gemRequirements = gemRequirements(),
		points = points, weaponSets = build.itemsTab:GetWeaponSetCount(), weaponSet = build.itemsTab.activeItemSet.weaponSet, calcWeaponSet = env.weaponSet, treeVersion = treeVersions[spec.treeVersion].num, latestTreeVersion = treeVersions[latestTreeVersion].num,
		skill = mainSkill(), skillGroups = skillGroups(), enemy = enemy(), numbers = nums, warnings = warnings, items = items, outside = outsideAccount(items),
	}
end

-- Passives written in the file that the engine left out: they are not in the tree, or they do not connect to the rest.
local function lostPassives(xml)
	local spec, i, r = build.spec, 0, array()
	for attrs in xml:gmatch("<Spec(%s[^>]*)>") do
		i = i + 1
		if i == build.treeTab.activeSpec then
			for id in (attrs:match('%snodes="([%d,]*)"') or ""):gmatch("%d+") do
				local n = spec.tree.nodes[tonumber(id)]
				if not spec.allocNodes[tonumber(id)] then r[#r + 1] = n and n.dn or "passiva número " .. id end
			end
		end
	end
	return r
end

-- Gems written in the file that the engine dropped on loading, e.g. a gem this engine version no longer has.
local function lostGems(xml, saved)
	local kept, seen, r = {}, {}, array()
	for name in saved:gmatch('%snameSpec="([^"]*)"') do kept[name] = true end
	for name in xml:gmatch('%snameSpec="([^"]*)"') do
		if not kept[name] and not seen[name] then seen[name] = true; r[#r + 1] = name end
	end
	return r
end

-- Path to a node: the nodes that are not allocated yet.
local function pathNodes(node)
	local r = array()
	for _, p in ipairs(node.path and build.spec:GetEffectiveAllocationPath(node) or {}) do if not p.alloc then r[#r + 1] = p end end
	return r
end

-- The weapon set mode of the tree: 0 = normal points, 1 to 3 = that weapon set. PoB keeps it in spec.allocMode (Alt + wheel on its tree)
-- and every path, cost and allocation follows it. The screen sends it (p.mode) with each tree command: it is set for that command only.
local function inMode(mode, fn)
	local spec = build.spec
	mode = mode or 0
	if type(mode) ~= "number" or mode % 1 ~= 0 or mode < 0 or mode > build.itemsTab:GetWeaponSetCount() then error("Conjunto de armas inválido.", 0) end
	local before = spec.allocMode
	spec.allocMode = mode
	local ok, result = pcall(fn)
	spec.allocMode = before
	if not ok then error(result, 0) end
	return result
end

-- Why PoB's tree refuses this passive in the selected mode (nil when it accepts). Keystones and jewel sockets are shared by every
-- weapon set: only the normal points take them, and not when they hang on a weapon set passive. Same rules as PassiveTreeView.
local function refusal(node)
	local spec = build.spec
	if not (node.type == "Keystone" or node.type == "Socket" or node.containJewelSocket) then return nil end
	if node.alloc then
		if node.allocMode == 0 and spec.allocMode > 0 then return "Esta passiva é da árvore principal: remova pelos pontos normais." end
	elseif node.path then
		if spec.allocMode > 0 then return "Chaves e espaços de joia só entram pelos pontos normais." end
		if build.treeTab.viewer:IsConnectedToWeaponSetNodes(node) then return "Esta passiva fica ligada a passivas de conjunto de armas. Remova essas antes." end
	end
end

local function itemSlot(name)
	local s = build.itemsTab.slots[name]
	if not s then error("Espaço de item desconhecido: " .. tostring(name), 0) end
	return s
end

---------------------------------------------------------------------------
-- Requests from the screen
---------------------------------------------------------------------------

-- Opens a build. If it fails, the last good build is loaded again.
function commands.open(p)
	local previousXml, previousName = lastXml, lastName
	local ok, e = pcall(loadBuild, p.xml, p.name)
	if not ok then
		if previousXml then loadBuild(previousXml, previousName) end
		error(e, 0)
	end
	lastName = p.name
	local r = state()
	r.lostPassives = lostPassives(p.xml)
	r.lostGems = lostGems(p.xml, r.xml)
	return r
end

-- Starts a new build from a character of the game's website (the text is the "character" part of its answer).
-- The engine's own importer does the work (loadBuildFromJSON). If it fails, the last good build is loaded again.
-- p.who is the character's name; its hash is saved in the build (lastCharacterHash, as Path of Building does) so the build can be updated from the game later.
function commands.character_import(p)
	local previousXml, previousName = lastXml, lastName
	local ok, e = pcall(function()
		loadBuildFromJSON(p.character)
		raiseEnginePrompt()
		if not build.targetVersion then error("O motor não conseguiu montar a build desse personagem.", 0) end
		recalculate()
	end)
	if not ok then
		if previousXml then loadBuild(previousXml, previousName) end
		error("Não consegui importar esse personagem. " .. tostring(e), 0)
	end
	lastName = p.name
	build.importTab.lastCharacterHash = common.sha1(p.who)
	local r = state()
	r.lostPassives = lostPassives(r.xml)
	r.lostGems = array()
	return r
end

-- Item text as the game or PoB copies it. When the engine cannot read it, the error says why.
local function readItem(text)
	text = tostring(text or ""):gsub("\r\n", "\n")
	if not text:find("%S") then error("Cole o texto do item primeiro.", 0) end
	if text:find("Raridade:") or text:find("Classe do [Ii]tem:") then
		error("Este item está em português. O motor só lê itens em inglês: mude o idioma do jogo para inglês e copie de novo, ou copie pelo Path of Building.", 0)
	end
	if not text:find("Rarity:") then error("Falta a linha Rarity. No jogo, pare o mouse sobre o item e aperte Ctrl+C para copiar o item inteiro.", 0) end
	local ok, item = pcall(function() return new("Item"):Item(text) end)
	if ok and item.base then return item end
	local names = {}
	for line in (text:match("Rarity:[^\n]*\n(.*)") or ""):gmatch("[^\n]+") do
		if line:match("^%-%-") then break end
		if line:find("%S") then names[#names + 1] = line end
	end
	if not names[1] then error("Falta o nome e a base do item, nas linhas logo abaixo de Rarity.", 0) end
	error("O motor não conhece a base \"" .. names[#names] .. "\". Confira se o texto está em inglês e completo.", 0)
end

local function damageNumber(output)
	local env = build.calcsTab.mainEnv
	if env.minion then return nil end
	local v = output[env.player.mainSkill.activeEffect.statSet.skillFlags.showAverage and "CombinedAvg" or "CombinedDPS"] or 0
	return { n = tonumber(string.format("%.1f", v)), decimals = 1, text = StripEscapes(build:FormatStat({ fmt = ".1f" }, v)) }
end

-- PoB raises a low quality to its default (20) on a new item. Here that is only done when asked, so the numbers match the game.
-- Returns true when the item could be raised, so the screen can offer the choice.
local function normaliseQuality(item, raise)
	local before = item.quality
	item:NormaliseQuality()
	local raisable = item.quality ~= (before or 0)
	if not raise then item.quality = before or 0 end
	return raisable or nil
end

-- A pasted item before it is equipped: where it fits and the numbers with and without it, from PoB's own compare calculator.
-- keep = copy the runes and anointment of the item now in the slot (PoB's "Copy Current").
local function pastedItem(p)
	local tab = build.itemsTab
	local item = readItem(p.text)
	local raisable = normaliseQuality(item, p.quality20)
	item:BuildModList()
	local slots = array()
	for _, s in ipairs(tab.orderedSlots) do
		if not s.inactive and s:IsShown() and tab:IsItemValidForSlot(item, s.slotName) then
			local now = tab.items[s.selItemId]
			local runes = false
			for _, rune in ipairs(now and now.runes or {}) do runes = runes or rune ~= "None" end
			slots[#slots + 1] = { slot = s.slotName, label = StripEscapes(s.label or s.slotName), weaponSet = s.weaponSet, item = now and now.name,
				keep = (runes or now and now.enchantModLines[1] ~= nil) or nil }
		end
	end
	if not slots[1] then error("Este item não cabe em nenhum espaço desta build.", 0) end
	-- prefer = the slot open on screen: used when the item fits it, so a ring goes to the ring the person is looking at
	local slot = p.slot
	for _, s in ipairs(slots) do if not slot and s.slot == p.prefer then slot = s.slot end end
	slot = slot or #slots == 1 and slots[1].slot or nil
	if slot and not tab:IsItemValidForSlot(item, slot) then error("Este item não cabe aí. Escolha outro espaço.", 0) end
	if slot and p.keep then tab:CopyAnointsAndAugments(item, true, true, slot) end
	return item, slots, slot, raisable
end

-- Numbers of the build with and without the item in the slot, from PoB's compare calculator. The build does not change.
local function compareItem(r, item, slot)
	local calc, base = build.calcsTab:GetMiscCalculator()
	local out = calc({ repSlotName = slot, repItem = item })
	local skill = build.calcsTab.mainEnv.player.mainSkill
	r.before, r.after = array(), array()
	collectNumbers(r.before, build.displayStats, { output = base, mainSkill = skill }, "")
	collectNumbers(r.after, build.displayStats, { output = out, mainSkill = skill }, "")
	r.damage = { before = damageNumber(base), after = damageNumber(out) }
	r.minion = build.calcsTab.mainEnv.minion ~= nil or nil
	return r
end

function commands.item_preview(p)
	local item, slots, slot, raisable = pastedItem(p)
	local r = { raisable = raisable, item = { name = item.name, baseName = item.baseName, title = item.title, rarity = item.rarity, lines = itemLines(item), sockets = itemSockets(item) }, slots = slots, slot = slot }
	return slot and compareItem(r, item, slot) or r
end

function commands.item_paste(p)
	local tab = build.itemsTab
	local item, _, slot = pastedItem(p)
	if not slot then error("Escolha onde equipar este item.", 0) end
	tab:AddItem(item, true)
	tab.slots[slot]:SetSelItemId(item.id)
	tab:PopulateSlots()
	recalculate()
	return state()
end

-- The item goes to the build's item list and stays there, not worn (the shortcut in the game). Saving is up to the person.
function commands.item_store(p)
	local item = pastedItem(p)
	build.itemsTab:AddItem(item, true)
	recalculate()
	return state()
end

-- newItem = pasted item with no preview; without newItem = edit of the item already in the slot
function commands.item_text(p)
	local tab, s = build.itemsTab, itemSlot(p.slot)
	local item = readItem(p.text)
	local previous = tab.items[s.selItemId]
	if p.newItem then normaliseQuality(item, p.quality20) elseif previous then item.id = previous.id end
	item:BuildModList()
	if not tab:IsItemValidForSlot(item, s.slotName) then error("Este item não cabe em " .. p.slot .. ".", 0) end
	tab:AddItem(item, true)
	s:SetSelItemId(item.id)
	tab:PopulateSlots()
	recalculate()
	return state()
end

-- Visual editor: the controls of PoB's own item editor (quality, rune sockets and runes, the slider of each ranged
-- modifier, "Add modifier..." and removing a modifier). Each request brings the item text and at most one change,
-- and gets back the changed text and the numbers with it in the slot. The build only changes later, with item_text.
local AFFIX_TYPES = { Prefix = true, Suffix = true }
local EDITABLE_LINES = { implicit = true, explicit = true }
local NUMBER = "%d+%.?%d*"

local function rangeSpan(m)
	local low, high, parts = {}, {}, {}
	for v in StripEscapes(itemLib.applyRange(m.line, 0, m.valueScalar)):gmatch(NUMBER) do low[#low + 1] = v end
	for v in StripEscapes(itemLib.applyRange(m.line, 1, m.valueScalar)):gmatch(NUMBER) do high[#high + 1] = v end
	for i, v in ipairs(low) do if high[i] and high[i] ~= v then parts[#parts + 1] = v .. "–" .. high[i] end end
	return table.concat(parts, ", ")
end

local function editItem(item, op)
	local tab = build.itemsTab
	local function whole(v, low, high, message)
		if type(v) ~= "number" or v % 1 ~= 0 or v < low or v > high then error(message, 0) end
		return v
	end
	if op.quality ~= nil then
		if not item.base.quality then error("Este item não tem qualidade.", 0) end
		item.quality = whole(op.quality, 0, 99, "A qualidade vai de 0 a 99.") -- same limit as PoB's box
	elseif op.sockets ~= nil then
		item.itemSocketCount = whole(op.sockets, 0, 6, "Os encaixes de runa vão de 0 a 6.")
		item:UpdateRunes()
	elseif op.rune then
		local i = whole(op.rune.i, 1, item.itemSocketCount, "Encaixe de runa inválido.")
		local found
		for _, rune in ipairs(tab:GetValidRunesForItem(item)) do found = found or rune.name == op.rune.name end
		if not found then error("Esta runa não serve neste item.", 0) end
		item.runes[i] = op.rune.name
		item:UpdateRunes()
	elseif op.range then
		local m = item.rangeLineList[op.range.n]
		if not m or type(op.range.value) ~= "number" or op.range.value < 0 or op.range.value > 1 then error("Valor inválido.", 0) end
		m.range = op.range.value
	elseif op.add then
		local mod = item.affixes[op.add]
		if not (mod and AFFIX_TYPES[mod.type] and item:GetModSpawnWeight(mod) > 0) then error("Este modificador não serve neste item.", 0) end
		for _, line in ipairs(mod) do
			local node = line:match("^Allocates (%d+)") and build.spec.nodes[tonumber(line:match("%d+"))]
			table.insert(item.explicitModLines, { line = node and "Allocates " .. node.name or line, modTags = mod.modTags, [mod.type] = true })
		end
	elseif op.values then
		-- the numbers of a line with no range, in the order they appear
		local m = (EDITABLE_LINES[op.values.group] and item[op.values.group .. "ModLines"] or {})[op.values.i]
		for _, ranged in ipairs(item.rangeLineList) do if ranged == m then m = nil end end -- those use the range instead
		if not m or type(op.values.list) ~= "table" then error("Modificador inválido.", 0) end
		local k = 0
		local line = m.line:gsub(NUMBER, function()
			k = k + 1
			local v = op.values.list[k]
			if type(v) ~= "number" or v < 0 then error("Valor inválido.", 0) end
			return tostring(v)
		end)
		if k ~= #op.values.list then error("Valor inválido.", 0) end
		m.line = line
	elseif op.remove then
		whole(op.remove, 1, #item.explicitModLines, "Modificador inválido.")
		table.remove(item.explicitModLines, op.remove)
	end
	item:BuildAndParseRaw()
end

function commands.item_edit(p)
	local tab = build.itemsTab
	local item = readItem(p.text)
	itemSlot(p.slot)
	editItem(item, p.op or {})
	if not tab:IsItemValidForSlot(item, p.slot) then error("Este item não cabe em " .. p.slot .. ".", 0) end
	local magic = item.rarity == "MAGIC" or item.rarity == "RARE"
	local r = { text = item:BuildRaw(), item = { name = item.name, baseName = item.baseName, title = item.title, rarity = item.rarity, lines = itemLines(item) }, lines = array() }
	local ranged = {}
	for n, m in ipairs(item.rangeLineList) do ranged[m] = n end
	for _, group in ipairs(itemLineGroups) do
		for i, m in ipairs(item[group] or {}) do
			local t = item:CheckModLineVariant(m) and itemLib.formatModLine(m, false, true)
			if t and group ~= "runeModLines" then
				local n, kind, text = ranged[m], group:gsub("ModLines$", ""), StripEscapes(t)
				r.lines[#r.lines + 1] = { text = text, outside = m.extra ~= nil or nil, kind = kind,
					range = n and { n = n, value = m.range, span = rangeSpan(m) } or nil,
					values = not n and EDITABLE_LINES[kind] and text == StripEscapes(m.line) and text:find(NUMBER) and { group = kind, i = i } or nil,
					remove = magic and group == "explicitModLines" and i or nil }
			end
		end
	end
	r.quality = item.base.quality and item.quality or nil
	if item.base.socketLimit and item.base.socketLimit > 0 or item.socketedAugmentTypeOverride or item.itemSocketCount > 0 then
		r.sockets, r.runes, r.runeOptions = item.itemSocketCount, array(), array()
		for i = 1, item.itemSocketCount do r.runes[i] = item.runes[i] or "None" end
		local listed = {}
		for _, rune in ipairs(tab:GetValidRunesForItem(item)) do
			listed[rune.name] = true
			r.runeOptions[#r.runeOptions + 1] = { name = rune.name, label = rune.name == "None" and "Vazio" or rune.name .. ": " .. StripEscapes(table.concat(rune.lines, ", ")) }
		end
		-- a rune the item has but the engine does not list for this base stays visible instead of looking empty
		for _, name in ipairs(r.runes) do
			if not listed[name] then
				listed[name] = true
				r.runeOptions[#r.runeOptions + 1] = { name = name, label = name .. " (o motor não lista para esta base)" }
			end
		end
	end
	-- the list for "Add modifier..." only goes with the first request: it does not change while editing
	if magic and not p.op then
		local mods = {}
		for id, mod in pairs(item.affixes) do
			if AFFIX_TYPES[mod.type] and item:GetModSpawnWeight(mod) > 0 then
				mods[#mods + 1] = { id = id, type = mod.type, name = mod.affix, text = table.concat(mod, " / "), level = mod.level or 0, order = mod.statOrder or {} }
			end
		end
		table.sort(mods, function(a, b)
			if a.type ~= b.type then return a.type < b.type end
			for i = 1, math.max(#a.order, #b.order) do
				if a.order[i] ~= b.order[i] then return (a.order[i] or -1) < (b.order[i] or -1) end
			end
			return a.level > b.level
		end)
		r.mods = array()
		for _, m in ipairs(mods) do r.mods[#r.mods + 1] = { id = m.id, type = m.type, name = m.name, text = m.text, level = m.level } end
	end
	return compareItem(r, item, p.slot)
end

function commands.item_swap(p)
	local tab, s = build.itemsTab, itemSlot(p.slot)
	if p.id ~= 0 and not (tab.items[p.id] and tab:IsItemValidForSlot(tab.items[p.id], s.slotName)) then
		error("Este item não cabe em " .. p.slot .. ".", 0)
	end
	s:SetSelItemId(p.id)
	tab:PopulateSlots()
	recalculate()
	return state()
end

-- Same as PoB's I / II / III buttons on the Items tab: the chosen weapon set is shown and counted.
function commands.weapon_set(p)
	local tab, set = build.itemsTab, p.set
	if type(set) ~= "number" or set % 1 ~= 0 or set < 1 or set > tab:GetWeaponSetCount() then error("Conjunto de armas inválido.", 0) end
	if tab.activeItemSet.weaponSet ~= set then
		tab.activeItemSet.weaponSet = set
		tab:AddUndoState()
		recalculate()
	end
	return state()
end

-- Damage of every skill gem: the engine's own Full DPS pass with every enabled gem group counted, one line per skill.
-- Only skills that are a gem socketed in the build are listed: the weapon's default attack, skills granted by the engine
-- (like Shade Dash, the dash of Shadow Assault) and its "Best Ignite DPS"-style sums are left out.
-- The "include in Full DPS" marks of the build are put back afterwards, so nothing in the build changes.
function commands.skill_damage()
	local groups, marks = build.skillsTab.socketGroupList, {}
	for i, group in ipairs(groups) do
		marks[i] = group.includeInFullDPS
		if group.enabled ~= false and group.source ~= "Default Attack" then group.includeInFullDPS = true end
	end
	local ok, result = pcall(build.calcsTab.calcs.calcFullDPS, build, "CALCULATOR", {}, {})
	for i, group in ipairs(groups) do groups[i].includeInFullDPS = marks[i] end
	if not ok then error("O motor não conseguiu calcular o dano de cada skill. " .. tostring(result), 0) end
	local socketed = {}
	for _, group in ipairs(groups) do
		if group.source ~= "Default Attack" then
			for _, gem in ipairs(group.gemList) do socketed[gem.nameSpec] = true end
		end
	end
	local skills = array()
	for _, k in ipairs(result.skills) do
		if socketed[k.name] then
			local total = k.dps * (k.count or 1)
			skills[#skills + 1] = { name = k.name, skillPart = k.skillPart, count = k.count or 1, source = k.source or k.trigger,
				n = tonumber(string.format("%.1f", total)), text = StripEscapes(build:FormatStat({ fmt = ".1f" }, total)) }
		end
	end
	table.sort(skills, function(a, b) return a.n > b.n end)
	return { skills = skills }
end

local function editableGem(p)
	local group = build.skillsTab.socketGroupList[p.group]
	local gem = group and group.gemList[p.gem]
	if not gem then error("Esta gema não está mais na build. Selecione de novo.", 0) end
	if p.gem == 1 and (group.source or group.sourceItem or group.sourceNode) then
		error("Esta habilidade vem de um item ou passiva. Altere a origem dela.", 0)
	end
	return group, gem
end

-- Same gem fields and processing used by the engine's own Skills tab.
function commands.gem_update(p)
	local group, gem = editableGem(p)
	local function integer(value, label, min, max)
		if type(value) ~= "number" or value ~= math.floor(value) or value < min or value > max then
			error(label .. " inválido.", 0)
		end
		return value
	end
	if p.level ~= nil then gem.level = integer(p.level, "Nível", 1, 40) end
	if p.quality ~= nil then gem.quality = integer(p.quality, "Qualidade", 0, 100) end
	if p.enabled ~= nil then
		if type(p.enabled) ~= "boolean" then error("Ativação inválida.", 0) end
		gem.enabled = p.enabled
	end
	build.skillsTab:ProcessSocketGroup(group)
	recalculate()
	return state()
end

local function selectableGem(id)
	local gem = build.data.gems[id]
	local effect = gem and gem.grantedEffect
	return effect and not effect.fromItem and not effect.fromTree and not effect.hideFromSideBar and not effect.legacy and gem or nil
end

-- Every gem the picker can offer, never guessed from the artwork catalogue. The screen filters and searches this list.
-- "fits" is the engine's own answer to "does this support work with a skill of this group?": the rule of the Skills tab's gem list (GemSelectControl),
-- where one skill that accepts the support is enough. It is left out when the group has no skill the engine calculated, for example a disabled group.
-- "level" and "requirements" are what the engine gives the gem when it is added. "gameId" is the key of the artwork catalogue.
function commands.gem_options(p)
	local group = build.skillsTab.socketGroupList[p.group]
	if p.group ~= 0 and not group then error("Este grupo não está mais na build.", 0) end
	local skills = group and group.displaySkillList or {}
	local list = array()
	for id in pairs(build.data.gems) do
		local gem = selectableGem(id)
		if gem then
			local effect = gem.grantedEffect
			local support = effect.support or false
			local level = build.skillsTab:ProcessGemLevel(gem)
			local levelRequirement = effect.levels[level] and effect.levels[level].levelRequirement or 1
			local fits
			if support and skills[1] then
				fits = false
				for _, skill in ipairs(skills) do
					if calcLib.canGrantedEffectSupportActiveSkill(effect, skill) then fits = true break end
				end
			end
			list[#list + 1] = { id = id, gameId = gem.gameId, name = gem.name, support = support, color = effect.color, level = level, fits = fits, unsupported = effect.unsupported or false,
				requirements = { level = levelRequirement,
					strength = calcLib.getGemStatRequirement(levelRequirement, gem.reqStr, support),
					dexterity = calcLib.getGemStatRequirement(levelRequirement, gem.reqDex, support),
					intelligence = calcLib.getGemStatRequirement(levelRequirement, gem.reqInt, support) } }
		end
	end
	table.sort(list, function(a, b) if a.name == b.name then return a.id < b.id end return a.name < b.name end)
	return { list = list, checked = skills[1] ~= nil }
end

local function newGem(id, previous)
	local data = selectableGem(id)
	if not data then error("O motor atual não reconhece esta gema para seleção.", 0) end
	return { gemId = id, nameSpec = data.name, level = build.skillsTab:ProcessGemLevel(data),
		quality = previous and previous.quality or 0, enabled = not previous or previous.enabled ~= false,
		enableGlobal1 = not previous or previous.enableGlobal1 ~= false, enableGlobal2 = not previous or previous.enableGlobal2 ~= false,
		count = 1, corrupted = false, corruptLevel = 0 }
end

function commands.gem_add(p)
	local gem = newGem(p.id)
	local group = build.skillsTab.socketGroupList[p.group]
	if p.group == 0 then
		if build.data.gems[p.id].grantedEffect.support then error("Comece o novo grupo com uma habilidade.", 0) end
		group = { label = "", enabled = true, gemList = {}, mainActiveSkill = 1, mainActiveSkillCalcs = 1 }
		table.insert(build.skillsTab.socketGroupList, group)
		p.group = #build.skillsTab.socketGroupList
	end
	if not group then error("Este grupo não está mais na build.", 0) end
	table.insert(group.gemList, gem)
	build.skillsTab:ProcessSocketGroup(group)
	recalculate()
	local r = state()
	r.gemSelection = { group = p.group, gem = #group.gemList }
	return r
end

function commands.gem_replace(p)
	local group, previous = editableGem(p)
	group.gemList[p.gem] = newGem(p.id, previous)
	build.skillsTab:ProcessSocketGroup(group)
	recalculate()
	local r = state()
	r.gemSelection = { group = p.group, gem = p.gem }
	return r
end

function commands.gem_remove(p)
	local group = editableGem(p)
	table.remove(group.gemList, p.gem)
	build.skillsTab:ProcessSocketGroup(group)
	recalculate()
	local r = state()
	r.gemSelection = { group = p.group, gem = math.min(p.gem, #group.gemList) }
	return r
end

-- The ring PoB draws around a socket that holds a jewel with a radius: outer and inner radius, in tree units (PoB's own sizes).
-- PoB draws it only on an allocated socket (PassiveTreeView.lua: "if node.alloc ... if pHasRadius").
-- PoB also draws a ring around each allocated keystone when a passive lets the build allocate in the radius of keystones (Oracle's Entwined Realities).
local function jewelRingOf(id, n)
	if n.type == "Keystone" and n.alloc then
		for _, effect in ipairs(build.spec.intuitiveLeapLikeNodes) do
			if effect.from == "Keystone" then
				return { outer = build.data.jewelRadius[effect.radiusIndex].outer * build.data.gameConstants["PassiveTreeJewelDistanceMultiplier"], inner = 0 }
			end
		end
	end
	if n.type ~= "Socket" or n.name == "Charm Socket" or n.alloc ~= true then return nil end
	local _, jewel = build.itemsTab:GetSocketAndJewelForNodeID(id)
	if not jewel or not jewel.jewelRadiusIndex then return nil end
	local r = build.data.jewelRadius[build.spec:GetJewelRadiusIndex(jewel)]
	if not r then return nil end
	local m = build.data.gameConstants["PassiveTreeJewelDistanceMultiplier"]
	return { outer = r.outer * m, inner = r.inner * m * 1.06 }
end

-- The arc PoB draws between two nodes of a link with an orbit (BuildConnector, orbit ~= 0): centre, radius and the two angles, in the engine's scale.
-- Returns nil when PoB draws a straight line instead (orbit 0, or the nodes are 2 radii or more apart: PassiveTree.lua BuildConnector falls through to "Generate a straight line").
local function orbitArc(tree, n1, n2, orbit)
	if not orbit or orbit == 0 or not tree.orbitRadii[math.abs(orbit) + 1] then return nil end
	local r = tree.orbitRadii[math.abs(orbit) + 1] * tree.scaleImage
	local dx, dy = n2.x - n1.x, n2.y - n1.y
	local dist = math.sqrt(dx * dx + dy * dy)
	if dist == 0 or dist >= r * 2 then return nil end
	local perp = math.sqrt(r * r - (dist * dist) / 4) * (orbit > 0 and 1 or -1)
	local cx = n1.x + dx / 2 + perp * (dy / dist)
	local cy = n1.y + dy / 2 - perp * (dx / dist)
	return { cx = cx, cy = cy, r = r, a1 = math.atan2(n1.y - cy, n1.x - cx), a2 = math.atan2(n2.y - cy, n2.x - cx) }
end

-- Tree geometry and state, on the engine's own scale. The cost is left out when the engine finds no path.
-- "frame" is the frame art the engine puts on the node (allocated, can allocate, free), in the engine's names.
-- "group", "orbit", "radius" and "angle" give the arc geometry the engine draws between two nodes of the same group.
-- "hidden" marks a passive the engine does not draw because what unlocks it is missing (for example, the Oracle ones).
-- Each reply has a stamp. When the screen sends back the stamp of the last reply (p.have), only the nodes that changed since it come back
-- (light = true): the art, the links and the other nodes are the same. Any other stamp, or another tree version, gets the whole tree.
-- Stamps start from the clock, so a restarted engine never repeats a stamp the screen kept.
local treeSent = { stamp = os.time() * 1000, nodes = {} }
function commands.tree(p)
	local light = p.have ~= nil and p.have == treeSent.stamp and build.spec.treeVersion == treeSent.version
	local sent = {}
	local nodes, tree = build.spec.nodes, build.spec.tree
	-- Art as PoB draws it: each piece is centred on x, y, and width and height are half its size.
	-- Base classes: ringSize (the grey ring), activeSize and activeAngle (the lit ring, turned to the class start, PoB's formula).
	-- Ascendancies (ascendancy = true): replace and replaceBy are PoB's rules for which one is drawn.
	local backgrounds = array()
	for _, c in pairs(tree.classes) do
		local bg = c.background
		if bg then
			local x, y = bg.x * tree.scaleImage, bg.y * tree.scaleImage
			local start = nodes[c.startNodeId]
			backgrounds[#backgrounds + 1] = { class = c.name, image = bg.image, x = x, y = y, width = bg.width, height = bg.height,
				ringSize = bg.bg and 2 * bg.bg.width or nil,
				activeSize = bg.active and 2 * bg.active.width or nil,
				activeAngle = start and (math.pi / 2 + math.atan2(start.y - y, start.x - x)) or nil }
		end
	end
	local seenAscendancy = {}
	for name, data in pairs(tree.ascendNameMap) do
		local a = data.ascendClass
		if a.background and not seenAscendancy[a] then
			seenAscendancy[a] = true
			local ab = a.background
			backgrounds[#backgrounds + 1] = { class = name, base = data.class.name, ascendancy = true, image = ab.image,
				x = ab.x * tree.scaleImage, y = ab.y * tree.scaleImage, width = ab.width, height = ab.height,
				replace = a.replace or nil, replaceBy = a.replaceBy or nil }
		end
	end
	local outNodes, links, roots, bounds = array(), array(), array(), {}
	local allocatedTotal, nodeTotal = 0, 0
	for _ in pairs(build.spec.allocNodes) do allocatedTotal = allocatedTotal + 1 end
	for id, n in pairs(nodes) do
		if n.x then
			local node = { id = id, name = n.dn, type = n.type, icon = n.icon, x = n.x, y = n.y, allocated = n.alloc == true, ascendancy = n.ascendancyName, weaponSet = n.alloc and n.allocMode ~= 0 and n.allocMode or nil, attribute = n.isAttribute or nil,
				cost = n.alloc and 0 or n.path and #pathNodes(n) or nil,
				hidden = not build.treeTab.viewer:checkUnlockConstraints(build, n) or nil,
				group = n.group and { x = n.group.x, y = n.group.y } or nil, orbit = n.group and n.o or nil,
				radius = n.group and tree.orbitRadii[n.o + 1] * tree.scaleImage or nil, angle = n.angle,
				frame = n.overlay and { allocated = n.overlay.alloc, canAllocate = n.overlay.path, free = n.overlay.unalloc, size = n.size } or nil,
				jewelRing = jewelRingOf(id, n) }
			nodeTotal = nodeTotal + 1
			-- What can change on a node within one tree version (the engine swaps name, icon and frame, never the position).
			local f, ring = node.frame or {}, node.jewelRing or {}
			sent[id] = table.concat({ tostring(node.name), tostring(node.icon), tostring(node.allocated), tostring(node.weaponSet), tostring(node.attribute),
				tostring(node.cost), tostring(node.hidden), tostring(f.allocated), tostring(f.canAllocate), tostring(f.free), tostring(f.size),
				tostring(ring.outer), tostring(ring.inner) }, "|")
			if not light or sent[id] ~= treeSent.nodes[id] then outNodes[#outNodes + 1] = node end
		end
		if n.x and not light then
			bounds.minX, bounds.maxX = math.min(bounds.minX or n.x, n.x), math.max(bounds.maxX or n.x, n.x)
			bounds.minY, bounds.maxY = math.min(bounds.minY or n.y, n.y), math.max(bounds.maxY or n.y, n.y)
			local seen = {}
			for _, other in ipairs(n.linkedId) do
				if id < other and not seen[other] and nodes[other] and nodes[other].x then
					seen[other] = true
					-- The engine lists each connection on one side only (PoB draws it from that node), so look on both.
					local a, b, orbit = n, nodes[other], nil
					for _, c in ipairs(a.connections or {}) do if c.id == other then orbit = c.orbit end end
					if orbit == nil then
						for _, c in ipairs(b.connections or {}) do if c.id == id then orbit = c.orbit end end
						a, b = b, a
					end
					links[#links + 1] = { id, other, orbitArc(tree, a, b, orbit) }
				end
			end
		end
	end
	for _, c in pairs(tree.classes) do roots[#roots + 1] = { class = c.name, id = c.startNodeId, current = c.name == build.spec.curClassName } end
	treeSent.stamp, treeSent.nodes, treeSent.version = treeSent.stamp + 1, sent, build.spec.treeVersion
	local r = { nodes = outNodes, roots = roots, ascend = build.spec.curAscendClassBaseName, version = build.spec.treeVersion, stamp = treeSent.stamp,
		total = { nodes = nodeTotal, allocated = allocatedTotal } }
	if light then r.light = true return r end
	r.links, r.backgrounds, r.bounds, r.total.links = links, backgrounds, bounds, #links
	return r
end

---------------------------------------------------------------------------
-- The tree drawn by PoB itself. PoB's own PassiveTreeView:Draw runs, but its drawing calls are written down
-- instead of shown. The screen replays that list on a canvas. The view (zoom level and offset) is PoB's own,
-- and the build is left as it was.
---------------------------------------------------------------------------

-- Tree image sizes, "version/file name" -> {width, height}. The screen sends them (tree_images), because PoB reads them when it loads a tree.
local imageSizes = {}

-- A PoB image handle only remembers its file name. This bridge has no graphics, so the handle is a plain table.
local handleMT = {}
handleMT.__index = handleMT
-- The key the screen uses for a PoB file: "version/name" for TreeData, "assets/name" for the rings in Assets.
local function fileKey(file)
	local ver, name = tostring(file or ""):match("TreeData/([^/]+)/([^/]+)$")
	if ver then return ver .. "/" .. name end
	name = tostring(file or ""):match("^Assets/([^/]+)$")
	if name then return "assets/" .. name end
	return nil
end
function handleMT:Load(file) self.file = file end
function handleMT:ImageSize()
	local key = fileKey(self.file)
	local s = key and imageSizes[key]
	if s then return s[1], s[2] end
	return 0, 0
end
function handleMT:IsValid() return true end
function handleMT:IsLoading() return false end
function handleMT:SetLoadingPriority() end
function handleMT:Unload() end
NewImageHandle = function() return setmetatable({}, handleMT) end
-- The engine loads the latest tree at startup, before the handles above exist, and it reads image sizes when it loads.
-- So the tree cache is emptied and the latest tree is loaded again: now, and when the sizes arrive (tree_images).
local function reloadLatestTree()
	main.tree = {}
	main:LoadTree(latestTreeVersion)
end
reloadLatestTree()

-- Numbers to two decimals (or four for texture coordinates) to keep the answer small. inf and nan become 0.
local function round(v, places)
	if v ~= v or v == math.huge or v == -math.huge then return 0 end
	local m = 10 ^ (places or 2)
	return math.floor(v * m + 0.5) / m
end

-- The last viewport the screen asked for. Searches use it too, so their drawing matches the screen.
local lastViewport = { x = 0, y = 0, width = 800, height = 600 }

-- Runs PoB's draw of the tree and records its drawing calls. Returns the calls and the list of image files.
local function recordTreeDraw(viewer, viewPort)
	local recorded, files, fileIndex = {}, array(), {}
	local layer, sub = 0, 0
	local color = { 1, 1, 1, 1 }

	-- The file is listed once; each drawing call only carries its position in that list (1 = first file).
	-- A texture with several layers (a stack) is one file in PoB. Each layer is its own picture, "version/name#number".
	local function fileOf(handle, drawLayer)
		local key = fileKey(handle and handle.file)
		if not key then return nil end
		if drawLayer and imageSizes[key .. "#" .. drawLayer] then key = key .. "#" .. drawLayer end
		if not fileIndex[key] then files[#files + 1] = key; fileIndex[key] = #files end
		return fileIndex[key]
	end
	local function add(op)
		op.L, op.S, op.i, op.c = layer, sub, #recorded + 1, { round(color[1], 3), round(color[2], 3), round(color[3], 3), round(color[4], 3) }
		recorded[#recorded + 1] = op
	end

	local originals = { DrawImage = DrawImage, DrawImageQuad = DrawImageQuad, SetDrawColor = SetDrawColor, SetDrawLayer = SetDrawLayer, DrawString = DrawString, GetCursorPos = GetCursorPos }
	DrawImage = function(h, x, y, w, hh, a, b, c, d, e)
		-- Either texture coordinates (a, b, c, d) and then the layer (e), or the layer alone (a).
		local drawLayer
		if type(a) == "number" and type(b) == "number" and type(c) == "number" and type(d) == "number" then
			drawLayer = type(e) == "number" and e or nil
		else
			drawLayer = type(a) == "number" and a or nil
		end
		local op = { kind = "i", file = fileOf(h, drawLayer), x = round(x), y = round(y), width = round(w), height = round(hh) }
		if type(a) == "number" and type(b) == "number" and type(c) == "number" and type(d) == "number" then
			op.texCoords = { round(a, 4), round(b, 4), round(c, 4), round(d, 4) }
		end
		if not op.file then op.kind = "r" end -- no picture: a coloured rectangle
		add(op)
	end
	DrawImageQuad = function(h, x1, y1, x2, y2, x3, y3, x4, y4, ...)
		local t = { ... }
		local drawLayer
		if type(t[1]) == "number" and type(t[8]) == "number" then
			drawLayer = type(t[9]) == "number" and t[9] or nil
		else
			drawLayer = type(t[1]) == "number" and t[1] or nil
		end
		local op = { kind = "q", file = fileOf(h, drawLayer), quad = { round(x1), round(y1), round(x2), round(y2), round(x3), round(y3), round(x4), round(y4) } }
		if type(t[1]) == "number" and type(t[8]) == "number" then
			op.texCoords = {}
			for i = 1, 8 do op.texCoords[i] = round(t[i], 4) end
		end
		add(op)
	end
	SetDrawLayer = function(l, s) layer = l or layer; sub = s or sub end
	SetDrawColor = function(r, g, b, a)
		-- The tree passes colour codes such as "^xFFFFFF" (white, connectors and orbits). Without this, the call was ignored
		-- and the previous colour (for example the 0.5 grey of an ascendancy background) stuck to the orbits.
		if type(r) == "string" then
			local hex = r:match("^%^x(%x%x%x%x%x%x)$")
			if not hex then return end -- other codes are not used for the tree
			r, g, b, a = tonumber(hex:sub(1, 2), 16) / 255, tonumber(hex:sub(3, 4), 16) / 255, tonumber(hex:sub(5, 6), 16) / 255, nil
		end
		if type(r) == "number" then color = { r, g or 1, b or 1, a or 1 } end
	end
	DrawString = function() end -- the text labels of the tree are not shown in the screen
	GetCursorPos = function() return -1, -1 end -- no mouse over the tree while recording

	local function restore()
		DrawImage, DrawImageQuad, SetDrawColor, SetDrawLayer = originals.DrawImage, originals.DrawImageQuad, originals.SetDrawColor, originals.SetDrawLayer
		DrawString, GetCursorPos = originals.DrawString, originals.GetCursorPos
	end
	local ok, err = pcall(viewer.Draw, viewer, build, viewPort, {})
	restore()
	if not ok then error(err, 0) end

	-- Same order as the graphics engine: by layer, then sub-layer, then the order the calls came in.
	table.sort(recorded, function(a, b)
		if a.L ~= b.L then return a.L < b.L end
		if a.S ~= b.S then return a.S < b.S end
		return a.i < b.i
	end)
	local ops = array()
	for n, op in ipairs(recorded) do
		op.L, op.S, op.i = nil, nil, nil
		ops[n] = op
	end
	return ops, files
end

-- Sets the view the way PoB has it at a zoom level (level) and offset (x, y), then draws. The view is put back after drawing.
local function drawAt(p)
	local viewer = build.treeTab.viewer
	local zoomLevel, zoom, zoomX, zoomY = viewer.zoomLevel, viewer.zoom, viewer.zoomX, viewer.zoomY
	viewer.zoomLevel, viewer.zoom, viewer.zoomX, viewer.zoomY = p.level, 1.2 ^ p.level * (p.zoomFix or 1), p.x, p.y
	lastViewport = { x = 0, y = 0, width = p.width, height = p.height }
	local ok, ops, files = pcall(recordTreeDraw, viewer, lastViewport)
	viewer.zoomLevel, viewer.zoom, viewer.zoomX, viewer.zoomY = zoomLevel, zoom, zoomX, zoomY
	if not ok then error(ops, 0) end
	return ops, files, viewer
end

-- Image sizes for every tree version the screen knows. Sent once, before a build is opened.
function commands.tree_images(p)
	imageSizes = {}
	local total = 0
	for key, s in pairs(p.sizes or {}) do imageSizes[key] = { s[1], s[2] }; total = total + 1 end
	reloadLatestTree() -- its sprite coordinates were computed from the sizes it had at startup
	return { total = total }
end

-- The tree as PoB draws it at this zoom level (level) and offset (x, y). Highlighted search matches are drawn too.
-- p.margin (optional, default 1): the drawing covers margin times the window, so small moves of the view need no new drawing.
-- The scale (k) still comes from the window size, so the drawing keeps the same zoom.
function commands.tree_draw(p)
	local margin = p.margin or 1
	local bigWidth, bigHeight = p.width * margin, p.height * margin
	-- PoB scales the tree by the smaller side of the viewport. The zoom is corrected so the big drawing has the window's scale.
	local zoomFix = math.min(p.width, p.height) / math.min(bigWidth, bigHeight)
	local ops, files = drawAt({ level = p.level, x = p.x, y = p.y, width = bigWidth, height = bigHeight, zoomFix = zoomFix })
	local k = math.min(p.width, p.height) / build.spec.tree.size * 1.2 ^ p.level
	return { ops = ops, files = files, view = { k = round(k, 6), x = round(p.x + bigWidth / 2), y = round(p.y + bigHeight / 2) }, total = #ops }
end

---------------------------------------------------------------------------
-- Search and node details, with PoB's own functions
---------------------------------------------------------------------------

-- Sets the search text the way the PoB tree does. PoB's draw checks every node against it (DoesNodeMatchSearchParams)
-- and keeps the result, so the matches stay highlighted and the list below comes from the same check.
-- Returns the ids of the visible nodes that match.
local function searchNodes(text, p)
	local viewer = build.treeTab.viewer
	viewer.searchStr = text or ""
	viewer.searchStrCached = ""
	if not text or text == "" then
		viewer.searchStrResults = {} -- cleared: nothing is highlighted
		return {}
	end
	drawAt({ level = p and p.level or viewer.zoomLevel, x = p and p.x or viewer.zoomX, y = p and p.y or viewer.zoomY,
		width = lastViewport.width, height = lastViewport.height })
	local ids = {}
	for id, hit in pairs(viewer.searchStrResults or {}) do
		local n = build.spec.nodes[id]
		if hit and n and n.x then ids[#ids + 1] = id end
	end
	table.sort(ids)
	return ids
end

-- Search in the tree: the ids of the nodes that match. An empty text clears the highlight.
function commands.tree_search(p)
	local ids = searchNodes(p.text, p)
	return { ids = array(ids), total = #ids }
end

-- Lines of PoB's own node tooltip (the same text the engine shows when the mouse is over a passive).
-- The tooltip is written into a plain recorder; PoB's tip lines ("Tip:" and the right-click hints) are left out.
local function tooltipLines(node)
	local lines, tones = {}, {}
	local recorder = setmetatable({ childTooltips = {} }, { __index = function() return function() end end })
	function recorder:AddLine(_, text)
		local t = StripEscapes(text or "")
		if t ~= "" and not t:match("^Tip:") and not t:match("Right%-Click") then
			lines[#lines + 1] = t
			-- PoB paints a stat change green when it is better and red when it is worse: the screen gets that as "better" or "worse".
			tones[#lines] = (text:find(colorCodes.POSITIVE, 1, true) and "better") or (text:find(colorCodes.NEGATIVE, 1, true) and "worse") or false
		end
	end
	function recorder:AddSeparator() end
	build.treeTab.viewer:AddNodeTooltip(recorder, node, build, 0)
	return lines, tones
end

-- Attribute passives (Strength, Dexterity or Intelligence): PoB asks which one before it allocates, for the passive itself or for the
-- attribute passives on the way to it. These are the names it offers, nil when no attribute passive is involved.
local function attributeChoices(node)
	local source = node.isAttribute and node
	for _, c in ipairs(source and {} or not node.alloc and pathNodes(node) or {}) do
		if c.isAttribute then source = c break end
	end
	if not source then return nil end
	local r = array()
	for _, name in ipairs(build.spec:GetUnlockedAttributeListForNodeId(source.id)) do r[#r + 1] = name end
	return r
end

-- The details of one passive, for the mouse-over card and the side card.
function commands.passive_info(p)
	local n = build.spec.nodes[p.id]
	if not n or not n.dn then error("Passiva desconhecida nesta árvore.", 0) end
	local steps, pathIds, dependIds = array(), array(), array()
	local lines, tones = tooltipLines(n)
	if not n.alloc and n.path then
		for _, c in ipairs(pathNodes(n)) do if c ~= n then steps[#steps + 1] = c.dn; pathIds[#pathIds + 1] = c.id end end
	end
	-- What PoB colours on hover: the path to an unallocated node (green), or the nodes that depend on an allocated one (red).
	if n.alloc then
		for _, d in ipairs(n.depends or {}) do if d ~= n and d.alloc then dependIds[#dependIds + 1] = d.id end end
	end
	return { id = n.id, name = n.dn, type = n.type, ascendancy = n.ascendancyName, allocated = n.alloc == true,
		cost = n.alloc and 0 or n.path and #pathNodes(n) or nil, lines = lines, tones = tones, path = steps,
		pathIds = pathIds, dependIds = dependIds, refused = refusal(n), attributes = attributeChoices(n), attribute = n.alloc and n.isAttribute and n.dn or nil }
end

-- Passive search for the Passives tab: PoB's search, limited to passives the build has or can reach.
local typeOrder = { Keystone = 1, Notable = 2, Socket = 3 }
function commands.passive_search(p)
	local savedSearch = build.treeTab.viewer.searchStr -- the tree's own highlight is put back after this search
	local ids = searchNodes(p.text)
	local found = {}
	for _, id in ipairs(ids) do
		local n = build.spec.nodes[id]
		local ownClass = not n.ascendancyName or n.ascendancyName == build.spec.curAscendClassName
		if ownClass and n.dn and n.type ~= "ClassStart" and n.type ~= "AscendClassStart" and (n.alloc or n.path) then
			local name = n.dn:lower()
			local inName = true
			for w in p.text:lower():gmatch("%S+") do inName = inName and name:find(w, 1, true) ~= nil end
			found[#found + 1] = { n = n, weight = (n.alloc and 100 or 0) + (inName and 0 or 10) + (typeOrder[n.type] or 4), cost = n.alloc and 0 or #pathNodes(n) }
		end
	end
	table.sort(found, function(a, b)
		if a.weight ~= b.weight then return a.weight < b.weight end
		if a.cost ~= b.cost then return a.cost < b.cost end
		return a.n.id < b.n.id
	end)
	local r = array()
	for i = 1, math.min(#found, 40) do
		local a = found[i]
		local steps, needsAttribute = array(), false
		local converted = 0 -- the engine moves weapon-set passives on the path to the normal points
		for _, c in ipairs(not a.n.alloc and build.spec:GetEffectiveAllocationPath(a.n) or {}) do if c.alloc then converted = converted + 1 end end
		for _, c in ipairs(a.n.alloc and {} or pathNodes(a.n)) do
			if c ~= a.n then steps[#steps + 1] = c.dn end
			needsAttribute = needsAttribute or c.isAttribute == true
		end
		r[i] = { id = a.n.id, name = a.n.dn, type = a.n.type, ascendancy = a.n.ascendancyName, allocated = a.n.alloc == true, cost = a.cost,
			lines = passiveLines(a.n), path = steps, needsAttribute = needsAttribute, converted = converted }
	end
	searchNodes(savedSearch)
	return { list = r, total = #found }
end

function commands.passive_allocate(p)
	local spec = build.spec
	local n = spec.nodes[p.id]
	if not n or n.alloc then error("Esta passiva já está alocada ou não existe nesta árvore.", 0) end
	local why = refusal(n)
	if why then error(why, 0) end
	local newNodes = pathNodes(n)
	if #newNodes == 0 then error("Não há caminho até esta passiva.", 0) end
	-- An attribute passive needs its attribute chosen. Attribute passives only on the way keep the last attribute used (PoB's default,
	-- Strength at first) unless the screen sends one.
	local attributeNode = n.isAttribute and n
	for _, c in ipairs(attributeNode and {} or newNodes) do
		if c.isAttribute then attributeNode = c break end
	end
	if attributeNode and (p.attribute ~= nil or attributeNode == n) then
		local index = type(p.attribute) == "string" and spec:IsUnlockedAttributeForNodeId(attributeNode.id, p.attribute) and spec:GetAttributeIndexForNodeId(attributeNode.id, p.attribute) or 0
		if index == 0 then error("Escolha o atributo desta passiva.", 0) end
		spec.attributeIndex = index
		if attributeNode == n then spec:SwitchAttributeNode(n.id, index) end
	end
	spec:AllocNode(n)
	if not n.alloc then spec.hashOverrides[n.id] = nil end
	if not n.alloc then error("O motor não conseguiu alocar esta passiva.", 0) end
	build.itemsTab:PopulateSlots()
	recalculate()
	local r = state()
	r.added = #newNodes
	return r
end

-- Removes an allocated passive the way the PoB tree does on click: the nodes that only hang on it go too.
function commands.passive_remove(p)
	local spec = build.spec
	local n = spec.nodes[p.id]
	if not n or not n.alloc then error("Esta passiva não está alocada nesta árvore.", 0) end
	if n.type == "ClassStart" or n.type == "AscendClassStart" then error("A passiva inicial da classe não pode ser removida.", 0) end
	local why = refusal(n)
	if why then error(why, 0) end
	local before = 0
	for _ in pairs(spec.allocNodes) do before = before + 1 end
	if n.isAttribute then spec.hashOverrides[n.id] = nil end -- back to the generic Attribute passive, as PoB does
	spec:DeallocNode(n)
	if n.alloc then error("O motor não conseguiu remover esta passiva.", 0) end
	build.itemsTab:PopulateSlots()
	recalculate()
	local after = 0
	for _ in pairs(spec.allocNodes) do after = after + 1 end
	local r = state()
	r.removed = before - after
	return r
end

-- Changes the attribute of an attribute passive the build already has (PoB: right-click on it).
function commands.passive_attribute(p)
	local spec = build.spec
	local n = spec.nodes[p.id]
	if not n or not n.alloc or not n.isAttribute then error("Esta passiva não é de atributo ou não está na build.", 0) end
	local index = type(p.attribute) == "string" and spec:IsUnlockedAttributeForNodeId(n.id, p.attribute) and spec:GetAttributeIndexForNodeId(n.id, p.attribute) or 0
	if index == 0 then error("Escolha o atributo desta passiva.", 0) end
	spec:SwitchAttributeNode(n.id, index)
	spec.attributeIndex = index
	spec:BuildAllDependsAndPaths()
	build.itemsTab:PopulateSlots()
	recalculate()
	return state()
end

-- The tree commands follow the weapon set mode the screen has selected (p.mode).
-- A click on the tree sends p.tree = { have = stamp }: the new tree comes back in the same reply (r.tree), so the screen asks once.
for _, name in ipairs({ "tree", "passive_info", "passive_allocate", "passive_remove" }) do
	local command = commands[name]
	commands[name] = function(p)
		return inMode(p.mode, function()
			local r = command(p)
			if p.tree and name ~= "tree" then r.tree = commands.tree({ have = p.tree.have, mode = p.mode }) r.tree.mode = p.mode or 0 end
			return r
		end)
	end
end

---------------------------------------------------------------------------
-- Message loop
---------------------------------------------------------------------------

local function respond(t)
	io.write("@@", json.encode(t), "\n")
	io.flush()
end

-- "ready" tells the screen the engine has loaded.
respond({ ready = true })
for line in io.lines() do
	local p = json.decode(line)
	if p then
		local command = commands[p.command]
		local ok, r = xpcall(function() if not command then error("Pedido desconhecido.", 0) end return command(p) end,
			function(e) return type(e) == "string" and e or debug.traceback(tostring(e)) end)
		if not ok and p.command ~= "open" and lastXml then pcall(loadBuild, lastXml, lastName) end -- back to the last good state
		respond(ok and { n = p.n, ok = r } or { n = p.n, error = r })
	end
end
