// Shared server helpers for the loader API and file route.

export const SITE_URL = "https://luau-pro.vercel.app";

export function loadstringFor(id) {
  return 'loadstring(game:HttpGet("' + SITE_URL + "/files/v1/" + id + '.lua"))()';
}

export function publicLoader(loader) {
  return {
    id: loader.id,
    name: loader.name,
    createdAt: loader.createdAt,
    url: SITE_URL + "/files/v1/" + loader.id + ".lua",
    loadstring: loadstringFor(loader.id),
  };
}

export function slugify(name) {
  const slug = String(name)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return slug || "loader";
}

export function isBrowser(req) {
  const ua = String(req.headers["user-agent"] || "").toLowerCase();
  const accept = String(req.headers["accept"] || "").toLowerCase();
  const secFetchDest = String(req.headers["sec-fetch-dest"] || "").toLowerCase();
  const secFetchMode = String(req.headers["sec-fetch-mode"] || "").toLowerCase();

  if (String(req.headers["x-loader"] || "").toLowerCase() === "raw") {
    return false;
  }

  if (secFetchDest && secFetchDest !== "document") {
    return false;
  }

  if (secFetchMode && secFetchMode !== "navigate") {
    return false;
  }

  if (secFetchDest === "document" && secFetchMode === "navigate") {
    return true;
  }

  return accept.includes("text/html") && ua.includes("mozilla/");
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function parseJsonBody(req) {
  if (!req.body) {
    return {};
  }
  if (typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body;
  }
  const text = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : String(req.body);
  return text ? JSON.parse(text) : {};
}

export function setNoStore(res) {
  res.setHeader("Cache-Control", "private, no-store, max-age=0");
}

export function sendError(res, status, message) {
  setNoStore(res);
  return res.status(status).json({ error: message });
}