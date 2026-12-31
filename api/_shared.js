// Shared server helpers for the loader API and file route.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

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

function protectionSecret() {
  return (
    process.env.PROTECTION_SECRET ||
    process.env.BLOB_READ_WRITE_TOKEN ||
    process.env.BLOB_STORE_ID ||
    "luau-pro-local-dev-secret"
  );
}

// Key otomatis dibuat server tiap unlock. Dev dan user tidak perlu
// setting apa-apa, dan key ini tidak disimpan di loader.
export function createAutoKeyId() {
  return "auto-" + inviteId(12);
}

function minuteBucket(nowSeconds) {
  return Math.floor(nowSeconds / 60);
}

function minuteSigningKey(bucket) {
  return createHmac("sha256", protectionSecret())
    .update("luau-pro-unlock-token:" + bucket)
    .digest();
}

function signUnlockToken(loader, expiry, bucket, keyId, tokenId) {
  return createHmac("sha256", minuteSigningKey(bucket))
    .update(
      loader.proId +
        "." +
        loader.mainId +
        "." +
        expiry +
        "." +
        bucket +
        "." +
        keyId +
        "." +
        tokenId
    )
    .digest("base64url");
}

// Token unlock keluar otomatis dari server. Hidup 60 detik,
// kunci tanda tangannya ganti tiap menit, dan tokennya beda tiap unlock.
export function createUnlockToken(loader, autoKeyId, ttlSeconds = 60) {
  const now = Math.floor(Date.now() / 1000);
  const expiry = now + ttlSeconds;
  const bucket = minuteBucket(now);
  const tokenId = randomBytes(15).toString("base64url");
  return (
    expiry +
    "." +
    bucket +
    "." +
    autoKeyId +
    "." +
    tokenId +
    "." +
    signUnlockToken(loader, expiry, bucket, autoKeyId, tokenId)
  );
}

export function verifyUnlockToken(loader, token) {
  const [expiryText, bucketText, keyId, tokenId, signature] = String(
    token || ""
  ).split(".");
  const expiry = Number(expiryText);
  const bucket = Number(bucketText);
  if (!Number.isInteger(expiry) || !Number.isInteger(bucket)) return null;
  if (!keyId || !tokenId || !signature) return null;

  const now = Math.floor(Date.now() / 1000);
  if (expiry < now) return null;

  const currentBucket = minuteBucket(now);
  const inGrace = bucket === currentBucket - 1 && now % 60 < 15;
  if (bucket !== currentBucket && !inGrace) return null;

  const expected = signUnlockToken(loader, expiry, bucket, keyId, tokenId);
  const givenBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    givenBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(givenBuffer, expectedBuffer)
  ) {
    return null;
  }

  return { expiry, bucket, keyId, tokenId };
}

// Satu token boleh ambil ciphertext sekali dan kunci decrypt sekali.
// Purpose-nya dipisah biar dua langkah itu nggak saling makan.
export function unlockTokenUseKey(loader, token, purpose) {
  if (!verifyUnlockToken(loader, token)) return null;
  return createHash("sha256")
    .update(loader.proId + "." + loader.mainId + "." + purpose + "." + token)
    .digest("hex");
}

// Kunci decrypt beda tiap menit dan beda tiap unlock, karena diikat ke
// bucket menit, sesi otomatis, dan tokenId. Kunci ini nggak nempel di proA.
export function minuteKeyForUnlock(loader, parsedToken) {
  return createHmac("sha256", protectionSecret())
    .update(
      "luau-pro-minute-decrypt-key:" +
        parsedToken.bucket +
        ":" +
        loader.proId +
        ":" +
        loader.mainId +
        ":" +
        parsedToken.keyId +
        ":" +
        parsedToken.tokenId
    )
    .digest("hex");
}

function watermarkMark(keyId) {
  return [...Buffer.from(String(keyId), "utf8")]
    .map((byte) => byte.toString(2).padStart(8, "0"))
    .join("")
    .replaceAll("0", "\u200b")
    .replaceAll("1", "\u200c");
}

// Watermark per sesi unlock otomatis. Ada yang kelihatan biar gampang cek,
// ada juga mark tidak kelihatan di comment buat dump mentah.
export function watermarkSource(source, keyId) {
  const mark = watermarkMark(keyId);
  const header = "-- luau-pro session " + keyId + "\n--" + mark + "\n";
  const text = String(source || "");
  const directive = text.match(/^--!(?:strict|nonstrict|nocheck)[^\n]*\n/);
  const body = directive
    ? directive[0] + header + text.slice(directive[0].length)
    : header + text;
  return body + "\n--" + mark + "\n";
}

export function rc4Crypt(data, key) {
  const state = Array.from({ length: 256 }, (_, index) => index);
  let j = 0;
  for (let i = 0; i < 256; i += 1) {
    j = (j + state[i] + key[i % key.length]) % 256;
    [state[i], state[j]] = [state[j], state[i]];
  }

  const output = Buffer.alloc(data.length);
  let a = 0;
  let b = 0;
  for (let i = 0; i < data.length; i += 1) {
    a = (a + 1) % 256;
    b = (b + state[a]) % 256;
    [state[a], state[b]] = [state[b], state[a]];
    output[i] = data[i] ^ state[(state[a] + state[b]) % 256];
  }
  return output;
}

export function encryptSource(source, minuteKeyHex) {
  return rc4Crypt(
    Buffer.from(String(source || ""), "utf8"),
    Buffer.from(minuteKeyHex, "hex")
  ).toString("base64");
}

// proA.lua tidak bawa token dan tidak bawa kunci decrypt.
// Dia minta key otomatis ke server, ambil ciphertext,
// minta kunci menit ini, decrypt, terus run. User tidak setting key.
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
local UNLOCK_URL = "${SITE_URL}/api/unlock"

local function fail(message)
    error("[proA] " .. tostring(message), 0)
end

if typeof(game) ~= "Instance" then
    fail("game is not available")
end

if typeof(loadstring) ~= "function" then
    fail("loadstring is not available")
end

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

if not SUPPORT_ALL
    and (next(SUPPORTED_PLACE_IDS) == nil
        or not SUPPORTED_PLACE_IDS[game.PlaceId]) then
    runFallback()
    return
end

local function urlEncode(value)
    return tostring(value):gsub("[^%w%-_%.~]", function(char)
        return string.format("%%%02X", string.byte(char))
    end)
end

local function unlock(action, token)
    local body = '{"action":"' .. action .. '","proId":"' .. PRO_ID
        .. '","token":"' .. tostring(token or "") .. '"}'
    local response = nil
    local requestFunction = (syn and syn.request) or http_request or request
        or (fluxus and fluxus.request)

    if requestFunction then
        local ok, result = pcall(requestFunction, {
            Url = UNLOCK_URL,
            Method = "POST",
            Headers = { ["Content-Type"] = "application/json" },
            Body = body,
        })
        if ok and result then
            response = result.Body or result.body
        end
    end

    if type(response) ~= "string" or response == "" then
        local url = UNLOCK_URL .. "?action=" .. action
            .. "&proId=" .. urlEncode(PRO_ID)
            .. "&token=" .. urlEncode(token or "")
        local ok, result = pcall(function()
            return game:HttpGet(url)
        end)
        if ok then
            response = result
        end
    end

    if type(response) ~= "string" or response == "" then
        fail("could not reach the unlock server")
    end

    local lines = {}
    for line in response:gmatch("[^\\r\\n]+") do
        lines[#lines + 1] = line
    end

    if lines[1] ~= "OK" then
        fail(lines[2] or "unlock was rejected")
    end

    return lines
end

local start = unlock("start")
local token = start[2]
local mainUrl = start[3]
if not token or not mainUrl then
    fail("unlock response is broken")
end

local okCipher, ciphertext = pcall(function()
    return game:HttpGet(mainUrl)
end)
if not okCipher or type(ciphertext) ~= "string" or ciphertext == ""
    or ciphertext:find("PROTECTION_BLOCKED", 1, true) then
    fail("could not fetch the encrypted main")
end

local keyLines = unlock("key", token)
local minuteKeyHex = keyLines[2]
if not minuteKeyHex then
    fail("the server did not send this minute key")
end

local b64chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local b64lookup = {}
for i = 1, #b64chars do
    b64lookup[string.byte(b64chars, i)] = i - 1
end

local function hexDecode(hex)
    local out = {}
    for i = 1, #hex, 2 do
        out[#out + 1] = tonumber(hex:sub(i, i + 1), 16)
    end
    return out
end

local function decryptCiphertext(data, key)
    local state = {}
    for i = 0, 255 do
        state[i] = i
    end
    local j = 0
    for i = 0, 255 do
        j = (j + state[i] + key[(i % #key) + 1]) % 256
        state[i], state[j] = state[j], state[i]
    end

    local a = 0
    local b = 0
    local out = {}
    local chunk = {}
    local buffer = 0
    local bits = 0
    for i = 1, #data do
        local code = string.byte(data, i)
        if code == 61 then
            break
        end
        if code ~= 10 and code ~= 13 and code ~= 32 and code ~= 9 then
            local value = b64lookup[code]
            if value == nil then
                fail("ciphertext is broken")
            end
            buffer = buffer * 64 + value
            bits = bits + 6
            if bits >= 8 then
                bits = bits - 8
                local byte = math.floor(buffer / (2 ^ bits)) % 256
                buffer = buffer % (2 ^ bits)
                a = (a + 1) % 256
                b = (b + state[a]) % 256
                state[a], state[b] = state[b], state[a]
                local streamByte = state[(state[a] + state[b]) % 256]
                chunk[#chunk + 1] = bit32.bxor(byte, streamByte)
                if #chunk >= 1024 then
                    out[#out + 1] = string.char(table.unpack(chunk))
                    chunk = {}
                end
            end
        end
    end
    if #chunk > 0 then
        out[#out + 1] = string.char(table.unpack(chunk))
    end
    return table.concat(out)
end

local plain = decryptCiphertext(ciphertext, hexDecode(minuteKeyHex))
ciphertext = nil
minuteKeyHex = nil
token = nil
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
    error(mainResult, 0)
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
    error(mainResult, 0)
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
    .. '","placeId":"' .. placeId .. '"}'
local response = nil
local requestFunction = (syn and syn.request) or http_request or request
    or (fluxus and fluxus.request)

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
