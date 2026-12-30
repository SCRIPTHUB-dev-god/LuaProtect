-- vauth generic client library (tenant-agnostic, no embedded secrets).
-- Usage:
--   local vauth = loadstring(game:HttpGet("https://luau-pro.vercel.app/v1/demo/client.lua"))()
--   vauth.init({ id = "demo", clientKey = "ck_..." })
--   vauth.run()

local M = {}

M.config = {
    id = nil,
    clientKey = nil,
    baseUrl = "https://luau-pro.vercel.app"
}

function M.init(cfg)
    assert(type(cfg) == "table", "vauth.init expects a config table")
    assert(cfg.id ~= nil and cfg.clientKey ~= nil, "vauth.init requires id and clientKey")
    M.config.id = cfg.id
    M.config.clientKey = cfg.clientKey
    if type(cfg.baseUrl) == "string" then
        M.config.baseUrl = cfg.baseUrl:gsub("/$", "")
    end
    return M
end

local function normalize(text)
    return string.lower(string.gsub(tostring(text), "[^%w]", ""))
end

local BLOCKED_NAMES = {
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

local function blockedName(name)
    local normalized = normalize(name)
    for _, blocked in ipairs(BLOCKED_NAMES) do
        if string.find(normalized, blocked, 1, true) then
            return true
        end
    end
    return false
end

function M.hasSpy()
    local roots = {}

    if gethui then
        local ok, gui = pcall(gethui)
        if ok and gui then table.insert(roots, gui) end
    end

    local ok, coreGui = pcall(function()
        return game:GetService("CoreGui")
    end)
    if ok and coreGui then table.insert(roots, coreGui) end

    for _, root in ipairs(roots) do
        local childrenOk, children = pcall(function()
            return root:GetChildren()
        end)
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
        add(loadstring)
        add(request)
        add(http_request)
        if syn then add(syn.request) end
        if http then add(http.request) end
        if getrawmetatable then
            local mtOk, metatable = pcall(getrawmetatable, game)
            if mtOk and metatable and metatable.__namecall then
                add(metatable.__namecall)
            end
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
        if eq then
            result[string.sub(line, 1, eq - 1)] = string.sub(line, eq + 1)
        end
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
            if not statusCode or tonumber(statusCode) == 200 then
                return response.Body
            end
        end
    end

    if method == "GET" then
        local ok, data = pcall(function()
            return game:HttpGet(url, true, headers)
        end)
        if ok then return data end
    end

    return nil
end

function M.authorize()
    local url = M.config.baseUrl .. "/v1/" .. M.config.id .. "/authorize"
    local body = httpRequest(
        "POST",
        url,
        { ["X-Client-Key"] = M.config.clientKey },
        "stage=client"
    )
    return parseKeyValue(body or "")
end

-- Returns payload source string, plus an error reason on failure.
function M.fetch()
    if M.hasSpy() then return nil, "spy-detected" end

    local metadata = M.authorize()
    if not metadata.token then return nil, "authorize-failed" end

    if M.hasSpy() then return nil, "spy-detected" end

    local payload = httpRequest(
        "GET",
        metadata.mainUrl,
        { ["Authorization"] = "Bearer " .. metadata.token }
    )
    if not validBody(payload) then return nil, "payload-invalid" end

    if M.hasSpy() then return nil, "spy-detected" end

    return payload
end

function M.run()
    local source, reason = M.fetch()
    if not source then
        warn("[vauth] " .. tostring(reason))
        return false
    end

    local chunk = loadstring(source)
    if not chunk then
        warn("[vauth] payload failed to compile")
        return false
    end

    chunk()
    return true
end

return M
