// POST /api/unlock { action: "start", proId }
//   -> OK, token unlock otomatis, URL main terenkripsi
// POST /api/unlock { action: "key", proId, token }
//   -> OK, kunci decrypt menit ini, cuma bisa diambil sekali
// GET juga diterima buat executor yang tidak punya request function.
import { consumeUnlockUse, listLoaders } from "./_store.js";
import {
  SITE_URL,
  createAutoKeyId,
  createUnlockToken,
  isBlockedBotRequest,
  isBrowserRequest,
  minuteKeyForUnlock,
  parseJsonBody,
  setNoStore,
  unlockTokenUseKey,
  verifyUnlockToken,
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
    const action = String(data.action || "start");
    const proId = String(data.proId || data.id || "");
    const loaders = await listLoaders();
    const loader = loaders.find((item) => item.proId === proId) || null;

    if (!loader) {
      return sendLines(res, 404, ["ERR", "loader tidak ada"]);
    }

    if (action === "start") {
      const autoKeyId = createAutoKeyId();
      const token = createUnlockToken(loader, autoKeyId);
      const mainUrl =
        SITE_URL +
        "/files/v1/" +
        loader.mainId +
        ".lua?t=" +
        encodeURIComponent(token);
      return sendLines(res, 200, ["OK", token, mainUrl]);
    }

    if (action === "key") {
      const token = String(data.token || "");
      const parsedToken = verifyUnlockToken(loader, token);
      if (!parsedToken) {
        return sendLines(res, 403, ["ERR", "token unlock tidak valid"]);
      }

      const useKey = unlockTokenUseKey(loader, token, "key");
      if (!useKey || !(await consumeUnlockUse(useKey))) {
        return sendLines(res, 403, ["ERR", "kunci menit ini sudah diambil"]);
      }

      return sendLines(res, 200, ["OK", minuteKeyForUnlock(loader, parsedToken)]);
    }

    return sendLines(res, 400, ["ERR", "action tidak dikenal"]);
  } catch (error) {
    const status = Number(error?.statusCode || 500);
    const message = String(error?.message || "Server error.").replaceAll("\n", " ");
    return sendLines(res, status, ["ERR", message]);
  }
}