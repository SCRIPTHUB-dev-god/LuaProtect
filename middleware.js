Import { next, rewrite } from "@vercel/functions";

const INTERNAL = "66739d8925178b852ddc3035e2f99069";
const STAGE_TOKEN = "d21393bf4fbe9a0685fd049397ae3481";

function notFound() {
  return new Response("Not found", {
    status: 404,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

export default function middleware(request) {
  const url = new URL(request.url);
  const userAgent = (request.headers.get("user-agent") || "").toLowerCase();
  const isRoblox = userAgent.includes("roblox");

  if (url.pathname === "/stage1.lua" || url.pathname === "/main.lua") {
    if (url.searchParams.get("internal") === INTERNAL) {
      return next();
    }

    return notFound();
  }

  if (url.pathname === "/") {
    if (isRoblox) {
      return rewrite(new URL("/stage1.lua?internal=" + INTERNAL, url.origin));
    }

    return next();
  }

  if (url.pathname === "/main") {
    if (request.method !== "GET" && request.method !== "POST") {
      return notFound();
    }

    if (request.headers.get("x-loader-stage") === STAGE_TOKEN) {
      return rewrite(new URL("/main.lua?internal=" + INTERNAL, url.origin));
    }

    return notFound();
  }

  return next();
}

export const config = {
  matcher: ["/", "/main", "/stage1.lua", "/main.lua"]
};
ini js
local function decodeBytes(bytes, key)
    local chars = {}

    for index, byte in ipairs(bytes) do
        chars[index] = string.char((byte - key) % 256)
    end

    return table.concat(chars)
end

local STAGE_TOKEN = decodeBytes({ 173, 123, 122, 124, 130, 124, 171, 175, 125, 175, 171, 174, 130, 170, 121, 127, 129, 126, 175, 173, 121, 125, 130, 124, 130, 128, 170, 174, 124, 125, 129, 122 }, 73)
local MAIN_URL = decodeBytes({ 145, 157, 157, 153, 156, 99, 88, 88, 141, 138, 155, 161, 163, 86, 156, 140, 155, 146, 153, 157, 87, 159, 142, 155, 140, 142, 149, 87, 138, 153, 153, 88, 150, 138, 146, 151 }, 41)

local function normalize(text)
    return string.lower(string.gsub(tostring(text), "[^%w]", ""))
end

local function isBlockedName(name)
    local normalized = normalize(name)
    local names = {
        "http" .. "spy",
        "simple" .. "spy",
        "remote" .. "spy",
        "http" .. "logger",
        "request" .. "logger",
        "script" .. "dumper",
        "source" .. "dumper",
        "dark" .. "dex",
        "dex" .. "explorer"
    }

    for _, blockedName in ipairs(names) do
        if string.find(normalized, blockedName, 1, true) then
            return true
        end
    end

    return false
end

local function checkGui()
    local roots = {}

    if gethui then
        local success, gui = pcall(gethui)
        if success and gui then
            table.insert(roots, gui)
        end
    end

    local success, coreGui = pcall(function()
        return game:GetService("CoreGui")
    end)

    if success and coreGui then
        table.insert(roots, coreGui)
    end

    for _, root in ipairs(roots) do
        local childrenSuccess, children = pcall(function()
            return root:GetChildren()
        end)

        if childrenSuccess and children then
            for _, child in ipairs(children) do
                if isBlockedName(child.Name) then
                    return true
                end
            end
        end
    end

    return false
end

local function checkGlobals()
    if not getgenv then
        return false
    end

    local success, environment = pcall(getgenv)
    if not success or type(environment) ~= "table" then
        return false
    end

    for name in pairs(environment) do
        if isBlockedName(name) then
            return true
        end
    end

    return false
end

local function checkFunctions()
    local checkClosure = islclosure or is_l_closure
    if not checkClosure then
        return false
    end

    local functions = {}

    local function addFunction(func)
        if type(func) == "function" then
            table.insert(functions, func)
        end
    end

    local success, httpGet = pcall(function()
        return game.HttpGet
    end)

    if success then
        addFunction(httpGet)
    end

    addFunction(loadstring)
    addFunction(request)
    addFunction(http_request)

    if syn then
        addFunction(syn.request)
    end

    if http then
        addFunction(http.request)
    end

    if getrawmetatable then
        local metatableSuccess, metatable = pcall(getrawmetatable, game)
        if metatableSuccess and metatable then
            addFunction(metatable.__namecall)
        end
    end

    for _, func in ipairs(functions) do
        local closureSuccess, isLuaClosure = pcall(checkClosure, func)
        if closureSuccess and isLuaClosure then
            return true
        end
    end

    return false
end

local function isBlocked()
    return checkGui() or checkGlobals() or checkFunctions()
end

local function isValidBody(body)
    if type(body) ~= "string" or body == "" then
        return false
    end

    local lowered = string.lower(body)

    if string.sub(lowered, 1, 9) == "not found" then
        return false
    end

    if string.sub(lowered, 1, 18) == "method not allowed" then
        return false
    end

    if string.sub(lowered, 1, 9) == "<!doctype" then
        return false
    end

    if string.sub(lowered, 1, 5) == "<html" then
        return false
    end

    return true
end

local function fetchMain()
    local headers = {
        ["X-Loader-Stage"] = STAGE_TOKEN
    }

    local url = MAIN_URL
        .. "?t=" .. tostring(os.time())
        .. tostring(math.random(100000, 999999))

    local requestFunction = request or http_request or (syn and syn.request) or (http and http.request)

    local function tryRequest(method)
        if not requestFunction then
            return nil
        end

        local options = {
            Url = url,
            Method = method,
            Headers = headers
        }

        if method == "POST" then
            options.Body = "stage=1"
        end

        local success, response = pcall(requestFunction, options)

        if not success or not response then
            return nil
        end

        local statusCode = response.StatusCode or response.status_code or response.Status

        if statusCode and tonumber(statusCode) ~= 200 then
            return nil
        end

        if isValidBody(response.Body) then
            return response.Body
        end

        return nil
    end

    local function tryHttpGet()
        local success, body = pcall(function()
            return game:HttpGet(url, true, headers)
        end)

        if success and isValidBody(body) then
            return body
        end

        return nil
    end

    return tryRequest("GET") or tryHttpGet() or tryRequest("POST")
end

if isBlocked() then
    warn("nice try dumpling LMAO")
    return
end

local mainSource = fetchMain()

if not mainSource then
    warn("Failed to load the main stage.")
    return
end

if isBlocked() then
    warn("nice try dumpling LMAO")
    return
end

local chunk = loadstring(mainSource)

if not chunk then
    warn("Failed to run the main stage.")
    return
end

chunk()
ini stage1 lua sekarang buat web lua protection
