// Shared server helpers for the loader API and file route.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const SITE_URL = "https://luau-pro.vercel.app";

const INVITE_ALPHABET =
  "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

// Discord-invite style id: fixed 20 characters, mixed letters and numbers.
// Example: aB3xK9mQ2pL7zR4tW8sN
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

function signMainToken(loader, expiry, tokenId) {
  return createHmac("sha256", protectionSecret())
    .update(loader.proId + "." + loader.mainId + "." + expiry + "." + tokenId)
    .digest("base64url");
}

// Token main cuma hidup 30 detik dan cuma bisa dipakai sekali.
// URL yang ke-log sesudah dipakai proA langsung hangus.
export function createMainToken(loader, ttlSeconds = 30) {
  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  const tokenId = randomBytes(15).toString("base64url");
  return expiry + "." + tokenId + "." + signMainToken(loader, expiry, tokenId);
}

export function verifyMainToken(loader, token) {
  const [expiryText, tokenId, signature] = String(token || "").split(".");
  const expiry = Number(expiryText);
  if (!Number.isInteger(expiry) || !tokenId || !signature) return false;
  if (expiry < Math.floor(Date.now() / 1000)) return false;

  const expected = signMainToken(loader, expiry, tokenId);
  const givenBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return (
    givenBuffer.length === expectedBuffer.length &&
    timingSafeEqual(givenBuffer, expectedBuffer)
  );
}

// Kunci buat nandain token sudah dipakai, tanpa nyimpen token aslinya.
export function mainTokenUseKey(loader, token) {
  if (!verifyMainToken(loader, token)) return null;
  return createHash("sha256")
    .update(loader.proId + "." + loader.mainId + "." + token)
    .digest("hex");
}

export function mainUrlFor(loader) {
  return (
    SITE_URL +
    "/files/v1/" +
    loader.mainId +
    ".lua?t=" +
    encodeURIComponent(createMainToken(loader))
  );
}

// proA.lua is generated per loader because every loader has a different
// proId, mainId, and one-time main token.
export function proASource(loader) {
  const mainUrl = mainUrlFor(loader);
  return [
    "-- proA.lua",
    "-- proId: " + loader.proId,
    'local MAIN_URL = "' + mainUrl + '"',
    "",
    "local function fail(message)",
    '    error("[proA] " .. tostring(message), 0)',
    "end",
    "",
    'if typeof(game) ~= "Instance" then',
    '    fail("game is not available")',
    "end",
    "",
    'if typeof(loadstring) ~= "function" then',
    '    fail("loadstring is not available")',
    "end",
    "",
    "local ok, source = pcall(function()",
    "    return game:HttpGet(MAIN_URL)",
    "end)",
    "",
    'if not ok or type(source) ~= "string" or source == "" then',
    '    fail("main.lua could not be fetched")',
    "end",
    "",
    'if source:sub(1, 1) == "<" or source:find("PROTECTION_BLOCKED", 1, true) then',
    '    fail("main.lua was blocked")',
    "end",
    "",
    'local mainFunction, loadError = loadstring(source, "main.lua")',
    "if not mainFunction then",
    "    fail(loadError)",
    "end",
    "",
    "return mainFunction()",
    "",
  ].join("\n");
}