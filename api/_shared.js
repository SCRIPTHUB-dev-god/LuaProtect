// Shared server helpers for the loader API and file route.
import { randomBytes } from "node:crypto";

export const SITE_URL = "https://luau-pro.vercel.app";

const INVITE_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

// Discord-invite style id: fixed 20 characters, mixed letters and numbers.
export function inviteId(length = 20) {
  let id = "";
  while (id.length < length) {
    const bytes = randomBytes(length - id.length);
    for (const byte of bytes) {
      if (byte >= 248) continue;
      id += INVITE_ALPHABET[byte % INVITE_ALPHABET.length];
      if (id.length === length) break;
    }
  }
  return id;
}

export function loadstringFor(id) {
  return 'loadstring(game:HttpGet("' + SITE_URL + "/files/v1/" + id + '.lua"))()';
}

export function publicLoader(loader) {
  const id = loader.proId || loader.id;
  return {
    id,
    name: loader.name,
    projectId: loader.projectId || null,
    supportAll: Boolean(loader.supportAll),
    placeIds: Array.isArray(loader.placeIds) ? loader.placeIds : [],
    createdAt: loader.createdAt,
    enablePrint: loader.enablePrint !== false,
    keyRequired: false,
    url: SITE_URL + "/files/v1/" + id + ".lua",
    loadstring: loadstringFor(id),
  };
}

export function publicProject(project) {
  const loaders = Array.isArray(project.loaders) ? project.loaders : [];
  return {
    id: project.id,
    name: project.name,
    type: project.type || "universal",
    placeIds: Array.isArray(project.placeIds) ? project.placeIds : [],
    fallbackType: project.fallbackType || "kick",
    fallbackText: project.fallbackText || "",
    keyless: project.keyless !== false,
    createdAt: project.createdAt,
    loaderCount: loaders.length,
    loaders: loaders.map(publicLoader),
    url: SITE_URL + "/files/v1/" + project.id + ".lua",
    loadstring: loadstringFor(project.id),
  };
}

export function slugify(name) {
  const slug = String(name || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "loader";
}

export async function parseJsonBody(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.trim()) return JSON.parse(req.body);

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString("utf8").trim();
  return text ? JSON.parse(text) : {};
}

export function setNoStore(res) {
  res.setHeader("Cache-Control", "no-store, max-age=0");
}

export function sendError(res, status, message) {
  return res.status(status).json({ error: message });
}

export function requireAdmin() {
  return true;
}

export function isBrowserRequest(req) {
  const headers = req.headers || {};
  const accept = String(headers.accept || "");
  return (
    accept.includes("text/html") ||
    headers["sec-fetch-mode"] === "navigate" ||
    headers["sec-fetch-dest"] === "document"
  );
}

// Saringan bot males dari User-Agent bawaan library fetch.
// Ini bukan tembok, labelnya bisa diganti.
export function isBlockedBotRequest(req) {
  const userAgent = String(req.headers?.["user-agent"] || "").toLowerCase();
  const blocked = [
    "python-requests",
    "aiohttp",
    "node-fetch",
    "axios",
    "undici",
    "curl/",
    "wget/",
    "discordbot",
    "go-http-client",
    "okhttp",
  ];
  return blocked.some((name) => userAgent.includes(name));
}

export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

// Daftar nama fungsi UNC klasik yang dicek keberadaannya di executor.
const UNC_FUNCTIONS = [
  "checkcaller", "clonefunction", "hookfunction", "hookmetamethod",
  "iscclosure", "islclosure", "loadstring", "newcclosure",
  "debug.getconstant", "debug.getconstants", "debug.getproto", "debug.getprotos",
  "debug.getstack", "debug.getupvalue", "debug.getupvalues", "debug.setconstant",
  "debug.setstack", "debug.setupvalue", "cleardrawcache", "getrenderproperty",
  "isrenderobj", "setrenderproperty", "base64decode", "base64encode",
  "lz4compress", "lz4decompress", "getgc", "getgenv",
  "getrenv", "appendfile", "delfile", "delfolder",
  "getcustomasset", "isfile", "isfolder", "listfiles",
  "loadfile", "makefolder", "readfile", "writefile",
  "cloneref", "compareinstances", "fireclickdetector", "fireproximityprompt",
  "firetouchinterest", "getcallbackvalue", "gethui", "getinstances",
  "getnilinstances", "getnamecallmethod", "getrawmetatable", "isreadonly",
  "setrawmetatable", "setreadonly", "identifyexecutor", "request",
  "gethiddenproperty", "getthreadidentity", "isscriptable", "sethiddenproperty",
  "setscriptable", "setthreadidentity", "getcallingscript", "getloadedmodules",
  "getrunningscripts", "getscriptbytecode", "getscriptclosure", "getscripthash",
  "getscripts", "getsenv", "getconnections", "cache.invalidate",
  "cache.iscached", "cache.replace", "crypt.encrypt", "crypt.decrypt",
  "crypt.generatebytes", "crypt.generatekey", "crypt.hash", "Drawing.new",
  "setclipboard", "queue_on_teleport", "WebSocket.connect",
];

// Daftar fungsi yang aktif dites sUNC. Di loader dicek keberadaannya saja,
const SUNC_FUNCTIONS = [
  "checkcaller", "clonefunction", "getfunctionhash", "hookfunction",
  "hookmetamethod", "iscclosure", "isexecutorclosure", "islclosure",
  "loadstring", "newcclosure", "restorefunction", "debug.getconstant",
  "debug.getconstants", "debug.getproto", "debug.getprotos", "debug.getstack",
  "debug.getupvalue", "debug.getupvalues", "debug.setconstant", "debug.setstack",
  "debug.setupvalue", "cleardrawcache", "getrenderproperty", "isrenderobj",
  "setrenderproperty", "base64decode", "base64encode", "lz4compress",
  "lz4decompress", "filtergc", "getgc", "getgenv",
  "getreg", "getrenv", "appendfile", "delfile",
  "delfolder", "getcustomasset", "isfile", "isfolder",
  "listfiles", "loadfile", "makefolder", "readfile",
  "writefile", "cloneref", "compareinstances", "fireclickdetector",
  "fireproximityprompt", "firetouchinterest", "getcallbackvalue", "gethui",
  "getinstances", "getnilinstances", "getnamecallmethod", "getrawmetatable",
  "isreadonly", "setrawmetatable", "setreadonly", "identifyexecutor",
  "request", "gethiddenproperty", "getthreadidentity", "isscriptable",
  "sethiddenproperty", "setscriptable", "setthreadidentity", "getcallingscript",
  "getloadedmodules", "getrunningscripts", "getscriptbytecode", "getscriptclosure",
  "getscriptfromthread", "getscripthash", "getscripts", "getsenv",
  "firesignal", "getconnections", "replicatesignal",
];
// bukan tes perilaku resmi sUNC yang berat dan cuma jalan di game testing.

export function executorIdentityFromData(data = {}) {
  const name = String(data.executor || data.executorName || "")
    .replace(/[^\w .-]+/g, "")
    .trim()
    .slice(0, 64);
  const version = String(data.version || data.executorVersion || "")
    .replace(/[^\w .-]+/g, "")
    .trim()
    .slice(0, 64);
  const unc = Number(data.unc);
  const sunc = Number(data.sunc);
  if (
    !name ||
    !Number.isFinite(unc) ||
    !Number.isFinite(sunc) ||
    unc < 90 ||
    sunc < 90 ||
    unc > 100 ||
    sunc > 100
  ) {
    return null;
  }
  return { name, version, unc, sunc };
}

function luaFunctionList(functions) {
  return functions.map((name) => JSON.stringify(name)).join(", ");
}

// Identitas executor dicek di proB dan proA. Executor harus punya
// identifyexecutor dan fungsi UNC serta sUNC minimal 90 persen.
function executorIdentityLua() {
  return `local EXECUTOR = (function()
    local envs = {}
    local function addEnv(env)
        if type(env) == "table" then
            envs[#envs + 1] = env
        end
    end
    if type(getgenv) == "function" then
        local okEnv, env = pcall(getgenv)
        if okEnv then
            addEnv(env)
        end
    end
    addEnv(_G)
    if type(getfenv) == "function" then
        local okEnv, env = pcall(getfenv, 0)
        if okEnv then
            addEnv(env)
        end
    end

    local aliases = {
        base64decode = { "crypt.base64decode" },
        base64encode = { "crypt.base64encode" },
        lz4compress = { "crypt.lz4compress" },
        lz4decompress = { "crypt.lz4decompress" },
        identifyexecutor = { "getexecutorname" },
        getthreadidentity = { "getidentity", "getthreadcontext" },
        setthreadidentity = { "setidentity", "setthreadcontext" },
        request = {
            "http_request",
            "syn.request",
            "fluxus.request",
            "http.request",
        },
    }

    local function resolvePath(path)
        for _, env in ipairs(envs) do
            local current = env
            local found = true
            for part in string.gmatch(path, "[^.]+") do
                if type(current) ~= "table" and type(current) ~= "userdata" then
                    found = false
                    break
                end
                local okValue, value = pcall(function()
                    return current[part]
                end)
                if not okValue or value == nil then
                    found = false
                    break
                end
                current = value
            end
            if found and type(current) == "function" then
                return current
            end
        end
        return nil
    end

    local function resolve(name)
        if name == "loadstring" and type(loadstring) == "function" then
            return loadstring
        end
        local fn = resolvePath(name)
        if fn then
            return fn
        end
        local list = aliases[name]
        if list then
            for _, alias in ipairs(list) do
                fn = resolvePath(alias)
                if fn then
                    return fn
                end
            end
        end
        return nil
    end

    local identify = resolve("identifyexecutor")
    if not identify then
        fail("executor identity is not supported")
    end
    local okIdentity, name, version = pcall(identify)
    if okIdentity and type(name) == "table" then
        version = name.version or name.Version
        name = name.name or name.Name
    end
    if not okIdentity or type(name) ~= "string" then
        fail("executor identity is not supported")
    end
    name = name:gsub("[^%w %-%._]", ""):gsub("^%s+", ""):gsub("%s+$", "")
    version = tostring(version or "")
        :gsub("[^%w %-%._]", "")
        :gsub("^%s+", "")
        :gsub("%s+$", "")
    if name == "" then
        fail("executor identity is not supported")
    end

    local function score(functions)
        local found = 0
        for _, functionName in ipairs(functions) do
            if resolve(functionName) then
                found = found + 1
            end
        end
        return math.floor((found / #functions) * 1000 + 0.5) / 10
    end

    local unc = score({ ${luaFunctionList(UNC_FUNCTIONS)} })
    local sunc = score({ ${luaFunctionList(SUNC_FUNCTIONS)} })
    if unc < 90 or sunc < 90 then
        fail(
            "executor UNC/sUNC support must be 90% or above (UNC "
                .. unc
                .. "%, sUNC "
                .. sunc
                .. "%)"
        )
    end

    return {
        name = name,
        version = version,
        unc = unc,
        sunc = sunc,
    }
end)()
`;
}

function watermarkMark(sessionId) {
  return [...Buffer.from(String(sessionId), "utf8")]
    .map((byte) => byte.toString(2).padStart(8, "0"))
    .join("")
    .replaceAll("0", "\u200b")
    .replaceAll("1", "\u200c");
}

// Watermark per sesi run. Ada yang kelihatan biar gampang cek,
// ada juga mark tidak kelihatan di comment buat dump mentah.
export function watermarkSource(source, sessionId) {
  const mark = watermarkMark(sessionId);
  const header = "-- luau-pro session " + sessionId + "\n--" + mark + "\n";
  const text = String(source || "");
  const directive = text.match(/^--!(?:strict|nonstrict|nocheck)[^\n]*\n/);
  const body = directive
    ? directive[0] + header + text.slice(directive[0].length)
    : header + text;
  return body + "\n--" + mark + "\n";
}

// proA.lua cek identitas executor, ambil main.lua dari server,
// terus run. Tidak ada token dan tidak ada kunci per menit.
export function proASource(loader) {
  const placeIds = Array.isArray(loader.placeIds) ? loader.placeIds : [];
  const supportedPlaces = placeIds
    .filter((placeId) => /^\d+$/.test(String(placeId)))
    .map((placeId) => "[" + String(placeId) + "] = true")
    .join(", ");
  const fallbackType = ["kick", "notif", "print", "warn"].includes(loader.fallbackType)
    ? loader.fallbackType
    : "kick";
  const fallbackText = String(loader.fallbackText || "This game is not supported.");

  return `-- proA.lua
-- proId: ${loader.proId}
local PRO_ID = "${loader.proId}"
local MAIN_URL = "${SITE_URL}/api/main"

local function fail(message)
    error("[proA] " .. tostring(message), 0)
end

if typeof(game) ~= "Instance" then
    fail("game is not available")
end

if typeof(loadstring) ~= "function" then
    fail("loadstring is not available")
end

${executorIdentityLua()}
local SUPPORT_ALL = ${loader.supportAll ? "true" : "false"}
local SUPPORTED_PLACE_IDS = { ${supportedPlaces} }
local FALLBACK_TYPE = ${JSON.stringify(fallbackType)}
local FALLBACK_TEXT = ${JSON.stringify(fallbackText)}

local function runFallback()
    if FALLBACK_TYPE == "kick" then
        local player = game:GetService("Players").LocalPlayer
        if player then
            player:Kick("luau pro fallback\\n" .. FALLBACK_TEXT)
        end
    elseif FALLBACK_TYPE == "notif" then
        pcall(function()
            game:GetService("StarterGui"):SetCore("SendNotification", {
                Title = "luau pro fallback",
                Text = FALLBACK_TEXT,
                Duration = 5,
            })
        end)
    elseif FALLBACK_TYPE == "print" then
        print(FALLBACK_TEXT)
    elseif FALLBACK_TYPE == "warn" then
        warn(FALLBACK_TEXT)
    end
end

if (next(SUPPORTED_PLACE_IDS) ~= nil
        and not SUPPORTED_PLACE_IDS[game.PlaceId])
    or (not SUPPORT_ALL and next(SUPPORTED_PLACE_IDS) == nil) then
    runFallback()
    return
end

local function urlEncode(value)
    return tostring(value):gsub("[^%w%-_%.~]", function(char)
        return string.format("%%%02X", string.byte(char))
    end)
end

local function fetchMain()
    local body = '{"proId":"' .. PRO_ID
        .. '","placeId":"' .. tostring(game.PlaceId)
        .. '","executor":"' .. EXECUTOR.name
        .. '","version":"' .. EXECUTOR.version
        .. '","unc":' .. EXECUTOR.unc
        .. ',"sunc":' .. EXECUTOR.sunc .. '}'
    local response = nil
    local requestFunction = (syn and syn.request) or http_request or request
        or (fluxus and fluxus.request) or (http and http.request)

    if requestFunction then
        local ok, result = pcall(requestFunction, {
            Url = MAIN_URL,
            Method = "POST",
            Headers = { ["Content-Type"] = "application/json" },
            Body = body,
        })
        if ok and result then
            local status = result.StatusCode or result.Status
                or result.statusCode
            local responseBody = result.Body or result.body
            if type(responseBody) == "string" and responseBody ~= ""
                and (status == nil or status == 200) then
                response = responseBody
            end
        end
    end

    if type(response) ~= "string" or response == "" then
        local url = MAIN_URL .. "?proId=" .. urlEncode(PRO_ID)
            .. "&placeId=" .. urlEncode(game.PlaceId)
            .. "&executor=" .. urlEncode(EXECUTOR.name)
            .. "&version=" .. urlEncode(EXECUTOR.version)
            .. "&unc=" .. urlEncode(EXECUTOR.unc)
            .. "&sunc=" .. urlEncode(EXECUTOR.sunc)
        local ok, result = pcall(function()
            return game:HttpGet(url)
        end)
        if ok then
            response = result
        end
    end

    if type(response) ~= "string" or response == "" then
        fail("could not fetch main.lua")
    end
    if response:sub(1, 4) == "ERR\\n" then
        fail(response:match("^ERR\\n([^\\r\\n]+)") or "main was rejected")
    end
    return response
end

local plain = fetchMain()
local enablePrint = ${loader.enablePrint === false ? "false" : "true"}
    and plain:sub(1, 1000):find(
        "--[[luau-pro-enable-print:false]]",
        1,
        true
    ) == nil

local mainFunction, loadError = loadstring(plain, "main.lua")
plain = nil
if type(collectgarbage) == "function" then
    pcall(collectgarbage, "collect")
end
if not mainFunction then
    fail(loadError)
end

if type(getfenv) == "function" then
    pcall(function()
        local mainEnv = getfenv(mainFunction)
        if type(mainEnv) == "table" then
            if type(mainEnv.loadstring) ~= "function" then
                mainEnv.loadstring = loadstring
            end
            if mainEnv.game == nil then
                mainEnv.game = game
            end
            if type(mainEnv.print) ~= "function" then
                mainEnv.print = print
            end
            if type(mainEnv.warn) ~= "function" then
                mainEnv.warn = warn
            end
            if mainEnv.task == nil then
                mainEnv.task = task
            end
            if type(mainEnv.getgenv) ~= "function"
                and type(getgenv) == "function" then
                mainEnv.getgenv = getgenv
            end
        end
    end)
end

local function loadLocalAssetFallback(selfOrAsset, asset)
    local value = asset
    if value == nil then
        value = selfOrAsset
    end
    local id = tostring(value)
    if id:match("^%d+$") then
        id = "rbxassetid://" .. id
    end
    local okObjects, objects = pcall(function()
        return game:GetObjects(id)
    end)
    if okObjects and type(objects) == "table" and objects[1] then
        return objects[1]
    end
    local numericId = tonumber(id:match("^rbxassetid://(%d+)$"))
    if numericId then
        local okLoad, loaded = pcall(function()
            return game:GetService("InsertService"):LoadAsset(numericId)
        end)
        if okLoad and loaded then
            local children = loaded:GetChildren()
            if #children == 1 then
                return children[1]
            end
            return loaded
        end
    end
    if okObjects then
        return objects
    end
    error(objects, 0)
end

local hookEnv = nil
if type(getgenv) == "function" then
    local okEnv, resultEnv = pcall(getgenv)
    if okEnv and type(resultEnv) == "table" then
        hookEnv = resultEnv
    end
end
if not hookEnv then
    hookEnv = _G
end

if not hookEnv["luau-pro-loadlocalasset-hook-v3"] then
    local okHookFunction = false
    local okService, insertService = pcall(function()
        return game:GetService("InsertService")
    end)
    if okService and insertService and type(hookfunction) == "function" then
        local okMethod, loadLocalAssetMethod = pcall(function()
            return insertService.LoadLocalAsset
        end)
        if okMethod and type(loadLocalAssetMethod) == "function" then
            local okHook = pcall(
                hookfunction,
                loadLocalAssetMethod,
                loadLocalAssetFallback
            )
            okHookFunction = okHook
        end
    end
    if okHookFunction then
        hookEnv["luau-pro-loadlocalasset-hook-v3"] = true
    end
end

if enablePrint then
    print("[luau-pro] ready lets run")
end
if task and task.wait then
    task.wait(0.1)
end

local function mainErrorMessage(result)
    local message = tostring(result)
    if message:find("HTTP 404", 1, true) then
        return message
            .. "\\n[luau-pro] main.lua got HTTP 404. "
            .. "If the loader content is a loadstring, click Reprotect "
            .. "in the loader dropdown or edit main.lua."
    end
    return result
end

local mainDone = false
local mainOk = true
local mainResult = nil
if task and task.spawn and task.wait then
    task.spawn(function()
        mainOk, mainResult = pcall(mainFunction)
        mainDone = true
    end)
    local waited = 0
    while not mainDone and waited < 2 do
        task.wait(0.05)
        waited = waited + 0.05
    end
else
    mainOk, mainResult = pcall(mainFunction)
    mainDone = true
end

if mainDone and not mainOk then
    error(mainErrorMessage(mainResult), 0)
end
if enablePrint then
    print("[luau-pro] work, have fun")
end
if task and task.wait then
    while not mainDone do
        task.wait(0.05)
    end
end
if not mainOk then
    error(mainErrorMessage(mainResult), 0)
end
return mainResult
`;
}


// Project loadstring: checks the game, then runs the first loader
// that supports this Place ID. Loader loadstrings still work directly.
export function selectProjectLoader(project, loaders = [], placeId) {
  const currentPlaceId = String(placeId || "");
  if (!/^\d+$/.test(currentPlaceId)) return null;
  const projectPlaces = (Array.isArray(project?.placeIds) ? project.placeIds : [])
    .map(String)
    .filter((id) => /^\d+$/.test(id));
  if (projectPlaces.length && !projectPlaces.includes(currentPlaceId)) {
    return null;
  }
  const sorted = [...loaders].sort((a, b) => {
    const supportOrder =
      Number(Boolean(a.supportAll)) - Number(Boolean(b.supportAll));
    if (supportOrder !== 0) return supportOrder;
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });
  return (
    sorted.find((loader) => {
      if (loader.supportAll) return true;
      const places = (Array.isArray(loader.placeIds) ? loader.placeIds : [])
        .map(String);
      return places.includes(currentPlaceId);
    }) || null
  );
}

export function proBSource(project) {
  return `-- proB.lua
-- projectId: ${project.id}
local PROJECT_ID = ${JSON.stringify(String(project.id))}
local PROB_URL = "${SITE_URL}/api/prob"

local function fail(message)
    error("[proB] " .. tostring(message), 0)
end

if type(loadstring) ~= "function" then
    fail("loadstring is not available")
end

${executorIdentityLua()}
local function runFallback(fallbackType, fallbackText)
    if fallbackType == "kick" then
        local player = game:GetService("Players").LocalPlayer
        if player then
            player:Kick("luau pro fallback\\n" .. fallbackText)
        end
    elseif fallbackType == "notif" then
        pcall(function()
            game:GetService("StarterGui"):SetCore("SendNotification", {
                Title = "luau pro fallback",
                Text = fallbackText,
                Duration = 5,
            })
        end)
    elseif fallbackType == "print" then
        print(fallbackText)
    else
        warn(fallbackText)
    end
end

local function urlEncode(value)
    return tostring(value):gsub("[^%w%-_%.~]", function(char)
        return string.format("%%%02X", string.byte(char))
    end)
end

local placeId = tostring(game.PlaceId)
local body = '{"projectId":"' .. PROJECT_ID
    .. '","placeId":"' .. placeId
    .. '","executor":"' .. EXECUTOR.name
    .. '","version":"' .. EXECUTOR.version
    .. '","unc":' .. EXECUTOR.unc
    .. ',"sunc":' .. EXECUTOR.sunc .. '}'
local response = nil
local requestFunction = (syn and syn.request) or http_request or request
    or (fluxus and fluxus.request) or (http and http.request)

if requestFunction then
    local ok, result = pcall(requestFunction, {
        Url = PROB_URL,
        Method = "POST",
        Headers = { ["Content-Type"] = "application/json" },
        Body = body,
    })
    if ok and result then
        response = result.Body or result.body
    end
end

if type(response) ~= "string" or response == "" then
    local url = PROB_URL .. "?projectId=" .. urlEncode(PROJECT_ID)
        .. "&placeId=" .. urlEncode(placeId)
        .. "&executor=" .. urlEncode(EXECUTOR.name)
        .. "&version=" .. urlEncode(EXECUTOR.version)
        .. "&unc=" .. urlEncode(EXECUTOR.unc)
        .. "&sunc=" .. urlEncode(EXECUTOR.sunc)
    local ok, result = pcall(function()
        return game:HttpGet(url)
    end)
    if ok then
        response = result
    end
end

if type(response) ~= "string" or response == "" then
    fail("could not reach the proB server")
end

local lines = {}
for line in response:gmatch("[^\\r\\n]+") do
    lines[#lines + 1] = line
end

if lines[1] == "FALLBACK" then
    runFallback(lines[2] or "warn", lines[3] or "This game is not supported.")
    return
end

if lines[1] ~= "OK" then
    fail(lines[2] or "proB was rejected")
end

local loaderUrl = lines[2]
local loaderId = lines[3] or ""
if not loaderUrl or loaderUrl == "" then
    fail("proB response is broken")
end

if lines[4] ~= "0" then
    print("[luau-pro] run loader")
end

local okSource, source = pcall(function()
    return game:HttpGet(loaderUrl)
end)
if not okSource or type(source) ~= "string" or source == "" then
    fail("could not fetch the loader")
end

local loaderFunction, loadError = loadstring(source, "loader.lua")
if not loaderFunction then
    fail(loadError)
end

return loaderFunction()
`;
}

export function projectSource(project) {
  return proBSource(project);
}
