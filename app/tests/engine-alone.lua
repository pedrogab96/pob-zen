-- The official engine running alone, without the app: makes the same changes through a separate path and prints the raw numbers.
local function readFile(path) local f = assert(io.open(path, "rb")); local x = f:read("*a"); f:close() return (x:gsub("\r\n", "\n")) end

local function printNumbers(step)
	build.buildFlag = true; runCallback("OnFrame")
	for k, v in pairs(build.calcsTab.mainOutput) do
		if type(v) == "number" then print(string.format("RESULT\t%s\t%s\t%.17g", step, k, v)) end
	end
end

loadBuildFromXML(readFile(BUILDS[1]), "a"); printNumbers("base")
-- Jewel ring sizes of this build's tree, as the tree draws them (radius times the distance multiplier).
for _, r in ipairs(build.data.jewelRadius) do
	if r.label ~= "Variable" then print(string.format("RESULT\trings\t%s\t%.17g", r.label, r.outer * build.data.gameConstants["PassiveTreeJewelDistanceMultiplier"])) end
end

local slot = build.itemsTab.slots["Gloves"]
local item = new("Item"):Item(build.itemsTab.items[slot.selItemId]:BuildRaw() .. "\n+50 to maximum Energy Shield\n-20% to Fire Resistance")
build.itemsTab:AddItem(item, true); slot:SetSelItemId(item.id); build.itemsTab:PopulateSlots(); printNumbers("item")

for _, n in pairs(build.spec.nodes) do
	if n.dn == "Energise" and not n.alloc then build.spec:AllocNode(n) break end
end
printNumbers("passive")

build.itemsTab.slots["Ring 2"]:SetSelItemId(0); build.itemsTab:PopulateSlots(); printNumbers("swap")

if BUILDS[2] then loadBuildFromXML(readFile(BUILDS[2]), "b"); printNumbers("reopened") end
