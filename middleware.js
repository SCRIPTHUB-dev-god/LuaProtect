// vauth — Vercel Edge gateway (single-file core).
// Routes:
//   POST/GET /v1/:id/authorize     X-Client-Key -> bearer token + URLs
//   GET      /v1/:id/stage1.lua    signed URL -> generated anti-spy bootstrap
//   GET/POST /v1/:id/main          Bearer token -> internal /payloads/:id.lua
//   GET      /v1/:id/client.lua    public generic Lua library
//   /payloads/**                   always 404 externally

const PREFIX = "v1";
const DEFAULT_BASE_URL = "https://luau-pro.vercel.app";

// ---------------------------------------------------------------- primitives

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string") return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const textEncoder = new TextEncoder();

function toBase64Url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(input) {
  let normalized = String(input).replace(/-/g, "+").replace(/_/g, "/");
  while (normalized.length % 4 !== 0) normalized += "=";
  const binary = atob(normalized);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function importHmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    textEncoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function hmacSign(secret, message) {
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, textEncoder.encode(message));
  return toBase64Url(sig);
}

async function hmacVerify(secret, message, provided) {
  try {
    const key = await importHmacKey(secret);
    return crypto.subtle.verify("HMAC", key, provided, textEncoder.encode(message));
} catch {
    return false;
  }
}

// ---------------------------------------------------------------- registry

function loadRegistry(env) {
  const raw = env.VAUTH_SCRIPTS_JSON;
  if (!raw || typeof raw !== "string") return {};
  try {
    const parsed = JSON.parse(raw);
    const scripts = parsed && typeof parsed === "object" && parsed.scripts ? parsed.scripts : parsed;
    return scripts && typeof scripts === "object" ? scripts : {};
  } catch (error) {
    console.error("[vauth] VAUTH_SCRIPTS_JSON invalid:", error.message);
    return {};
  }
}

// ---------------------------------------------------------------- bearer tokens
// v1.<scriptId>.<nonce>.<expUnix>.<hmacBase64Url>
// message: v1:<scriptId>:<nonce>:<expUnix>

function randomNonce() {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function issueToken(scriptId, secret, ttlSec) {
const nonce = randomNonce();
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const sig = await hmacSign(secret, `${PREFIX}:${scriptId}:${nonce}:${exp}`);
  return { token: [PREFIX, scriptId, nonce, exp, sig].join("."), exp };
}

export async function verifyToken(scriptId, token, secret) {
  if (typeof token !== "string" || token.length === 0) return { ok: false, reason: "empty" };
  const parts = token.split(".");
  if (parts.length !== 5) return { ok: false, reason: "format" };

  const [prefix, tenantId, nonce, expRaw, sig] = parts;
  if (prefix !== PREFIX) return { ok: false, reason: "prefix" };
  if (tenantId !== scriptId) return { ok: false, reason: "tenant" };

  const exp = Number(expRaw);
  if (!Number.isFinite(exp)) return { ok: false, reason: "exp-not-number" };
  if (exp < Math.floor(Date.now() / 1000)) return { ok: false, reason: "expired" };

  let provided;
  try {
    provided = fromBase64Url(sig);
  } catch {
    return { ok: false, reason: "sig-encoding" };
  }
const expected = await hmacSign(secret, `${PREFIX}:${scriptId}:${nonce}:${exp}`);
  if (!timingSafeEqual(expected, sig)) return { ok: false, reason: "signature" };
  return { ok: true, exp };
}

// ---------------------------------------------------------------- signed bootstrap URLs

async function signPath(path, unixTs, secret) {
  return hmacSign(secret, `${path}:${unixTs}`);
}

async function verifyPathSignature(path, params, secret, ttlSec) {
  const tsRaw = params.get("ts");
  const sigRaw = params.get("sig");
  if (!tsRaw || !sigRaw) return false;
  const ts = Number(tsRaw);
  if (!Number.isFinite(ts)) return false;
  if (Math.abs(Math.floor(Date.now() / 1000) - ts) > ttlSec) return false;

  let provided;
  try {
    provided = fromBase64Url(sigRaw);
  } catch {
    return false;
  }
  return hmacVerify(secret, `${path}:${ts}`, provided);
}

// ---------------------------------------------------------------- rate limiter (best-effort, per isolate)

function createSlidingWindow({ windowMs, maxHits }) {
const buckets = new Map();
  return {
    check(key) {
      const now = Date.now();
      let hits = buckets.get(key);
      if (!hits) {
        hits = [];
        buckets.set(key, hits);
      }
      while (hits.length > 0 && hits[0] <= now - windowMs) hits.shift();
      if (hits.length >= maxHits) {
        return { blocked: true, retryAfter: Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000)) };
      }
      hits.push(now);
      if (buckets.size > 5000) buckets.clear();
      return { blocked: false, retryAfter: 0 };
    },
  };
}

const limiter = createSlidingWindow({
  windowMs: Number(process.env.VAUTH_RATE_WINDOW_MS || "60000"),
  maxHits: Number(process.env.VAUTH_RATE_MAX || "30"),
});

// ---------------------------------------------------------------- bootstrap Lua template

function luaSafe(value) {
  return String(value).replace(/[\\"]/g, (ch) => "\\" + ch);
}

function renderBootstrap({ id, clientKey, baseUrl }) {
  const template = `-- vauth bootstrap — tenant: __ID__
local CONFIG = {
    Id = "__ID__",
    ClientKey = "__CLIENT_KEY__",
    BaseUrl = "__BASE_URL__"
}

local function normalize(text)
    return string.lower(string.gsub(tostring(text), "[^%w]", ""))
end

local BLOCKED_NAMES = {
    "http" .. "spy", "simple" .. "spy", "remote" .. "spy",
    "http" .. "logger", "request" .. "logger",
    "script" .. "dumper", "source" .. "dumper",
    "dark" .. "dex", "dex" .. "explorer"
}

local function blockedName(name)
    local normalized = normalize(name)
    for _, blocked in ipairs(BLOCKED_NAMES) do
        if string.find(normalized, blocked, 1, true) then return true end
    end
    return false
end

local function hasSpy()
    local roots = {}
    if gethui then
        local ok, gui = pcall(gethui)
        if ok and gui then table.insert(roots, gui) end
    end
    local ok, coreGui = pcall(function() return game:GetService("CoreGui") end)
    if ok and coreGui then table.insert(roots, coreGui) end
    for _, root in ipairs(roots) do
        local childrenOk, children = pcall(function() return root:GetChildren() end)
if childrenOk and children then
            for _, child in ipairs(children) do
                if blockedName(child.Name) then return true end
            end
        end
    end
    if getgenv then
        local envOk, environment = pcall(getgenv)
        if envOk and type(environment) == "table" then
            for name in pairs(environment) do
                if blockedName(name) then return true end
            end
        end
    end
    local checkClosure = islclosure or is_l_closure
    if checkClosure then
        local functions = {}
        local function add(func)
            if type(func) == "function" then table.insert(functions, func) end
        end
        add(loadstring); add(request); add(http_request)
        if syn then add(syn.request) end
        if http then add(http.request) end
        if getrawmetatable then
            local mtOk, metatable = pcall(getrawmetatable, game)
            if mtOk and metatable and metatable.__namecall then add(metatable.__namecall) end
end
        for _, func in ipairs(functions) do
            local closureOk, isLuaClosure = pcall(checkClosure, func)
            if closureOk and isLuaClosure then return true end
        end
    end
    return false
end

local function parseKeyValue(body)
    local result = {}
    for line in string.gmatch(tostring(body) .. "\n", "([^\n]*)\n") do
        local eq = string.find(line, "=", 1, true)
        if eq then result[string.sub(line, 1, eq - 1)] = string.sub(line, eq + 1) end
    end
    return result
end

local function validBody(body)
    if type(body) ~= "string" or body == "" then return false end
    local lowered = string.lower(body)
    if string.sub(lowered, 1, 9) == "not found" then return false end
    if string.sub(lowered, 1, 18) == "method not allowed" then return false end
    if string.sub(lowered, 1, 9) == "<!doctype" then return false end
    if string.sub(lowered, 1, 5) == "<html" then return false end
    return true
end

local function httpRequest(method, url, headers, body)
local requestFunction = request or http_request or (syn and syn.request) or (http and http.request)
    if requestFunction then
        local options = { Url = url, Method = method, Headers = headers }
        if body then options.Body = body end
        local ok, response = pcall(requestFunction, options)
        if ok and response then
            local statusCode = response.StatusCode or response.status_code or response.Status
            if not statusCode or tonumber(statusCode) == 200 then return response.Body end
        end
    end
    if method == "GET" then
        local ok, data = pcall(function() return game:HttpGet(url, true, headers) end)
        if ok then return data end
    end
    return nil
end

if hasSpy() then warn("[vauth] environment rejected") return end

local metadata = parseKeyValue(httpRequest(
    "POST",
    CONFIG.BaseUrl .. "/v1/" .. CONFIG.Id .. "/authorize",
    { ["X-Client-Key"] = CONFIG.ClientKey },
    "stage=bootstrap"
))
if not metadata.token then warn("[vauth] authorize failed") return end
if hasSpy() then warn("[vauth] environment rejected") return end

local payload = httpRequest("GET", metadata.mainUrl, { ["Authorization"] = "Bearer " .. metadata.token })
if not validBody(payload) then warn("[vauth] payload invalid") return end
if hasSpy() then warn("[vauth] environment rejected") return end

local chunk = loadstring(payload)
if not chunk then warn("[vauth] payload failed to compile") return end
chunk()
`;

  return template
    .replaceAll("__ID__", luaSafe(id))
    .replaceAll("__CLIENT_KEY__", luaSafe(clientKey))
    .replaceAll("__BASE_URL__", luaSafe(baseUrl));
}

// ---------------------------------------------------------------- HTTP helpers

const SECURITY_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

function hiddenNotFound(extra = {}) {
  return new Response("Not found", {
    status: 404,
headers: { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS, ...extra },
  });
}

function harden(response) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) {
    if (!response.headers.has(key)) response.headers.set(key, value);
  }
  return response;
}

function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for") || "";
  return forwarded.split(",")[0].trim() || request.headers.get("x-real-ip")?.trim() || "anon";
}

function parseTenant(pathname) {
  const match = pathname.match(/^\/v1\/([A-Za-z0-9_-]{1,40})\/(authorize|stage1\.lua|main|client\.lua)$/);
  return match ? { id: match[1], action: match[2] } : null;
}

// ---------------------------------------------------------------- core handler

export async function handleRequest(request, deps) {
  const { next, rewrite, env } = deps;
  const registry = loadRegistry(env);
  const baseUrl = (env.VAUTH_BASE_URL || DEFAULT_BASE_URL).replace(/\/$/, "");
  const sigTtl = Number(env.VAUTH_SIGNATURE_TTL_SEC || "120");
const url = new URL(request.url);

  if (url.pathname === "/") return harden(await next());
  if (url.pathname.startsWith("/payloads/")) return hiddenNotFound();

  const tenant = parseTenant(url.pathname);
  if (!tenant) return harden(await next());

  const script = registry[tenant.id];
  if (!script || script.enabled === false) return hiddenNotFound();

  const limit = limiter.check(`${tenant.id}:${clientIp(request)}`);
  if (limit.blocked) return hiddenNotFound({ "Retry-After": String(limit.retryAfter) });

  if (tenant.action === "client.lua") {
    if (request.method !== "GET") return hiddenNotFound();
    return rewrite(new URL("/client.lua", url.origin));
  }

  if (tenant.action === "authorize") {
    if (request.method !== "GET" && request.method !== "POST") return hiddenNotFound();
    const presented = request.headers.get("x-client-key") || url.searchParams.get("key") || "";
    if (!timingSafeEqual(presented, script.clientKey)) return hiddenNotFound();

    const ttl = Math.min(Number(script.maxTtlSec || 300), 900);
const { token, exp } = await issueToken(tenant.id, script.hmacSecret, ttl);
    const stageTs = Math.floor(Date.now() / 1000);
    const stageSig = await signPath(`/v1/${tenant.id}/stage1.lua`, stageTs, script.hmacSecret);

    const body = [
      `token=${token}`,
      `mainUrl=${baseUrl}/v1/${tenant.id}/main`,
      `stageUrl=${baseUrl}/v1/${tenant.id}/stage1.lua?ts=${stageTs}&sig=${stageSig}`,
      `expiresAt=${exp}`,
    ].join("\n");

    return new Response(body, {
      status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS },
    });
  }

  if (tenant.action === "stage1.lua") {
    if (request.method !== "GET") return hiddenNotFound();
    const valid = await verifyPathSignature(
      `/v1/${tenant.id}/stage1.lua`,
      url.searchParams,
      script.hmacSecret,
      sigTtl
    );
    if (!valid) return hiddenNotFound();
    const source = renderBootstrap({ id: tenant.id, clientKey: script.clientKey, baseUrl });
    return new Response(source, {
status: 200,
      headers: { "Content-Type": "text/plain; charset=utf-8", ...SECURITY_HEADERS },
    });
  }

  if (tenant.action === "main") {
    if (request.method !== "GET" && request.method !== "POST") return hiddenNotFound();
    const authorization = request.headers.get("authorization") || "";
    const bearer = authorization.toLowerCase().startsWith("bearer ")
      ? authorization.slice(7)
      : request.headers.get("x-vauth-token") || "";

    const verdict = await verifyToken(tenant.id, bearer, script.hmacSecret);
    if (!verdict.ok) return hiddenNotFound();

    return rewrite(new URL(`/payloads/${tenant.id}.lua`, url.origin));
  }

  return hiddenNotFound();
}

// ---------------------------------------------------------------- edge wrapper

export const config = {
  matcher: [
    "/",
    "/client.lua",
    "/v1/:scriptId/authorize",
    "/v1/:scriptId/stage1.lua",
    "/v1/:scriptId/main",
    "/v1/:scriptId/client.lua",
    "/payloads/:path*",
  ],
};

export default async function middleware(request) {
  const edge = await import("@vercel/functions");
  return handleRequest(request, { next: edge.next, rewrite: edge.rewrite, env: process.env });
}