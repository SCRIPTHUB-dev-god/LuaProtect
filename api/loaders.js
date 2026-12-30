// GET  /api/loaders  -> list published loaders for index.html
// POST /api/loaders  -> publish { name, source }

import { createLoader, listLoaders } from "./_store.js";
import { parseJsonBody, publicLoader, sendError, setNoStore } from "./_shared.js";

export default async function handler(req, res) {
  setNoStore(res);

  try {
    if (req.method === "GET") {
      const loaders = await listLoaders();
      return res.status(200).json({ loaders: loaders.map(publicLoader) });
    }

    if (req.method === "POST") {
      let body;
      try {
        body = parseJsonBody(req);
      } catch {
        return sendError(res, 400, "Request body must be valid JSON.");
      }

      const name = String(body.name || "").trim();
      const source = typeof body.source === "string"
        ? body.source
        : typeof body.mainLua === "string"
          ? body.mainLua
          : "";

      if (!name) {
        return sendError(res, 400, "Loader name is required.");
      }
      if (name.length > 80) {
        return sendError(res, 400, "Loader name must be 80 characters or less.");
      }
      if (!source.trim()) {
        return sendError(res, 400, "main.lua is required.");
      }
      if (source.length > 1000000) {
        return sendError(res, 413, "main.lua must be 1,000,000 characters or less.");
      }

      const loader = await createLoader({ name, source });
      return res.status(201).json({ loader: publicLoader(loader) });
    }

    res.setHeader("Allow", "GET, POST");
    return sendError(res, 405, "Method not allowed.");
  } catch (error) {
    console.error(error);
    const status = error.code === "STORAGE_NOT_CONNECTED" ? 503 : 500;
    return sendError(res, status, error.message || "Loader request failed.");
  }
}