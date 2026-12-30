// Shared server helpers for the loader API and file route.
import { createHmac, timingSafeEqual } from "node:crypto";

export const SITE_URL = "https://luau-pro.vercel.app";

const LOWER = "abcdefghijklmnopqrstuvwxyz";
const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

// Loader number -> sequence:
// 1=a, 26=z, 27=A, 52=Z, 53=aA, 54=aB, 78=aZ, 79=bA, 728=zZ,
// 729=aAA, then the same pattern continues with a longer sequence.
export function sequenceForNumber(number) {
  const n = Number(number);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error("Loader number must be a positive integer.");
  }

  if (n <= 26) return LOWER[n - 1];
  if (n <= 52) return UPPER[n - 27];

  let remaining = n - 53;
  let upperCount = 1;
  let blockSize = LOWER.length * UPPER.length;

  while (remaining >= blockSize) {
    remaining -= blockSize;
    upperCount += 1;
    blockSize = LOWER.length * UPPER.length ** upperCount;
  }

  let sequence = LOWER[Math.floor(remaining / UPPER.length ** upperCount)];
  let rest = remaining % UPPER.length ** upperCount;

  for (let power = upperCount - 1; power >= 0; power -= 1) {
    const divisor = UPPER.length ** power;
    sequence += UPPER[Math.floor(rest / divisor)];
    rest %= divisor;
  }

  return sequence;
}

export function hexString(value) {
  return Buffer.from(String(value), "utf8").toString("hex");
}

export function proIdForNumber(number) {
  return hexString(sequenceForNumber(number));
}

export function loadstringFor(id) {
  return 'loadstring(game:HttpGet("' + SITE_URL + "/files/v1/" + id + '.lua"))()';
}

export function publicLoader(loader) {
  const id = loader.proId || loader.id;
  return {
    id,
    name: loader.name,
    loaderNumber: loader.loaderNumber || null,
    sequence: loader.sequence || null,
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

function signMainToken(loader, expiry) {
  return createHmac("sha256", protectionSecret())
    .update(loader.proId + "." + loader.mainId + "." + expiry)
    .digest("base64url");
}

export function createMainToken(loader, ttlSeconds = 120) {
  const expiry = Math.floor(Date.now() / 1000) + ttlSeconds;
  return expiry + "." + signMainToken(loader, expiry);
}

export function verifyMainToken(loader, token) {
  const [expiryText, signature] = String(token || "").split(".");
  const expiry = Number(expiryText);
  if (!Number.isInteger(expiry) || !signature) return false;
  if (expiry < Math.floor(Date.now() / 1000)) return false;

  const expected = signMainToken(loader, expiry);
  const givenBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  return (
    givenBuffer.length === expectedBuffer.length &&
    timingSafeEqual(givenBuffer, expectedBuffer)
  );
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
// proId, mainId, and short-lived main token.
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