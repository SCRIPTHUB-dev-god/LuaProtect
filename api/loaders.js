// GET /api/loaders -> list published projects for index.html
// POST /api/loaders -> publish a project with name, source, and type settings
// PATCH /api/loaders?id={proId} -> edit project settings, source, or custom ID
// DELETE /api/loaders?id={proId} -> delete the project and its files
import {
  createLoader,
  deleteLoader,
  listLoaders,
  updateLoader,
} from "./_store.js";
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
        type: body.type,
        placeId: body.placeId,
        placeIds: body.placeIds,
        fallbackType: body.fallbackType,
        fallbackText: body.fallbackText,
      });
      const item = publicLoader(loader);
      return res.status(201).json({ loader: item, ...item });
    }

    if (req.method === "PATCH") {
      const url = new URL(req.url || "/", "https://luau-pro.vercel.app");
      const id = req.query?.id || url.searchParams.get("id") || "";
      if (!id) return sendError(res, 400, "Project id is required.");
      const body = await parseJsonBody(req);
      const loader = await updateLoader(String(id), {
        name: body.name,
        source: body.source ?? body.main ?? body.mainLua,
        customId: body.customId,
        type: body.type,
        placeId: body.placeId,
        placeIds: body.placeIds,
        fallbackType: body.fallbackType,
        fallbackText: body.fallbackText,
      });
      const item = publicLoader(loader);
      return res.status(200).json({ loader: item, ...item });
    }

    if (req.method === "DELETE") {
      const url = new URL(req.url || "/", "https://luau-pro.vercel.app");
      const id = req.query?.id || url.searchParams.get("id") || "";
      if (!id) return sendError(res, 400, "Project id is required.");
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