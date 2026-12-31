import { getLoaderSource, listProjects } from "./_store.js";
import {
  SITE_URL,
  executorIdentityFromData,
  isBlockedBotRequest,
  isBrowserRequest,
  parseJsonBody,
  selectProjectLoader,
  setNoStore,
} from "./_shared.js";

function sendText(res, status, text) {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(status).send(text);
}

function sendLines(res, status, lines) {
  return sendText(res, status, lines.join("\n") + "\n");
}

async function requestData(req) {
  const url = new URL(req.url || "/", SITE_URL);
  const query = Object.fromEntries(url.searchParams.entries());
  if (req.method === "POST") {
    const body = await parseJsonBody(req).catch(() => ({}));
    return { ...query, ...body };
  }
  return query;
}

export default async function handler(req, res) {
  setNoStore(res);

  try {
    if (req.method !== "POST" && req.method !== "GET") {
      res.setHeader("Allow", "GET, POST");
      return sendLines(res, 405, ["ERR", "method tidak diterima"]);
    }

    if (isBrowserRequest(req) || isBlockedBotRequest(req)) {
      return sendLines(res, 403, ["ERR", "PROTECTION_BLOCKED"]);
    }

    const data = await requestData(req);
    const projectId = String(data.projectId || data.id || "");
    const placeId = String(data.placeId || "");

    if (!projectId || !/^\d+$/.test(placeId)) {
      return sendLines(res, 400, ["ERR", "projectId dan placeId wajib ada"]);
    }

    if (!executorIdentityFromData(data)) {
      return sendLines(res, 403, [
        "ERR",
        "executor UNC/sUNC support must be 90% or above",
      ]);
    }

    const projects = await listProjects();
    const project = projects.find((item) => item.id === projectId) || null;
    if (!project) {
      return sendLines(res, 404, ["ERR", "project tidak ada"]);
    }

    const loader = selectProjectLoader(
      project,
      Array.isArray(project.loaders) ? project.loaders : [],
      placeId
    );
    if (!loader) {
      const fallbackType = ["kick", "notif", "print", "warn"].includes(
        project.fallbackType
      )
        ? project.fallbackType
        : "kick";
      const fallbackText = String(
        project.fallbackText || "This game is not supported."
      ).replace(/[\r\n]+/g, " ");
      return sendLines(res, 200, ["FALLBACK", fallbackType, fallbackText]);
    }

    const loaderId = loader.proId || loader.id;
    let enablePrint = loader.enablePrint !== false;
    if (!loader.sourceVersion) {
      try {
        const source = await getLoaderSource(loader);
        if (
          typeof source === "string" &&
          source.startsWith("--[[luau-pro-enable-print:false]]")
        ) {
          enablePrint = false;
        }
      } catch {
        enablePrint = loader.enablePrint !== false;
      }
    }
    return sendLines(res, 200, [
      "OK",
      SITE_URL + "/files/v1/" + loaderId + ".lua?stage=proA",
      loaderId,
      enablePrint ? "1" : "0",
    ]);
  } catch (error) {
    const status = Number(error?.statusCode || 500);
    const message = String(error?.message || "Server error.").replace(
      /[\r\n]+/g,
      " "
    );
    return sendLines(res, status, ["ERR", message]);
  }
}
