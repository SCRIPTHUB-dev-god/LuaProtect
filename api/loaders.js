// GET    /api/loaders?projectId={projectId}
// POST   /api/loaders          admin key required
// PATCH  /api/loaders?id={id}  admin key required
// DELETE /api/loaders?id={id}  admin key required
import {
  createLoader,
  deleteLoader,
  getProjectById,
  listLoaders,
  updateLoader,
} from "./_store.js";
import {
  parseJsonBody,
  publicLoader,
  requireAdmin,
  sendError,
  setNoStore,
} from "./_shared.js";

export default async function handler(req, res) {
  setNoStore(res);

  try {
    if (req.method === "GET") {
      const projectId = String(req.query?.projectId || "").trim();
      if (projectId) {
        const project = await getProjectById(projectId);
        if (!project) return sendError(res, 404, "Project not found.");
        return res.status(200).json({
          loaders: (project.loaders || []).map(publicLoader),
        });
      }

      const loaders = await listLoaders();
      return res.status(200).json({
        loaders: loaders.map(publicLoader),
      });
    }

    if (!requireAdmin(req, res)) return;

    if (req.method === "POST") {
      const body = await parseJsonBody(req);
      const loader = await createLoader(body);
      return res.status(201).json({ loader: publicLoader(loader) });
    }

    const id = String(req.query?.id || "").trim();
    if (!id) return sendError(res, 400, "Loader id is required.");

    if (req.method === "PATCH") {
      const body = await parseJsonBody(req);
      const loader = await updateLoader(id, body);
      return res.status(200).json({ loader: publicLoader(loader) });
    }

    if (req.method === "DELETE") {
      await deleteLoader(id);
      return res.status(200).json({ ok: true });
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