// GET /api/loaders -> list published loaders for index.html
// POST /api/loaders -> publish { name, source }, key user cuma keluar di response ini
// DELETE /api/loaders?id={proId} -> delete loader, proA system, and main.lua
import { createLoader, deleteLoader, listLoaders } from "./_store.js";
import {
  parseJsonBody,
  publicLoader,
  sendError,
  setNoStore,
} from "./_shared.js";

export default async function handler(req, res) {
  setNoStore(res);

  try {
    if (req.method === "GET") {
      const loaders = await listLoaders();
      return res.status(200).json({ loaders: loaders.map(publicLoader) });
    }

    if (req.method === "POST") {
      const body = await parseJsonBody(req);
      const loader = await createLoader({
        name: body.name,
        source: body.source ?? body.main ?? body.mainLua ?? "",
      });
      const item = publicLoader(loader);
      return res.status(201).json({
        loader: item,
        ...item,
        userKey: loader.userKey,
        key: loader.userKey,
      });
    }

    if (req.method === "DELETE") {
      const url = new URL(req.url || "/", "https://luau-pro.vercel.app");
      const id = req.query?.id || url.searchParams.get("id") || "";
      if (!id) return sendError(res, 400, "Loader id is required.");
      const deleted = await deleteLoader(String(id));
      return res.status(200).json({ ok: true, deleted: publicLoader(deleted) });
    }

    res.setHeader("Allow", "GET, POST, DELETE");
    return sendError(res, 405, "Method not allowed.");
  } catch (error) {
    return sendError(
      res,
      Number(error?.statusCode || 500),
      String(error?.message || "Server error.")
    );
  }
}