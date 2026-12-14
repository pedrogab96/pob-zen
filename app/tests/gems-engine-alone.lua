-- Independent use of the official engine, with no app bridge.
local file = assert(io.open(BUILDS[1], "rb"))
local original = file:read("*a")
loadBuildFromXML(original, "gems-test")
file:close()
local function output(step)
	build.buildFlag = true; runCallback("OnFrame")
	for key, value in pairs(build.calcsTab.mainOutput) do
		if type(value) == "number" then print(string.format("RESULT\t%s\t%s\t%.17g", step, key, value)) end
	end
end
output("base")
local group = build.skillsTab.socketGroupList[build.mainSocketGroup]
local comet, support
for _, gem in ipairs(group.gemList) do
	if gem.nameSpec == "Comet" then comet = gem end
	if gem.nameSpec == "Supercritical" then support = gem end
end
comet.level = 20; build.skillsTab:ProcessSocketGroup(group); output("level")
comet.quality = 0; build.skillsTab:ProcessSocketGroup(group); output("quality")
support.enabled = false; build.skillsTab:ProcessSocketGroup(group); output("disabled")

loadBuildFromXML(original, "gems-test"); build.buildFlag = true; runCallback("OnFrame")
group = build.skillsTab.socketGroupList[build.mainSocketGroup]
local selectedId = BUILDS[2]:gsub("\\", "/"):match("(Metadata/Items/Gems/.*)$")
local data = assert(build.data.gems[selectedId])
local function instance()
	return { gemId = selectedId, nameSpec = data.name, level = build.skillsTab:ProcessGemLevel(data), quality = 0,
		enabled = true, enableGlobal1 = true, enableGlobal2 = true, count = 1, corrupted = false, corruptLevel = 0 }
end
table.insert(group.gemList, instance()); build.skillsTab:ProcessSocketGroup(group); output("added")
table.remove(group.gemList); build.skillsTab:ProcessSocketGroup(group); output("removed")
for index, gem in ipairs(group.gemList) do if gem.nameSpec == "Supercritical" then group.gemList[index] = instance(); break end end
build.skillsTab:ProcessSocketGroup(group); output("replaced")
loadBuildFromXML(original, "gems-test"); build.buildFlag = true; runCallback("OnFrame")
group = build.skillsTab.socketGroupList[build.mainSocketGroup]
for index, gem in ipairs(group.gemList) do if gem.nameSpec == "Comet" then table.remove(group.gemList, index); break end end
build.skillsTab:ProcessSocketGroup(group); output("removedMain")
