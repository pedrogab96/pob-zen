-- O motor oficial sem o aplicativo: faz as mesmas mudanças por um caminho separado e imprime os números crus.
local function ler(arq) local f = assert(io.open(arq, "rb")); local x = f:read("*a"); f:close() return (x:gsub("\r\n", "\n")) end
local function mostrar(etapa)
	build.buildFlag = true; runCallback("OnFrame")
	for k, v in pairs(build.calcsTab.mainOutput) do
		if type(v) == "number" then print(string.format("RESULT\t%s\t%s\t%.17g", etapa, k, v)) end
	end
end
loadBuildFromXML(ler(BUILDS[1]), "a"); mostrar("base")
local slot = build.itemsTab.slots["Gloves"]
local it = new("Item"):Item(build.itemsTab.items[slot.selItemId]:BuildRaw() .. "\n+50 to maximum Energy Shield\n-20% to Fire Resistance")
build.itemsTab:AddItem(it, true); slot:SetSelItemId(it.id); build.itemsTab:PopulateSlots(); mostrar("item")
for _, n in pairs(build.spec.nodes) do
	if n.dn == "Energise" and not n.alloc then build.spec:AllocNode(n) break end
end
mostrar("passiva")
build.itemsTab.slots["Ring 2"]:SetSelItemId(0); build.itemsTab:PopulateSlots(); mostrar("troca")
if BUILDS[2] then loadBuildFromXML(ler(BUILDS[2]), "b"); mostrar("reaberta") end
