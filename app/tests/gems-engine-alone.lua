-- Independent use of the official engine, with no app bridge.
local file = assert(io.open(BUILDS[1], "rb"))
loadBuildFromXML(file:read("*a"), "gems-test")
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
