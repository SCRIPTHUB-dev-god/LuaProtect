// POST /api/main -> main.lua buat proA setelah identitas executor lolos.
// GET juga diterima buat executor yang request function-nya bermasalah.
import { getLoader, getLoaderSource } from "./_store.js";
import {
  SITE_URL,
  executorIdentityFromData,
  inviteId,
  isBlockedBotRequest,
  isBrowserRequest,
  parseJsonBody,
  setNoStore,
  watermarkSource,
} from "./_shared.js";

function sendText(res, status, text) {
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  return res.status(status).send(text);
}

function sendErrorText(res, status, message) {
  return sendText(res, status, "ERR\n" + message + "\n");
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
      return sendErrorText(res, 405, "method tidak diterima");
    }

    if (isBrowserRequest(req) || isBlockedBotRequest(req)) {
      return sendErrorText(res, 403, "PROTECTION_BLOCKED");
    }

    const data = await requestData(req);
    const proId = String(data.proId || data.id || "");
    const placeId = String(data.placeId || "");

    if (!proId || !/^\d+$/.test(placeId)) {
      return sendErrorText(res, 400, "proId dan placeId wajib ada");
    }

    if (!executorIdentityFromData(data)) {
      return sendErrorText(
        res,
        403,
        "executor UNC/sUNC support must be 90% or above"
      );
    }

    const loader = await getLoader(proId);
    if (!loader || loader.proId !== proId) {
      return sendErrorText(res, 404, "loader tidak ada");
    }

    const placeIds = Array.isArray(loader.placeIds)
      ? loader.placeIds.map(String)
      : [];
    if (
      (placeIds.length > 0 && !placeIds.includes(placeId)) ||
      (!loader.supportAll && placeIds.length === 0)
    ) {
      return sendErrorText(res, 403, "game ini tidak support");
    }

    const source = await getLoaderSource(loader);
    if (typeof source !== "string" || source === "") {
      return sendErrorText(res, 404, "main.lua tidak ada");
    }

    const sessionId = "session-" + inviteId(12);
    return sendText(res, 200, watermarkSource(source, sessionId));
  } catch (error) {
    const status = Number(error?.statusCode || 500);
    const message = String(error?.message || "Server error.").replace(
      /[\r\n]+/g,
      " "
    );
    return sendErrorText(res, status, message);
  }
}
