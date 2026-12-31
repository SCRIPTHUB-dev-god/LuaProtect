// GET /api/loaders -> list loaders
// POST /api/loaders -> create loader, save main.lua as a new database version
// PATCH /api/loaders?id={id} -> edit loader, custom ID, or action reprotect
// DELETE /api/loaders?id={id} -> delete loader and all saved versions
import {
  createLoader,
  deleteLoader,
  listLoaders,
  reprotectLoader,
  updateLoader,
} from "./_store.js";
import {
  parseJsonBody,
  publicLoader,
  sendError,
  setNoStore,
} from "./_shared.js";

function loaderResponse(loader) {
  const item = publicLoader(loader);
  return {
    loader: item,
    ...item,
    sourceVersion: loader.sourceVersion || null,
    sourceHash: loader.sourceHash || null,
    updatedAt: loader.updatedAt || null,
    reprotected: Boolean(loader.reprotected),
    sourceChanged: Boolean(loader.sourceChanged),
  };
}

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
        projectId: body.projectId,
        name: body.name,
        source: body.source ?? body.main ?? body.mainLua ?? "",
        supportAll: body.supportAll,
        placeIds: body.placeIds,
        enablePrint: body.enablePrint,
      });
      return res.status(201).json(loaderResponse(loader));
    }

    if (req.method === "PATCH") {
      const url = new URL(req.url || "/", "https://luau-pro.vercel.app");
      const id = req.query?.id || url.searchParams.get("id") || "";
      if (!id) return sendError(res, 400, "Loader id is required.");
      const body = await parseJsonBody(req);
      if (body.action === "reprotect") {
        const loader = await reprotectLoader(String(id));
        return res.status(200).json(loaderResponse(loader));
      }
      const loader = await updateLoader(String(id), {
        projectId: body.projectId,
        name: body.name,
        source: body.source ?? body.main ?? body.mainLua,
        supportAll: body.supportAll,
        placeIds: body.placeIds,
        enablePrint: body.enablePrint,
        customId: body.customId,
      });
      return res.status(200).json(loaderResponse(loader));
    }

    if (req.method === "DELETE") {
      const url = new URL(req.url || "/", "https://luau-pro.vercel.app");
      const id = req.query?.id || url.searchParams.get("id") || "";
      if (!id) return sendError(res, 400, "Loader id is required.");
      const deleted = await deleteLoader(String(id));
      return res.status(200).json({ ok: true, deleted: publicLoader(deleted) });
    }

    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return sendError(res, 405, "Method not allowed.");
  } catch (error) {
    return sendError(
      res,
      Number(error?.statusCode || 500),
      String(error?.message || "Server error.")
    );
  }
}
