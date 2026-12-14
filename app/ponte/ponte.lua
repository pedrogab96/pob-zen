-- Ponte entre o aplicativo e o motor do PoB. Roda depois do HeadlessWrapper.lua oficial.
-- Lê um pedido JSON por linha e responde numa linha que começa com "@@".
-- Só usa funções do motor: nenhuma conta de dano ou defesa é feita aqui.
local json = require("dkjson")
local varList = require("Modules.ConfigOptions")
local main = __mainObject__.main
-- O próprio motor escreve os números no jeito brasileiro: 216.852,5
main.thousandsSeparator, main.decimalSeparator = ".", ","

local pedidos, ultimoXml, ultimoNome = {}, nil, nil
local lista = function(t) return setmetatable(t or {}, { __jsontype = "array" }) end

local function falhaDoMotor()
	local msg = __mainObject__.promptMsg
	__mainObject__.promptMsg = nil
	if msg then error(StripEscapes(msg):match("^Error:%s*(.-)%s*Press Enter") or StripEscapes(msg), 0) end
end

local function recalcular()
	local nivel = build.characterLevel
	build.buildFlag = true
	runCallback("OnFrame")
	if build.characterLevel ~= nivel then -- nível automático muda depois da conta
		build.buildFlag = true
		runCallback("OnFrame")
	end
	falhaDoMotor()
end

local function carregar(xml, nome)
	if not xml:find("<PathOfBuilding2[%s>]") then
		error("Este arquivo não é uma build de Path of Exile 2 no formato do Path of Building.", 0)
	end
	loadBuildFromXML(xml, nome)
	falhaDoMotor()
	if not build.targetVersion then error("Esta build é antiga demais. Abra e converta no Path of Building primeiro.", 0) end
	recalcular()
end

-- Mesma escolha de linhas que o motor faz no painel lateral dele (buildMode:AddDisplayStatList).
-- Só muda o maior golpe: o motor junta os três elementos quando são iguais, aqui ficam sempre separados para o antes e depois bater.
local function numeros(saida, stats, ator, prefixo)
	local grupo = 0
	for _, s in ipairs(stats) do
		if s.label == "Elemental Max Hit" or s.flag and not ator.mainSkill.activeEffect.statSet.skillFlags[s.flag] then
			-- não vale para esta skill
		elseif s.stat == "SkillDPS" then
			for _, k in ipairs(ator.output.SkillDPS or {}) do
				local total = k.dps * (k.count or 1)
				saida[#saida + 1] = { id = prefixo .. "SkillDPS:" .. k.name .. (k.skillPart or ""), skill = k.name, grupo = "full", casas = 1,
					n = tonumber(string.format("%.1f", total)), texto = StripEscapes(build:FormatStat({ fmt = ".1f" }, total)) }
			end
		elseif s.stat then
			local v = ator.output[s.stat]
			if v and s.childStat then v = v[s.childStat] end
			if type(v) == "number" and not s.hideStat and (s.stat:match("MaximumHitTaken$") or (s.condFunc and s.condFunc(v, ator.output)) or (not s.condFunc and v ~= 0)) then
				local visto = v * ((s.pc or s.mod) and 100 or 1) - (s.mod and 100 or 0)
				local finito = visto == visto and math.abs(visto) ~= math.huge
				saida[#saida + 1] = {
					id = prefixo .. s.stat .. (s.childStat or ""), rotulo = s.label, menorMelhor = s.lowerIsBetter,
					grupo = prefixo ~= "" and "minion" or s.stat:match("^Full") and "full" or grupo == 0 and "dano" or "defesa",
					casas = tonumber(s.fmt:match("%.(%d)f")) or 0, sufixo = s.fmt:match("[df](.*)$"):gsub("%%%%", "%%"),
					n = finito and tonumber((string.format("%" .. s.fmt:match("^%+?(.-[df])"), visto))) or nil,
					texto = finito and StripEscapes(build:FormatStat(s, v, ator.output[s.overCapStat])) or "sem limite",
				}
			end
		elseif s.label and s.condFunc and s.condFunc(ator.output) then
			saida[#saida + 1] = { id = prefixo .. s.labelStat, rotulo = s.label, grupo = "defesa", texto = ator.output[s.labelStat] .. "% (" .. s.val .. ")" }
		elseif not s.label then
			grupo = grupo + 1
		end
	end
end

local function skillPrincipal()
	local env = build.calcsTab.mainEnv
	local ator = env.minion or env.player
	local ms = env.player.mainSkill
	local media = ator.mainSkill.activeEffect.statSet.skillFlags.showAverage
	local suportes = lista()
	for _, s in ipairs(ms.supportList or {}) do
		local gema = s.srcInstance and s.srcInstance.gemData
		if not s.grantedEffect.fromItem then suportes[#suportes + 1] = gema and gema.name or s.grantedEffect.name end
	end
	local v = ator.output[media and "CombinedAvg" or "CombinedDPS"] or 0
	return {
		nome = ms.activeEffect.grantedEffect.name, nivel = ms.activeEffect.level, suportes = suportes,
		minion = env.minion and env.minion.minionData and env.minion.minionData.name,
		info = ms.infoMessage and StripEscapes(ms.infoMessage), info2 = ms.infoMessage2 and StripEscapes(ms.infoMessage2),
		desligada = ms.activeEffect.statSet.skillFlags.disable and StripEscapes(ms.disableReason or "") or nil,
		media = media, n = tonumber(string.format("%.1f", v)), texto = StripEscapes(build:FormatStat({ fmt = ".1f" }, v)), bruto = v,
	}
end

local function inimigo()
	local tab = build.configTab
	local set = tab.configSets[tab.activeConfigSetId]
	local valor = function(v) if set.input[v] ~= nil then return set.input[v] end return set.placeholder[v] end
	local r = { condicoes = lista(), missoes = 0, nivel = build.calcsTab.mainEnv.enemyLevel,
		fogo = valor("enemyFireResist"), gelo = valor("enemyColdResist"), raio = valor("enemyLightningResist"), caos = valor("enemyChaosResist"),
		armour = valor("enemyArmour"), evasion = valor("enemyEvasion") }
	for _, d in ipairs(varList) do
		local v = d.var and set.input[d.var]
		if d.var == "enemyIsBoss" then
			for _, o in ipairs(d.list) do if o.val == v then r.tipo, r.tipoId = o.label, o.val end end
		elseif v ~= nil and v ~= tab.defaultState[d.var] and v ~= false and v ~= "" then
			if d.var:match("^quest") then
				r.missoes = r.missoes + 1
			else
				local texto = v
				for _, o in ipairs(d.list or {}) do if o.val == v then texto = o.label end end
				r.condicoes[#r.condicoes + 1] = { var = d.var, rotulo = StripEscapes(d.label or d.var), valor = texto }
			end
		end
	end
	return r
end

local gruposDeLinhas = { "enchantModLines", "runeModLines", "classRequirementModLines", "implicitModLines", "explicitModLines" }
local function linhasDoItem(it)
	local linhas = lista()
	for _, g in ipairs(gruposDeLinhas) do
		for _, m in ipairs(it[g] or {}) do
			local t = it:CheckModLineVariant(m) and itemLib.formatModLine(m, false, true)
			if t then linhas[#linhas + 1] = { t = StripEscapes(t), fora = m.extra ~= nil or nil } end
		end
	end
	return linhas
end

local function espacos()
	build.itemsTab:UpdateSockets() -- sem isto, a primeira build aberta mostra espaços de joia que ela não tem
	local r = lista()
	for _, s in ipairs(build.itemsTab.orderedSlots) do
		if not s.inactive and s:IsShown() then
			local it = build.itemsTab.items[s.selItemId]
			local op = lista()
			for _, id in ipairs(s.items) do
				local o = build.itemsTab.items[id]
				if o then op[#op + 1] = { id = id, nome = o.name } end
			end
			table.sort(op, function(a, b) return a.nome < b.nome end)
			-- braço e perna só interessam a quem já tem a peça
			if it or op[1] or not s.slotName:match("^Arm ") and not s.slotName:match("^Leg ") then r[#r + 1] = { slot = s.slotName, rotulo = StripEscapes(s.label or s.slotName), joia = s.nodeId ~= nil or s.slotName:match("Socket") ~= nil, opcoes = op,
				item = it and { id = it.id, nome = it.name, raridade = it.rarity, linhas = linhasDoItem(it), texto = it:BuildRaw() } or nil } end
		end
	end
	return r
end

local function linhasDaPassiva(n)
	local linhas = lista()
	for i, t in ipairs(n.sd or {}) do
		local m = n.mods and n.mods[i]
		linhas[i] = { t = StripEscapes(t), fora = m and (m.extra ~= nil or not m.list) or nil }
	end
	return linhas
end

local function foraDaConta(itens)
	local r = lista()
	local function junta(origem, linhas)
		for _, l in ipairs(linhas) do if l.fora then r[#r + 1] = { origem = origem, linha = l.t } end end
	end
	for _, e in ipairs(itens) do if e.item then junta(e.item.nome, e.item.linhas) end end
	local nos = {}
	for _, n in pairs(build.spec.allocNodes) do nos[#nos + 1] = n end
	table.sort(nos, function(a, b) return a.id < b.id end)
	for _, n in ipairs(nos) do junta(n.dn, linhasDaPassiva(n)) end
	for _, g in ipairs(build.skillsTab.socketGroupList) do
		for _, gema in ipairs(g.gemList) do
			local nome = gema.nameSpec ~= "" and gema.nameSpec or "Gem"
			if gema.errMsg then r[#r + 1] = { origem = nome, linha = StripEscapes(gema.errMsg) } end
			if gema.gemData and gema.gemData.grantedEffect.unsupported then r[#r + 1] = { origem = nome, linha = "skill inteira" } end
		end
	end
	return r
end

local function estado()
	local env, spec = build.calcsTab.mainEnv, build.spec
	local nums, pontos, avisos = lista(), lista(), lista()
	if env.minion then numeros(nums, build.minionDisplayStats, env.minion, "minion:") end
	numeros(nums, build.displayStats, env.player, "")
	for u, m in StripEscapes(build.controls.pointDisplay.str):gmatch("(%d+)%s*/%s*(%d+)") do pontos[#pontos + 1] = { tonumber(u), tonumber(m) } end
	for _, a in ipairs(build.controls.warnings.lines) do avisos[#avisos + 1] = StripEscapes(a) end
	local itens = espacos()
	ultimoXml = build:SaveDB("copia")
	falhaDoMotor()
	return {
		nome = ultimoNome, xml = ultimoXml, nivel = build.characterLevel, classe = spec.curClassName, ascendencia = spec.curAscendClassName,
		atributos = { Strength = env.player.output.Str, Dexterity = env.player.output.Dex, Intelligence = env.player.output.Int },
		pontos = pontos, arvore = treeVersions[spec.treeVersion].num, arvoreAtual = treeVersions[latestTreeVersion].num,
		skill = skillPrincipal(), inimigo = inimigo(), numeros = nums, avisos = avisos, itens = itens, fora = foraDaConta(itens),
	}
end

-- Passivas gravadas no arquivo que o motor deixou de fora: não existem na árvore ou não se ligam ao resto.
local function passivasPerdidas(xml)
	local spec, i, r = build.spec, 0, lista()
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

function pedidos.abrir(p)
	local anteriorXml, anteriorNome = ultimoXml, ultimoNome
	local ok, e = pcall(carregar, p.xml, p.nome)
	if not ok then
		if anteriorXml then carregar(anteriorXml, anteriorNome) end
		error(e, 0)
	end
	ultimoNome = p.nome
	local r = estado()
	r.passivasPerdidas = passivasPerdidas(p.xml)
	return r
end

local function espaco(nome)
	local s = build.itemsTab.slots[nome]
	if not s then error("Espaço de item desconhecido: " .. tostring(nome), 0) end
	return s
end

-- novo = item colado; sem novo = edição do item que está no espaço
function pedidos.item_texto(p)
	local tab, s = build.itemsTab, espaco(p.slot)
	local ok, it = pcall(function() return new("Item"):Item(p.texto) end)
	if not ok or not it.base then
		error("O motor não reconheceu este item. Confira a linha Rarity, o nome e o tipo base, do jeito que o jogo copia.", 0)
	end
	local antigo = tab.items[s.selItemId]
	if p.novo then it:NormaliseQuality() elseif antigo then it.id = antigo.id end
	it:BuildModList()
	if not tab:IsItemValidForSlot(it, s.slotName) then error("Este item não cabe em " .. p.slot .. ".", 0) end
	tab:AddItem(it, true)
	s:SetSelItemId(it.id)
	tab:PopulateSlots()
	recalcular()
	return estado()
end

function pedidos.item_trocar(p)
	local tab, s = build.itemsTab, espaco(p.slot)
	if p.id ~= 0 and not (tab.items[p.id] and tab:IsItemValidForSlot(tab.items[p.id], s.slotName)) then
		error("Este item não cabe em " .. p.slot .. ".", 0)
	end
	s:SetSelItemId(p.id)
	tab:PopulateSlots()
	recalcular()
	return estado()
end

local function caminho(n)
	local r = lista()
	for _, p in ipairs(n.path and build.spec:GetEffectiveAllocationPath(n) or {}) do if not p.alloc then r[#r + 1] = p end end
	return r
end

-- Só geometria e estado da árvore, na escala do motor. O custo fica de fora quando o motor não acha caminho.
-- "moldura" diz qual arte de moldura o PoB põe no nó (alocada, pode alocar, livre), nos nomes do motor.
-- "grupo", "orbita", "raio" e "angulo" dão a geometria do arco que o PoB desenha entre dois nós do mesmo grupo.
-- "oculta" marca a passiva que o PoB não desenha porque falta o que a libera (por exemplo, as da Oracle).
function pedidos.arvore()
	local nodes, tree = build.spec.nodes, build.spec.tree
	local fundos = lista()
	local function class_bg_bg(c) return c.background.bg and c.background.bg.width or 0 end
	for _, c in pairs(tree.classes) do
		local bg = c.background
		if bg then fundos[#fundos + 1] = { classe = c.name, imagem = bg.image, x = bg.x * tree.scaleImage, y = bg.y * tree.scaleImage, largura = bg.width, altura = bg.height, lado = 2 * bg.width, anel = 2 * class_bg_bg(c), ativa = bg.active and bg.active.image or nil } end
	end
	local nos, ligacoes, raiz, l = lista(), lista(), lista(), {}
	for id, n in pairs(nodes) do
		if n.x then
			nos[#nos + 1] = { id = id, nome = n.dn, tipo = n.type, x = n.x, y = n.y, alocada = n.alloc == true, ascendencia = n.ascendancyName,
				custo = n.alloc and 0 or n.path and #caminho(n) or nil,
				oculta = not build.treeTab.viewer:checkUnlockConstraints(build, n) or nil,
				grupo = n.group and { x = n.group.x, y = n.group.y } or nil, orbita = n.group and n.o or nil,
				raio = n.group and tree.orbitRadii[n.o + 1] * tree.scaleImage or nil, angulo = n.angle,
				moldura = n.overlay and { alocada = n.overlay.alloc, pode = n.overlay.path, livre = n.overlay.unalloc, tamanho = n.size } or nil }
			l.minX, l.maxX = math.min(l.minX or n.x, n.x), math.max(l.maxX or n.x, n.x)
			l.minY, l.maxY = math.min(l.minY or n.y, n.y), math.max(l.maxY or n.y, n.y)
			local vistos = {}
			for _, outro in ipairs(n.linkedId) do
				if id < outro and not vistos[outro] and nodes[outro] and nodes[outro].x then
					vistos[outro] = true
					ligacoes[#ligacoes + 1] = { id, outro }
				end
			end
		end
	end
	for _, c in pairs(tree.classes) do raiz[#raiz + 1] = { classe = c.name, id = c.startNodeId, atual = c.name == build.spec.curClassName } end
	return { nos = nos, ligacoes = ligacoes, raiz = raiz, fundos = fundos, limites = l, versao = build.spec.treeVersion, total = { nos = #nos, ligacoes = #ligacoes } }
end

local ordem = { Keystone = 1, Notable = 2, Socket = 3 }
function pedidos.passiva_buscar(p)
	local palavras = {}
	for w in p.texto:lower():gmatch("%S+") do palavras[#palavras + 1] = w end
	local achados, total = {}, 0
	for _, n in pairs(build.spec.nodes) do
		local propria = not n.ascendancyName or n.ascendancyName == build.spec.curAscendClassName
		if propria and n.dn and n.type ~= "ClassStart" and n.type ~= "AscendClassStart" and (n.alloc or n.path) then
			local nome, tudo = n.dn:lower(), (n.dn .. "\n" .. table.concat(n.sd or {}, "\n")):lower()
			local noNome, bate = true, #palavras > 0
			for _, w in ipairs(palavras) do
				noNome = noNome and nome:find(w, 1, true) ~= nil
				bate = bate and tudo:find(w, 1, true) ~= nil
			end
			if bate then
				achados[#achados + 1] = { n = n, peso = (n.alloc and 100 or 0) + (noNome and 0 or 10) + (ordem[n.type] or 4), custo = n.alloc and 0 or #caminho(n) }
			end
		end
	end
	table.sort(achados, function(a, b)
		if a.peso ~= b.peso then return a.peso < b.peso end
		if a.custo ~= b.custo then return a.custo < b.custo end
		return a.n.id < b.n.id
	end)
	local r = lista()
	for i = 1, math.min(#achados, 40) do
		local a = achados[i]
		local passos, pedeAtributo = lista(), false
		local convertidas = 0 -- o motor passa para os pontos normais as passivas de conjunto de armas que ficam no caminho
		for _, c in ipairs(not a.n.alloc and build.spec:GetEffectiveAllocationPath(a.n) or {}) do if c.alloc then convertidas = convertidas + 1 end end
		for _, c in ipairs(a.n.alloc and {} or caminho(a.n)) do
			if c ~= a.n then passos[#passos + 1] = c.dn end
			pedeAtributo = pedeAtributo or c.isAttribute == true
		end
		r[i] = { id = a.n.id, nome = a.n.dn, tipo = a.n.type, ascendencia = a.n.ascendancyName, alocada = a.n.alloc == true, custo = a.custo,
			linhas = linhasDaPassiva(a.n), caminho = passos, pedeAtributo = pedeAtributo, convertidas = convertidas }
	end
	return { lista = r, total = #achados }
end

function pedidos.passiva_alocar(p)
	local spec = build.spec
	local n = spec.nodes[p.id]
	if not n or n.alloc then error("Esta passiva já está alocada ou não existe nesta árvore.", 0) end
	local novos = caminho(n)
	if #novos == 0 then error("Não há caminho até esta passiva.", 0) end
	for _, c in ipairs(novos) do
		if c.isAttribute then spec.attributeIndex = spec:GetAttributeIndexForNodeId(c.id, p.atributo) break end
	end
	spec:AllocNode(n)
	if not n.alloc then error("O motor não conseguiu alocar esta passiva.", 0) end
	build.itemsTab:PopulateSlots()
	recalcular()
	local r = estado()
	r.alocadas = #novos
	return r
end

local function responder(t)
	io.write("@@", json.encode(t), "\n")
	io.flush()
end

responder({ pronto = true })
for linha in io.lines() do
	local p = json.decode(linha)
	if p then
		local f = pedidos[p.pedido]
		local ok, r = xpcall(function() if not f then error("Pedido desconhecido.", 0) end return f(p) end,
			function(e) return type(e) == "string" and e or debug.traceback(tostring(e)) end)
		if not ok and p.pedido ~= "abrir" and ultimoXml then pcall(carregar, ultimoXml, ultimoNome) end -- volta ao último estado bom
		responder(ok and { n = p.n, ok = r } or { n = p.n, erro = r })
	end
end
