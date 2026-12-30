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
    createdAt: loader.createdAt,
    keyRequired: true,
    url: SITE_URL + "/files/v1/" + id + ".lua",
    loadstring: loadstringFor(id),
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
// Ini bukan tembok, labelnya bisa diganti. Temboknya key user.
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

// Key user cuma ditampilin sekali pas publish. Di storage yang disimpan
// hash-nya aja, bukan key aslinya.
export function generateUserKey() {
  return "LP-" + inviteId(20);
}

export function hashUserKey(proId, key) {
  return createHmac("sha256", protectionSecret())
    .update("luau-pro-user-key:" + proId + ":" + String(key || "").trim())
    .digest("hex");
}

export function verifyUserKey(loader, key) {
  const cleanKey = String(key || "").trim();
  if (!cleanKey || !Array.isArray(loader.keys)) return null;

  const given = Buffer.from(hashUserKey(loader.proId, cleanKey));
  for (const record of loader.keys) {
    const expected = Buffer.from(String(record.hash || ""));
    if (given.length === expected.length && timingSafeEqual(given, expected)) {
      return record;
    }
  }
  return null;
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

// Token unlock cuma keluar sesudah key user valid. Hidup 60 detik,
// kunci tanda tangannya ganti tiap menit, dan tokennya beda tiap unlock.
export function createUnlockToken(loader, keyRecord, ttlSeconds = 60) {
  const now = Math.floor(Date.now() / 1000);
  const expiry = now + ttlSeconds;
  const bucket = minuteBucket(now);
  const tokenId = randomBytes(15).toString("base64url");
  return (
    expiry +
    "." +
    bucket +
    "." +
    keyRecord.id +
    "." +
    tokenId +
    "." +
    signUnlockToken(loader, expiry, bucket, keyRecord.id, tokenId)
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
// bucket menit, key user, dan tokenId. Kunci ini nggak nempel di proA.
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

// Watermark per key user. Ada yang kelihatan biar owner gampang cek,
// ada juga mark tidak kelihatan di comment buat dump mentah.
export function watermarkSource(source, keyId) {
  const mark = watermarkMark(keyId);
  const header = "-- luau-pro key " + keyId + "\n--" + mark + "\n";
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
// Dia baca key user dari getgenv().key, minta unlock ke server,
// ambil ciphertext, minta kunci menit ini, decrypt, terus run.
export function proASource(loader) {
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

local env = (typeof(getgenv) == "function" and getgenv()) or _G
local userKey = env.key or env.Key or env.luau_pro_key or _G.key
if type(userKey) ~= "string" or userKey == "" then
    fail('key belum diisi, set getgenv().key = "LP-..." sebelum loadstring')
end

local function urlEncode(value)
    return tostring(value):gsub("[^%w%-_%.~]", function(char)
        return string.format("%%%02X", string.byte(char))
    end)
end

local function unlock(action, token)
    local body = '{"action":"' .. action .. '","proId":"' .. PRO_ID
        .. '","key":"' .. userKey .. '","token":"' .. tostring(token or "") .. '"}'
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
            .. "&key=" .. urlEncode(userKey)
            .. "&token=" .. urlEncode(token or "")
        local ok, result = pcall(function()
            return game:HttpGet(url)
        end)
        if ok then
            response = result
        end
    end

    if type(response) ~= "string" or response == "" then
        fail("unlock server tidak bisa dihubungi")
    end

    local lines = {}
    for line in response:gmatch("[^\\r\\n]+") do
        lines[#lines + 1] = line
    end

    if lines[1] ~= "OK" then
        fail(lines[2] or "key ditolak")
    end

    return lines
end

local start = unlock("start")
local token = start[2]
local mainUrl = start[3]
if not token or not mainUrl then
    fail("unlock response rusak")
end

local okCipher, ciphertext = pcall(function()
    return game:HttpGet(mainUrl)
end)
if not okCipher or type(ciphertext) ~= "string" or ciphertext == ""
    or ciphertext:find("PROTECTION_BLOCKED", 1, true) then
    fail("main terenkripsi tidak bisa diambil")
end

local keyLines = unlock("key", token)
local minuteKeyHex = keyLines[2]
if not minuteKeyHex then
    fail("kunci menit ini tidak dikasih server")
end

local b64chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
local b64lookup = {}
for i = 1, #b64chars do
    b64lookup[b64chars:sub(i, i)] = i - 1
end

local function base64Decode(data)
    data = data:gsub("%s", "")
    local out = {}
    local buffer = 0
    local bits = 0
    for i = 1, #data do
        local char = data:sub(i, i)
        if char == "=" then
            break
        end
        local value = b64lookup[char]
        if value == nil then
            fail("ciphertext rusak")
        end
        buffer = buffer * 64 + value
        bits = bits + 6
        if bits >= 8 then
            bits = bits - 8
            out[#out + 1] = math.floor(buffer / (2 ^ bits)) % 256
            buffer = buffer % (2 ^ bits)
        end
    end
    return out
end

local function hexDecode(hex)
    local out = {}
    for i = 1, #hex, 2 do
        out[#out + 1] = tonumber(hex:sub(i, i + 1), 16)
    end
    return out
end

local function rc4Decrypt(data, key)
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
    for i = 1, #data do
        a = (a + 1) % 256
        b = (b + state[a]) % 256
        state[a], state[b] = state[b], state[a]
        local streamByte = state[(state[a] + state[b]) % 256]
        chunk[#chunk + 1] = bit32.bxor(data[i], streamByte)
        if #chunk >= 1024 then
            out[#out + 1] = string.char(table.unpack(chunk))
            chunk = {}
        end
    end
    if #chunk > 0 then
        out[#out + 1] = string.char(table.unpack(chunk))
    end
    return table.concat(out)
end

local plain = rc4Decrypt(base64Decode(ciphertext), hexDecode(minuteKeyHex))
ciphertext = nil
minuteKeyHex = nil
token = nil
userKey = nil

local mainFunction, loadError = loadstring(plain, "main.lua")
plain = nil
if not mainFunction then
    fail(loadError)
end

return mainFunction()
`;
}