-- Bridge between the app and the Path of Building engine. Runs after the official HeadlessWrapper.lua.
-- Reads one JSON request per line and answers with one line that starts with "@@".
-- It only calls engine functions: no damage or defence maths is done here.
--
-- Naming rule: the wire names (request names "pedido", reply keys, message keys) stay in Portuguese,
-- because the screen in app/screen depends on them. Everything else is English. Error texts are for the user, in Portuguese.

local json = require("dkjson")
local configVariables = require("Modules.ConfigOptions")
local main = __mainObject__.main

-- The engine writes numbers in Brazilian style: 216.852,5
main.thousandsSeparator, main.decimalSeparator = ".", ","

local commands = {}          -- wire name -> function(request)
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
				out[#out + 1] = { id = prefix .. "SkillDPS:" .. k.name .. (k.skillPart or ""), skill = k.name, grupo = "full", casas = 1,
					n = tonumber(string.format("%.1f", total)), texto = StripEscapes(build:FormatStat({ fmt = ".1f" }, total)) }
			end
		elseif s.stat then
			local v = actor.output[s.stat]
			if v and s.childStat then v = v[s.childStat] end
			if type(v) == "number" and not s.hideStat and (s.stat:match("MaximumHitTaken$") or (s.condFunc and s.condFunc(v, actor.output)) or (not s.condFunc and v ~= 0)) then
				local seen = v * ((s.pc or s.mod) and 100 or 1) - (s.mod and 100 or 0)
				local finite = seen == seen and math.abs(seen) ~= math.huge
				out[#out + 1] = {
					id = prefix .. s.stat .. (s.childStat or ""), rotulo = s.label, menorMelhor = s.lowerIsBetter,
					grupo = prefix ~= "" and "minion" or s.stat:match("^Full") and "full" or group == 0 and "dano" or "defesa",
					casas = tonumber(s.fmt:match("%.(%d)f")) or 0, sufixo = s.fmt:match("[df](.*)$"):gsub("%%%%", "%%"),
					n = finite and tonumber((string.format("%" .. s.fmt:match("^%+?(.-[df])"), seen))) or nil,
					texto = finite and StripEscapes(build:FormatStat(s, v, actor.output[s.overCapStat])) or "sem limite",
				}
			end
		elseif s.label and s.condFunc and s.condFunc(actor.output) then
			out[#out + 1] = { id = prefix .. s.labelStat, rotulo = s.label, grupo = "defesa", texto = actor.output[s.labelStat] .. "% (" .. s.val .. ")" }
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
	local supports = array()
	for _, s in ipairs(skill.supportList or {}) do
		local gem = s.srcInstance and s.srcInstance.gemData
		if not s.grantedEffect.fromItem then supports[#supports + 1] = gem and gem.name or s.grantedEffect.name end
	end
	local v = actor.output[showAverage and "CombinedAvg" or "CombinedDPS"] or 0
	return {
		nome = skill.activeEffect.grantedEffect.name, nivel = skill.activeEffect.level, suportes = supports,
		minion = env.minion and env.minion.minionData and env.minion.minionData.name,
		info = skill.infoMessage and StripEscapes(skill.infoMessage), info2 = skill.infoMessage2 and StripEscapes(skill.infoMessage2),
		desligada = skill.activeEffect.statSet.skillFlags.disable and StripEscapes(skill.disableReason or "") or nil,
		media = showAverage, n = tonumber(string.format("%.1f", v)), texto = StripEscapes(build:FormatStat({ fmt = ".1f" }, v)), bruto = v,
	}
end

-- Enemy settings: resistances, armour, evasion, level, boss type and the conditions that are set.
local function enemy()
	local tab = build.configTab
	local set = tab.configSets[tab.activeConfigSetId]
	local value = function(v) if set.input[v] ~= nil then return set.input[v] end return set.placeholder[v] end
	local r = { condicoes = array(), missoes = 0, nivel = build.calcsTab.mainEnv.enemyLevel,
		fogo = value("enemyFireResist"), gelo = value("enemyColdResist"), raio = value("enemyLightningResist"), caos = value("enemyChaosResist"),
		armour = value("enemyArmour"), evasion = value("enemyEvasion") }
	for _, d in ipairs(configVariables) do
		local v = d.var and set.input[d.var]
		if d.var == "enemyIsBoss" then
			for _, o in ipairs(d.list) do if o.val == v then r.tipo, r.tipoId = o.label, o.val end end
		elseif v ~= nil and v ~= tab.defaultState[d.var] and v ~= false and v ~= "" then
			if d.var:match("^quest") then
				r.missoes = r.missoes + 1
			else
				local text = v
				for _, o in ipairs(d.list or {}) do if o.val == v then text = o.label end end
				r.condicoes[#r.condicoes + 1] = { var = d.var, rotulo = StripEscapes(d.label or d.var), valor = text }
			end
		end
	end
	return r
end

---------------------------------------------------------------------------
-- Items, passives and lines that the engine leaves out of the calculation
---------------------------------------------------------------------------

local itemLineGroups = { "enchantModLines", "runeModLines", "classRequirementModLines", "implicitModLines", "explicitModLines" }

-- Lines of an item. "fora" marks a line the engine does not count.
local function itemLines(item)
	local lines = array()
	for _, group in ipairs(itemLineGroups) do
		for _, m in ipairs(item[group] or {}) do
			local t = item:CheckModLineVariant(m) and itemLib.formatModLine(m, false, true)
			if t then lines[#lines + 1] = { t = StripEscapes(t), fora = m.extra ~= nil or nil } end
		end
	end
	return lines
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
				if o then options[#options + 1] = { id = id, nome = o.name } end
			end
			table.sort(options, function(a, b) return a.nome < b.nome end)
			-- arm and leg slots only matter to someone who already has the piece
			if item or options[1] or not s.slotName:match("^Arm ") and not s.slotName:match("^Leg ") then r[#r + 1] = { slot = s.slotName, rotulo = StripEscapes(s.label or s.slotName), joia = s.nodeId ~= nil or s.slotName:match("Socket") ~= nil, opcoes = options,
				item = item and { id = item.id, nome = item.name, raridade = item.rarity, linhas = itemLines(item), texto = item:BuildRaw() } or nil } end
		end
	end
	return r
end

-- Lines of a passive node. "fora" marks a line the engine does not count.
local function passiveLines(node)
	local lines = array()
	for i, t in ipairs(node.sd or {}) do
		local m = node.mods and node.mods[i]
		lines[i] = { t = StripEscapes(t), fora = m and (m.extra ~= nil or not m.list) or nil }
	end
	return lines
end

-- Every line the engine does not count: item lines, passive lines, and gem errors or unsupported skills.
local function outsideAccount(items)
	local r = array()
	local function add(origin, lines)
		for _, l in ipairs(lines) do if l.fora then r[#r + 1] = { origin = origin, linha = l.t } end end
	end
	for _, e in ipairs(items) do if e.item then add(e.item.nome, e.item.linhas) end end
	local nodes = {}
	for _, n in pairs(build.spec.allocNodes) do nodes[#nodes + 1] = n end
	table.sort(nodes, function(a, b) return a.id < b.id end)
	for _, n in ipairs(nodes) do add(n.dn, passiveLines(n)) end
	for _, g in ipairs(build.skillsTab.socketGroupList) do
		for _, gem in ipairs(g.gemList) do
			local name = gem.nameSpec ~= "" and gem.nameSpec or "Gem"
			if gem.errMsg then r[#r + 1] = { origem = name, linha = StripEscapes(gem.errMsg) } end
			if gem.gemData and gem.gemData.grantedEffect.unsupported then r[#r + 1] = { origem = name, linha = "skill inteira" } end
		end
	end
	return r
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
	lastXml = build:SaveDB("copia")
	raiseEnginePrompt()
	-- Keys are the wire names the screen reads.
	return {
		nome = lastName, xml = lastXml, nivel = build.characterLevel, classe = spec.curClassName, ascendencia = spec.curAscendClassName,
		atributos = { Strength = env.player.output.Str, Dexterity = env.player.output.Dex, Intelligence = env.player.output.Int },
		pontos = points, arvore = treeVersions[spec.treeVersion].num, arvoreAtual = treeVersions[latestTreeVersion].num,
		skill = mainSkill(), inimigo = enemy(), numeros = nums, avisos = warnings, itens = items, fora = outsideAccount(items),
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

-- Path to a node: the nodes that are not allocated yet.
local function pathNodes(node)
	local r = array()
	for _, p in ipairs(node.path and build.spec:GetEffectiveAllocationPath(node) or {}) do if not p.alloc then r[#r + 1] = p end end
	return r
end

local function itemSlot(name)
	local s = build.itemsTab.slots[name]
	if not s then error("Espaço de item desconhecido: " .. tostring(name), 0) end
	return s
end

---------------------------------------------------------------------------
-- Requests from the screen (wire names: abrir, item_texto, item_trocar, arvore, passiva_buscar, passiva_alocar)
---------------------------------------------------------------------------

-- Opens a build. If it fails, the last good build is loaded again.
function commands.abrir(p)
	local previousXml, previousName = lastXml, lastName
	local ok, e = pcall(loadBuild, p.xml, p.nome)
	if not ok then
		if previousXml then loadBuild(previousXml, previousName) end
		error(e, 0)
	end
	lastName = p.nome
	local r = state()
	r.passivasPerdidas = lostPassives(p.xml)
	return r
end

-- novo = pasted item; without novo = edit of the item already in the slot
function commands.item_texto(p)
	local tab, s = build.itemsTab, itemSlot(p.slot)
	local ok, item = pcall(function() return new("Item"):Item(p.texto) end)
	if not ok or not item.base then
		error("O motor não reconheceu este item. Confira a linha Rarity, o nome e o tipo base, do jeito que o jogo copia.", 0)
	end
	local previous = tab.items[s.selItemId]
	if p.novo then item:NormaliseQuality() elseif previous then item.id = previous.id end
	item:BuildModList()
	if not tab:IsItemValidForSlot(item, s.slotName) then error("Este item não cabe em " .. p.slot .. ".", 0) end
	tab:AddItem(item, true)
	s:SetSelItemId(item.id)
	tab:PopulateSlots()
	recalculate()
	return state()
end

function commands.item_trocar(p)
	local tab, s = build.itemsTab, itemSlot(p.slot)
	if p.id ~= 0 and not (tab.items[p.id] and tab:IsItemValidForSlot(tab.items[p.id], s.slotName)) then
		error("Este item não cabe em " .. p.slot .. ".", 0)
	end
	s:SetSelItemId(p.id)
	tab:PopulateSlots()
	recalculate()
	return state()
end

-- Tree geometry and state, on the engine's own scale. The cost is left out when the engine finds no path.
-- "moldura" is the frame art the engine puts on the node (allocated, can allocate, free), in the engine's names.
-- "grupo", "orbita", "raio" and "angulo" give the arc geometry the engine draws between two nodes of the same group.
-- "oculta" marks a passive the engine does not draw because what unlocks it is missing (for example, the Oracle ones).
function commands.arvore()
	local nodes, tree = build.spec.nodes, build.spec.tree
	local backgrounds = array()
	local function classBackgroundRing(c) return c.background.bg and c.background.bg.width or 0 end
	for _, c in pairs(tree.classes) do
		local bg = c.background
		if bg then backgrounds[#backgrounds + 1] = { classe = c.name, imagem = bg.image, x = bg.x * tree.scaleImage, y = bg.y * tree.scaleImage, largura = bg.width, altura = bg.height, lado = 2 * bg.width, anel = 2 * classBackgroundRing(c), ativa = bg.active and bg.active.image or nil } end
	end
	local outNodes, links, roots, bounds = array(), array(), array(), {}
	for id, n in pairs(nodes) do
		if n.x then
			outNodes[#outNodes + 1] = { id = id, nome = n.dn, tipo = n.type, x = n.x, y = n.y, alocada = n.alloc == true, ascendencia = n.ascendancyName,
				custo = n.alloc and 0 or n.path and #pathNodes(n) or nil,
				oculta = not build.treeTab.viewer:checkUnlockConstraints(build, n) or nil,
				grupo = n.group and { x = n.group.x, y = n.group.y } or nil, orbita = n.group and n.o or nil,
				raio = n.group and tree.orbitRadii[n.o + 1] * tree.scaleImage or nil, angulo = n.angle,
				moldura = n.overlay and { alocada = n.overlay.alloc, pode = n.overlay.path, livre = n.overlay.unalloc, tamanho = n.size } or nil }
			bounds.minX, bounds.maxX = math.min(bounds.minX or n.x, n.x), math.max(bounds.maxX or n.x, n.x)
			bounds.minY, bounds.maxY = math.min(bounds.minY or n.y, n.y), math.max(bounds.maxY or n.y, n.y)
			local seen = {}
			for _, other in ipairs(n.linkedId) do
				if id < other and not seen[other] and nodes[other] and nodes[other].x then
					seen[other] = true
					links[#links + 1] = { id, other }
				end
			end
		end
	end
	for _, c in pairs(tree.classes) do roots[#roots + 1] = { classe = c.name, id = c.startNodeId, atual = c.name == build.spec.curClassName } end
	return { nos = outNodes, ligacoes = links, raiz = roots, fundos = backgrounds, limites = bounds, versao = build.spec.treeVersion, total = { nos = #outNodes, ligacoes = #links } }
end

-- Passive search: words must all appear in the name or the text. Results are sorted by: allocated, name match, type, cost, id. Up to 40 are returned.
local typeOrder = { Keystone = 1, Notable = 2, Socket = 3 }
function commands.passiva_buscar(p)
	local words = {}
	for w in p.texto:lower():gmatch("%S+") do words[#words + 1] = w end
	local found, total = {}, 0
	for _, n in pairs(build.spec.nodes) do
		local ownClass = not n.ascendancyName or n.ascendancyName == build.spec.curAscendClassName
		if ownClass and n.dn and n.type ~= "ClassStart" and n.type ~= "AscendClassStart" and (n.alloc or n.path) then
			local name, all = n.dn:lower(), (n.dn .. "\n" .. table.concat(n.sd or {}, "\n")):lower()
			local inName, match = true, #words > 0
			for _, w in ipairs(words) do
				inName = inName and name:find(w, 1, true) ~= nil
				match = match and all:find(w, 1, true) ~= nil
			end
			if match then
				found[#found + 1] = { n = n, weight = (n.alloc and 100 or 0) + (inName and 0 or 10) + (typeOrder[n.type] or 4), cost = n.alloc and 0 or #pathNodes(n) }
			end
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
		r[i] = { id = a.n.id, nome = a.n.dn, tipo = a.n.type, ascendencia = a.n.ascendancyName, alocada = a.n.alloc == true, custo = a.cost,
			linhas = passiveLines(a.n), caminho = steps, pedeAtributo = needsAttribute, convertidas = converted }
	end
	return { lista = r, total = #found }
end

function commands.passiva_alocar(p)
	local spec = build.spec
	local n = spec.nodes[p.id]
	if not n or n.alloc then error("Esta passiva já está alocada ou não existe nesta árvore.", 0) end
	local newNodes = pathNodes(n)
	if #newNodes == 0 then error("Não há caminho até esta passiva.", 0) end
	for _, c in ipairs(newNodes) do
		if c.isAttribute then spec.attributeIndex = spec:GetAttributeIndexForNodeId(c.id, p.atributo) break end
	end
	spec:AllocNode(n)
	if not n.alloc then error("O motor não conseguiu alocar esta passiva.", 0) end
	build.itemsTab:PopulateSlots()
	recalculate()
	local r = state()
	r.alocadas = #newNodes
	return r
end

---------------------------------------------------------------------------
-- Message loop
---------------------------------------------------------------------------

local function respond(t)
	io.write("@@", json.encode(t), "\n")
	io.flush()
end

-- "pronto" = ready. The screen waits for it.
respond({ pronto = true })
for line in io.lines() do
	local p = json.decode(line)
	if p then
		local command = commands[p.pedido]
		local ok, r = xpcall(function() if not command then error("Pedido desconhecido.", 0) end return command(p) end,
			function(e) return type(e) == "string" and e or debug.traceback(tostring(e)) end)
		if not ok and p.pedido ~= "abrir" and lastXml then pcall(loadBuild, lastXml, lastName) end -- back to the last good state
		respond(ok and { n = p.n, ok = r } or { n = p.n, erro = r })
	end
end
